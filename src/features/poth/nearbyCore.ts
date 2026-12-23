import { truncateGraphemes } from "./poth-text";

export type GeoPoint = { lat: number; lon: number };
export type CareCategory = "hospital" | "clinic" | "maternity" | "midwife" | "doctor" | "pharmacy";
export type OsmEntry = {
  type?: "node" | "way" | "relation";
  id?: number;
  lat?: number;
  lon?: number;
  center?: { lat?: number; lon?: number };
  tags?: Record<string, string>;
};
export type CarePlace = GeoPoint & {
  id: string;
  name: string;
  nameBn?: string | null;
  kind: CareCategory;
  /** Extra categories this place also matches (e.g. a maternity hospital also matches "hospital"). */
  alsoKinds?: CareCategory[];
  /** True when an alsoKinds entry was inferred from the facility name, not from a map tag. */
  kindInferred?: boolean;
  distanceKm: number;
  osmUrl: string;
  address: string | null;
  phone: string | null;
  website: string | null;
  hours: string | null;
  emergencyTagged: boolean;
  locationPrecision: "mapped-point" | "feature-center";
};
// Coarse bounding rectangle for Bangladesh. It also covers parts of neighbouring
// countries and the sea, so it is only a sanity gate for coordinates, never proof
// that a point is inside Bangladesh or in a particular district.
export const BD_BOUNDS = { minLat: 20.5, maxLat: 26.8, minLon: 88.0, maxLon: 92.8 } as const;
export const ALLOWED_RADII = [1000, 2000, 3000, 5000, 10000, 15000, 20000] as const;
export function insideBangladesh(p: GeoPoint): boolean {
  return Number.isFinite(p.lat) && Number.isFinite(p.lon) && p.lat >= BD_BOUNDS.minLat &&
    p.lat <= BD_BOUNDS.maxLat && p.lon >= BD_BOUNDS.minLon && p.lon <= BD_BOUNDS.maxLon;
}
export function distanceInKm(a: GeoPoint, b: GeoPoint): number {
  const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad;
  const dLon = (b.lon - a.lon) * rad;
  const x = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLon / 2) ** 2;
  return 12742 * Math.atan2(Math.sqrt(Math.max(0, x)), Math.sqrt(Math.max(0, 1 - x)));
}
/**
 * Display distance without false precision: straight-line distance from a mapped
 * point is approximate, so it is rounded to the nearest 100 m.
 */
export function roundedDistanceKm(km: number): number {
  return Math.round(km * 10) / 10;
}
// OSM documents obstetrics under `gynaecology` ("Obstetrics and Gynaecology"); mappers also use `maternity`.
// A mapped tag is a signal from the community map, not a verified service: the UI keeps its "not verified" label.
const MATERNAL_SPECIALITY = new Set(["obstetrics", "gynaecology", "gynecology", "maternity"]);
// Name signals are weaker than tags: they only add an alsoKinds match, marked
// kindInferred, and never make a place "verified". Pharmacies are excluded
// ("Muna Pharmacy & Maternity" is a pharmacy counter, not a birth place).
const MATERNITY_NAME = /maternity|ম্যাটারনিটি|মাতৃসদন|মাতৃকল্যাণ|mother and child welfare|মা ও শিশু কল্যাণ/iu;
const MIDWIFE_NAME = /midwife|ধাত্রী|মিডওয়াইফ/iu;
// Entries that are not care facilities even when a mapper added a healthcare tag:
// a bridge tagged healthcare=hospital, an ambulance station/stand, etc.
const NON_CARE_AMENITY = new Set(["bridge", "ambulance_station"]);
const AMBULANCE_NAME = /field ambulance|ambulance\s+(station|service|stand|point)\b|ambulance\s*$/iu;

export type CategoryMatch = { kind: CareCategory; alsoKinds: CareCategory[]; kindInferred: boolean };

