import { z } from "zod";
import { directoryPlaceSchema } from "@/lib/contracts/poth-discovery";
import { distanceInKm, fillUnknownAccess, type CarePlace, type GeoPoint } from "./nearbyCore";
import type { DirectoryPlace } from "./directoryCore";
import { truncateGraphemes } from "./poth-text";

const resultSchema = directoryPlaceSchema.extend({
  distanceKm: z.number().nonnegative().nullable(),
  emergencyTagged: z.boolean(),
});
export type ResultPlace = z.infer<typeof resultSchema>;
export const recentPlaceKey = "prohor-poth-recent-place-v1";
export const roleNames = {
  visit: ["Next visit", "পরের সাক্ষাৎ"],
  birth: ["Birth place", "প্রসবের স্থান"],
  backup: ["Backup", "বিকল্প"],
} as const;
export type PlanRole = keyof typeof roleNames;
export const roles = Object.keys(roleNames) as PlanRole[];
export const planKey = "prohor-poth-plan-v1";
export const maxSavedPlaces = 6;
/** One question limit everywhere: plan, Barta/Bujhi session list, call script. */
export const maxPlanQuestions = 20;
export const maxPlanQuestionLength = 1500;
export const maxNightNotes = 20;
export const maxNightNoteLength = 300;

/**
 * Questions written by the demo seed (src/app/api/demo/seed). They are sample
 * text, not the mother's own questions, so the UI marks them as demo wherever
 * they appear and leaves them out of print/copy summaries.
 */
export const seededDemoQuestions = [
  "সাক্ষাতে কী কী কাগজ নিয়ে আসব?",
  "লিখিত ব্যাখ্যা ও বাড়তি সময় পাওয়া যাবে কি?",
] as const;
export const isSeededDemoQuestion = (text: string) =>
  (seededDemoQuestions as readonly string[]).includes(text.trim());

/** Seeded/demo free text must never look like the mother's own arrangements. */
export const isDemoPlanText = (value: string) =>
  /^\s*(ডেমো|demo)\b/i.test(value) || /^\s*(ডেমো|demo)\s*[:：]/i.test(value);

/**
 * BirthReady call-ahead notes folded into the account draft (Batch 5):
 * placeId -> need -> { answer, on }. Only the four questions PothBirthReady
 * asks; bounded to the saved-places cap so the whole field stays ~5 KB
 * inside the module-draft payload. Optional: plans stored before this field
 * existed parse unchanged, and device localStorage remains a backup copy.
 */
export const callNoteNeeds = ["night", "caesarean", "blood", "newborn"] as const;
export type CallNoteNeed = (typeof callNoteNeeds)[number];
export type PlanCallNote = { answer: string; on: string };
export type PlanCallNotes = Record<string, Partial<Record<CallNoteNeed, PlanCallNote>>>;
export const maxCallNotePlaces = maxSavedPlaces;
export const maxCallNoteLength = 200;
const callNotesSchema = z.record(
  z.string().min(1).max(120),
  z.partialRecord(z.enum(callNoteNeeds), z.strictObject({
    answer: z.string().min(1).max(maxCallNoteLength),
    on: z.iso.date(),
  })),
).refine(notes => Object.keys(notes).length <= maxCallNotePlaces);

