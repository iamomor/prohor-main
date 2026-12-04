// First 24 Hours watch (Shonket final edition V1, V3). Deterministic, no model, stays on this device.
// Check-ins only remind the family to look at the reviewed signs; they never ask "is she okay?".

export const bloodGroups = ["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"] as const;
export type Helper = { name: string; phone?: string; group?: (typeof bloodGroups)[number] };
export type Watch = { birthAt: string | null; facilityName?: string; transport?: Helper; donors: Helper[]; checkins: boolean };

export const WATCH_KEY = "prohor-first-24h-v1";
const CHANGE = "prohor-first-24h-change";
export const EMPTY_WATCH: Watch = { birthAt: null, donors: [], checkins: false };

export function watchState(w: Watch, now: Date) {
  const h = w.birthAt ? (now.getTime() - Date.parse(w.birthAt)) / 3_600_000 : Number.NaN;
  if (h < 0 || Number.isNaN(h)) return { state: "not_started" } as const;
  if (h <= 24) return { state: "first_day", hoursLeft: Math.max(1, Math.ceil(24 - h)), nextCheckin: w.checkins ? new Date(Date.parse(w.birthAt!) + Math.ceil(h / 4 || 1) * 4 * 3_600_000) : null } as const;
  if (h <= 48) return { state: "second_day" } as const; // signs stay visible, check-ins stop
  return { state: "ended" } as const;
}

const text = (v: unknown, max: number) => typeof v === "string" && v.trim() ? v.trim().slice(0, max) : undefined;
// A phone is kept only as digits with an optional leading +, 6 to 15 digits; anything else is dropped.
export const cleanPhone = (v: unknown) => { const p = typeof v === "string" ? v.replace(/[\s()-]/gu, "") : ""; return /^\+?\d{6,15}$/u.test(p) ? p : undefined; };
const helper = (v: unknown): Helper | undefined => {
  if (!v || typeof v !== "object") return undefined;
  const r = v as Record<string, unknown>;
  const name = text(r.name, 60);
  if (!name) return undefined;
  const group = bloodGroups.find((g) => g === r.group);
  const phone = cleanPhone(r.phone);
  return { name, ...(phone && { phone }), ...(group && { group }) };
};

export function sanitizeWatch(raw: unknown): Watch {
  if (!raw || typeof raw !== "object") return EMPTY_WATCH;
  const r = raw as Record<string, unknown>;
  const birth = typeof r.birthAt === "string" && !Number.isNaN(Date.parse(r.birthAt)) ? new Date(r.birthAt).toISOString() : null;
  const facilityName = text(r.facilityName, 120);
  const transport = helper(r.transport);
  return {
    birthAt: birth,
    ...(facilityName && { facilityName }),
    ...(transport && { transport }),
    donors: (Array.isArray(r.donors) ? r.donors : []).map(helper).filter((d): d is Helper => Boolean(d)).slice(0, 3),
    checkins: r.checkins === true,
  };
}

let cache: { raw: string | null; value: Watch } | undefined;
export function readWatch(): Watch {
  let raw: string | null = null;
  try { raw = localStorage.getItem(WATCH_KEY); } catch { /* private mode: nothing saved */ }
  if (cache?.raw === raw) return cache.value;
  let value = EMPTY_WATCH;
  try { value = raw ? sanitizeWatch(JSON.parse(raw)) : EMPTY_WATCH; } catch { /* broken data is ignored */ }
  cache = { raw, value };
  return value;
}
export function saveWatch(w: Watch | null) {
  try { if (w) localStorage.setItem(WATCH_KEY, JSON.stringify(sanitizeWatch(w))); else localStorage.removeItem(WATCH_KEY); } catch { return false; }
  window.dispatchEvent(new Event(CHANGE));
  return true;
}
export function subscribeWatch(change: () => void) {
  window.addEventListener(CHANGE, change);
  window.addEventListener("storage", change);
  const timer = window.setInterval(change, 60_000);
  return () => { window.removeEventListener(CHANGE, change); window.removeEventListener("storage", change); window.clearInterval(timer); };
}