export function categoriesFromTags(tags: Record<string, string>): CategoryMatch | null {
  const healthcare = (tags.healthcare || "").toLowerCase();
  const amenity = (tags.amenity || "").toLowerCase();
  const name = `${tags["name:en"] || ""} ${tags.name || ""} ${tags["name:bn"] || ""}`;
  if (NON_CARE_AMENITY.has(amenity) || tags.man_made === "bridge" || tags.bridge === "yes" ||
      tags.emergency === "ambulance_station") return null;
  const base: CareCategory | null =
    amenity === "hospital" || healthcare === "hospital" ? "hospital"
    : healthcare === "clinic" || amenity === "clinic" ? "clinic"
    : healthcare === "doctor" || healthcare === "doctors" || amenity === "doctors" ? "doctor"
    : healthcare === "pharmacy" || amenity === "pharmacy" ? "pharmacy"
    : null;
  // An ambulance service point mapped as a hospital is not a place to give birth.
  if (base === "hospital" && AMBULANCE_NAME.test(name)) return null;
  const also = new Set<CareCategory>();
  let inferred = false;
  const finish = (kind: CareCategory): CategoryMatch => {
    also.delete(kind);
    return { kind, alsoKinds: [...also], kindInferred: inferred };
  };
  // Both spellings occur in OSM data: birthing_centre and birthing_center.
  if (healthcare === "birthing_centre" || healthcare === "birthing_center" ||
      amenity === "birthing_centre" || amenity === "birthing_center" ||
      healthcare === "maternity" || amenity === "maternity") {
    if (healthcare === "midwife") also.add("midwife");
    return finish("maternity");
  }
  if (healthcare === "midwife") {
    if (MATERNITY_NAME.test(name)) { also.add("maternity"); inferred = true; }
    return finish("midwife");
  }
  const maternalTag = (tags["healthcare:speciality"] || "").toLowerCase()
    .split(/[;,]/).some(s => MATERNAL_SPECIALITY.has(s.trim()));
  if (maternalTag) {
    // A gynaecology hospital is still a hospital: keep both matches so
    // kind=hospital and kind=maternity filters both find it.
    if (base === "hospital" || base === "clinic") also.add(base);
    return finish("maternity");
  }
  if (!base) return null;
  if (base !== "pharmacy") {
    if (MATERNITY_NAME.test(name)) { also.add("maternity"); inferred = true; }
    if (MIDWIFE_NAME.test(name)) { also.add("midwife"); inferred = true; }
  }
  return finish(base);
}

export function categoryFromTags(tags: Record<string, string>): CareCategory | null {
  return categoriesFromTags(tags)?.kind ?? null;
}

function safeText(value: string | undefined, limit: number): string | null {
  if (typeof value !== "string") return null;
  const s = value.replace(/[\u0000-\u001f\u007f]/g, " ").trim();
  return s ? truncateGraphemes(s, limit) : null;
}
function validatedPhone(value: string | undefined): string | null {
  const s = safeText(value, 60);
  if (!s) return null;
  const first = s.split(/[;,]/)[0].trim();
  return /^\+?[0-9][0-9 ()-]{5,20}$/.test(first) ? first : null;
}
// One website rule across Poth: http and https links from source data are both
// shown (many facility sites are http-only); credential URLs are never shown.
function validatedWebsite(value: string | undefined): string | null {
  if (!value) return null;
  try {
    const url = new URL(value.trim());
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    if (url.username || url.password || !url.hostname.includes(".")) return null;
    return url.toString();
  } catch { return null; }
}
function addressFromTags(tags: Record<string, string>): string | null {
  const full = safeText(tags["addr:full"], 300);
  if (full) return full;
  const road = [tags["addr:housenumber"], tags["addr:street"]].filter(Boolean).join(" ");
  return safeText([road, tags["addr:suburb"], tags["addr:city"], tags["addr:district"]].filter(Boolean).join(", "), 300);
}

/** Fields used to spot the same real place mapped twice (e.g. Bangla + English cards). */
export type DedupeFields = {
  name: string; nameBn: string | null; kind: CareCategory;
  lat: number; lon: number; phone: string | null; address: string | null;
};
const GENERIC_NAMES = new Set(["hospital", "clinic", "pharmacy", "doctor", "medical", "হাসপাতাল", "ক্লিনিক", "ফার্মেসি"]);
function dedupeName(value: string): string {
  return value.normalize("NFKC").toLocaleLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}
function hasBengali(value: string): boolean { return /[\u0980-\u09ff]/.test(value); }
/**
 * Conservative duplicate test: same kind, within 60 m, and a shared identity
 * signal (same name in either language, same phone, or the same specific
 * street address). Distinct neighbours in one building or market row with
 * different names are kept — pharmacies especially cluster tightly.
 * One narrow extra case: a hospital/clinic/maternity place mapped twice at
 * almost the same spot, once named only in Bangla script and once only in
 * Latin script (the United/Continental Hospital pair in Dhaka).
 */
