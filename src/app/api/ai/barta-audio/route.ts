import { getSpeechConfig, verifyAudioTicket } from "@/features/barta/audio-ticket";
import { getBartaSpokenGuide } from "@/features/barta/barta-spoken-text";
import { synthesizeLocalSpeech } from "@/features/barta/local-speech";
import { jsonNoStore } from "@/lib/api-response";
import { boundedJson } from "@/lib/auth/validation";
import { bartaAudioRequestSchema } from "@/lib/contracts/barta";
import { fishAudioMode, getBartaFishSpeech, getBartaFishVoice } from "@/features/barta/fish-speech";
import { bundledSpeechId, readBundledSpeech } from "@/features/barta/bundled-speech";
import { boundedResponseBytes } from "@/lib/bounded-response";
import { getRetryAfter, rateBuckets } from "@/features/barta/chat-rate-limit";
import { isSameOriginRequest } from "@/lib/same-origin";
import { shusthotaVoiceGate } from "@/features/shusthota/ai-route-auth";
import { geminiApiKey } from "@/features/shusthota/gemini-json";

export const runtime = "nodejs";

const voices = {
  bn: { locale: "bn-BD", name: "bn-BD-NabanitaNeural" },
  en: { locale: "en-GB", name: "en-GB-SoniaNeural" },
};

const maxAudioBytes = 4_000_000;

function escapeXml(text: string) {
  return text.replace(/&/gu, "&amp;").replace(/</gu, "&lt;").replace(/>/gu, "&gt;");
}

// Measured Dec 2026: these speak Bangla in ~3-4 s. Each model has its own free quota, so a used-up (429) or busy
// model falls through to the next. gemini-3.1-flash-tts-preview refused some Bangla text, so it is not first.
const geminiVoiceModels = ["gemini-3.8-flash-lite-tts", "gemini-3.8-flash-tts", "gemini-2.5-flash-preview-tts", "gemini-3.1-flash-tts-preview"];

/** 16-bit mono PCM (what some Gemini voices return) wrapped in a WAV header so every browser can play it. */
function pcmToWav(pcm: Uint8Array, rate: number) {
  const wav = new Uint8Array(44 + pcm.byteLength);
  const view = new DataView(wav.buffer);
  const text = (at: number, value: string) => { for (let i = 0; i < value.length; i += 1) wav[at + i] = value.charCodeAt(i); };
  text(0, "RIFF"); view.setUint32(4, 36 + pcm.byteLength, true); text(8, "WAVE");
  text(12, "fmt "); view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true);
  view.setUint32(24, rate, true); view.setUint32(28, rate * 2, true); view.setUint16(32, 2, true); view.setUint16(34, 16, true);
  text(36, "data"); view.setUint32(40, pcm.byteLength, true);
  wav.set(pcm, 44);
  return wav;
}

async function geminiSpeech(key: string, text: string) {
  const failed = () => jsonNoStore({ message: "The speech service could not load the audio." }, 502);
  for (const model of geminiVoiceModels) {
    try {
      const result = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
        method: "POST",
        headers: { "x-goog-api-key": key, "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [{ parts: [{ text }] }],
          generationConfig: { responseModalities: ["AUDIO"], speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: "Kore" } } } },
        }),
        redirect: "error",
        cache: "no-store",
        signal: AbortSignal.timeout(12_000),
      });
      if (result.status === 429 || result.status >= 500) continue; // quota used up or busy: try the next voice
      if (!result.ok) return failed();
      const data = JSON.parse(Buffer.from(await boundedResponseBytes(result, maxAudioBytes * 2)).toString("utf8")) as {
        candidates?: { content?: { parts?: { inlineData?: { mimeType?: string; data?: string } }[] } }[];
      };
      const audio = data.candidates?.[0]?.content?.parts?.find((part) => part.inlineData)?.inlineData;
      const type = (audio?.mimeType ?? "").toLowerCase();
      if (!audio?.data) return failed();
      let bytes = new Uint8Array(Buffer.from(audio.data, "base64"));
      if (/^audio\/l16(?![0-9])/u.test(type)) bytes = pcmToWav(bytes, Number(/rate=(\d+)/u.exec(type)?.[1] ?? 24000));
      else if (!/^audio\/(?:wav|mpeg)$/u.test(type)) return failed();
      if (bytes.byteLength > maxAudioBytes) return failed();
      return new Response(bytes, { headers: { "Content-Type": type.startsWith("audio/mpeg") ? "audio/mpeg" : "audio/wav", "Cache-Control": "no-store", "X-Barta-Audio-Source": "gemini" } });
    } catch {
      continue; // timeout or network: the next voice may answer
    }
  }
  return failed();
}

