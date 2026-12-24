import { bdDistricts, type Division } from "./bdDistricts";
import { nearestDistrict } from "./districtCentres";
import { geoLabel } from "./geoLabels";
import {
  accessibilityFromTags, categoriesFromTags, coreNameTokens, coreNamesAgree, dedupePlaces, distanceInKm,
  insideBangladesh, type CareCategory, type OsmEntry,
} from "./nearbyCore";
import { normalizeBdPhones, normalizeDigits, truncateGraphemes } from "./poth-text";

export type AccessFeature = "wheelchair" | "accessibleToilet" | "hearingLoop";
export type ReportedAccess = "reported_available" | "reported_limited" | "reported_unavailable" | "unknown";
export type DirectoryPlace = {
  id: string; name: string; nameBn: string | null; kind: CareCategory;
  /** Extra categories this place also matches (e.g. a maternity hospital also matches "hospital"). */
  alsoKinds?: CareCategory[];
  /** True when an alsoKinds entry was inferred from the name, not from a map tag. */
  kindInferred?: boolean;
  /** Eye/dental/veterinary-only place: searchable, but demoted below general care. */
  specialtyOnly?: boolean;
  /** Other source ids for this same place (registry card merged with its
   *  community-map copy), so verified evidence attached to either id counts. */
  aliasIds?: string[];
  source: "registry" | "community"; sourceUrl: string; reviewedOn: string | null;
  division: string | null; district: string | null;
  /** True when district was estimated from coordinates (nearest district town), not from source data. */
  districtEstimated?: boolean;
  area: string | null;
  phone: string | null; email: string | null; website: string | null; hours: string | null;
  lat: number | null; lon: number | null;
  emergencyTagged?: boolean;
  accessibility: Record<AccessFeature, ReportedAccess>;
};
export type RegistryEntry = {
  id: number; code: string; name: string; nameBn: string; division: string; district: string;
  area: string | null; phone: string | null; email: string | null; reviewedOn: string;
  /** Optional in registry data; when absent the entry is a hospital (current DGHS import). */
  kind?: string;
  lat?: number | null; lon?: number | null;
};
export type DirectoryQuery = {
  q: string; division: string; district: string; kind: string; source: string; access: string; page: number;
  /** "name" = true A–Z across the whole result, "near" = nearest first. */
  sort?: string;
  /** Need chip that chose the kind (checkup/scan/birth/after/medicine). */
  intent?: string;
  /** Rounded centre the list is ranked from, when the client has one. */
  lat?: number | null; lon?: number | null;
};
export type AccessFilterInfo = {
  feature: AccessFeature;
  /** Every access need the filter required (feature is the first). */
  features?: AccessFeature[];
  reportedAvailable: number; reportedLimited: number; reportedUnavailable: number; unknown: number;
};
export type DirectoryResult = {
  places: DirectoryPlace[]; total: number; page: number; pageSize: number; pages: number;
  /** Page the caller asked for; differs from `page` when it was clamped into range. */
  requestedPage: number;
  registryCount: number; communityCount: number; unmappedDistrictCount: number;
  /** Present when an access filter was applied, so the UI can explain an empty result honestly. */
  accessFilter?: AccessFilterInfo;
  /** Present when the result needs an honest explanation (e.g. no reported access data at all). */
  notice?: { code: string; en: string; bn: string };
  /** True when a verified-evidence scan hit its safety cap, so the verified
   *  subset may be incomplete. Never silently truncated. */
  truncated?: boolean;
};
export const PAGE_SIZE = 20;
export const accessKeys: AccessFeature[] = ["wheelchair", "accessibleToilet", "hearingLoop"];
export const directoryKinds = ["hospital", "clinic", "maternity", "midwife", "doctor", "pharmacy"] as const;
export function text(value: unknown, limit = 300): string | null {
  if (typeof value !== "string") return null;
  const cleaned = value.replace(/[\u0000-\u001f\u007f]/g, " ").trim();
  // Grapheme-safe: never split a Bangla conjunct when truncating.
  return cleaned ? truncateGraphemes(cleaned, limit) : null;
}
export function normalizeSearch(value: string): string {
  // Bangla and Latin digits match each other ("২৫০" finds "250-bed" and the reverse).
  return normalizeDigits(value.normalize("NFKC")).toLocaleLowerCase()
    .replace(/[\u200b-\u200d\ufeff]/g, "").replace(/[’‘]/g, "'").replace(/\s+/g, " ").trim();
}
// One website rule across Poth: http and https links from source data are both
// shown (many facility sites are http-only); credential URLs are never shown.
export function safeWebsite(value: unknown): string | null {
  if (typeof value !== "string") return null;
  try { const url = new URL(value); return ["http:", "https:"].includes(url.protocol) && !url.username && !url.password && url.hostname.includes(".") ? url.href : null; } catch { return null; }
}
export function safePhone(value: unknown): string | null {
  const raw = text(value, 80);
  if (!raw) return null;
  // One phone rule across Poth: Bangla digits, two numbers separated by
  // "/" or ";", and an extension are handled; fake numbers are withheld.
  return normalizeBdPhones(raw);
}
function safeEmail(value: unknown): string | null {
  const email = text(value, 160);
  return email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : null;
}
const unknownAccess = (): DirectoryPlace["accessibility"] => ({ wheelchair: "unknown", accessibleToilet: "unknown", hearingLoop: "unknown" });
const aliases: Record<string, string> = { chittagong: "Chattogram", comilla: "Cumilla", barisal: "Barishal", bogra: "Bogura", jessore: "Jashore", nawabganj: "Chapainawabganj", "cox’s bazar": "Cox's Bazar" };
const districts = Object.values(bdDistricts).flatMap(values => [...values]);
function districtFromTag(value: unknown): string | null {
  const name = text(value, 100); if (!name) return null;
  const n = normalizeSearch(name).replace(/ district$/u, "");
  return districts.find(d => normalizeSearch(d) === n) ?? aliases[n] ?? null;
}
function divisionFor(district: string | null): Division | null {
  return (Object.keys(bdDistricts) as Division[]).find(d => (bdDistricts[d] as readonly string[]).includes(district ?? "")) ?? null;
}
export function buildDirectory(registry: readonly RegistryEntry[], entries: readonly OsmEntry[]): DirectoryPlace[] {
  // Registry fields are sanitized like community fields; nothing is trusted raw.
  const places: DirectoryPlace[] = registry
    .filter(r => r && Number.isSafeInteger(r.id) && r.id > 0 && text(r.name) &&
      districts.includes(r.district as typeof districts[number]) && divisionFor(r.district) === r.division)
    .map(r => {
      const lat = typeof r.lat === "number" && typeof r.lon === "number" && insideBangladesh({ lat: r.lat, lon: r.lon }) ? r.lat : null;
      const lon = lat === null ? null : (r.lon as number);
      return {
        id: `dghs/${r.id}`, name: text(r.name) as string, nameBn: text(r.nameBn),
        // Not forced to hospital when the registry data says otherwise.
        kind: (directoryKinds as readonly string[]).includes(r.kind ?? "") ? r.kind as CareCategory : "hospital",
        source: "registry" as const, sourceUrl: `https://hrm.dghs.gov.bd/public/facility-registry/facilities/${r.id}/profile`,
        reviewedOn: /^\d{4}-\d{2}-\d{2}$/.test(r.reviewedOn ?? "") ? r.reviewedOn : null,
        division: r.division, district: r.district, area: text(r.area), phone: safePhone(r.phone),
        email: safeEmail(r.email), website: null, hours: null, lat, lon, accessibility: unknownAccess(),
      };
    });
  const seen = new Set(places.map(p => p.id));
  const community: DirectoryPlace[] = [];
  for (const e of entries) {
    if (!e || !["node", "way", "relation"].includes(e.type ?? "") || !Number.isSafeInteger(e.id) || (e.id ?? 0) <= 0 || !e.tags || typeof e.tags !== "object") continue;
    const tags = Object.fromEntries(Object.entries(e.tags).filter((pair): pair is [string, string] => typeof pair[1] === "string"));
    if (["yes", "true", "1"].includes(tags.disused) || ["yes", "true", "1"].includes(tags.abandoned) || tags.access === "private") continue;
    const category = categoriesFromTags(tags); if (!category) continue;
    const lat = e.type === "node" ? e.lat : e.center?.lat;
    const lon = e.type === "node" ? e.lon : e.center?.lon;
    if (typeof lat !== "number" || typeof lon !== "number" || !insideBangladesh({ lat, lon })) continue;
    const id = `${e.type}/${e.id}`; if (seen.has(id)) continue; seen.add(id);
    // District from source tag when present; otherwise estimated from the mapped
    // position (nearest district town) and marked districtEstimated, so a district
    // filter no longer drops ~98% of community places. Border places can land in
    // the neighbouring district; the flag lets the UI say "approximate area".
    const taggedDistrict = districtFromTag(tags["addr:district"] || tags["is_in:district"]);
    const district = taggedDistrict ?? nearestDistrict({ lat, lon });
    const area = text(tags["addr:full"] || [tags["addr:housenumber"], tags["addr:street"], tags["addr:suburb"], tags["addr:city"]].filter(Boolean).join(", "));
    community.push({ id, name: text(tags["name:en"] || tags.name, 300) ?? "Unnamed community-mapped place", nameBn: text(tags["name:bn"], 300),
      kind: category.kind,
      ...(category.alsoKinds.length ? { alsoKinds: category.alsoKinds } : {}),
      ...(category.kindInferred ? { kindInferred: true } : {}),
      ...(category.specialtyOnly ? { specialtyOnly: true } : {}),
      source: "community", sourceUrl: `https://www.openstreetmap.org/${id}`, reviewedOn: null,
      division: divisionFor(district), district,
      ...(district && !taggedDistrict ? { districtEstimated: true } : {}),
      area, phone: safePhone(tags["contact:phone"] || tags.phone), email: null, website: safeWebsite(tags["contact:website"] || tags.website), hours: text(tags.opening_hours, 160), lat, lon,
      ...(tags.emergency === "yes" || tags.emergency === "designated" ? { emergencyTagged: true } : {}),
      accessibility: accessibilityFromTags(tags) });
  }
  // Same real place mapped twice (Bangla + English cards) becomes one card,
  // keeping the richer record. Registry copies merge below, on exact name.
  const richness = (p: DirectoryPlace) =>
    [p.phone, p.website, p.hours, p.area, p.nameBn].filter(Boolean).length +
    (p.emergencyTagged ? 1 : 0) +
    accessKeys.filter(k => p.accessibility[k] !== "unknown").length;
  const dedupedCommunity = dedupePlaces(community,
    p => p.lat === null || p.lon === null ? null
      : { name: p.name, nameBn: p.nameBn, kind: p.kind, alsoKinds: p.alsoKinds, lat: p.lat, lon: p.lon, phone: p.phone, address: p.area },
    richness,
    (keep, drop) => {
      // Only missing fields are filled: the kept card's own phone and mapped
      // point are never overwritten by the duplicate copy.
      keep.phone ??= drop.phone; keep.website ??= drop.website; keep.hours ??= drop.hours;
      keep.area ??= drop.area; keep.nameBn ??= drop.nameBn;
      if (/^unnamed/i.test(keep.name) && !/^unnamed/i.test(drop.name)) keep.name = drop.name;
      if (drop.kindInferred) keep.kindInferred = true;
      if (!drop.specialtyOnly) delete keep.specialtyOnly;
      keep.aliasIds = [...new Set([...(keep.aliasIds ?? []), drop.id, ...(drop.aliasIds ?? [])])];
      keep.emergencyTagged = keep.emergencyTagged || drop.emergencyTagged;
      if (keep.districtEstimated && drop.district && !drop.districtEstimated) {
        keep.district = drop.district; keep.division = drop.division; delete keep.districtEstimated;
      }
      for (const key of accessKeys) {
        if (keep.accessibility[key] === "unknown") keep.accessibility[key] = drop.accessibility[key];
      }
      if (drop.alsoKinds?.length) {
        keep.alsoKinds = [...new Set([...(keep.alsoKinds ?? []), ...drop.alsoKinds])].filter(k => k !== keep.kind);
        if (!keep.alsoKinds.length) delete keep.alsoKinds;
      }
    });
  // The same hospital can be in both the DGHS registry and the community
  // map. The map copy often carries a name variant ("Dhaka Medical College
  // Hospital, Government hospital, Secretariat Rd, Dhaka", "Chittagong
  // Medical College" for the Chattogram registry card), so an exact-name
  // rule left it as a second card. Merge on a core-name agreement in the
  // same district: core-equal, or one full name starting with the other at
  // a word boundary (the address-tail variant). A unit inside the hospital
  // ("Burn & Plastic Surgery Unit, …, Dhaka Medical College Hospital")
  // does not start with the hospital name and keeps its own card. Once the
  // registry card has a mapped point, further copies must also be near it
  // (within 1 km, the campus-copy distance) with no conflicting phone, so
  // a same-name branch across the district keeps its own card. The
  // registry card is kept and enriched; community ids survive as aliases
  // so verified evidence attached to either id still counts.
  const nameStartsWith = (longer: string, shorter: string) => {
    const [a, b] = [normalizeSearch(longer), normalizeSearch(shorter)];
    return b.length > 3 && a.startsWith(b) && (a.length === b.length || /[^\p{L}\p{N}]/u.test(a[b.length]));
  };
  const registryMatch = (place: DirectoryPlace): DirectoryPlace | undefined =>
    places.find(registryPlace => {
      if (registryPlace.district !== place.district) return false;
      const kindMatch = registryPlace.kind === place.kind ||
        (place.alsoKinds?.includes(registryPlace.kind) ?? false) ||
        (registryPlace.alsoKinds?.includes(place.kind) ?? false);
      if (!kindMatch) return false;
      const namesMatch = [place.name, place.nameBn].some(name => name &&
        [registryPlace.name, registryPlace.nameBn].some(other => other &&
          (coreNamesAgree(name, other) >= 1 || nameStartsWith(name, other) || nameStartsWith(other, name))));
      if (!namesMatch) return false;
      const digits = (phone: string | null) => phone?.replace(/\D/g, "").slice(-11) ?? "";
      if (digits(registryPlace.phone).length >= 9 && digits(place.phone).length >= 9 &&
          digits(registryPlace.phone) !== digits(place.phone)) return false;
      if (registryPlace.lat !== null && registryPlace.lon !== null &&
          place.lat !== null && place.lon !== null &&
          distanceInKm({ lat: registryPlace.lat, lon: registryPlace.lon },
            { lat: place.lat, lon: place.lon }) > 1) return false;
      return true;
    });
  const communityOnly: DirectoryPlace[] = [];
  for (const place of dedupedCommunity) {
    const registryPlace = registryMatch(place);
    if (!registryPlace) { communityOnly.push(place); continue; }
    registryPlace.lat ??= place.lat; registryPlace.lon ??= place.lon;
    registryPlace.phone ??= place.phone; registryPlace.website ??= place.website;
    registryPlace.hours ??= place.hours; registryPlace.area ??= place.area;
    registryPlace.nameBn ??= place.nameBn;
    registryPlace.emergencyTagged = registryPlace.emergencyTagged || place.emergencyTagged;
    for (const key of accessKeys) {
      if (registryPlace.accessibility[key] === "unknown") registryPlace.accessibility[key] = place.accessibility[key];
    }
    if (place.alsoKinds?.length) {
      registryPlace.alsoKinds = [...new Set([...(registryPlace.alsoKinds ?? []), ...place.alsoKinds])]
        .filter(k => k !== registryPlace.kind);
      if (!registryPlace.alsoKinds.length) delete registryPlace.alsoKinds;
    }
    if (place.kindInferred) registryPlace.kindInferred = true;
    if (!place.specialtyOnly) delete registryPlace.specialtyOnly;
    registryPlace.aliasIds = [...new Set([...(registryPlace.aliasIds ?? []), place.id, ...(place.aliasIds ?? [])])];
  }
  return [...places, ...communityOnly]
    .sort((a, b) => (a.source === b.source ? 0 : a.source === "registry" ? -1 : 1) || a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
}
export const directoryIntents = ["checkup", "scan", "birth", "after", "medicine"] as const;
export function parseDirectoryQuery(params: URLSearchParams): DirectoryQuery | null {
  const allowed = ["q", "division", "district", "kind", "source", "access", "page", "sort", "intent", "lat", "lon"];
  for (const key of params.keys()) if (!allowed.includes(key) || params.getAll(key).length !== 1) return null;
  const q = (params.get("q") ?? "").trim(), division = params.get("division") ?? "", district = params.get("district") ?? "";
  const kind = params.get("kind") ?? "", source = params.get("source") ?? "", accessibility = params.get("access") ?? "";
  const sort = params.get("sort") ?? "", intent = params.get("intent") ?? "";
  // Ranking centre: both coordinates or neither, inside Bangladesh, and only
  // the rounded precision the client sends (never a precise point).
  const rawLat = params.get("lat"), rawLon = params.get("lon");
  const lat = rawLat === null ? null : Number(rawLat);
  const lon = rawLon === null ? null : Number(rawLon);
  if ((rawLat === null) !== (rawLon === null) ||
      (lat !== null && (!/^-?\d{1,3}(\.\d{1,3})?$/.test(rawLat ?? "") ||
        !/^-?\d{1,3}(\.\d{1,3})?$/.test(rawLon ?? "") ||
        !insideBangladesh({ lat, lon: lon as number }))) ||
      (sort && !["name", "near"].includes(sort)) ||
      (intent && !(directoryIntents as readonly string[]).includes(intent))) return null;
  // Page may be typed with Bangla digits.
  const rawPage = normalizeDigits(params.get("page") ?? "1");
  if (q.length > 120 || (division && !Object.keys(bdDistricts).includes(division)) || (district && !districts.includes(district as typeof districts[number])) ||
    (division && district && divisionFor(district) !== division) || (kind && !(directoryKinds as readonly string[]).includes(kind)) ||
    (source && !["registry", "community"].includes(source)) ||
    (accessibility && (accessibility.split(",").length > accessKeys.length ||
      new Set(accessibility.split(",")).size !== accessibility.split(",").length ||
      accessibility.split(",").some(key => !accessKeys.includes(key as AccessFeature)))) ||
    !/^[1-9]\d{0,5}$/.test(rawPage)) return null;
  return { q, division, district, kind, source, access: accessibility, page: Number(rawPage),
    ...(sort ? { sort } : {}), ...(intent ? { intent } : {}),
    ...(lat !== null ? { lat, lon } : {}) };
}

// Common Bangla/English equivalents and spellings, so a mother searching in one
// script still finds places named in the other. Deliberately small and safe.
export const SEARCH_SYNONYMS: Record<string, string[]> = {
  hospital: ["হাসপাতাল"], "হাসপাতাল": ["hospital"],
  clinic: ["ক্লিনিক"], "ক্লিনিক": ["clinic"],
  maternity: ["ম্যাটারনিটি", "মেটারনিটি", "মেটার্নিটি", "মাতৃ"],
  "ম্যাটারনিটি": ["maternity"], "মেটারনিটি": ["maternity"], "মেটার্নিটি": ["maternity"],
  metarnity: ["maternity", "ম্যাটারনিটি"],
  centre: ["center", "সেন্টার"], center: ["centre", "সেন্টার"], "সেন্টার": ["centre", "center"],
  pharmacy: ["ফার্মেসি", "ওষুধ"], "ফার্মেসি": ["pharmacy"], "ওষুধ": ["pharmacy"],
  doctor: ["ডাক্তার", "চিকিৎসক"], "ডাক্তার": ["doctor"], "চিকিৎসক": ["doctor"],
  midwife: ["ধাত্রী"], "ধাত্রী": ["midwife"],
  medical: ["মেডিকেল"], "মেডিকেল": ["medical"],
  college: ["কলেজ", "collage"], "কলেজ": ["college"], collage: ["college", "কলেজ"],
  chittagong: ["chattogram", "চট্টগ্রাম"], comilla: ["cumilla", "কুমিল্লা"],
  barisal: ["barishal", "বরিশাল"], bogra: ["bogura", "বগুড়া"], jessore: ["jashore", "যশোর"],
  dhaka: ["ঢাকা"], "ঢাকা": ["dhaka"],
};
function withinOneEdit(a: string, b: string): boolean {
  if (Math.abs(a.length - b.length) > 1 || a[0] !== b[0]) return false;
  let i = 0, j = 0, edits = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) { i++; j++; continue; }
    if (++edits > 1) return false;
    if (a.length > b.length) i++;
    else if (b.length > a.length) j++;
    else { i++; j++; }
  }
  return edits + (a.length - i) + (b.length - j) <= 1;
}
const KIND_WORDS: Record<CareCategory, string> = {
  hospital: "hospital হাসপাতাল", clinic: "clinic ক্লিনিক", maternity: "maternity ম্যাটারনিটি",
  midwife: "midwife ধাত্রী", doctor: "doctor ডাক্তার চিকিৎসক", pharmacy: "pharmacy ফার্মেসি",
};
const haystackCache = new WeakMap<DirectoryPlace, { text: string; tokens: string[] }>();
function haystack(place: DirectoryPlace): { text: string; tokens: string[] } {
  let cached = haystackCache.get(place);
  if (!cached) {
    // Kind words are searchable too: typing the full name "…Medical College
    // Hospital" must not drop a hospital whose mapped name ends at "College".
    const raw = [place.name, place.nameBn ?? "", place.area ?? "", place.district ?? "", place.division ?? "",
      KIND_WORDS[place.kind], ...(place.alsoKinds ?? []).map(kind => KIND_WORDS[kind]),
      place.district ? geoLabel(place.district, "bn") : "",
      place.division ? geoLabel(place.division, "bn") : ""].join(" ");
    const normalized = normalizeSearch(raw);
    cached = { text: normalized, tokens: normalized.split(/[^\p{L}\p{N}]+/u).filter(Boolean) };
    haystackCache.set(place, cached);
  }
  return cached;
}
function needleMatches(needle: string, place: DirectoryPlace): boolean {
  const { text: hay, tokens } = haystack(place);
  if (hay.includes(needle)) return true;
  for (const synonym of SEARCH_SYNONYMS[needle] ?? []) if (hay.includes(synonym)) return true;
  // Tolerate one typing mistake in longer Latin words ("hospitel", "gazipur" variants).
  if (needle.length >= 5 && /^[a-z]+$/.test(needle)) {
    return tokens.some(token => token.length >= 5 && withinOneEdit(needle, token));
  }
  return false;
}

