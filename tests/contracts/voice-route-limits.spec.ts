import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import { isSameOriginRequest } from "../../src/lib/same-origin";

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

function harness(file: string, imports: Record<string, unknown>, env: Record<string, string>, retryAfter = 7) {
  const seen: string[] = [];
  let fetchCalls = 0;
  const route = load(file, { ...imports, "@/lib/api-response": { jsonNoStore }, "@/lib/same-origin": { isSameOriginRequest },
    "@/features/barta/chat-rate-limit": { rateBuckets, getRetryAfter: async (_request: Request, bucket: { name: string }) => { seen.push(bucket.name); return retryAfter; } } },
  env, { fetch: async () => { fetchCalls++; return new Response("{}"); } });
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
