/**
 * Shared cache for Google Health GETs (M19): identical in-flight requests collapse into
 * one, and a successful response is reused for ~30s, so the overview tracker, the editor
 * dialog and the wellbeing panel do not each refetch the same connection/wellbeing data.
 * Mutations must call invalidateGoogleHealthCache() (sync/disconnect/delete do).
 */
export type GoogleHealthGetResult = { ok: boolean; status: number; body: unknown };

const TTL_MS = 30_000;
const cache = new Map<string, { at: number; result: GoogleHealthGetResult }>();
const inFlight = new Map<string, Promise<GoogleHealthGetResult>>();

export function invalidateGoogleHealthCache() {
    cache.clear();
}

if (typeof window !== "undefined") {
    window.addEventListener("prohor:phone-sync-change", invalidateGoogleHealthCache);
}

export function googleHealthGet(path: string): Promise<GoogleHealthGetResult> {
    const hit = cache.get(path);
    if (hit && Date.now() - hit.at < TTL_MS) return Promise.resolve(hit.result);
    const pending = inFlight.get(path);
    if (pending) return pending;
    const request = fetch(`/api/google-health/${path}`, { cache: "no-store" })
        .then(async (response) => {
            const body: unknown = await response.json().catch(() => null);
            const result = { ok: response.ok, status: response.status, body };
            if (response.ok) cache.set(path, { at: Date.now(), result });
            return result;
        })
        .finally(() => { inFlight.delete(path); });
    inFlight.set(path, request);
    return request;
}