/** Access needs named by a query ("wheelchair,hearingLoop"), validated. */
export function accessFeaturesOf(query: DirectoryQuery): AccessFeature[] {
  return query.access.split(",").filter((key): key is AccessFeature =>
    accessKeys.includes(key as AccessFeature));
}

/**
 * Whether a place matches every non-access part of a query. The facilities
 * route uses this to count access/verified availability within the mother's
 * other filters, instead of reporting a whole-directory number beside a
 * district-filtered empty result.
 */
/** She searched for a narrow specialty herself, so specialty places stay. */
export function queryMentionsSpecialty(q: string): boolean {
  return /eye|dental|tooth|veterinary|dermatolog|skin|laser|aesthetic|cosmetic|rehabilitation|physiotherap|চক্ষু|ডেন্টাল|দাঁত|পশু|চর্ম|ত্বক|লেজার|ফিজিওথেরাপি|পুনর্বাসন/iu.test(q);
}

export function matchesDirectoryQuery(place: DirectoryPlace, query: DirectoryQuery): boolean {
  const needles = normalizeSearch(query.q).split(" ").filter(Boolean);
  return (!query.division || place.division === query.division) &&
    (!query.district || place.district === query.district) &&
    (!query.kind || place.kind === query.kind ||
      (place.alsoKinds?.includes(query.kind as CareCategory) ?? false)) &&
    (!query.source || place.source === query.source) &&
    // A need chip (check-up / scan / birth / after-birth) is a maternal-care
    // need: a dermatology/laser/dental/rehab-only place does not answer it
    // and is removed, not just demoted, unless she searched that specialty
    // by name. Without a chip the place stays findable by type/search.
    (!query.intent || query.intent === "medicine" || !place.specialtyOnly ||
      queryMentionsSpecialty(query.q)) &&
    needles.every(n => needleMatches(n, place));
}

