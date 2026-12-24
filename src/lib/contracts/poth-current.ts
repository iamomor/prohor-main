import { z } from "zod";
import { facilitySchema } from "./poth";

export const directoryQuerySchema = z.object({
  q: z.string().trim().max(120).default(""),
  district: z.string().trim().max(100).default(""),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});
export const nearbyQuerySchema = z.object({
  lat: z.coerce.number().min(20.5).max(26.8),
  lon: z.coerce.number().min(88).max(92.8),
  radius: z.coerce.number().refine(n => [1000, 2000, 3000, 5000, 10000, 15000, 20000].includes(n)).default(5000),
  kind: z.enum(["hospital", "clinic", "maternity", "midwife", "doctor", "pharmacy"]).optional(),
  mode: z.enum(["snapshot", "live"]).optional(),
});
// API errors carry a stable code plus English and Bangla messages.
export const pothErrorSchema = z.strictObject({
  error: z.string().min(1),
  errorBn: z.string().min(1).optional(),
  code: z.string().min(1).optional(),
});
export const directoryResponseSchema = z.strictObject({
  facilities: z.array(facilitySchema),
  // Honest when the reviewed import is empty: no reviewed data is claimed.
  sourceType: z.enum(["reviewed-import", "reviewed-import-empty"]),
  bookingAvailable: z.literal(false),
});
// One website rule across Poth: http and https links from source data are both
// allowed; the OpenStreetMap source link itself is always https.
const web = z.url({ protocol: /^https?$/ });
const kind = z.enum(["hospital", "clinic", "maternity", "midwife", "doctor", "pharmacy"]);
export const nearbyResponseSchema = z.strictObject({
  places: z.array(z.strictObject({
    id: z.string(), name: z.string(), nameBn: z.string().nullable().optional(), kind,
    alsoKinds: z.array(kind).max(3).optional(),
    kindInferred: z.boolean().optional(),
    specialtyOnly: z.boolean().optional(),
    lat: z.number().finite(), lon: z.number().finite(), distanceKm: z.number().nonnegative(),
    osmUrl: z.url({ protocol: /^https$/ }),
    address: z.string().nullable(), phone: z.string().nullable(), website: web.nullable(), hours: z.string().nullable(),
    emergencyTagged: z.boolean(), locationPrecision: z.enum(["mapped-point", "feature-center"]),
    // Reported (community-map) access tags; optional for older payloads.
    accessibility: z.strictObject({
      wheelchair: z.enum(["reported_available", "reported_limited", "reported_unavailable", "unknown"]),
      accessibleToilet: z.enum(["reported_available", "reported_limited", "reported_unavailable", "unknown"]),
      hearingLoop: z.enum(["reported_available", "reported_limited", "reported_unavailable", "unknown"]),
    }).optional(),
  })), truncated: z.boolean(), source: z.literal("openstreetmap-unverified"), cached: z.boolean(),
  dataMode: z.enum(["saved-snapshot", "live-plus-snapshot"]).optional(), retrievedAt: z.string().nullable().optional(),
  // True when the live provider returned a partial result (its own remark said so).
  partial: z.boolean().optional(),
  // True when live data was requested but this answer is the saved snapshot.
  stale: z.boolean().optional(),
  fallback: z.boolean().optional(),
  // Capture date of the saved snapshot when known; null when the repo records none.
  snapshotDate: z.string().nullable().optional(),
  totalInRadius: z.number().int().nonnegative().optional(),
});
