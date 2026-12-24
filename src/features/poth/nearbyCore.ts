import { normalizeBdPhones, truncateGraphemes } from "./poth-text";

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
  /** Eye/dental/veterinary-only place: kept in results, but never presented
   *  as general/maternal care at the top of a list. */
  specialtyOnly?: boolean;
  distanceKm: number;
  osmUrl: string;
  address: string | null;
  phone: string | null;
  website: string | null;
  hours: string | null;
  emergencyTagged: boolean;
  locationPrecision: "mapped-point" | "feature-center";
  /** Reported (not verified) access from OSM tags, when the mapper recorded
   *  it: wheelchair / toilets:wheelchair / hearing_loop. Optional so older
   *  cached payloads still parse; normalizeOsm always sets it. */
  accessibility?: NearbyAccessibility;
};
export type ReportedAccessValue = "reported_available" | "reported_limited" | "reported_unavailable" | "unknown";
export type NearbyAccessibility = Record<"wheelchair" | "accessibleToilet" | "hearingLoop", ReportedAccessValue>;
export const unknownNearbyAccess = (): NearbyAccessibility =>
  ({ wheelchair: "unknown", accessibleToilet: "unknown", hearingLoop: "unknown" });
function reportedAccess(value: string | undefined): ReportedAccessValue {
  return value === "yes" || value === "designated" ? "reported_available"
    : value === "limited" ? "reported_limited"
    : value === "no" ? "reported_unavailable" : "unknown";
}
/** The one OSM access-tag reading, shared by nearby and directory places. */
export function accessibilityFromTags(tags: Record<string, string>): NearbyAccessibility {
  return {
    wheelchair: reportedAccess(tags.wheelchair),
    accessibleToilet: reportedAccess(tags["toilets:wheelchair"]),
    hearingLoop: reportedAccess(tags.hearing_loop),
  };
}
/** Fill only unknown slots from another copy of the same place. */
export function fillUnknownAccess(
  into: NearbyAccessibility | undefined, from: NearbyAccessibility | undefined,
): NearbyAccessibility {
  const merged = { ...(into ?? unknownNearbyAccess()) };
  if (from) for (const key of ["wheelchair", "accessibleToilet", "hearingLoop"] as const) {
    if (merged[key] === "unknown") merged[key] = from[key];
  }
  return merged;
}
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
// Eye/dental/veterinary-only places are real places, but in a maternal-care
// directory they must not sit at the top dressed as general hospitals. They
// stay searchable (searching "eye" finds them first); ordering demotes them
// and a maternity/midwife match is never inferred for them.
const SPECIALTY_ONLY_NAME = /\beye\b|চক্ষু|\bdental\b|ডেন্টাল|দন্ত|veterinary|পশু\s*(হাসপাতাল|চিকিৎসা)|animal\s+(hospital|clinic)/iu;
const GENERAL_CARE_NAME = /maternity|ম্যাটারনিটি|মাতৃ|mother|মা ও শিশু|general hospital|medical college|সদর হাসপাতাল/iu;
const SPECIALTY_ONLY_TAGS = new Set(["ophthalmology", "dentist", "dentistry", "veterinary"]);