/** Strict shape: what the save API accepts and what we write. */
export const strictPlanSchema = z.strictObject({
  version: z.literal(1),
  places: z.array(resultSchema).max(maxSavedPlaces),
  roles: z.strictObject({ visit: z.string(), birth: z.string(), backup: z.string() }),
  purpose: z.enum(["", "checkup", "scan", "birth", "after"]),
  questions: z.array(z.string().min(1).max(maxPlanQuestionLength)).max(maxPlanQuestions),
  nightNotes: z.array(z.string().min(1).max(maxNightNoteLength)).max(maxNightNotes).default([]),
  transport: z.string().max(300),
  donor: z.string().max(300),
  bag: z.array(z.string()).max(10),
  checklist: z.array(z.boolean()).length(8).default([false,false,false,false,false,false,false,false]),
  /** Call-ahead answers per place (Batch 5); absent in older stored plans. */
  callNotes: callNotesSchema.optional(),
  /** True when this plan was planted by the demo seed, not written by the mother. */
  demoSample: z.boolean().optional(),
  /** True once she has looked at a sample-looking plan and said it is hers. */
  demoSampleConfirmed: z.boolean().optional(),
}).refine(plan => {
  const ids = plan.places.map(place => place.id);
  const assigned = Object.values(plan.roles).filter(Boolean);
  return new Set(ids).size === ids.length && assigned.every(id => ids.includes(id));
});
export type PothPlanData = z.infer<typeof strictPlanSchema>;
export const emptyPlan: PothPlanData = {
  version: 1, places: [], roles: { visit: "", birth: "", backup: "" }, purpose: "",
  questions: [], nightNotes: [], transport: "", donor: "", bag: [], checklist: [false,false,false,false,false,false,false,false],
};

/** A plan is sample-looking when the seed marked it, or older seeded rows
 * still carry demo text / seeded questions without a marker. Until the
 * mother confirms it is hers, its checklist/bag/roles must not be presented
 * or counted as her own completed work. */
export function planHasUnconfirmedDemoSample(plan: PothPlanData): boolean {
  if (plan.demoSampleConfirmed) return false;
  return plan.demoSample === true || isDemoPlanText(plan.transport) || isDemoPlanText(plan.donor) ||
    plan.nightNotes.some(isDemoPlanText) || plan.questions.some(isSeededDemoQuestion);
}
/** She checked the plan and it is hers: keep everything, drop the warning. */
export function confirmPlanAsOwn(plan: PothPlanData): PothPlanData {
  const next = { ...plan, demoSampleConfirmed: true };
  delete next.demoSample;
  return next;
}
/** Remove the sample and start fresh, keeping only clearly her own words:
 * her questions and any non-demo transport/donor/notes. Seeded places,
 * roles, checklist ticks and bag items go, so a fresh account starts at 0. */
export function removeDemoSampleFromPlan(plan: PothPlanData): PothPlanData {
  return {
    ...emptyPlan,
    questions: plan.questions.filter(text => !isSeededDemoQuestion(text)),
    nightNotes: plan.nightNotes.filter(text => !isDemoPlanText(text)),
    transport: isDemoPlanText(plan.transport) ? "" : plan.transport,
    donor: isDemoPlanText(plan.donor) ? "" : plan.donor,
    // Call-ahead answers are the mother's own phone notes; the demo seed
    // never writes them, so they survive sample removal like her questions.
    ...(hasCallNotes(plan.callNotes) ? { callNotes: plan.callNotes } : {}),
    demoSampleConfirmed: true,
  };
}

export function planIsEmpty(plan: PothPlanData): boolean {
  return !plan.places.length && !plan.questions.length && !plan.nightNotes.length &&
    !plan.transport.trim() && !plan.donor.trim() && !plan.bag.length && !plan.purpose &&
    !plan.checklist.some(Boolean) && !Object.values(plan.roles).some(Boolean) &&
    !hasCallNotes(plan.callNotes);
}

export function hasCallNotes(notes: PlanCallNotes | undefined): boolean {
  return Boolean(notes && Object.values(notes).some(entry => entry && Object.keys(entry).length));
}

/** Call-ahead answers for one place, in question order, for summary/print. */
export function planCallNotesForPlace(
  notes: PlanCallNotes | undefined,
  placeId: string,
): { need: CallNoteNeed; answer: string; on: string }[] {
  const mine = notes?.[placeId] ?? {};
  return callNoteNeeds.flatMap(need =>
    mine[need] ? [{ need, answer: mine[need].answer, on: mine[need].on }] : []);
}

/**
 * Merge two call-notes maps without losing either side: `primary` wins per
 * place+need, `fallback` fills gaps (the poth-device-storage adoption rule).
 * Bounded to maxCallNotePlaces places, primary's places first.
 */
