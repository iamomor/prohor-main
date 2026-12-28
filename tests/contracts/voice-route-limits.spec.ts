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
  const defaults: Record<string, unknown> = {
    "@/features/shusthota/gemini-json": { geminiApiKey: () => env.GEMINI_API_KEY?.trim() || env.AI_API_KEY?.trim() || undefined },
    "@/features/shusthota/ai-route-auth": {
      hasStrictOriginOrReferer: (request: Request) => {
        const value = request.headers.get("origin") ?? request.headers.get("referer");
        if (!value) return false;
        try { return new URL(value).host === new URL(request.url).host; } catch { return false; }
      },
      shusthotaVoiceGate: async (request: Request) =>
        request.headers.get("x-prohor-purpose") === "shusthota-voice"
          ? { status: 403, reason: "consent_off" } : null,
    },
  };
  runInNewContext(code, { exports, require: (name: string) => {
    if (name === "server-only") return {};
    if (!(name in imports) && name in defaults) return defaults[name];
    if (!(name in imports)) throw new Error(`Unexpected dependency ${name}`);
    return imports[name];
  }, process: { env }, Buffer, Response, Request, URL, AbortSignal, AbortController, Date, Uint8Array, DataView, FormData, Blob,
  setTimeout, clearTimeout, console, fetch: async () => new Response("{}"), ...sandbox });
  return exports;
}
const jsonNoStore = (body: unknown, status: number) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
const rateBuckets = { transcribe: { name: "transcribe", max: 120 }, voice: { name: "voice", max: 60 }, tts: { name: "tts", max: 30 }, audio: { name: "audio", max: 60 } };