export type CategoryMatch = { kind: CareCategory; alsoKinds: CareCategory[]; kindInferred: boolean; specialtyOnly: boolean };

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
  // An ambulance service point mapped as care is not a place to give birth,
  // whatever kind the mapper gave it.
  if (AMBULANCE_NAME.test(name)) return null;
  // A bridge named as a facility ("28m Anandi Bridge") with no care word in
  // the name is infrastructure, not a hospital. A real hospital that merely
  // mentions a nearby bridge in its name keeps its place.
  if (/\bbridge\s*$/iu.test(name.trim()) && !/hospital|clinic|medical|হাসপাতাল|ক্লিনিক/iu.test(name)) return null;
  const specialities = (tags["healthcare:speciality"] || "").toLowerCase()
    .split(/[;,]/).map(part => part.trim()).filter(Boolean);
  const maternalTag = specialities.some(part => MATERNAL_SPECIALITY.has(part));
  const specialtyOnly = !maternalTag && !GENERAL_CARE_NAME.test(name) &&
    (SPECIALTY_ONLY_NAME.test(name) ||
      (specialities.length > 0 && specialities.every(part => SPECIALTY_ONLY_TAGS.has(part))));
  const also = new Set<CareCategory>();
  let inferred = false;
  const finish = (kind: CareCategory): CategoryMatch => {
    also.delete(kind);
    return { kind, alsoKinds: [...also], kindInferred: inferred, specialtyOnly };
  };
  // A pharmacy counter never becomes a birth place, even with a birthing or
  // maternity tag/name attached to the same mapped point.
  if (base === "pharmacy") return finish("pharmacy");
  // Both spellings occur in OSM data: birthing_centre and birthing_center.
  const birthingTag = ["birthing_centre", "birthing_center", "maternity"].includes(healthcare) ||
    ["birthing_centre", "birthing_center", "maternity"].includes(amenity);
  if (birthingTag || (maternalTag && (base === "hospital" || base === "clinic"))) {
    // A maternity hospital is still a hospital: keep both matches so
    // kind=hospital and kind=maternity filters both find it.
    if (base === "hospital" || base === "clinic" || base === "doctor") also.add(base);
    if (healthcare === "midwife") also.add("midwife");
    return finish("maternity");
  }
  if (healthcare === "midwife" && !base) {
    if (MATERNITY_NAME.test(name) && !specialtyOnly) { also.add("maternity"); inferred = true; }
    return finish("midwife");
  }
  if (!base) return null;
  // A gynaecology doctor is a doctor who also matches maternity; the primary
  // kind is not overwritten. A midwife tag on a hospital/clinic/doctor adds a
  // midwife match without pretending the whole facility is a midwife.
  if (maternalTag && base === "doctor") also.add("maternity");
  if (healthcare === "midwife") also.add("midwife");
  if (!specialtyOnly) {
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
  const s = safeText(value, 80);
  if (!s) return null;
  // Same phone rule as the directory: Bangla digits, a second number after
  // "/" or ";", and an extension are all handled; a fake number is withheld.
  return normalizeBdPhones(s);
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
  name: string; nameBn: string | null; kind: CareCategory; alsoKinds?: CareCategory[];
  lat: number; lon: number; phone: string | null; address: string | null;
};
const GENERIC_NAMES = new Set(["hospital", "clinic", "pharmacy", "doctor", "medical", "হাসপাতাল", "ক্লিনিক", "ফার্মেসি",
  "unnamed community-mapped place", "unnamed community-mapped healthcare place"]);
function dedupeName(value: string): string {
  return value.normalize("NFKC").toLocaleLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}
function hasBengali(value: string): boolean { return /[\u0980-\u09ff]/.test(value); }
const NAME_STOPWORDS = new Set(["hospital", "clinic", "pharmacy", "doctor", "medical", "centre", "center", "general",
  "হাসপাতাল", "ক্লিনিক", "ফার্মেসি", "মেডিকেল", "সেন্টার", "জেনারেল", "the", "and", "of"]);
function significantTokens(name: string): Set<string> {
  return new Set(dedupeName(name).split(" ").filter(token => token.length > 2 && !NAME_STOPWORDS.has(token)));
}
function sharesNameToken(a: string[], b: string[]): boolean {
  const tokensB = new Set(b.flatMap(name => [...significantTokens(name)]));
  return a.some(name => [...significantTokens(name)].some(token => tokensB.has(token)));
}
function specificAddressSubset(a: string | null, b: string | null): boolean {
  if (!a || !b) return false;
  const tokensA = dedupeName(a).split(" ").filter(Boolean);
  const tokensB = new Set(dedupeName(b).split(" ").filter(Boolean));
  // Specific address only: must contain a number (plot/house) and every
  // token of the shorter address must appear in the longer one.
  const [shorter, longer] = tokensA.length <= tokensB.size ? [tokensA, tokensB] : [[...tokensB], new Set(tokensA)];
  return shorter.length >= 3 && shorter.some(t => /\d/.test(t)) && shorter.every(t => longer.has(t));
}
/**
 * Conservative duplicate test. Two cards merge only when they are the same
 * kind (or cross-match through alsoKinds), within 60 m, AND share an identity
 * signal that distinct neighbours would not share:
 * - the same specific name in either language, or
 * - the same phone / specific street address together with a shared name
 *   token (a shared call-centre number or a shared building address alone
 *   never merges two differently named branches/facilities), or
 * - one pure-Bangla and one pure-Latin name at almost the same spot together
 *   with a shared phone or specific address (the Bangla+English double-map).
 * Same name in the same district is NOT enough: chains have branches.
 */