export function mergeCallNotes(
  primary: PlanCallNotes | undefined,
  fallback: PlanCallNotes | undefined,
): PlanCallNotes | undefined {
  const out: PlanCallNotes = {};
  for (const source of [primary, fallback]) {
    if (!source) continue;
    for (const [placeId, entry] of Object.entries(source)) {
      if (!entry || !Object.keys(entry).length) continue;
      if (!out[placeId]) {
        if (Object.keys(out).length >= maxCallNotePlaces) continue;
        out[placeId] = {};
      }
      for (const need of callNoteNeeds) {
        if (!out[placeId][need] && entry[need]) out[placeId][need] = entry[need];
      }
    }
  }
  return hasCallNotes(out) ? out : undefined;
}

type ListReport = { items: string[]; dropped: number; shortened: number };
const textListReport = (value: unknown, maxItems: number, maxLength: number): ListReport => {
  if (!Array.isArray(value)) return { items: [], dropped: 0, shortened: 0 };
  const out: string[] = [];
  let dropped = 0;
  let shortened = 0;
  for (const item of value) {
    if (typeof item !== "string" || !item.trim()) { dropped++; continue; }
    const text = truncateGraphemes(item.trim(), maxLength);
    if (text.length < item.trim().length) shortened++;
    if (out.includes(text)) { dropped++; continue; }
    if (out.length >= maxItems) { dropped++; continue; }
    out.push(text);
  }
  return { items: out, dropped, shortened };
};
const shortText = (value: unknown, maxLength: number) =>
  typeof value === "string" ? truncateGraphemes(value, maxLength) : "";

/** Salvage call-ahead notes: known needs only, bounded places/answers,
 * real calendar dates; anything dropped or shortened is reported. */
function sanitizeCallNotes(value: unknown, notices: string[]): PlanCallNotes | undefined {
  if (value == null) return undefined;
  if (typeof value !== "object" || Array.isArray(value)) {
    notices.push("call-note-dropped");
    return undefined;
  }
  const out: PlanCallNotes = {};
  for (const [placeId, entry] of Object.entries(value as Record<string, unknown>)) {
    if (!placeId.trim() || placeId.length > 120
        || !entry || typeof entry !== "object" || Array.isArray(entry)) {
      notices.push("call-note-dropped");
      continue;
    }
    const notes: Partial<Record<CallNoteNeed, PlanCallNote>> = {};
    for (const need of callNoteNeeds) {
      const note = (entry as Record<string, unknown>)[need];
      if (note == null) continue;
      if (typeof note !== "object" || Array.isArray(note)) {
        notices.push("call-note-dropped");
        continue;
      }
      const { answer, on } = note as Record<string, unknown>;
      const date = typeof on === "string" ? on.slice(0, 10) : "";
      if (typeof answer !== "string" || !answer.trim()
          || !/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(date))) {
        notices.push("call-note-dropped");
        continue;
      }
      const bounded = truncateGraphemes(answer, maxCallNoteLength);
      if (bounded.length < answer.length) notices.push("call-note-shortened");
      notes[need] = { answer: bounded, on: date };
    }
    if (!Object.keys(notes).length) continue;
    if (Object.keys(out).length >= maxCallNotePlaces) {
      notices.push("call-note-dropped");
      continue;
    }
    out[placeId] = notes;
  }
  return hasCallNotes(out) ? out : undefined;
}

/** Only plain http(s) links survive; a URL carrying credentials is dropped. */
function safePlanUrl(value: unknown): string | null {
  if (typeof value !== "string") return null;
  try {
    const url = new URL(value);
    if ((url.protocol !== "https:" && url.protocol !== "http:") || url.username || url.password) return null;
    return url.href;
  } catch { return null; }
}
const boundedText = (value: unknown, maxLength: number): string | null =>
  typeof value === "string" && value.trim() ? truncateGraphemes(value.trim(), maxLength) : null;
const coordinate = (value: unknown, min: number, max: number): number | null =>
  typeof value === "number" && Number.isFinite(value) && value >= min && value <= max ? value : null;