export function isSamePlace(a: DedupeFields, b: DedupeFields): boolean {
  if (a.kind !== b.kind) return false;
  const distanceKm = distanceInKm(a, b);
  if (distanceKm > 0.06) return false;
  const namesA = [a.name, a.nameBn].filter((n): n is string => Boolean(n)).map(dedupeName);
  const namesB = [b.name, b.nameBn].filter((n): n is string => Boolean(n)).map(dedupeName);
  if (namesA.some(n => n.length > 3 && !GENERIC_NAMES.has(n) && namesB.includes(n))) return true;
  const digits = (phone: string | null) => phone?.replace(/\D/g, "").slice(-11) ?? "";
  if (distanceKm <= 0.03 && digits(a.phone).length >= 9 && digits(a.phone) === digits(b.phone)) return true;
  // Address alone never merges pharmacies/doctors: many distinct shops share
  // one market or building address. A hospital/clinic at one specific address
  // mapped twice is the duplicate this catches.
  if (a.address && b.address && a.kind !== "pharmacy" && a.kind !== "doctor") {
    const tokensA = dedupeName(a.address).split(" ").filter(Boolean);
    const tokensB = new Set(dedupeName(b.address).split(" ").filter(Boolean));
    // Specific address only: must contain a number (plot/house) and every
    // token of the shorter address must appear in the longer one.
    const [shorter, longer] = tokensA.length <= tokensB.size ? [tokensA, tokensB] : [[...tokensB], new Set(tokensA)];
    if (shorter.length >= 3 && shorter.some(t => /\d/.test(t)) && shorter.every(t => longer.has(t))) return true;
  }
  if (distanceKm <= 0.03 && (a.kind === "hospital" || a.kind === "clinic" || a.kind === "maternity")) {
    const pureBangla = (name: string) => hasBengali(name) && !/[a-z]/i.test(name);
    const pureLatin = (name: string) => !hasBengali(name) && /[a-z]/i.test(name);
    const named = (name: string) => dedupeName(name).split(" ").filter(Boolean).length >= 2 &&
      !GENERIC_NAMES.has(dedupeName(name));
    if (named(a.name) && named(b.name) &&
        ((pureBangla(a.name) && pureLatin(b.name)) || (pureBangla(b.name) && pureLatin(a.name)))) return true;
  }
  return false;
}
/**
 * Collapse duplicates, keeping the richer record and merging missing fields
 * from the dropped one. Grid buckets keep this near-linear on the full snapshot.
 */
export function dedupePlaces<T>(
  items: readonly T[],
  fields: (item: T) => DedupeFields | null,
  richness: (item: T) => number,
  mergeInto: (keep: T, drop: T) => void,
): T[] {
  const kept: T[] = [];
  const buckets = new Map<string, number[]>();
  for (const item of items) {
    const f = fields(item);
    if (!f) { kept.push(item); continue; }
    let duplicateIndex = -1;
    for (let dLat = -1; dLat <= 1 && duplicateIndex < 0; dLat++) {
      for (let dLon = -1; dLon <= 1; dLon++) {
        const key = `${Math.floor(f.lat / 0.001) + dLat}:${Math.floor(f.lon / 0.001) + dLon}`;
        for (const index of buckets.get(key) ?? []) {
          const other = fields(kept[index]);
          if (other && isSamePlace(f, other)) { duplicateIndex = index; break; }
        }
        if (duplicateIndex >= 0) break;
      }
    }
    if (duplicateIndex < 0) {
      const key = `${Math.floor(f.lat / 0.001)}:${Math.floor(f.lon / 0.001)}`;
      buckets.set(key, [...(buckets.get(key) ?? []), kept.length]);
      kept.push(item);
    } else if (richness(item) > richness(kept[duplicateIndex])) {
      mergeInto(item, kept[duplicateIndex]);
      kept[duplicateIndex] = item;
    } else {
      mergeInto(kept[duplicateIndex], item);
    }
  }
  return kept;
}

export const NEARBY_CAP = 300;
export type NormalizeMeta = { truncated: boolean; totalInRadius: number };

