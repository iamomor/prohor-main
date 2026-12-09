// Hosted voice for a read-back when the device has no voice for her language (often Bangla on desktops).
// The route allows it same-site, inside the per-client audio limit; no account is needed.

// Clips already fetched in this tab (fixed prompts such as "জি, বলুন" or the greeting play at once the second
// time). In memory only, gone when the tab closes; a failure is never kept, so the next try asks again.
const clips = new Map<string, Promise<Blob | null>>();
const MAX_CLIPS = 24;

/** Audio for live text, or null: the words then stay on screen, which always works. */
export function fetchReadBack(text: string, language: "en" | "bn", fetchImpl: typeof fetch = fetch): Promise<Blob | null> {
  if (!text.trim()) return Promise.resolve(null);
  const key = `${language}\n${text.slice(0, 300)}`;
  const known = clips.get(key);
  if (known) return known;
  const clip = requestClip(text, language, fetchImpl).then((blob) => { if (!blob) clips.delete(key); return blob; });
  clips.set(key, clip);
  if (clips.size > MAX_CLIPS) clips.delete(clips.keys().next().value!);
  return clip;
}

async function requestClip(text: string, language: "en" | "bn", fetchImpl: typeof fetch): Promise<Blob | null> {
  try {
    const response = await fetchImpl("/api/ai/barta-audio", {
      method: "POST", cache: "no-store", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: text.slice(0, 300), language, readBack: true }),
    });
    if (!response.ok || !(response.headers.get("content-type") ?? "").startsWith("audio/")) return null;
    return await response.blob();
  } catch {
    return null;
  }
}

/** Text split into read-back pieces of at most `max` characters, ending at sentences, else at a space. */
export function speechChunks(text: string, max = 300): string[] {
  const sentences = text.replace(/\s+/gu, " ").trim().match(/[^।.!?]+[।.!?]*\s*/gu) ?? [];
  const pieces: string[] = [];
  let current = "";
  const push = () => { if (current.trim()) pieces.push(current.trim()); current = ""; };
  for (const sentence of sentences) {
    if ((current + sentence).trim().length <= max) { current += sentence; continue; }
    push();
    let rest = sentence.trim();
    while (rest.length > max) {
      const cut = rest.lastIndexOf(" ", max);
      const at = cut > 0 ? cut : max;
      pieces.push(rest.slice(0, at).trim());
      rest = rest.slice(at).trim();
    }
    current = rest ? `${rest} ` : "";
  }
  push();
  return pieces;
}