/** Salvage one saved place: fill harmless defaults, drop it only if its identity is unusable. */
function salvagePlace(value: unknown): ResultPlace | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const raw = value as Record<string, unknown>;
  const accessibility = raw.accessibility && typeof raw.accessibility === "object" && !Array.isArray(raw.accessibility)
    ? raw.accessibility as Record<string, unknown> : {};
  const access = (key: string) => ["reported_available", "reported_limited", "reported_unavailable"].includes(String(accessibility[key]))
    ? accessibility[key] : "unknown";
  const name = boundedText(raw.name, 300) ?? boundedText(raw.nameBn, 300);
  if (!name || typeof raw.id !== "string" || !raw.id.trim()) return null;
  const reviewedOn = typeof raw.reviewedOn === "string" && !Number.isNaN(Date.parse(raw.reviewedOn))
    ? raw.reviewedOn.slice(0, 10) : null;
  const candidate = {
    id: truncateGraphemes(raw.id.trim(), 120), name,
    nameBn: boundedText(raw.nameBn, 300),
    kind: raw.kind,
    ...(Array.isArray(raw.alsoKinds) ? { alsoKinds: raw.alsoKinds.filter(kind => ["hospital", "clinic", "maternity", "midwife", "doctor", "pharmacy"].includes(String(kind))).slice(0, 3) } : {}),
    ...(typeof raw.kindInferred === "boolean" ? { kindInferred: raw.kindInferred } : {}),
    ...(typeof raw.districtEstimated === "boolean" ? { districtEstimated: raw.districtEstimated } : {}),
    source: raw.source === "registry" ? "registry" : "community",
    sourceUrl: safePlanUrl(raw.sourceUrl) ?? "https://www.openstreetmap.org/",
    reviewedOn,
    division: boundedText(raw.division, 120),
    district: boundedText(raw.district, 120),
    area: boundedText(raw.area, 300),
    phone: boundedText(raw.phone, 60),
    email: boundedText(raw.email, 200),
    website: safePlanUrl(raw.website),
    hours: boundedText(raw.hours, 200),
    lat: coordinate(raw.lat, -90, 90),
    lon: coordinate(raw.lon, -180, 180),
    accessibility: { wheelchair: access("wheelchair"), accessibleToilet: access("accessibleToilet"), hearingLoop: access("hearingLoop") },
    distanceKm: typeof raw.distanceKm === "number" && Number.isFinite(raw.distanceKm) && raw.distanceKm >= 0 && raw.distanceKm <= 2000 ? raw.distanceKm : null,
    emergencyTagged: raw.emergencyTagged === true,
  };
  const result = resultSchema.safeParse(candidate);
  return result.success ? result.data : null;
}

export type PlanRecovery = { plan: PothPlanData; notices: string[] };

/**
 * Recover as much of a stored plan as possible, and say what could not be
 * kept. One bad field, an old version number or an over-long list must never
 * wipe the whole plan — but trimming must not be silent either: every dropped
 * or shortened item is reported so the UI can tell the mother before any
 * autosave makes the loss permanent.
 */