/** Junk names ("__", bare coordinates) and specialty-only places sink below
 *  general care unless she searched for that specialty herself. */
function orderScore(place: DirectoryPlace, query: DirectoryQuery): number {
  const name = place.name.trim();
  if (/^[_\s(]/.test(name) || /^[\d০-৯]+(?:[.。,][\d০-৯]+)?\s*[, ]\s*[\d০-৯]/.test(name) ||
      !/[a-zA-Z\u0980-\u09FF]/.test(name)) return 2;
  if (place.specialtyOnly && query.kind !== "pharmacy" && !queryMentionsSpecialty(query.q)) return 1;
  return 0;
}

function tokenMatches(needle: string, token: string): boolean {
  return needle === token || (SEARCH_SYNONYMS[needle]?.includes(token) ?? false) ||
    (SEARCH_SYNONYMS[token]?.includes(needle) ?? false);
}
/**
 * How well a place answers the words she typed, best first:
 * 0 exact name, 1 the name starts with her words ("Dhaka Medical College…",
 * "ঢাকা মেডিকেল…", "Holy Family Red Crescent…"), 2 the same core name
 * ("Green Life" / "Green Life Medical College"), 3 every word in the name,
 * 4 some words in the name, 5 words only in area/district/type.
 * An exact/near-exact name therefore outranks every nearer "…Medical
 * College…" and every place that merely sits in Dhaka district, while
 * same-name branches in one tier are ordered by distance. Shared with the
 * client, which merges nearby cards into the same list and must not
 * prepend them over an exact match.
 */
export function searchRelevance(place: { name: string; nameBn: string | null }, q: string): number {
  const query = normalizeSearch(q);
  if (!query) return 0;
  const needles = query.split(" ").filter(Boolean);
  const names = [place.name, place.nameBn].filter((name): name is string => Boolean(name));
  let best = 5;
  for (const name of names) {
    const normalized = normalizeSearch(name);
    if (normalized === query) return 0;
    const tokens = normalized.split(/[^\p{L}\p{N}]+/u).filter(Boolean);
    if (normalized.startsWith(query) &&
        (normalized.length === query.length || /[^\p{L}\p{N}]/u.test(normalized[query.length]))) {
      best = Math.min(best, 1);
    }
    const [coreName, coreQuery] = [coreNameTokens(name), coreNameTokens(q)];
    if (coreQuery.size >= 2 && coreName.size === coreQuery.size &&
        [...coreQuery].every(token => coreName.has(token))) best = Math.min(best, 2);
    if (needles.every(needle => tokens.some(token => tokenMatches(needle, token)))) {
      best = Math.min(best, 3);
    } else if (needles.some(needle => tokens.some(token => tokenMatches(needle, token)))) {
      best = Math.min(best, 4);
    }
  }
  return best;
}

export function searchDirectory(places: readonly DirectoryPlace[], query: DirectoryQuery): DirectoryResult {
  const features = accessFeaturesOf(query);
  const withinOtherFilters = places.filter(p => matchesDirectoryQuery(p, query));
  // Ticking an access need really filters: only places reported (or, via the
  // route's evidence merge, verified) available or limited for EVERY ticked
  // need stay. Unknown and reported-unavailable places are removed, so the
  // count she sees is the count that matches her need.
  const centre = typeof query.lat === "number" && typeof query.lon === "number"
    ? { lat: query.lat, lon: query.lon } : null;
  const pharmacyDemoted = (place: DirectoryPlace) =>
    !query.kind && query.intent !== "medicine" && place.kind === "pharmacy" &&
    !/pharmacy|medicine|ফার্মেসি|ওষুধ/iu.test(query.q) ? 1 : 0;
  const matches = withinOtherFilters
    .filter(p => features.every(feature =>
      p.accessibility[feature] === "reported_available" ||
      p.accessibility[feature] === "reported_limited"))
    .map((place, index) => ({
      place, index,
      score: orderScore(place, query),
      relevance: searchRelevance(place, query.q),
      pharmacy: pharmacyDemoted(place),
      distanceKm: centre && place.lat !== null && place.lon !== null
        ? distanceInKm(centre, { lat: place.lat, lon: place.lon }) : Infinity,
    }))
    .sort((a, b) => {
      // Name sort is a true A–Z over the whole result before pagination,
      // junk names last; it is never "directory page, then nearby appended".
      if (query.sort === "name") {
        return (a.score === 2 ? 1 : 0) - (b.score === 2 ? 1 : 0) ||
          a.place.name.localeCompare(b.place.name) || a.place.id.localeCompare(b.place.id);
      }
      if (query.sort === "near") {
        return a.score - b.score || a.distanceKm - b.distanceKm ||
          a.relevance - b.relevance || a.index - b.index;
      }
      // Default: what she typed first (exact name above all), then general
      // care over specialty-only/pharmacy cards, then nearest to the centre
      // she is looking from — the first page is nearby relevant care, not a
      // nationwide alphabetical mix. Without a centre the directory order
      // (registry first, then A–Z) is kept inside each tier.
      return a.relevance - b.relevance || a.score - b.score || a.pharmacy - b.pharmacy ||
        a.distanceKm - b.distanceKm || a.index - b.index;
    })
    .map(entry => entry.place);
  const pages = Math.max(1, Math.ceil(matches.length / PAGE_SIZE));
  const page = Math.min(query.page, pages);
  const result: DirectoryResult = { places: matches.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE), total: matches.length, page, pageSize: PAGE_SIZE, pages,
    requestedPage: query.page,
    registryCount: places.filter(p => p.source === "registry").length, communityCount: places.filter(p => p.source === "community").length,
    unmappedDistrictCount: places.filter(p => !p.district).length };
  if (features.length) {
    // Counts describe the places inside her other filters (district, type,
    // search words), never the whole directory beside a filtered empty list.
    const counts: AccessFilterInfo = { feature: features[0], features,
      reportedAvailable: 0, reportedLimited: 0, reportedUnavailable: 0, unknown: 0 };
    for (const p of withinOtherFilters) {
      const values = features.map(feature => p.accessibility[feature]);
      if (values.every(value => value === "reported_available")) counts.reportedAvailable++;
      else if (values.every(value => value === "reported_available" || value === "reported_limited")) counts.reportedLimited++;
      else if (values.some(value => value === "reported_unavailable")) counts.reportedUnavailable++;
      else counts.unknown++;
    }
    result.accessFilter = counts;
    if (matches.length === 0) {
      const narrowed = Boolean(query.q || query.division || query.district || query.kind || query.source);
      result.notice = counts.reportedAvailable + counts.reportedLimited === 0
        ? { code: "no-reported-access-data",
            en: narrowed
              ? "No place matching these filters has reported information for this access need yet, so the list is empty. That does not mean no place has it — remove a filter, or phone a place to confirm."
              : "No place in this list has reported information for this access need yet, so the list is empty. That does not mean no place has it — please phone the place to confirm.",
            bn: narrowed
              ? "এই ফিল্টারে মেলা কোনো জায়গার জন্যই এই প্রবেশ-সুবিধার তথ্য এখনো জানা নেই, তাই তালিকা খালি। তার মানে এই নয় যে কোথাও সুবিধাটি নেই — একটি ফিল্টার তুলুন, অথবা ফোন করে নিশ্চিত করুন।"
              : "এই তালিকার কোনো জায়গার জন্যই এই প্রবেশ-সুবিধার তথ্য এখনো জানা নেই, তাই তালিকা খালি। তার মানে এই নয় যে কোথাও সুবিধাটি নেই — ফোন করে নিশ্চিত করুন।" }
        : { code: "access-filter-empty",
            en: "No place matches all of these filters together. Try removing one filter, or phone a place to confirm its access.",
            bn: "সব ফিল্টার একসঙ্গে মিলিয়ে কোনো জায়গা পাওয়া যায়নি। একটি ফিল্টার তুলে দেখুন, অথবা ফোন করে প্রবেশ-সুবিধা নিশ্চিত করুন।" };
    }
  }
  return result;
}
