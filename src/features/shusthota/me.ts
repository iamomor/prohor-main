/**
 * One in-flight GET /api/me shared by every Shusthota surface that needs
 * identity on mount (greeting, AI consent store, device preferences).
 * Each used to fire its own request, so one page open paid the identity
 * round-trip three times before sections could settle. Only requests
 * still in flight are shared — nothing is cached after settle, so an
 * account switch is never masked by a stale identity.
 */
export type MeResult = {
  status: number;
  id: string | null;
  displayName: string;
};

let inflight: Promise<MeResult> | null = null;

export function loadMe(): Promise<MeResult> {
  if (typeof window === "undefined") {
    return Promise.resolve({ status: 0, id: null, displayName: "" });
  }
  if (!inflight) {
    inflight = (async (): Promise<MeResult> => {
      try {
        const response = await fetch("/api/me", { credentials: "same-origin", cache: "no-store" });
        if (!response.ok) return { status: response.status, id: null, displayName: "" };
        const body = (await response.json().catch(() => null)) as
          { data?: { id?: unknown; userId?: unknown; user_id?: unknown; displayName?: unknown; display_name?: unknown } } | null;
        const id = body?.data?.id ?? body?.data?.userId ?? body?.data?.user_id;
        const name = body?.data?.displayName ?? body?.data?.display_name;
        return {
          status: response.status,
          id: typeof id === "string" && id ? id : null,
          displayName: typeof name === "string" ? name : "",
        };
      } catch {
        return { status: 0, id: null, displayName: "" };
      } finally {
        inflight = null;
      }
    })();
  }
  return inflight;
}
