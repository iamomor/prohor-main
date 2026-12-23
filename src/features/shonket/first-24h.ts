// First 24 Hours watch (Shonket final edition V1, V3). Deterministic, no model, stays on this device.
// Check-ins only remind the family to look at the reviewed signs; they never ask "is she okay?".

export const bloodGroups = ["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"] as const;
export type Helper = { name: string; phone?: string; group?: (typeof bloodGroups)[number] };
export type Watch = { birthAt: string | null; facilityName?: string; facilityId?: string; transport?: Helper; donors: Helper[]; checkins: boolean };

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
/** Bangla digits ০-৯ become ASCII 0-9 (same logic as Adapt's normalizePhone, copied locally). */
export const toAsciiDigits = (value: string) => value.replace(/[০-৯]/g, (digit) => String(digit.charCodeAt(0) - 0x09e6));
// A phone is kept only as digits with an optional leading +, 6 to 15 digits (so +880… fits);
// Bangla digits and common separators are accepted and normalized; anything else is dropped.
export const cleanPhone = (v: unknown) => { const p = typeof v === "string" ? toAsciiDigits(v).replace(/[\s\-().]/gu, "") : ""; return /^\+?\d{6,15}$/u.test(p) ? p : undefined; };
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
  const facilityId = text(r.facilityId, 80);
  const transport = helper(r.transport);
  return {
    birthAt: birth,
    ...(facilityName && { facilityName }),
    ...(facilityId && { facilityId }),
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

// ---- Emergency plan (Get ready) pure logic: draft, validation, readiness, print ----
// The plan fields the mother edits on the ready page. Kept separate from Watch so an
// unsaved edit can be persisted as a draft without touching the saved plan.
export type PlanFields = { facility: string; driver: string; driverPhone: string; donor: string; group: string };
export const EMPTY_PLAN_FIELDS: PlanFields = { facility: "", driver: "", driverPhone: "", donor: "", group: "" };
export const PLAN_DRAFT_KEY = "prohor-shonket-plan-draft-v1";
export const WATCH_DRAFT_KEY = "prohor-shonket-watch-draft-v1";

export function planFieldsFromWatch(w: Watch): PlanFields {
  return {
    facility: w.facilityName ?? "",
    driver: w.transport?.name ?? "",
    driverPhone: w.transport?.phone ?? "",
    donor: w.donors[0]?.name ?? "",
    group: w.donors[0]?.group ?? "",
  };
}
export const planFieldsEqual = (a: PlanFields, b: PlanFields) =>
  a.facility === b.facility && a.driver === b.driver && a.driverPhone === b.driverPhone && a.donor === b.donor && a.group === b.group;

export type PlanError = "empty" | "phone" | "phone-without-driver" | "group-without-donor";
/** Why this form must not be saved as-is, or null when it can. An all-empty form is an
 *  error, never a silent "saved"; a phone/group without its person's name would be
 *  silently dropped by sanitizeWatch, so it is named instead. */
export function validatePlanFields(f: PlanFields): PlanError | null {
  if (f.driverPhone.trim() && !cleanPhone(f.driverPhone)) return "phone";
  if (f.driverPhone.trim() && !f.driver.trim()) return "phone-without-driver";
  if (f.group.trim() && !f.donor.trim()) return "group-without-donor";
  if (!f.facility.trim() && !f.driver.trim() && !f.donor.trim()) return "empty";
  return null;
}

/** The Watch a save would store: birth/check-ins and extra donors are preserved, and the
 *  first donor keeps a phone saved elsewhere (the ready form has no donor-phone field). */
export function buildWatchPlan(saved: Watch, f: PlanFields): Watch {
  const phone = cleanPhone(f.driverPhone);
  const transport: Helper | undefined = f.driver.trim() ? { name: f.driver.trim(), ...(phone ? { phone } : {}) } : undefined;
  const group = bloodGroups.find((g) => g === f.group);
  const first: Helper | undefined = f.donor.trim()
    ? { name: f.donor.trim(), ...(saved.donors[0]?.phone ? { phone: saved.donors[0].phone } : {}), ...(group ? { group } : {}) }
    : undefined;
  return {
    ...saved,
    facilityName: f.facility.trim() || undefined,
    transport,
    donors: [...(first ? [first] : []), ...saved.donors.slice(1)],
  };
}

/** Explicit clear: every plan field goes (including extra donors); birth/check-ins stay. */
export const clearWatchPlan = (saved: Watch): Watch => ({ ...saved, facilityName: undefined, transport: undefined, donors: [] });

export const hasSavedPlan = (w: Watch) => Boolean(w.facilityName || w.transport?.name?.trim() || w.donors.some((d) => d?.name?.trim()));
/** True when saving `next` would wipe a plan that is currently saved. Such a save needs
 *  an explicit clear confirmation first; it must never happen from an empty form. */
export const planWouldErase = (saved: Watch, next: Watch) => hasSavedPlan(saved) && !hasSavedPlan(next);

/** The three counted readiness steps, in display order: emergency contact,
 *  where to go + who drives, a blood donor. Hub ring, ready-page steps and the
 *  sheet all read this one definition, so x/3 can never disagree. */
export function readinessSteps(contactReady: boolean, w: Watch): [boolean, boolean, boolean] {
  return [contactReady, Boolean(w.facilityName && w.transport?.name?.trim()), w.donors.some((d) => d?.name?.trim())];
}
export const readinessCount = (contactReady: boolean, w: Watch) => readinessSteps(contactReady, w).filter(Boolean).length;

/** Hub request list state: an error is never "0 requests", and loading is never empty. */
export type RequestsState = "error" | "loading" | "partial" | "ready";
export function requestsState(items: unknown[] | null, error: boolean, partial: boolean): RequestsState {
  if (error && items === null) return "error";
  if (items === null) return "loading";
  if (error || partial) return "partial";
  return "ready";
}

const fieldText = (v: unknown, max: number) => (typeof v === "string" ? v.slice(0, max) : "");
/** Parse a persisted ready-page draft. Anything malformed is ignored (null), never thrown. */
export function parsePlanDraft(raw: string | null): PlanFields | null {
  if (!raw) return null;
  try {
    const r = JSON.parse(raw) as Record<string, unknown>;
    if (!r || typeof r !== "object") return null;
    return {
      facility: fieldText(r.facility, 120), driver: fieldText(r.driver, 60),
      driverPhone: fieldText(r.driverPhone, 20), donor: fieldText(r.donor, 60), group: fieldText(r.group, 4),
    };
  } catch { return null; }
}
export const serializePlanDraft = (f: PlanFields) => JSON.stringify(f);

/** Parse a persisted first-day edit draft, keeping typed phone text (even if not yet
 *  valid) and empty donor slots, so returning to the page restores exactly what she typed. */
export function parseWatchDraft(raw: string | null): Watch | null {
  if (!raw) return null;
  try {
    const r = JSON.parse(raw) as Record<string, unknown>;
    if (!r || typeof r !== "object") return null;
    const draftHelper = (v: unknown): Helper | undefined => {
      if (!v || typeof v !== "object") return undefined;
      const h = v as Record<string, unknown>;
      const group = bloodGroups.find((g) => g === h.group);
      const phone = fieldText(h.phone, 20);
      return { name: fieldText(h.name, 60), ...(phone ? { phone } : {}), ...(group ? { group } : {}) };
    };
    const donors = (Array.isArray(r.donors) ? r.donors : []).slice(0, 3).map(draftHelper) as Helper[];
    return {
      birthAt: typeof r.birthAt === "string" && !Number.isNaN(Date.parse(r.birthAt)) ? r.birthAt : null,
      facilityName: fieldText(r.facilityName, 120) || undefined,
      transport: draftHelper(r.transport),
      donors,
      checkins: r.checkins === true,
    };
  } catch { return null; }
}

/** Lines for the print-only family summary, from the SAVED plan only (never a draft).
 *  Plain facts she entered plus the two public numbers; no medical content. */
export function planPrintLines(w: Watch, contact?: { name: string; phone: string } | null): { label: "facility" | "driver" | "donor" | "contact" | "none"; value: string }[] {
  const lines: { label: "facility" | "driver" | "donor" | "contact" | "none"; value: string }[] = [];
  if (w.facilityName) lines.push({ label: "facility", value: w.facilityName });
  if (w.transport) lines.push({ label: "driver", value: w.transport.phone ? `${w.transport.name} · ${w.transport.phone}` : w.transport.name });
  for (const d of w.donors) if (d?.name) lines.push({ label: "donor", value: [d.name, d.group, d.phone].filter(Boolean).join(" · ") });
  if (contact?.phone) lines.push({ label: "contact", value: contact.name ? `${contact.name} · ${dialablePlanPhone(contact.phone)}` : dialablePlanPhone(contact.phone) });
  if (!lines.length) lines.push({ label: "none", value: "" });
  return lines;
}
const dialablePlanPhone = (phone: string) => cleanPhone(phone) ?? toAsciiDigits(phone).replace(/[^0-9+]/g, "").replace(/(?!^)\+/g, "");
