// OpenAI Whisper writes her finished turn more accurately than the live recogniser. The browser still listens live
// (standby, captions, pauses, interruptions); only the final text comes from Whisper, through PROHOR's own
// /api/ai/transcribe route, which holds the key. Off until the server has OPENAI_API_KEY.

let known: Promise<boolean> | null = null;

/** Whether the server has Whisper. Asked once per page; any failure means off (the browser's text is used). */
export function whisperOn(fetchImpl: typeof fetch = fetch, fresh = false): Promise<boolean> {
  if (known && !fresh) return known;
  known = fetchImpl("/api/ai/transcribe", { cache: "no-store" })
    .then(async (response) => response.ok && (await response.json().catch(() => null))?.whisper === true)
    .catch(() => false);
  return known;
}

/** Her recorded turn written by Whisper, or null (busy, offline, nothing heard): the browser's words are used. */
export async function transcribeTurn(clip: Blob, language: "bn" | "en", fetchImpl: typeof fetch = fetch): Promise<string | null> {
  try {
    const response = await fetchImpl(`/api/ai/transcribe?lang=${language}`, {
      method: "POST", headers: { "Content-Type": "audio/wav" }, body: clip, cache: "no-store",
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
 * before this recording began). If the live recogniser heard nothing there is no turn: Whisper can invent words
 * from silence ("Thank you for watching"), so its text is never used alone.
 */
export function turnText({ whisper, browser, carry }: { whisper: string | null; browser: string; carry: string }): string {
  if (!browser.trim()) return "";
  if (!whisper) return browser.trim();
  return [carry.trim(), whisper.trim()].filter(Boolean).join(" ");
}