export function sanitizePlanWithReport(value: unknown): PlanRecovery {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return { plan: emptyPlan, notices: value == null ? [] : ["unreadable"] };
  }
  const raw = value as Record<string, unknown>;
  const notices: string[] = [];
  const places: ResultPlace[] = [];
  if (Array.isArray(raw.places)) {
    for (const item of raw.places) {
      const place = salvagePlace(item);
      if (!place) { notices.push("place-dropped"); continue; }
      if (places.some(existing => existing.id === place.id)) continue;
      if (places.length >= maxSavedPlaces) { notices.push("place-dropped"); continue; }
      places.push(place);
    }
  } else if (raw.places != null) notices.push("place-dropped");
  const rawRoles = raw.roles && typeof raw.roles === "object" && !Array.isArray(raw.roles)
    ? raw.roles as Record<string, unknown> : {};
  const roleId = (role: PlanRole) => {
    const id = rawRoles[role];
    if (typeof id === "string" && id && places.some(place => place.id === id)) return id;
    if (typeof id === "string" && id) notices.push("role-cleared");
    return "";
  };
  const rawChecklist = Array.isArray(raw.checklist) ? raw.checklist : null;
  const checklist = rawChecklist
    ? Array.from({ length: 8 }, (_, index) => rawChecklist[index] === true)
    : [...emptyPlan.checklist];
  if (rawChecklist && rawChecklist.length !== 8) notices.push("checklist-adjusted");
  const questions = textListReport(raw.questions, maxPlanQuestions, maxPlanQuestionLength);
  if (questions.dropped) notices.push("question-dropped");
  if (questions.shortened) notices.push("question-shortened");
  const nightNotes = textListReport(raw.nightNotes, maxNightNotes, maxNightNoteLength);
  if (nightNotes.dropped) notices.push("note-dropped");
  if (nightNotes.shortened) notices.push("note-shortened");
  const bag = textListReport(raw.bag, 10, 60);
  if (bag.dropped) notices.push("bag-dropped");
  const transport = shortText(raw.transport, 300);
  const donor = shortText(raw.donor, 300);
  if (typeof raw.transport === "string" && transport.length < raw.transport.length) notices.push("text-shortened");
  if (typeof raw.donor === "string" && donor.length < raw.donor.length) notices.push("text-shortened");
  const purpose = ["checkup", "scan", "birth", "after"].includes(String(raw.purpose))
    ? raw.purpose as PothPlanData["purpose"] : "";
  if (raw.purpose && !purpose) notices.push("purpose-cleared");
  const callNotes = sanitizeCallNotes(raw.callNotes, notices);
  return {
    plan: {
      version: 1, places,
      roles: { visit: roleId("visit"), birth: roleId("birth"), backup: roleId("backup") },
      purpose,
      questions: questions.items,
      nightNotes: nightNotes.items,
      transport, donor,
      bag: bag.items,
      checklist,
      ...(callNotes ? { callNotes } : {}),
      ...(raw.demoSample === true ? { demoSample: true } : {}),
      ...(raw.demoSampleConfirmed === true ? { demoSampleConfirmed: true } : {}),
    },
    notices: [...new Set(notices)],
  };
}

export function sanitizePlan(value: unknown): PothPlanData {
  return sanitizePlanWithReport(value).plan;
}

/**
 * Reading schema: a stored plan that no longer matches the strict shape
 * (older version, seeded/demo rows, one over-long field) is salvaged instead
 * of failing the whole page. Writing stays strict — the save API validates
 * with strictPlanSchema before storing.
 */
export const planSchema = z.unknown().transform(value => sanitizePlan(value));

export function parsePlanWithReport(raw: string | null): PlanRecovery {
  if (!raw) return { plan: emptyPlan, notices: [] };
  if (raw.length > 1_000_000) return { plan: emptyPlan, notices: ["unreadable"] };
  try { return sanitizePlanWithReport(JSON.parse(raw)); }
  catch { return { plan: emptyPlan, notices: ["unreadable"] }; }
}

export function parsePlan(raw: string | null): PothPlanData {
  return parsePlanWithReport(raw).plan;
}

/**
 * Merge a device/guest plan into the account plan without losing either side:
 * the account plan wins conflicts, the device plan fills gaps. Used once when
 * a guest signs in or legacy device data is adopted into an account.
 */