export function isSamePlace(a: DedupeFields, b: DedupeFields): boolean {
  const kindMatch = a.kind === b.kind ||
    (a.alsoKinds?.includes(b.kind) ?? false) || (b.alsoKinds?.includes(a.kind) ?? false);
  if (!kindMatch) return false;
  const distanceKm = distanceInKm(a, b);
  if (distanceKm > 0.06) return false;
  const namesA = [a.name, a.nameBn].filter((n): n is string => Boolean(n));
  const namesB = [b.name, b.nameBn].filter((n): n is string => Boolean(n));
  const normalizedA = namesA.map(dedupeName);
  const normalizedB = namesB.map(dedupeName);
  if (normalizedA.some(n => n.length > 3 && !GENERIC_NAMES.has(n) && normalizedB.includes(n))) return true;
  const digits = (phone: string | null) => phone?.replace(/\D/g, "").slice(-11) ?? "";
  const samePhone = distanceKm <= 0.03 && digits(a.phone).length >= 9 && digits(a.phone) === digits(b.phone);
  // Address alone never merges pharmacies/doctors: many distinct shops share
  // one market or building address.
  const sameAddress = a.kind !== "pharmacy" && a.kind !== "doctor" &&
    b.kind !== "pharmacy" && b.kind !== "doctor" && specificAddressSubset(a.address, b.address);
  if ((samePhone || sameAddress) && sharesNameToken(namesA, namesB)) return true;
  if (distanceKm <= 0.03 && (samePhone || sameAddress)) {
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
      ...(category.specialtyOnly ? { specialtyOnly: true } : {}),
      rawDistanceKm, distanceKm: roundedDistanceKm(rawDistanceKm),
      // Same name priority as the directory: Latin name in `name`, Bangla in `nameBn`.
      name: safeText(tags["name:en"] || tags.name, 160) || "Unnamed community-mapped healthcare place",
      nameBn: safeText(tags["name:bn"], 160),
      address: addressFromTags(tags), phone: validatedPhone(tags["contact:phone"] || tags.phone),
      website: validatedWebsite(tags["contact:website"] || tags.website),
      hours: safeText(tags.opening_hours, 120),
      emergencyTagged: tags.emergency === "yes" || tags.emergency === "designated",
      accessibility: accessibilityFromTags(tags),
      osmUrl: `https://www.openstreetmap.org/${id}`,
      locationPrecision: e.type === "node" ? "mapped-point" : "feature-center",
    });
  }
  const richness = (p: CarePlace) =>
    [p.phone, p.website, p.hours, p.address, p.nameBn].filter(Boolean).length + (p.emergencyTagged ? 1 : 0) +
    (p.accessibility ? Object.values(p.accessibility).filter(value => value !== "unknown").length : 0);
  const deduped = dedupePlaces(found,
    p => ({ name: p.name, nameBn: p.nameBn ?? null, kind: p.kind, alsoKinds: p.alsoKinds, lat: p.lat, lon: p.lon, phone: p.phone, address: p.address }),
    richness,
    (keep, drop) => {
      // Only missing fields are filled: the kept card's own phone and mapped
      // point are never overwritten by the duplicate copy.
      keep.phone ??= drop.phone; keep.website ??= drop.website; keep.hours ??= drop.hours;
      keep.address ??= drop.address; keep.nameBn ??= drop.nameBn;
      if (/^unnamed/i.test(keep.name) && !/^unnamed/i.test(drop.name)) keep.name = drop.name;
      if (drop.kindInferred) keep.kindInferred = true;
      if (!drop.specialtyOnly) delete keep.specialtyOnly;
      keep.emergencyTagged = keep.emergencyTagged || drop.emergencyTagged;
      keep.accessibility = fillUnknownAccess(keep.accessibility, drop.accessibility);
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
 * snapshot and must not crowd out hospitals/maternity care, and hospitals
 * must not crowd out the rare maternity/midwife places. Each kind first
 * keeps its nearest places up to a quota, then remaining slots fill by
 * distance. Exactly NEARBY_CAP results is not truncation; only more is.
 */
export function balancedCap<T extends { id: string; kind: CareCategory }>(sorted: readonly T[]): T[] {
  if (sorted.length <= NEARBY_CAP) return [...sorted];
  const quotas: Record<CareCategory, number> = {
    maternity: 80, midwife: 40, hospital: 120, clinic: 80, doctor: 50, pharmacy: 80,
  };
  const chosen = new Set<string>();
  const perKind = new Map<CareCategory, number>();
  for (const place of sorted) {
    const used = perKind.get(place.kind) ?? 0;
    if (used < quotas[place.kind]) { chosen.add(place.id); perKind.set(place.kind, used + 1); }
  }
  for (const place of sorted) {
    if (chosen.size >= NEARBY_CAP) break;
    chosen.add(place.id);
  }
  // Quotas can overshoot when every kind is plentiful; trim the farthest
  // non-rare places first so maternity/midwife survive the cap.
  if (chosen.size > NEARBY_CAP) {
    for (const place of [...sorted].reverse()) {
      if (chosen.size <= NEARBY_CAP) break;
      if (place.kind !== "maternity" && place.kind !== "midwife") chosen.delete(place.id);
    }
    for (const place of [...sorted].reverse()) {
      if (chosen.size <= NEARBY_CAP) break;
      chosen.delete(place.id);
    }
  }
  return sorted.filter(p => chosen.has(p.id));
}

/**
 * Small in-memory fixed-window rate limiter for Poth API routes.
 * Honest limit: on serverless each instance has its own memory, so this slows
 * abuse per instance; it is not a global quota. A shared store (or platform
 * rate limiting) is needed for a hard global limit.
 *
 * Shared-NAT rule (m14): many mothers can sit behind one hospital, clinic or
 * mobile-carrier IP, so a single tight per-IP limit punishes innocent people
 * for a neighbour's traffic. Routes therefore use createTwoTierRateLimiter:
 * a soft per-client limit (per signed-in user when the route knows the
 * verified user id, otherwise per IP) under a much higher per-IP ceiling
 * that only stops real floods from one address. Anonymous routes cannot
 * tell NAT neighbours apart, so for them the high IP ceiling is the limit;
 * that is deliberate, and the per-instance/global caveats above still apply.
 */
export function createRateLimiter(limit: number, windowMs: number) {
  const hits = new Map<string, { count: number; resetAt: number }>();
  return {
    /** Returns 0 when allowed, otherwise seconds to wait before retrying. */
    check(key: string, now = Date.now()): number {
      if (hits.size > 5000) {
        for (const [k, v] of hits) if (v.resetAt <= now) hits.delete(k);
        // Still oversized (a flood of distinct keys inside one window):
        // drop the oldest windows so memory stays bounded. Dropping a
        // window only ever resets that key's count early; it never blocks
        // anyone who was within their limit.
        while (hits.size > 10_000) {
          const oldest = hits.keys().next().value;
          if (oldest === undefined) break;
          hits.delete(oldest);
        }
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

function isIpAddress(value: string): boolean {
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(value)) {
    return value.split(".").every(part => Number(part) <= 255 && String(Number(part)) === part);
  }
  // IPv6 (zone ids and brackets are not accepted from proxy headers).
  if (value === "::1") return true;
  return value.includes(":") && /^[0-9a-f:]+$/i.test(value) && !value.startsWith(":");
}

/**
 * Best-effort client IP for rate limiting; never logged with coordinates.
 *
 * Spoofing: the FIRST x-forwarded-for entry is whatever the caller sent, so
 * it is never trusted here. The platform proxy appends the address it saw;
 * the LAST entry is the closest thing to that, and x-real-ip is set by the
 * platform edge itself, so it wins when present and well-formed. Behind no
 * trusted proxy these headers can still be forged — the limiter then only
 * slows honest abuse, which is why it is a soft limit, not a quota.
 */
export function clientKey(request: Request): string {
  const realIp = request.headers.get("x-real-ip")?.trim().toLowerCase();
  if (realIp && isIpAddress(realIp)) return `ip:${realIp}`;
  const forwarded = request.headers.get("x-forwarded-for")
    ?.split(",").map(part => part.trim().toLowerCase()).filter(Boolean);
  const last = forwarded?.[forwarded.length - 1];
  if (last && isIpAddress(last)) return `ip:${last}`;
  return "unknown-client";
}

/**
 * Rate-limit key for a VERIFIED signed-in user id (from readIdentity or
 * auth.getUser on the server — never from a request header or body).
 * Returns null for anything that is not a plausible id, so callers fall
 * back to the IP key instead of trusting a made-up value.
 */
export function userRateKey(userId: string | null | undefined): string | null {
  return userId && /^[A-Za-z0-9_-]{8,128}$/.test(userId) ? `user:${userId}` : null;
}

/** Single key for a request: the user when verified, otherwise the IP. */
export function rateLimitKey(request: Request, userId?: string | null): string {
  return userRateKey(userId) ?? clientKey(request);
}

/**
 * Two-tier limiter for shared NATs. A signed-in user is limited softly by
 * their own id (a neighbour on the same hospital Wi-Fi cannot use up their
 * allowance), while the whole IP still has a high ceiling against floods.
 * Anonymous traffic has no per-person key, so only the high IP ceiling
 * applies. The IP tier is checked first: when the ceiling is hit, the
 * user's own window is not charged for a request that never ran.
 */
export function createTwoTierRateLimiter(clientLimit: number, ipLimit: number, windowMs: number) {
  const clientLimiter = createRateLimiter(clientLimit, windowMs);
  const ipLimiter = createRateLimiter(Math.max(ipLimit, clientLimit), windowMs);
  const checkIp = (request: Request, now = Date.now()): number =>
    ipLimiter.check(clientKey(request), now);
  const checkUser = (userId?: string | null, now = Date.now()): number => {
    const userKey = userRateKey(userId);
    return userKey ? clientLimiter.check(userKey, now) : 0;
  };
  return {
    /** Returns 0 when allowed, otherwise seconds to wait before retrying. */
    check(request: Request, userId?: string | null, now = Date.now()): number {
      const ipRetry = checkIp(request, now);
      return ipRetry || checkUser(userId, now);
    },
    // Split checks for authenticated routes: charge the IP ceiling before
    // the (costlier) identity lookup so unauthenticated floods are slowed
    // first, then charge the verified user's own soft limit.
    checkIp,
    checkUser,
  };
}