type Provider = (url: string, init: RequestInit) => Response;
function harness(file: string, imports: Record<string, unknown>, env: Record<string, string>,
  { retryAfter = 7, provider = (() => new Response("{}")) as Provider } = {}) {
  const seen: string[] = [];
  let fetchCalls = 0;
  const route = load(file, { ...imports, "@/lib/api-response": { jsonNoStore }, "@/lib/same-origin": { isSameOriginRequest },
    "@/features/shusthota/gemini-json": { geminiApiKey: () => env.GEMINI_API_KEY?.trim() || env.AI_API_KEY?.trim() || undefined },
    "@/features/shusthota/ai-route-auth": {
      hasStrictOriginOrReferer: (request: Request) => {
        const value = request.headers.get("origin") ?? request.headers.get("referer");
        if (!value) return false;
        try { return new URL(value).host === new URL(request.url).host; } catch { return false; }
      },
      shusthotaVoiceGate: async (request: Request) =>
        request.headers.get("x-prohor-purpose") === "shusthota-voice"
          ? { status: 403, reason: "consent_off" } : null,
    },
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

// Whisper: OpenAI's speech-to-text writes her finished turn; Gemini stays the fallback.
function wavClip(seconds = 1) {
  const rate = 16_000, n = rate * seconds, bytes = new Uint8Array(44 + n * 2), view = new DataView(bytes.buffer);
  const tag = (at: number, text: string) => [...text].forEach((c, i) => { bytes[at + i] = c.charCodeAt(0); });
  tag(0, "RIFF"); view.setUint32(4, 36 + n * 2, true); tag(8, "WAVE"); tag(12, "fmt "); view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); view.setUint16(22, 1, true); view.setUint32(24, rate, true); view.setUint32(28, rate * 2, true);
  view.setUint16(32, 2, true); view.setUint16(34, 16, true); tag(36, "data"); view.setUint32(40, n * 2, true);
  return bytes;
}
const clipRequest = (lang = "bn") => new Request(`http://localhost/api/ai/transcribe?lang=${lang}`, { method: "POST",
  headers: { origin: "http://localhost", "content-type": "audio/wav" }, body: wavClip() });
const transcribeWith = (env: Record<string, string>, provider: Provider) => harness("src/app/api/ai/transcribe/route.ts", {}, env, { retryAfter: 0, provider });

test("with an OpenAI key, Whisper writes the clip first, in the language she speaks", async () => {
  const seen: { url: string; model?: string; language?: string; file?: boolean; auth?: string | null }[] = [];
  const h = transcribeWith({ OPENAI_API_KEY: "synthetic-openai", GEMINI_API_KEY: "synthetic-gemini" }, (url, init) => {
    const form = init.body as FormData;
    seen.push({ url, model: String(form.get("model")), language: String(form.get("language")), file: form.get("file") instanceof Blob, auth: new Headers(init.headers).get("authorization") });
    return Response.json({ text: "আমি নতুন একাউন্ট খুলব" });
  });
  const response = await h.post(clipRequest("bn"));
  expect(response.status).toBe(200);
  expect(await response.json()).toMatchObject({ text: "আমি নতুন একাউন্ট খুলব", model: "whisper-1" });
  expect(seen).toEqual([{ url: "https://api.openai.com/v1/audio/transcriptions", model: "whisper-1", language: "bn", file: true, auth: "Bearer synthetic-openai" }]);
});

test("Whisper busy or failing falls back to Gemini; no keys at all is an honest 503", async () => {
  const urls: string[] = [];
  const h = transcribeWith({ OPENAI_API_KEY: "synthetic-openai", GEMINI_API_KEY: "synthetic-gemini" }, (url) => {
    urls.push(url);
    return url.includes("openai") ? Response.json({ error: {} }, { status: 429 })
      : Response.json({ candidates: [{ content: { parts: [{ text: "বার্তা খোলো" }] } }] });
  });
  const response = await h.post(clipRequest("bn"));
  expect(await response.json()).toMatchObject({ text: "বার্তা খোলো" });
  expect(urls[0]).toContain("api.openai.com"); expect(urls[1]).toContain("generativelanguage.googleapis.com");
  const none = transcribeWith({}, () => new Response("{}"));
  expect((await none.post(clipRequest())).status).toBe(503);
});

test("auto language lets Whisper detect it; the page can ask whether Whisper is on", async () => {
  let language: unknown = "unset";
  const h = transcribeWith({ OPENAI_API_KEY: "synthetic-openai" }, (_url, init) => { language = (init.body as FormData).get("language"); return Response.json({ text: "ok" }); });
  await h.post(clipRequest("auto"));
  expect(language).toBeNull();
  const route = load("src/app/api/ai/transcribe/route.ts", { "@/lib/api-response": { jsonNoStore }, "@/lib/same-origin": { isSameOriginRequest },
    "@/features/barta/chat-rate-limit": { rateBuckets, getRetryAfter: async () => 0 } }, { OPENAI_API_KEY: "synthetic-openai" });
  expect(await (await (route.GET as unknown as () => Promise<Response>)()).json()).toEqual({ whisper: true, via: "openai" });
  const off = load("src/app/api/ai/transcribe/route.ts", { "@/lib/api-response": { jsonNoStore }, "@/lib/same-origin": { isSameOriginRequest },
    "@/features/barta/chat-rate-limit": { rateBuckets, getRetryAfter: async () => 0 } }, { GEMINI_API_KEY: "synthetic-gemini" });
  expect(await (await (off.GET as unknown as () => Promise<Response>)()).json()).toEqual({ whisper: false, via: null });
});

// Whisper through OpenRouter (same upload shape as OpenAI), and which service goes first.
const both = { OPENAI_API_KEY: "synthetic-openai", OPENROUTER_API_KEY: "synthetic-openrouter", GEMINI_API_KEY: "synthetic-gemini" };
const whisperReply = (text: string) => Response.json({ text });

test("OpenRouter chosen: speech-to-text through OpenRouter, with its key and her language", async () => {
  const seen: { url: string; model: unknown; language: unknown; auth: string | null }[] = [];
  const h = transcribeWith({ OPENROUTER_API_KEY: "synthetic-openrouter", PROHOR_STT_PROVIDER: "openrouter" }, (url, init) => {
    const form = init.body as FormData;
    seen.push({ url, model: form.get("model"), language: form.get("language"), auth: new Headers(init.headers).get("authorization") });
    return whisperReply("বার্তা খোলো");
  });
  const response = await h.post(clipRequest("bn"));
  expect(await response.json()).toMatchObject({ text: "বার্তা খোলো", model: "openai/gpt-4o-mini-transcribe" });
  expect(seen).toEqual([{ url: "https://openrouter.ai/api/v1/audio/transcriptions", model: "openai/gpt-4o-mini-transcribe", language: "bn", auth: "Bearer synthetic-openrouter" }]);
});

test("the provider setting lists the services in order; each busy one passes to the next, ending with Gemini", async () => {
  const order = async (env: Record<string, string>, busy: string[] = []) => {
    const urls: string[] = [];
    const h = transcribeWith(env, (url) => {
      urls.push(new URL(url).host);
      if (busy.some((host) => url.includes(host))) return Response.json({ error: {} }, { status: 503 });
      return url.includes("googleapis") ? Response.json({ candidates: [{ content: { parts: [{ text: "ok" }] } }] }) : whisperReply("ok");
    });
    expect((await h.post(clipRequest())).status).toBe(200);
    return urls;
  };
  // Unset: OpenAI only. Barta's OpenRouter key alone never sends her voice to OpenRouter.
  expect(await order(both)).toEqual(["api.openai.com"]);
  expect(await order(both, ["api.openai.com"])).toEqual(["api.openai.com", "generativelanguage.googleapis.com"]);
  expect(await order({ ...both, PROHOR_STT_PROVIDER: "openrouter,openai" })).toEqual(["openrouter.ai"]);
  expect(await order({ ...both, PROHOR_STT_PROVIDER: "openrouter,openai" }, ["openrouter.ai"])).toEqual(["openrouter.ai", "api.openai.com"]);
  expect(await order({ ...both, PROHOR_STT_PROVIDER: "openai,openrouter" }, ["api.openai.com", "openrouter.ai"]))
    .toEqual(["api.openai.com", "openrouter.ai", "generativelanguage.googleapis.com"]);
  expect(await order({ ...both, PROHOR_STT_PROVIDER: " OpenRouter , something-else " })).toEqual(["openrouter.ai"]); // case and spaces ignored, unknown names skipped
  expect(await order({ ...both, PROHOR_STT_PROVIDER: "something-else" })).toEqual(["api.openai.com"]); // nothing valid: the default
});

test("the page learns which service writes her words, so the consent names it", async () => {
  const status = async (env: Record<string, string>) => {
    const route = load("src/app/api/ai/transcribe/route.ts", { "@/lib/api-response": { jsonNoStore }, "@/lib/same-origin": { isSameOriginRequest },
      "@/features/barta/chat-rate-limit": { rateBuckets, getRetryAfter: async () => 0 } }, env);
    return (await (route.GET as unknown as () => Promise<Response>)()).json();
  };
  expect(await status(both)).toEqual({ whisper: true, via: "openai" });
  expect(await status({ ...both, PROHOR_STT_PROVIDER: "openrouter,openai" })).toEqual({ whisper: true, via: "openrouter" });
  expect(await status({ OPENROUTER_API_KEY: "synthetic-openrouter" })).toEqual({ whisper: false, via: null }); // not chosen: off
  expect(await status({ OPENROUTER_API_KEY: "synthetic-openrouter", PROHOR_STT_PROVIDER: "openrouter" })).toEqual({ whisper: true, via: "openrouter" });
  expect(await status({ GEMINI_API_KEY: "synthetic-gemini" })).toEqual({ whisper: false, via: null });
});

test("voice-intent answers 429 with clarify before any model call", async () => {
  const h = harness("src/app/api/ai/voice-intent/route.ts", {
    "@/features/barta/safety-gate": { getBartaSafetyResponse: () => undefined },
    "@/features/voice/voice-commands": { parseVoiceCommand: () => ({ type: "unknown" }) },
    "@/features/voice/voice-intent": { DECISION_INSTRUCTION: "", DECISIONS: {}, clarifyCall: { name: "clarify", args: {} },
      decisionCall: () => ({ name: "clarify", args: {} }) },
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
    "@/features/voice/voice-intent": { DECISION_INSTRUCTION: "", DECISIONS: {}, clarifyCall: { name: "clarify", args: {} },
      decisionCall: () => ({ name: "clarify", args: {} }) },
  }, {});
  const response = await h.post(new Request("http://localhost/api/ai/voice-intent", { method: "POST",
    headers: { origin: "http://localhost", "content-type": "application/json" }, body: JSON.stringify({ transcript: "heavy bleeding" }) }));
  expect(response.status).toBe(200);
  const body = await response.json();
  expect(body.call.name).toBe("show_help"); expect(body.source).toBe("safety"); expect(h.seen).toEqual([]);
});

// Read-back audio: live text for anyone on the site, device voice first, then Azure, then Gemini.
import { bartaAudioRequestSchema } from "../../src/lib/contracts/barta";
function readBack(options: { retryAfter?: number; config?: Record<string, string> | undefined; provider?: Provider; env?: Record<string, string> } = {}) {
  const config = "config" in options ? options.config : { provider: "azure", key: "synthetic-key", region: "synthetic" };
  return harness("src/app/api/ai/barta-audio/route.ts", {
    "@/features/barta/audio-ticket": { getSpeechConfig: () => config, verifyAudioTicket: () => false },
    "@/features/barta/barta-spoken-text": { getBartaSpokenGuide: () => "Synthetic guide" },
    "@/features/barta/local-speech": { synthesizeLocalSpeech: async () => new Uint8Array(8) },
    "@/lib/auth/validation": { boundedJson }, "@/lib/contracts/barta": { bartaAudioRequestSchema },
    "@/features/barta/fish-speech": { fishAudioMode: () => undefined, getBartaFishVoice: () => undefined, getBartaFishSpeech: async () => undefined },
    "@/features/barta/bundled-speech": { bundledSpeechId: () => "synthetic-id", readBundledSpeech: async () => undefined },
    "@/lib/bounded-response": { boundedResponseBytes },
  }, options.env ?? {}, { retryAfter: options.retryAfter ?? 0, provider: options.provider ?? (() => new Response(new Uint8Array(256))) });
}
const readBackBody = (text = "রক্তচাপ ১২০ বাই ৮০ mmHg রাখব?", origin = "http://localhost") => new Request("http://localhost/api/ai/barta-audio", {
  method: "POST", headers: { origin, "content-type": "application/json" }, body: JSON.stringify({ text, language: "bn", readBack: true }) });

test("read-back audio: anyone on the site gets Azure audio for live text, no account needed", async () => {
  let ssml = "";
  const h = readBack({ provider: (_url, init) => { ssml = String(init.body); return new Response(new Uint8Array(256)); } });
  const response = await h.post(readBackBody());
  expect(response.status).toBe(200); expect(response.headers.get("content-type")).toBe("audio/mpeg");
  expect(h.fetchCalls()).toBe(1); expect(ssml).toContain("১২০ বাই ৮০"); expect(ssml).toContain("bn-BD");
  expect(h.seen).toEqual(["audio"]);
});

test("read-back audio is refused cross-site, when too long or over the limit", async () => {
  expect((await readBack().post(readBackBody(undefined, "https://evil.example"))).status).toBe(403);
  expect((await readBack().post(readBackBody("ক".repeat(301)))).status).toBe(400);
  const limited = await readBack({ retryAfter: 9 }).post(readBackBody());
  expect(limited.status).toBe(429); expect(limited.headers.get("retry-after")).toBe("9");
});

test("read-back audio without Azure uses Gemini's voice on the server key", async () => {
  let url = ""; let sent = "";
  const wav = new Uint8Array([82, 73, 70, 70, 1, 2, 3, 4]);
  const h = readBack({ config: undefined, env: { GEMINI_API_KEY: "synthetic-gemini" }, provider: (target, init) => {
    url = target; sent = String(init.body);
    return Response.json({ candidates: [{ content: { parts: [{ inlineData: { mimeType: "audio/wav", data: Buffer.from(wav).toString("base64") } }] } }] });
  } });
  const response = await h.post(readBackBody());
  expect(response.status).toBe(200); expect(response.headers.get("content-type")).toBe("audio/wav");
  expect(new Uint8Array(await response.arrayBuffer())).toEqual(wav);
  expect(url).toContain("tts:generateContent"); expect(sent).toContain("১২০ বাই ৮০"); expect(sent).toContain("AUDIO");
});

test("read-back audio: a used-up Gemini voice falls through to the next model, and raw PCM becomes a WAV file", async () => {
  const urls: string[] = [];
  const pcm = new Uint8Array([1, 0, 2, 0, 3, 0, 4, 0]);
  const h = readBack({ config: undefined, env: { GEMINI_API_KEY: "synthetic-gemini" }, provider: (target) => {
    urls.push(target);
    if (urls.length < 3) return Response.json({ error: { code: 429 } }, { status: 429 });
    return Response.json({ candidates: [{ content: { parts: [{ inlineData: { mimeType: "audio/L16;codec=pcm;rate=24000", data: Buffer.from(pcm).toString("base64") } }] } }] });
  } });
  const response = await h.post(readBackBody());
  expect(response.status).toBe(200); expect(response.headers.get("content-type")).toBe("audio/wav");
  expect(new Set(urls).size).toBe(3);
  const wav = new Uint8Array(await response.arrayBuffer());
  expect(Buffer.from(wav.slice(0, 4)).toString("ascii")).toBe("RIFF"); expect(Buffer.from(wav.slice(8, 12)).toString("ascii")).toBe("WAVE");
  expect(new DataView(wav.buffer).getUint32(24, true)).toBe(24000); // sample rate from the mime type
  expect(wav.slice(44)).toEqual(pcm);
});

test("read-back audio: a Gemini answer without audio is a 502, the words stay on screen", async () => {
  const h = readBack({ config: undefined, env: { GEMINI_API_KEY: "synthetic-gemini" }, provider: () => Response.json({ promptFeedback: { blockReason: "OTHER" } }) });
  expect((await h.post(readBackBody())).status).toBe(502);
});

test("read-back audio without Azure is an honest 503 and never uses bundled or local speech", async () => {
  const h = readBack({ config: { provider: "bundled", key: "synthetic-signing-key-that-is-long-enough" } });
  expect((await h.post(readBackBody())).status).toBe(503);
  expect(h.fetchCalls()).toBe(0);
});

// The decision step: one fixed-choice question to OpenRouter's Decisions API; her words are the only text sent.
const intentRoute = (provider: Provider, env: Record<string, string> = { OPENROUTER_API_KEY: "synthetic-openrouter" }) => harness("src/app/api/ai/voice-intent/route.ts", {
  "@/features/barta/safety-gate": { getBartaSafetyResponse: () => undefined },
  "@/features/voice/voice-commands": { parseVoiceCommand: () => ({ type: "unknown" }) },
  "@/features/voice/voice-intent": { DECISIONS: { ask_barta: "a", urgent: "b", unclear: "c" }, DECISION_INSTRUCTION: "pick", clarifyCall: { name: "clarify", args: {} },
    decisionCall: (choice: string, said: string) => ({ name: choice, args: { text: said } }) },
}, env, { retryAfter: 0, provider });
const askIntent = (transcript = "pete betha") => new Request("http://localhost/api/ai/voice-intent", { method: "POST",
  headers: { origin: "http://localhost", "content-type": "application/json" }, body: JSON.stringify({ transcript }) });
const decision = (choice: string, probabilities: Record<string, number>) => Response.json({ answers: { intent: { type: "choice", choice, confidence: probabilities[choice], probabilities } } });

test("voice-intent asks the decision model with her words and the fixed choices", async () => {
  let sent: { url: string; auth: string | null; body: { model: string; state: string; questions: { intent: { type: string; criteria: object } } } } | undefined;
  const h = intentRoute((url, init) => { sent = { url, auth: new Headers(init.headers).get("authorization"), body: JSON.parse(String(init.body)) }; return decision("ask_barta", { ask_barta: 0.9, urgent: 0.02 }); });
  const response = await h.post(askIntent());
  expect(await response.json()).toEqual({ call: { name: "ask_barta", args: { text: "pete betha" } }, source: "model" });
  expect(sent?.url).toBe("https://openrouter.ai/api/v1/decisions"); expect(sent?.auth).toBe("Bearer synthetic-openrouter");
  expect(sent?.body).toMatchObject({ model: "google/gemini-decision-2", state: "pete betha", questions: { intent: { type: "choice", criteria: { ask_barta: "a", urgent: "b", unclear: "c" } } } });
  expect(h.fetchCalls()).toBe(1);
});

test("even a small chance of danger opens help; a weak guess asks her instead", async () => {
  const danger = await (await intentRoute(() => decision("ask_barta", { ask_barta: 0.67, urgent: 0.15 })).post(askIntent())).json();
  expect(danger).toMatchObject({ call: { name: "show_help" }, reason: "urgent" });
  const weak = await (await intentRoute(() => decision("ask_barta", { ask_barta: 0.3, urgent: 0.01 })).post(askIntent())).json();
  expect(weak.call.name).toBe("clarify");
});

test("one failed decision is tried again; two failures or no key answer clarify", async () => {
  let calls = 0;
  const flaky = await (await intentRoute(() => ++calls === 1 ? new Response("{}", { status: 503 }) : decision("ask_barta", { ask_barta: 0.9 })).post(askIntent())).json();
  expect(flaky).toMatchObject({ call: { name: "ask_barta" }, source: "model" }); expect(calls).toBe(2);
  expect(await (await intentRoute(() => new Response("{}", { status: 402 })).post(askIntent())).json()).toMatchObject({ call: { name: "clarify" }, source: "fallback", reason: "model-402" });
  const off = intentRoute(() => new Response("{}"), {});
  expect(await (await off.post(askIntent())).json()).toMatchObject({ source: "fallback", reason: "model-off" }); expect(off.fetchCalls()).toBe(0);
});