export function mergePlans(accountPlan: PothPlanData, devicePlan: PothPlanData): PothPlanData {
  const places = [...accountPlan.places];
  for (const place of devicePlan.places) {
    if (places.length >= maxSavedPlaces) break;
    if (!places.some(item => item.id === place.id)) places.push(place);
  }
  const role = (key: PlanRole) => {
    const chosen = accountPlan.roles[key] || devicePlan.roles[key];
    return places.some(place => place.id === chosen) ? chosen : "";
  };
  const union = (mine: string[], theirs: string[], max: number) =>
    [...new Set([...mine, ...theirs])].slice(0, max);
  return {
    version: 1,
    places,
    roles: { visit: role("visit"), birth: role("birth"), backup: role("backup") },
    purpose: accountPlan.purpose || devicePlan.purpose,
    questions: union(accountPlan.questions, devicePlan.questions, maxPlanQuestions),
    nightNotes: union(accountPlan.nightNotes, devicePlan.nightNotes, maxNightNotes),
    transport: accountPlan.transport.trim() ? accountPlan.transport : devicePlan.transport,
    donor: accountPlan.donor.trim() ? accountPlan.donor : devicePlan.donor,
    bag: union(accountPlan.bag, devicePlan.bag, 10),
    checklist: accountPlan.checklist.map((checked, index) => checked || devicePlan.checklist[index] === true),
    // Account notes win per place+need; device notes fill gaps, so folding
    // device call-notes into the account draft loses neither side.
    ...(() => {
      const callNotes = mergeCallNotes(accountPlan.callNotes, devicePlan.callNotes);
      return callNotes ? { callNotes } : {};
    })(),
    ...(accountPlan.demoSample && devicePlan.demoSample ? { demoSample: true } : {}),
    ...(accountPlan.demoSampleConfirmed || devicePlan.demoSampleConfirmed ? { demoSampleConfirmed: true } : {}),
  };
}

export function parseRecentPlace(raw: string | null, id: string): ResultPlace | null {
  if (!raw || raw.length > 12_000) return null;
  try {
    const result = resultSchema.safeParse(JSON.parse(raw));
    return result.success && result.data.id === id ? result.data : null;
  } catch { return null; }
}

export function setPlanRole(plan: PothPlanData, role: PlanRole, place: ResultPlace | null): PothPlanData | null {
  const id = place?.id ?? "";
  const places = place && !plan.places.some(item => item.id === id) ? [...plan.places, place] : plan.places;
  if (places.length > maxSavedPlaces) return null;
  // One place may hold several roles at once; never clear another role silently.
  const nextRoles = { ...plan.roles, [role]: id };
  return { ...plan, places, roles: nextRoles };
}

export function removePlanPlace(plan: PothPlanData, id: string): PothPlanData {
  const next = { ...plan, places: plan.places.filter(place => place.id !== id), roles: { ...plan.roles } };
  for (const role of roles) if (next.roles[role] === id) next.roles[role] = "";
  return next;
}

export function mergePlaces(directory: DirectoryPlace[], nearby: CarePlace[], centre: GeoPoint | null): ResultPlace[] {
  const unique = new Map<string, ResultPlace>();
  for (const place of directory) {
    const { lat, lon } = place;
    unique.set(place.id, { ...place, distanceKm: centre && lat !== null && lon !== null ? distanceInKm(centre, { lat, lon }) : null, emergencyTagged: place.emergencyTagged ?? false });
  }
  for (const place of nearby) {
    const snapshot = unique.get(place.id);
    // The nearby record is fresher for contact/location, but it must not erase
    // the Bangla name or the extra kinds either source knows about.
    const nameBn = place.nameBn ?? snapshot?.nameBn ?? null;
    const alsoKinds = place.alsoKinds ?? snapshot?.alsoKinds;
    const kindInferred = place.kindInferred ?? snapshot?.kindInferred;
    unique.set(place.id, {
      id: place.id, name: place.name, kind: place.kind,
      source: "community", sourceUrl: place.osmUrl, reviewedOn: null,
      division: null, district: null, area: place.address, email: null,
      ...snapshot,
      // A reported OSM access tag on either copy is shown as reported; the
      // directory copy no longer erases the nearby copy's tag (or reverse).
      accessibility: fillUnknownAccess(snapshot?.accessibility, place.accessibility),
      nameBn,
      ...(alsoKinds ? { alsoKinds } : {}),
      ...(kindInferred !== undefined ? { kindInferred } : {}),
      phone: place.phone ?? snapshot?.phone ?? null, website: place.website ?? snapshot?.website ?? null,
      hours: place.hours ?? snapshot?.hours ?? null, lat: place.lat, lon: place.lon,
      distanceKm: place.distanceKm, emergencyTagged: place.emergencyTagged,
    });
  }
  return [...unique.values()];
}
