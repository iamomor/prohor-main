// OpenAI Whisper writes her finished turn more accurately than the live recogniser. The browser still listens live
// (standby, captions, pauses, interruptions); only the final text comes from Whisper, through PROHOR's own
// /api/ai/transcribe route, which holds the key. Off until the server has OPENAI_API_KEY.

export type WhisperVia = "openai" | "openrouter";
let known: Promise<WhisperVia | null> | null = null;

/**
 * Which service writes her turns (OpenAI directly or through OpenRouter), or null when Whisper is off. Asked once
 * per page; any failure, or a service PROHOR cannot name in its consent, means off (the browser's text is used).
 */
export function whisperOn(fetchImpl: typeof fetch = fetch, fresh = false): Promise<WhisperVia | null> {
  if (known && !fresh) return known;
  known = fetchImpl("/api/ai/transcribe", { cache: "no-store" })
    .then(async (response) => {
      const data = response.ok ? await response.json().catch(() => null) : null;
      return data?.whisper === true && (data.via === "openai" || data.via === "openrouter") ? data.via as WhisperVia : null;
    })
    .catch(() => null);
  return known;
}

/** Longer than this and the browser's own words run: she should not wait on a slow service. */
const WHISPER_WAIT_MS = 6_000;

/** Her recorded turn written by Whisper, or null (busy, offline, nothing heard): the browser's words are used. */
export async function transcribeTurn(clip: Blob, language: "bn" | "en", fetchImpl: typeof fetch = fetch): Promise<string | null> {
  try {
    const response = await fetchImpl(`/api/ai/transcribe?lang=${language}`, {
      method: "POST", headers: { "Content-Type": "audio/wav" }, body: clip, cache: "no-store",
      signal: AbortSignal.timeout(WHISPER_WAIT_MS),
    });
    if (!response.ok) return null;
    const data = (await response.json().catch(() => null)) as { text?: unknown } | null;
    const text = typeof data?.text === "string" ? data.text.trim() : "";
    return text || null;
  } catch {
    return null;
  }
}

/**
 * The words PROHOR acts on. Whisper's when it wrote some, after the words she said while interrupting (those came
 * before this recording began). Words PROHOR understood are never swapped for words it does not: Whisper often
 * mishears the parts' names ("বার তা" for "বার্তা"). If the live recogniser heard nothing there is no turn: Whisper can invent words
 * from silence ("Thank you for watching"), so its text is never used alone.
 */
export function turnText({ whisper, browser, carry }: { whisper: string | null; browser: string; carry: string }, understood: (text: string) => boolean = () => false): string {
  if (!browser.trim()) return "";
  if (!whisper) return browser.trim();
  const written = [carry.trim(), whisper.trim()].filter(Boolean).join(" ");
  return understood(browser) && !understood(written) ? browser.trim() : written;
}
