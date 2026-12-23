// Per-device Shusthota preferences (district, browser reminders, calm-session
// count) must belong to the signed-in user, not to whoever used this browser
// last. The owner id comes from GET /api/me — the same endpoint
// ShusthotaOverview already calls for the greeting (response
// { data: { id, displayName, role } }) — and is kept in memory only: a stored
// marker could be stale after a sign-out/sign-in on a shared device, so it is
// never trusted. Until the owner is verified, callers use their defaults and
// persist nothing, so one user's values are never inherited by another.
export const DEVICE_OWNER_CHANGED = "prohor-shusthota-device-owner-changed";

// Legacy un-namespaced keys. Their owner is unknown, so their values are never
// read or migrated; they are removed once identity is settled (verified user,
// or a confirmed signed-out 401) so they cannot leak to the next user.
const LEGACY_KEYS = [
  "prohor.shusthota.district",
  "prohor.shusthota.browser-reminders",
  "prohor-calm-sessions-v1",
];

let ownerId: string | null = null;
let pending: Promise<string | null> | null = null;
let lastAttemptAt = 0;
let legacyDropped = false;

function dropLegacyKeys() {
  if (legacyDropped) return;
  legacyDropped = true;
  try {
    for (const key of LEGACY_KEYS) window.localStorage.removeItem(key);
  } catch { /* storage unavailable */ }
}

function announce() {
  try { window.dispatchEvent(new Event(DEVICE_OWNER_CHANGED)); } catch { /* no window */ }
}

/** Verified signed-in user id, or null while unknown / signed out. */
export function deviceOwnerId(): string | null {
  return ownerId;
}

/** localStorage key namespaced to the verified owner, or null if unverified. */
export function deviceKey(base: string): string | null {
  return ownerId ? `${base}.${ownerId}` : null;
}

export function subscribeDeviceOwner(callback: () => void) {
  window.addEventListener(DEVICE_OWNER_CHANGED, callback);
  return () => window.removeEventListener(DEVICE_OWNER_CHANGED, callback);
}

/**
 * Resolve the signed-in user once (concurrent callers share the request).
 * A failed/signed-out result is retried at most every 30s, so a sign-in
 * without a page reload is still picked up; a verified id is kept until a
 * later check reports a different user or a confirmed sign-out.
 */
export function ensureDeviceOwner(): Promise<string | null> {
  if (typeof window === "undefined") return Promise.resolve(null);
  if (pending) return pending;
  // Throttled revalidation also catches an account switch without a reload.
  if (Date.now() - lastAttemptAt < 30_000) return Promise.resolve(ownerId);
  lastAttemptAt = Date.now();
  pending = (async () => {
    try {
      const response = await fetch("/api/me", { credentials: "same-origin", cache: "no-store" });
      if (response.status === 401) {
        // Confirmed signed out: legacy values belong to nobody we can name.
        dropLegacyKeys();
        if (ownerId !== null) { ownerId = null; announce(); }
        return null;
      }
      if (!response.ok) return ownerId; // transient: keep current owner/defaults, retry later
      const body = (await response.json().catch(() => null)) as
        { data?: { id?: unknown; userId?: unknown; user_id?: unknown } } | null;
      const id = body?.data?.id ?? body?.data?.userId ?? body?.data?.user_id;
      if (typeof id !== "string" || !id) return ownerId;
      dropLegacyKeys();
      if (ownerId !== id) { ownerId = id; announce(); }
      return ownerId;
    } catch {
      return ownerId; // offline etc.: keep current owner/defaults, nothing new persisted
    } finally {
      pending = null;
    }
  })();
  return pending;
}
