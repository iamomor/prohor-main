// Hosted voice for a read-back when the device has no voice for her language (often Bangla on desktops).
// The route allows it only for a signed-in mother, same-site, inside the per-client audio limit.

/** Audio for live text, or null: the words then stay on screen, which always works. */
export async function fetchReadBack(text: string, language: "en" | "bn", fetchImpl: typeof fetch = fetch): Promise<Blob | null> {
  if (!text.trim()) return null;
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
