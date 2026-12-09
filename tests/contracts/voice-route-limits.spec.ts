import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import { isSameOriginRequest } from "../../src/lib/same-origin";
import { boundedJson } from "../../src/lib/auth/validation";
import { boundedResponseBytes } from "../../src/lib/bounded-response";

// Execute the real route modules with only external services and the limiter replaced.
function load(file: string, imports: Record<string, unknown>, env: Record<string, string> = {}, sandbox: Record<string, unknown> = {}) {
  const exports: Record<string, (...args: never[]) => unknown> = {};
  const code = ts.transpileModule(readFileSync(file, "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  runInNewContext(code, { exports, require: (name: string) => {
    if (name === "server-only") return {};
    if (!(name in imports)) throw new Error(`Unexpected dependency ${name}`);
    return imports[name];
  }, process: { env }, Buffer, Response, Request, URL, AbortSignal, AbortController, Date, Uint8Array, DataView,
  setTimeout, clearTimeout, console, fetch: async () => new Response("{}"), ...sandbox });
  return exports;
}
const jsonNoStore = (body: unknown, status: number) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
const rateBuckets = { transcribe: { name: "transcribe", max: 120 }, voice: { name: "voice", max: 60 }, tts: { name: "tts", max: 30 } };

type Provider = (url: string, init: RequestInit) => Response;
function harness(file: string, imports: Record<string, unknown>, env: Record<string, string>,
  { retryAfter = 7, provider = (() => new Response("{}")) as Provider } = {}) {
  const seen: string[] = [];
  let fetchCalls = 0;
  const route = load(file, { ...imports, "@/lib/api-response": { jsonNoStore }, "@/lib/same-origin": { isSameOriginRequest },
    "@/features/barta/chat-rate-limit": { rateBuckets, getRetryAfter: async (_request: Request, bucket: { name: string }) => { seen.push(bucket.name); return retryAfter; } } },
  env, { fetch: async (url: string, init: RequestInit) => { fetchCalls++; return provider(url, init); } });
  const post = route.POST as unknown as (request: Request) => Promise<Response>;
  return { seen, post, fetchCalls: () => fetchCalls };
}

test("transcribe answers 429 with Retry-After before any model call", async () => {
  const h = harness("src/app/api/ai/transcribe/route.ts", {}, { GEMINI_API_KEY: "synthetic-key" });
  const response = await h.post(new Request("http://localhost/api/ai/transcribe", { method: "POST",
    headers: { origin: "http://localhost", "content-type": "audio/wav" }, body: new Uint8Array(100) }));
  expect(response.status).toBe(429); expect(response.headers.get("retry-after")).toBe("7");
  expect((await response.json()).code).toBe("server-busy"); expect(h.seen).toEqual(["transcribe"]); expect(h.fetchCalls()).toBe(0);
});

test("voice-intent answers 429 with clarify before any model call", async () => {
  const h = harness("src/app/api/ai/voice-intent/route.ts", {
    "@/features/barta/safety-gate": { getBartaSafetyResponse: () => undefined },
    "@/features/voice/voice-commands": { parseVoiceCommand: () => ({ type: "unknown" }) },
    "@/features/voice/voice-intent": { VOICE_SYSTEM_INSTRUCTION: "", clarifyCall: { name: "clarify", args: {} },
      validateVoiceToolCall: () => ({ name: "clarify", args: {} }), voiceTools: [{ functionDeclarations: [] }] },
  }, {});
  const response = await h.post(new Request("http://localhost/api/ai/voice-intent", { method: "POST",
    headers: { origin: "http://localhost", "content-type": "application/json" }, body: JSON.stringify({ transcript: "open poth" }) }));
  expect(response.status).toBe(429); expect(response.headers.get("retry-after")).toBe("7");
  expect((await response.json()).reason).toBe("busy"); expect(h.seen).toEqual(["voice"]); expect(h.fetchCalls()).toBe(0);
});

const cartesiaEnv = { CARTESIA_API_KEY: "synthetic-key", CARTESIA_VOICE_ID_BN: "synthetic-bn-voice" };
const cartesiaImports = { "@/lib/auth/validation": { boundedJson }, "@/lib/bounded-response": { boundedResponseBytes } };
const readAloud = (body: string, origin = "http://localhost") => new Request("http://localhost/api/tts/cartesia", { method: "POST",
  headers: { origin, "content-type": "application/json" }, body });
const cartesia = (options: { retryAfter?: number; provider?: Provider } = {}) =>
  harness("src/app/api/tts/cartesia/route.ts", cartesiaImports, cartesiaEnv, { retryAfter: 0, ...options });

test("cross-site read-aloud is refused before the provider", async () => {
  const h = cartesia();
  const response = await h.post(readAloud(JSON.stringify({ text: "hello", language: "en" }), "https://evil.example"));
  expect(response.status).toBe(403); expect(h.fetchCalls()).toBe(0);
});

test("read-aloud over the per-client limit answers 429", async () => {
  const h = cartesia({ retryAfter: 5 });
  const response = await h.post(readAloud(JSON.stringify({ text: "hello", language: "en" })));
  expect(response.status).toBe(429); expect(response.headers.get("retry-after")).toBe("5");
  expect(h.seen).toEqual(["tts"]); expect(h.fetchCalls()).toBe(0);
});

test("oversized read-aloud body is refused", async () => {
  const h = cartesia();
  const response = await h.post(readAloud(JSON.stringify({ text: "hello", language: "en", pad: "x".repeat(12_000) })));
  expect(response.status).toBe(400); expect(h.fetchCalls()).toBe(0);
});

test("Bangla text at the 2,500-character limit is accepted", async () => {
  let authorization: string | null = null;
  const h = cartesia({ provider: (_url, init) => { authorization = new Headers(init.headers).get("authorization"); return new Response(new Uint8Array(1_024)); } });
  const text = "মা".repeat(1_250);
  expect(text.length).toBe(2_500);
  const response = await h.post(readAloud(JSON.stringify({ text, language: "bn" })));
  expect(response.status).toBe(200); expect(response.headers.get("content-type")).toBe("audio/wav");
  expect(h.fetchCalls()).toBe(1); expect(authorization).toBe("Bearer synthetic-key");
});

test("oversized provider audio fails without emitting bytes", async () => {
  const h = cartesia({ provider: () => new Response(new Uint8Array(20_000_001)) });
  const response = await h.post(readAloud(JSON.stringify({ text: "hello", language: "en" })));
  expect(response.status).toBe(502);
});

test("a danger phrase still opens help when the voice limit is used up", async () => {
  const h = harness("src/app/api/ai/voice-intent/route.ts", {
    "@/features/barta/safety-gate": { getBartaSafetyResponse: () => ({ status: "abstained", reason: "urgent_care" }) },
    "@/features/voice/voice-commands": { parseVoiceCommand: () => ({ type: "unknown" }) },
    "@/features/voice/voice-intent": { VOICE_SYSTEM_INSTRUCTION: "", clarifyCall: { name: "clarify", args: {} },
      validateVoiceToolCall: () => ({ name: "clarify", args: {} }), voiceTools: [{ functionDeclarations: [] }] },
  }, {});
  const response = await h.post(new Request("http://localhost/api/ai/voice-intent", { method: "POST",
    headers: { origin: "http://localhost", "content-type": "application/json" }, body: JSON.stringify({ transcript: "heavy bleeding" }) }));
  expect(response.status).toBe(200);
  const body = await response.json();
  expect(body.call.name).toBe("show_help"); expect(body.source).toBe("safety"); expect(h.seen).toEqual([]);
});