export async function POST(request: Request) {
  const config = getSpeechConfig();
  let body: unknown;
  try {
    body = await boundedJson(request, 16_000);
  } catch {
    return jsonNoStore({ message: "Invalid audio request." }, 400);
  }
  const parsed = bartaAudioRequestSchema.safeParse(body);
  if (!parsed.success) return jsonNoStore({ message: "Invalid audio request." }, 400);

  const { language } = parsed.data;
  const text = "help" in parsed.data ? getBartaSpokenGuide(language) : parsed.data.text;
  if ("ticket" in parsed.data && !config) return jsonNoStore({ message: "Generated audio is not configured." }, 503);
  if ("ticket" in parsed.data && config && !verifyAudioTicket(config.key, parsed.data.ticket, text, language)) {
    return jsonNoStore({ message: "This audio request is not authorized." }, 403);
  }

  const readBack = "readBack" in parsed.data;
  if (readBack) {
    // Open to visitors too (voice-only use needs no account): same-site, 300 characters, per-client audio limit below.
    if (!isSameOriginRequest(request)) return jsonNoStore({ message: "Cross-site requests are refused." }, 403);
    // Shusthota-purpose read-backs additionally require her persisted voice
    // consent; Barta read-backs (no purpose header) are unchanged.
    const voiceGate = await shusthotaVoiceGate(request);
    if (voiceGate) return jsonNoStore({ message: voiceGate.reason === "consent_off" ? "Voice is turned off in your Shusthota AI settings, so nothing was sent." : "Voice is unavailable. Try again.", reason: voiceGate.reason }, voiceGate.status);
  }

  const retryAfter = await getRetryAfter(request, rateBuckets.audio);
  if (retryAfter) {
    const response = jsonNoStore({ message: "Try audio again in a minute." }, 429);
    response.headers.set("Retry-After", String(retryAfter)); return response;
  }

  const id = bundledSpeechId(text, language);
  const mp3 = (bytes: Uint8Array<ArrayBuffer>, source: string) => new Response(bytes, { headers: {
    "Content-Type": "audio/mpeg", "Cache-Control": "no-store", "X-Barta-Audio-Id": id, "X-Barta-Audio-Source": source,
  } });
  // A read-back is live text: only a hosted voice can say it (Azure, else Gemini). Without either the words stay on screen.
  if (readBack && config?.provider !== "azure") {
    const key = geminiApiKey();
    if (!key) return jsonNoStore({ message: "No hosted voice is configured for read-backs." }, 503);
    return geminiSpeech(key, text);
  }
  if (!config) {
    const bytes = await readBundledSpeech(text, language);
    return bytes ? mp3(bytes, "bundled") : jsonNoStore({ message: "No recording is available for this guide." }, 503);
  }
  const mode = readBack ? undefined : fishAudioMode();
  const voice = mode ? getBartaFishVoice(language) : undefined;
  if (voice) {
    const bytes = await readBundledSpeech(text, language, voice);
    if (bytes) return mp3(bytes, "fish-bundled");
  }
  if (mode === "prefer") {
    const bytes = await getBartaFishSpeech(text, language);
    if (bytes) return mp3(bytes, "fish");
  }
  const bundled = readBack ? undefined : await readBundledSpeech(text, language);
  if (bundled) return mp3(bundled, "bundled");
  if (mode === "fallback") {
    const bytes = await getBartaFishSpeech(text, language);
    if (bytes) return mp3(bytes, "fish");
  }
  if (config.provider === "bundled") return jsonNoStore({ message: "No hosted recording is available for this reply." }, 404);

  if (config.provider === "local") {
    try {
      const wav = await synthesizeLocalSpeech(config.executable, text, language, request.signal);
      if (wav.byteLength > maxAudioBytes) throw new Error("audio_too_large");
      return new Response(wav, { headers: { "Content-Type": "audio/wav", "Cache-Control": "no-store" } });
    } catch {
      return jsonNoStore({ message: "The local speech engine could not create audio." }, 502);
    }
  }

  const azureVoice = voices[language];
  const ssml = `<speak version="1.0" xmlns="http://www.w3.org/2001/10/synthesis" xml:lang="${azureVoice.locale}"><voice name="${azureVoice.name}"><prosody rate="-10%">${escapeXml(text)}</prosody></voice></speak>`;
  try {
    const result = await fetch(`https://${config.region}.tts.speech.microsoft.com/cognitiveservices/v1`, {
      method: "POST",
      headers: {
        "Ocp-Apim-Subscription-Key": config.key,
        "Content-Type": "application/ssml+xml",
        "X-Microsoft-OutputFormat": "audio-24khz-96kbitrate-mono-mp3",
        "User-Agent": "PROHOR-Barta",
      },
      body: ssml,
      redirect: "error",
      cache: "no-store",
      signal: AbortSignal.timeout(12_000),
    });
    if (!result.ok) return jsonNoStore({ message: "The speech service could not load the audio." }, 502);
    const bytes = await boundedResponseBytes(result, maxAudioBytes);
    return new Response(bytes, { headers: { "Content-Type": "audio/mpeg", "Cache-Control": "no-store" } });
  } catch {
    return jsonNoStore({ message: "The speech service could not load the audio." }, 502);
  }
}