export function normalizeOsm(
  elements: OsmEntry[],
  origin: GeoPoint,
  radiusMetres: number,
  meta?: NormalizeMeta,
  kindFilter?: CareCategory | "",
): CarePlace[] {
  const seen = new Set<string>();
  const found: (CarePlace & { rawDistanceKm: number })[] = [];
  for (const e of elements) {
    if (!e || !e.tags || !e.type || !["node", "way", "relation"].includes(e.type) ||
        !Number.isSafeInteger(e.id) || typeof e.id !== "number" || e.id <= 0) continue;
    const lat = e.type === "node" ? e.lat : e.center?.lat;
    const lon = e.type === "node" ? e.lon : e.center?.lon;
    if (typeof lat !== "number" || typeof lon !== "number" || !insideBangladesh({ lat, lon })) continue;
    const tags = Object.fromEntries(Object.entries(e.tags).filter((pair): pair is [string, string] => typeof pair[1] === "string"));
    if (["yes", "true", "1"].includes(tags.disused) || ["yes", "true", "1"].includes(tags.abandoned) || tags.access === "private") continue;
    const category = categoriesFromTags(tags);
    if (!category) continue;
    if (kindFilter && category.kind !== kindFilter && !category.alsoKinds.includes(kindFilter)) continue;
    const rawDistanceKm = distanceInKm(origin, { lat, lon });
    if (rawDistanceKm * 1000 > radiusMetres) continue;
    const id = `${e.type}/${e.id}`;
    if (seen.has(id)) continue;
    seen.add(id);
    found.push({ id, lat, lon, kind: category.kind,
      ...(category.alsoKinds.length ? { alsoKinds: category.alsoKinds } : {}),
      ...(category.kindInferred ? { kindInferred: true } : {}),
      rawDistanceKm, distanceKm: roundedDistanceKm(rawDistanceKm),
      // Same name priority as the directory: Latin name in `name`, Bangla in `nameBn`.
      name: safeText(tags["name:en"] || tags.name, 160) || "Unnamed community-mapped healthcare place",
      nameBn: safeText(tags["name:bn"], 160),
      address: addressFromTags(tags), phone: validatedPhone(tags["contact:phone"] || tags.phone),
      website: validatedWebsite(tags["contact:website"] || tags.website),
      hours: safeText(tags.opening_hours, 120),
      emergencyTagged: tags.emergency === "yes" || tags.emergency === "designated",
      osmUrl: `https://www.openstreetmap.org/${id}`,
      locationPrecision: e.type === "node" ? "mapped-point" : "feature-center",
    });
  }
  const richness = (p: CarePlace) =>
    [p.phone, p.website, p.hours, p.address, p.nameBn].filter(Boolean).length + (p.emergencyTagged ? 1 : 0);
  const deduped = dedupePlaces(found,
    p => ({ name: p.name, nameBn: p.nameBn ?? null, kind: p.kind, lat: p.lat, lon: p.lon, phone: p.phone, address: p.address }),
    richness,
    (keep, drop) => {
      keep.phone ??= drop.phone; keep.website ??= drop.website; keep.hours ??= drop.hours;
      keep.address ??= drop.address; keep.nameBn ??= drop.nameBn;
      keep.emergencyTagged = keep.emergencyTagged || drop.emergencyTagged;
      if (drop.alsoKinds?.length) {
        keep.alsoKinds = [...new Set([...(keep.alsoKinds ?? []), ...drop.alsoKinds])].filter(k => k !== keep.kind);
        if (!keep.alsoKinds.length) delete keep.alsoKinds;
      }
    });
  deduped.sort((a, b) => a.rawDistanceKm - b.rawDistanceKm || a.id.localeCompare(b.id));
  if (meta) {
    meta.totalInRadius = deduped.length;
    meta.truncated = deduped.length > NEARBY_CAP;
  }
  return balancedCap(deduped).map(place => {
    const { rawDistanceKm, ...rest } = place;
    void rawDistanceKm;
    return rest;
  });
}

/**
 * Balanced cap for a distance-sorted list: pharmacies are over half the
 * snapshot and must not crowd out hospitals/maternity care. Reserve most
 * slots for non-pharmacy places, then fill remaining slots by distance.
 * Exactly NEARBY_CAP results is not truncation; only a larger total is.
 */
export function balancedCap<T extends { id: string; kind: CareCategory }>(sorted: readonly T[]): T[] {
  if (sorted.length <= NEARBY_CAP) return [...sorted];
  const care = sorted.filter(p => p.kind !== "pharmacy");
  const pharmacies = sorted.filter(p => p.kind === "pharmacy");
  const chosen = new Set<string>([
    ...care.slice(0, 220),
    ...pharmacies.slice(0, NEARBY_CAP - Math.min(care.length, 220)),
  ].map(p => p.id));
  for (const place of sorted) {
    if (chosen.size >= NEARBY_CAP) break;
    chosen.add(place.id);
  }
  return sorted.filter(p => chosen.has(p.id));
}

/**
 * Small in-memory fixed-window rate limiter for Poth API routes.
 * Honest limit: on serverless each instance has its own memory, so this slows
 * abuse per instance; it is not a global quota. A shared store (or platform
 * rate limiting) is needed for a hard global limit.
 */
export function createRateLimiter(limit: number, windowMs: number) {
  const hits = new Map<string, { count: number; resetAt: number }>();
  return {
    /** Returns 0 when allowed, otherwise seconds to wait before retrying. */
    check(key: string, now = Date.now()): number {
      if (hits.size > 5000) {
        for (const [k, v] of hits) if (v.resetAt <= now) hits.delete(k);
      }
      const entry = hits.get(key);
      if (!entry || entry.resetAt <= now) {
        hits.set(key, { count: 1, resetAt: now + windowMs });
        return 0;
      }
      entry.count += 1;
      return entry.count > limit ? Math.max(1, Math.ceil((entry.resetAt - now) / 1000)) : 0;
    },
  };
}

/** Best-effort client key for rate limiting; never logged with coordinates. */
export function clientKey(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return forwarded || request.headers.get("x-real-ip")?.trim() || "unknown-client";
}
