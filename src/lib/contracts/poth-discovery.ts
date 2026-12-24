import { z } from "zod";
const reported = z.enum(["reported_available", "reported_limited", "reported_unavailable", "unknown"]);
// One website rule across Poth: http and https links from source data are both
// allowed (many facility sites are http-only); credential URLs are rejected server-side.
const web = z.url({ protocol: /^https?$/ });
const kind = z.enum(["hospital", "clinic", "maternity", "midwife", "doctor", "pharmacy"]);
export const directoryPlaceSchema = z.strictObject({
    id: z.string().min(1), name: z.string().min(1).max(300), nameBn: z.string().nullable(),
    kind,
    // Extra categories this place also matches; kindInferred marks name-based inference.
    alsoKinds: z.array(kind).max(3).optional(),
    kindInferred: z.boolean().optional(),
    // Eye/dental/veterinary-only place, demoted below general care in ordering.
    specialtyOnly: z.boolean().optional(),
    // Other source ids merged into this one card (registry + community copy).
    aliasIds: z.array(z.string().min(1)).max(4).optional(),
    source: z.enum(["registry", "community"]), sourceUrl: web, reviewedOn: z.string().nullable(),
    division: z.string().nullable(), district: z.string().nullable(),
    // True when district was estimated from coordinates, not from source data.
    districtEstimated: z.boolean().optional(),
    area: z.string().nullable(),
    phone: z.string().nullable(), email: z.string().nullable(), website: web.nullable(), hours: z.string().nullable(),
    lat: z.number().finite().nullable(), lon: z.number().finite().nullable(),
    emergencyTagged: z.boolean().optional(),
    accessibility: z.strictObject({ wheelchair: reported, accessibleToilet: reported, hearingLoop: reported }),
});
export const discoveryResponseSchema = z.strictObject({
  places: z.array(directoryPlaceSchema),
  total: z.number().int().nonnegative(), page: z.number().int().positive(), pageSize: z.literal(20), pages: z.number().int().positive(),
  // Page asked for; differs from `page` when clamped into range.
  requestedPage: z.number().int().positive().optional(),
  registryCount: z.number().int().nonnegative(), communityCount: z.number().int().nonnegative(), unmappedDistrictCount: z.number().int().nonnegative(),
  // Present when an access filter was applied: how much reported data exists at all.
  accessFilter: z.strictObject({
    feature: z.enum(["wheelchair", "accessibleToilet", "hearingLoop"]),
    features: z.array(z.enum(["wheelchair", "accessibleToilet", "hearingLoop"])).max(3).optional(),
    reportedAvailable: z.number().int().nonnegative(), reportedLimited: z.number().int().nonnegative(),
    reportedUnavailable: z.number().int().nonnegative(), unknown: z.number().int().nonnegative(),
  }).optional(),
  notice: z.strictObject({ code: z.string().min(1), en: z.string().min(1), bn: z.string().min(1) }).optional(),
  // True when a verified-evidence scan hit its safety cap; the verified
  // subset may be incomplete and the UI must say so.
  truncated: z.boolean().optional(),
});
