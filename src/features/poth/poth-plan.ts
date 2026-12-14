import { z } from "zod";
import { directoryPlaceSchema } from "@/lib/contracts/poth-discovery";
import { distanceInKm, type CarePlace, type GeoPoint } from "./nearbyCore";
import type { DirectoryPlace } from "./directoryCore";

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
  return new Set(ids).size === ids.length && new Set(assigned).size === assigned.length &&
    assigned.every(id => ids.includes(id));
});
export type PothPlanData = z.infer<typeof planSchema>;
export const emptyPlan: PothPlanData = {
  version: 1, places: [], roles: { visit: "", birth: "", backup: "" }, purpose: "",
  questions: [], nightNotes: [], transport: "", donor: "", bag: [], checklist: [false,false,false,false,false,false,false,false],
};

export function parsePlan(raw: string | null): PothPlanData {
  if (!raw || raw.length > 60_000) return emptyPlan;
  try {
    const result = planSchema.safeParse(JSON.parse(raw));
    return result.success ? result.data : emptyPlan;
  } catch { return emptyPlan; }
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
  const nextRoles = { ...plan.roles };
  for (const key of roles) if (nextRoles[key] === id) nextRoles[key] = "";
  nextRoles[role] = id;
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
