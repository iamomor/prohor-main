import { z } from "zod";
import { directoryPlaceSchema } from "@/lib/contracts/poth-discovery";
import { distanceInKm, type CarePlace, type GeoPoint } from "./nearbyCore";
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

export const planSchema = z.strictObject({
  version: z.literal(1),
  places: z.array(resultSchema).max(maxSavedPlaces),
  roles: z.strictObject({ visit: z.string(), birth: z.string(), backup: z.string() }),
  purpose: z.enum(["", "checkup", "scan", "birth", "after"]),
  questions: z.array(z.string().min(1).max(1500)).max(20),
  nightNotes: z.array(z.string().min(1).max(300)).max(20).default([]),
  transport: z.string().max(300),
  donor: z.string().max(300),
  bag: z.array(z.string()).max(8),
  checklist: z.array(z.boolean()).length(8).default([false,false,false,false,false,false,false,false]),
}).refine(plan => {
  const ids = plan.places.map(place => place.id);
  const assigned = Object.values(plan.roles).filter(Boolean);
  return new Set(ids).size === ids.length && assigned.every(id => ids.includes(id));
});
export type PothPlanData = z.infer<typeof planSchema>;
export const emptyPlan: PothPlanData = {
  version: 1, places: [], roles: { visit: "", birth: "", backup: "" }, purpose: "",
  questions: [], nightNotes: [], transport: "", donor: "", bag: [], checklist: [false,false,false,false,false,false,false,false],
};

const textList = (value: unknown, maxItems: number, maxLength: number): string[] => {
  if (!Array.isArray(value)) return [];
  const out: string[] = [];
  for (const item of value) {
    if (typeof item !== "string") continue;
    const text = truncateGraphemes(item.trim(), maxLength);
    if (text && !out.includes(text)) out.push(text);
    if (out.length >= maxItems) break;
  }
  return out;
};
const shortText = (value: unknown, maxLength: number) =>
  typeof value === "string" ? truncateGraphemes(value, maxLength) : "";

/** Salvage one saved place: fill harmless defaults, drop it only if its identity is unusable. */
function salvagePlace(value: unknown): ResultPlace | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const raw = value as Record<string, unknown>;
  const accessibility = raw.accessibility && typeof raw.accessibility === "object" && !Array.isArray(raw.accessibility)
    ? raw.accessibility as Record<string, unknown> : {};
  const access = (key: string) => ["reported_available", "reported_limited", "reported_unavailable"].includes(String(accessibility[key]))
    ? accessibility[key] : "unknown";
  const candidate = {
    id: raw.id, name: typeof raw.name === "string" && raw.name.trim() ? raw.name : raw.nameBn,
    nameBn: typeof raw.nameBn === "string" && raw.nameBn.trim() ? raw.nameBn : null,
    kind: raw.kind,
    ...(Array.isArray(raw.alsoKinds) ? { alsoKinds: raw.alsoKinds.filter(kind => ["hospital", "clinic", "maternity", "midwife", "doctor", "pharmacy"].includes(String(kind))).slice(0, 3) } : {}),
    ...(typeof raw.kindInferred === "boolean" ? { kindInferred: raw.kindInferred } : {}),
    ...(typeof raw.districtEstimated === "boolean" ? { districtEstimated: raw.districtEstimated } : {}),
    source: raw.source === "registry" ? "registry" : "community",
    sourceUrl: typeof raw.sourceUrl === "string" && /^https?:\/\//.test(raw.sourceUrl) ? raw.sourceUrl : "https://www.openstreetmap.org/",
    reviewedOn: typeof raw.reviewedOn === "string" ? raw.reviewedOn : null,
    division: typeof raw.division === "string" ? raw.division : null,
    district: typeof raw.district === "string" ? raw.district : null,
    area: typeof raw.area === "string" ? raw.area : null,
    phone: typeof raw.phone === "string" ? raw.phone : null,
    email: typeof raw.email === "string" ? raw.email : null,
    website: typeof raw.website === "string" && /^https?:\/\//.test(raw.website) ? raw.website : null,
    hours: typeof raw.hours === "string" ? raw.hours : null,
    lat: typeof raw.lat === "number" && Number.isFinite(raw.lat) ? raw.lat : null,
    lon: typeof raw.lon === "number" && Number.isFinite(raw.lon) ? raw.lon : null,
    accessibility: { wheelchair: access("wheelchair"), accessibleToilet: access("accessibleToilet"), hearingLoop: access("hearingLoop") },
    distanceKm: typeof raw.distanceKm === "number" && Number.isFinite(raw.distanceKm) && raw.distanceKm >= 0 ? raw.distanceKm : null,
    emergencyTagged: raw.emergencyTagged === true,
  };
  const result = resultSchema.safeParse(candidate);
  return result.success ? result.data : null;
}

/**
 * Recover as much of a stored plan as possible. One bad field, an old version
 * number or an over-long list must never wipe the whole plan: valid parts are
 * kept, invalid items dropped, lists trimmed to their limits.
 */
export function sanitizePlan(value: unknown): PothPlanData {
  if (!value || typeof value !== "object" || Array.isArray(value)) return emptyPlan;
  const raw = value as Record<string, unknown>;
  const places: ResultPlace[] = [];
  if (Array.isArray(raw.places)) {
    for (const item of raw.places) {
      const place = salvagePlace(item);
      if (place && !places.some(existing => existing.id === place.id)) places.push(place);
      if (places.length >= maxSavedPlaces) break;
    }
  }
  const rawRoles = raw.roles && typeof raw.roles === "object" && !Array.isArray(raw.roles)
    ? raw.roles as Record<string, unknown> : {};
  const roleId = (role: PlanRole) => typeof rawRoles[role] === "string" && places.some(place => place.id === rawRoles[role])
    ? rawRoles[role] as string : "";
  const rawChecklist = Array.isArray(raw.checklist) ? raw.checklist : null;
  const checklist = rawChecklist
    ? Array.from({ length: 8 }, (_, index) => rawChecklist[index] === true)
    : [...emptyPlan.checklist];
  return {
    version: 1, places,
    roles: { visit: roleId("visit"), birth: roleId("birth"), backup: roleId("backup") },
    purpose: ["checkup", "scan", "birth", "after"].includes(String(raw.purpose)) ? raw.purpose as PothPlanData["purpose"] : "",
    questions: textList(raw.questions, 20, 1500),
    nightNotes: textList(raw.nightNotes, 20, 300),
    transport: shortText(raw.transport, 300),
    donor: shortText(raw.donor, 300),
    bag: textList(raw.bag, 8, 60),
    checklist,
  };
}

export function parsePlan(raw: string | null): PothPlanData {
  if (!raw || raw.length > 1_000_000) return emptyPlan;
  try { return sanitizePlan(JSON.parse(raw)); } catch { return emptyPlan; }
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
    unique.set(place.id, {
      id: place.id, name: place.name, nameBn: null, kind: place.kind,
      source: "community", sourceUrl: place.osmUrl, reviewedOn: null,
      division: null, district: null, area: place.address, email: null,
      accessibility: { wheelchair: "unknown", accessibleToilet: "unknown", hearingLoop: "unknown" },
      ...snapshot,
      phone: place.phone ?? snapshot?.phone ?? null, website: place.website ?? snapshot?.website ?? null,
      hours: place.hours ?? snapshot?.hours ?? null, lat: place.lat, lon: place.lon,
      distanceKm: place.distanceKm, emergencyTagged: place.emergencyTagged,
    });
  }
  return [...unique.values()];
}
