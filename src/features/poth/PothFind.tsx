"use client";

import { useEffect, useRef, useState, type FormEvent, type MouseEvent } from "react";
import { Accessibility, BadgeCheck, Bath, Clock3, Ear, Info, List, LocateFixed, Map as MapIcon, MapPin, Search, Siren, SlidersHorizontal } from "lucide-react";
import { AppDialog } from "@/components/ui/AppDialog";
import { Checkbox } from "@/components/ui/checkbox";
import { discoveryResponseSchema } from "@/lib/contracts/poth-discovery";
import { nearbyResponseSchema } from "@/lib/contracts/poth-current";
import { subscribeVoiceHandoff, takeVoiceHandoff } from "@/features/voice/voice-handoff";
import { bdDistricts, divisionNames, type Division } from "./bdDistricts";
import { accessKeys, directoryKinds, normalizeSearch, queryMentionsSpecialty, searchRelevance, SEARCH_SYNONYMS, type AccessFeature } from "./directoryCore";
import { geoLabel } from "./geoLabels";
import { ALLOWED_RADII, fillUnknownAccess, insideBangladesh, isSamePlace, type CarePlace, type GeoPoint } from "./nearbyCore";
import { needQuestions, parsePothIntent, type PothNeed } from "./poth-intent";
import { normalizeDigits, parseCoordinate } from "./poth-text";
import { TileMap, pothMapCities } from "./PothNearbyMap";
import { centreFor } from "./districtCentres";
import { PothMapLibre, type MapProvider } from "./PothMapLibre";
import { PothMicButton } from "./PothMicButton";
import { PothCareCoverage } from "./PothCareCoverage";
import { accessNames, kindNames, PlaceRow, usePothEvidence, type PlaceEvidence, type PothCopy } from "./PothPlace";
import { mergePlaces, type ResultPlace } from "./poth-plan";
import styles from "./poth.module.css";

export type UpdatePothUrl = (next: Record<string, string>, replace?: boolean) => void;

const intentChips = [
  ["checkup", "Check-up", "চেকআপ", "doctor", "", "🩺"],
  ["scan", "Scan or test", "স্ক্যান বা পরীক্ষা", "clinic", "", "📋"],
  ["birth", "Birth place", "প্রসবের স্থান", "maternity", "delivery", "🏥"],
  ["after", "After birth & baby", "প্রসবের পর ও শিশু", "maternity", "newborn", "👶"],
  ["medicine", "Medicine", "ওষুধ", "pharmacy", "", "💊"],
] as const;
const filterKeys = ["division", "area", "kinds", "access", "verified", "src", "h24", "emerg", "radius", "intent", "need"];
/** Keys a private (voice) search keeps off the URL. */
const privateKeys = ["q", ...filterKeys];
const defaultCentre = pothMapCities[0];
const allDistricts = Object.values(bdDistricts).flat().sort();
const needLabels: Record<PothNeed, [string, string]> = {
  night: ["night delivery", "রাতে ডেলিভারি"], delivery: ["delivery", "প্রসব"], caesarean: ["caesarean", "সিজার"],
  blood: ["blood", "রক্ত"], newborn: ["newborn unit", "নবজাতক ইউনিট"],
};

export function readNeeds(value: string): PothNeed[] {
  return value.split(",").filter((item): item is PothNeed => Object.hasOwn(needQuestions, item));
}

/** Round a point to ~100 m before it leaves the device. */
const roundPoint = (point: GeoPoint): GeoPoint => ({
  lat: Math.round(point.lat * 1000) / 1000,
  lon: Math.round(point.lon * 1000) / 1000,
});

/** Both digit forms of a search term, so "১২৩" finds "123" and the reverse. */
function termVariants(term: string): string[] {
  const latin = normalizeDigits(term);
  const bangla = latin.replace(/[0-9]/g, digit => "০১২৩৪৫৬৭৮৯"[Number(digit)]);
  return [...new Set([term, latin, bangla])];
}

/**
 * The same place can arrive twice from different sources (directory copy +
 * live map copy under different ids). Collapse only a conservative
 * same-place match — same kind, within 60 m, shared identity signal, the
 * same rule the server uses. Same name in the same district is NOT enough:
 * chains have branches, and a branch must never disappear into another.
 * The kept card's own phone and map point are never overwritten.
 */
function dedupePlaces(places: ResultPlace[]): ResultPlace[] {
  const kept: ResultPlace[] = [];
  const fields = (place: ResultPlace) => place.lat === null || place.lon === null ? null : {
    name: place.name, nameBn: place.nameBn, kind: place.kind, alsoKinds: place.alsoKinds,
    lat: place.lat, lon: place.lon, phone: place.phone, address: place.area,
  };
  for (const place of places) {
    const duplicate = kept.find(other => other.id === place.id ||
      (place.aliasIds?.includes(other.id) ?? false) ||
      (other.aliasIds?.includes(place.id) ?? false) ||
      (() => { const a = fields(other); const b = fields(place); return Boolean(a && b && isSamePlace(a, b)); })());
    if (!duplicate) { kept.push({ ...place }); continue; }
    duplicate.phone ??= place.phone;
    duplicate.website ??= place.website;
    duplicate.hours ??= place.hours;
    duplicate.area ??= place.area;
    duplicate.nameBn ??= place.nameBn;
    duplicate.lat ??= place.lat;
    duplicate.lon ??= place.lon;
    duplicate.distanceKm ??= place.distanceKm;
    if (/^unnamed/i.test(duplicate.name) && !/^unnamed/i.test(place.name)) duplicate.name = place.name;
    if (place.kindInferred) duplicate.kindInferred = true;
    if (!place.specialtyOnly) delete duplicate.specialtyOnly;
    duplicate.emergencyTagged = duplicate.emergencyTagged || place.emergencyTagged;
    if (place.alsoKinds?.length) {
      duplicate.alsoKinds = [...new Set([...(duplicate.alsoKinds ?? []), ...place.alsoKinds])]
        .filter(k => k !== duplicate.kind);
      if (!duplicate.alsoKinds.length) delete duplicate.alsoKinds;
    }
    duplicate.aliasIds = [...new Set([...(duplicate.aliasIds ?? []), place.id, ...(place.aliasIds ?? [])])]
      .filter(id => id !== duplicate.id);
    if (!duplicate.aliasIds.length) delete duplicate.aliasIds;
    for (const key of accessKeys) {
      if (duplicate.accessibility[key] === "unknown") duplicate.accessibility[key] = place.accessibility[key];
    }
  }
  return kept;
}

/**
 * mergePlaces (poth-plan) drops a nearby-only place's Bangla name, alsoKinds
 * and kindInferred. Restore them from the nearby copy here so a maternity
 * hospital found nearby keeps its cross-kind match and Bangla name on the
 * card, in search, and in a saved snapshot.
 */
function enrichFromNearby(places: ResultPlace[], nearby: CarePlace[]): ResultPlace[] {
  const byId = new Map(nearby.map(place => [place.id, place]));
  return places.map(place => {
    const copy = byId.get(place.id);
    if (!copy) return place;
    const alsoKinds = [...new Set([...(place.alsoKinds ?? []), ...(copy.alsoKinds ?? [])])]
      .filter(k => k !== place.kind);
    return {
      ...place,
      // Reported OSM access tags on the nearby copy show on the card too.
      accessibility: fillUnknownAccess(place.accessibility, copy.accessibility),
      nameBn: place.nameBn ?? copy.nameBn ?? null,
      ...(alsoKinds.length ? { alsoKinds } : {}),
      ...(place.kindInferred || copy.kindInferred ? { kindInferred: true } : {}),
      ...(place.specialtyOnly || copy.specialtyOnly ? { specialtyOnly: true } : {}),
    };
  });
}

/** A pin label is a place name or an honest "unnamed …", never coordinates. */
function pinName(place: ResultPlace, language: "bn" | "en", t: PothCopy): string {
  const name = (language === "bn" ? place.nameBn : null) ?? place.name;
  const coordinateName = /^[\d০-৯]+(?:[.。,][\d০-৯]+)?\s*[, ]\s*[\d০-৯]+(?:[.。,][\d০-৯]+)?$/.test(name.trim());
  if (coordinateName || /^unnamed/i.test(name.trim())) {
    return t(`Unnamed ${kindNames[place.kind].en.toLowerCase()} (map point only)`,
      `নামহীন ${kindNames[place.kind].bn} (শুধু মানচিত্রের বিন্দু)`);
  }
  return name;
}

/** Names that are really junk ("__", "(…", bare coordinates) sort last. */
function junkScore(name: string): number {
  const trimmed = name.trim();
  if (/^[_\s(]/.test(trimmed)) return 2;
  if (/^[\d০-৯]+(?:[.。,][\d০-৯]+)?\s*[, ]\s*[\d০-৯]/.test(trimmed)) return 2;
  if (!/[a-zA-Z\u0980-\u09FF]/.test(trimmed)) return 1;
  return 0;
}

function usePothSource<T>(url: string, parse: (data: unknown) => T, retry: number) {
  const [state, setState] = useState<{ url: string; retry: number; data?: T; lastData?: T }>({ url: "", retry: 0 });
  useEffect(() => {
    if (!url) return;
    const controller = new AbortController();
    const timeout = window.setTimeout(() => { setState(previous => ({ url, retry, lastData: previous.lastData })); controller.abort(); }, 24_000);
    void fetch(url, { signal: controller.signal }).then(async response => {
      if (!response.ok) throw new Error("Poth data unavailable");
      const data = parse(await response.json());
      if (!controller.signal.aborted) setState(previous => ({ url, retry, data, lastData: data ?? previous.lastData }));
    }).catch(() => {
      if (!controller.signal.aborted) setState(previous => ({ url, retry, lastData: previous.lastData }));
    }).finally(() => window.clearTimeout(timeout));
    return () => { controller.abort(); window.clearTimeout(timeout); };
  }, [url, parse, retry]);
  const ready = state.url === url && state.retry === retry;
  const busy = Boolean(url && !ready);
  return {
    // While a new request runs, the previous answer stays visible but is
    // flagged stale so the UI can dim it instead of passing it off as new.
    data: url ? (ready ? state.data : state.lastData) : undefined,
    busy,
    stale: busy && state.lastData !== undefined,
    error: Boolean(url && ready && !state.data),
  };
}

type AreaDraft = { division: string; area: string; lat: string; lon: string };
type FilterDraft = { access: string[]; verified: boolean; h24: boolean; emerg: boolean; kind: string; src: string; radius: number };
type LocationStatus = "waiting" | "denied" | "unavailable" | "timeout" | "outside" | "unsupported" | null;

export function PothFind({ params, update, t, language, afterBirth = false, visible, saved, onSave, onOpen, onVoiceNeeds, mapKey }: {
  params: URLSearchParams; update: UpdatePothUrl; t: PothCopy; language: "bn" | "en"; afterBirth?: boolean; visible: boolean; mapKey: string;
  saved: readonly ResultPlace[]; onSave: (place: ResultPlace) => void;
  onOpen: (place: ResultPlace, trigger: HTMLElement) => void;
  onVoiceNeeds: (needs: PothNeed[], reveal?: boolean) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const [privateFilters, setPrivateFilters] = useState<Record<string, string> | null>(null);
  const [position, setPosition] = useState<GeoPoint | null>(null);
  const [livePoint, setLivePoint] = useState("");
  const [retry, setRetry] = useState(0);
  const [overlay, setOverlay] = useState<"area" | "filters" | "types" | null>(null);
  const [areaDraft, setAreaDraft] = useState<AreaDraft>({ division: "", area: "", lat: "", lon: "" });
  const [filterDraft, setFilterDraft] = useState<FilterDraft>({ access: [], verified: false, h24: false, emerg: false, kind: "", src: "", radius: 5000 });
  const [coordError, setCoordError] = useState<string | null>(null);
  const [filterNote, setFilterNote] = useState("");
  const [locationStatus, setLocationStatus] = useState<LocationStatus>(null);
  const [tilesFailed, setTilesFailed] = useState(false);
  // Map fallback chain: MapTiler (needs a valid key), then free OpenFreeMap tiles, then simple raster tiles.
  const [failedProviders, setFailedProviders] = useState<MapProvider[]>([]);
  const [highlighted, setHighlighted] = useState<string | null>(null);
  const [nearbyWindow, setNearbyWindow] = useState<{ key: string; limit: number }>({ key: "", limit: 10 });
  const [evidenceState, setEvidenceState] = useState<"loading" | "ready" | "error">("ready");
  const [evidenceRetry, setEvidenceRetry] = useState(0);
  // Which evidence request has settled, so "loading" is derived from the
  // current candidate set instead of flashing an empty list before the
  // evidence effect runs.
  const [evidenceSettled, setEvidenceSettled] = useState<{ key: string; state: string }>({ key: "", state: "ready" });
  const evidenceKeyRef = useRef("");
  const privateFiltersRef = useRef<Record<string, string> | null>(null);
  // One honest note when this device has no voice for the UI language,
  // instead of a disabled "listen" button repeated on every card.
  const [voiceUnavailable, setVoiceUnavailable] = useState(false);
  const [intentNotice, setIntentNotice] = useState<string[]>([]);
  const locationRevision = useRef(0);
  const areaButton = useRef<HTMLButtonElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const searchField = useRef<HTMLInputElement>(null);
  const get = (key: string) => privateFilters?.[key] ?? params.get(key) ?? "";
  const q = get("q").slice(0, 120);
  const rawDivision = get("division");
  const division = Object.hasOwn(bdDistricts, rawDivision) ? rawDivision as Division : "";
  const districts = division ? [...bdDistricts[division]] : allDistricts;
  const area = districts.find(item => item === get("area")) ?? "";
  const kind = directoryKinds.find(item => item === get("kinds")) ?? "";
  const access = get("access").split(",").filter(item => accessKeys.some(key => key === item)) as (typeof accessKeys)[number][];
  const src = ["registry", "community"].find(item => item === get("src")) ?? "";
  const radius = ALLOWED_RADII.find(item => item === Number(get("radius"))) ?? 5000;
  const view = get("view") === "map" ? "map" : "list";
  const page = /^[1-9]\d{0,4}$/.test(get("page")) ? get("page") : "1";
  const needs = readNeeds(get("need"));
  const verified = get("verified") === "1";
  const intent = get("intent");
  // After birth, Find starts on "After birth & baby" instead of
  // "Everything" — once, and only when she has not already chosen a
  // filter or typed a search. Tapping "Everything" afterwards sticks:
  // the ref never lets this re-apply.
  const stageDefaultApplied = useRef(false);
  useEffect(() => {
    if (!afterBirth || stageDefaultApplied.current) return;
    stageDefaultApplied.current = true;
    if (privateFilters || intent || kind || needs.length || q) return;
    update({ intent: "after", kinds: "maternity", need: "newborn", page: "" }, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- one-time stage default; later choices are hers
  }, [afterBirth]);
  const order = get("sort");
  // Every district (and each division, via its namesake district town) has a map centre.
  const city = area || division ? centreFor(area || division) : null;
  const centre = position ?? city ?? (area || division ? null : defaultCentre);
  const effectiveRef = useRef<Record<string, string>>({});
  useEffect(() => {
    effectiveRef.current = Object.fromEntries(privateKeys.map(key => [key, get(key)]));
    privateFiltersRef.current = privateFilters;
  });
  useEffect(() => {
    let cancelled = false;
    const check = () => {
      if (cancelled) return;
      try {
        if (window.localStorage.getItem("prohor-cartesia-cloud-consent-v1") === "yes") {
          setVoiceUnavailable(false); return;
        }
        const synthesis = window.speechSynthesis;
        if (!synthesis) { setVoiceUnavailable(true); return; }
        const voices = synthesis.getVoices();
        if (voices.length) {
          setVoiceUnavailable(!voices.some(voice =>
            voice.lang.toLowerCase().startsWith(language === "bn" ? "bn" : "en")));
        }
      } catch { /* voice note is best-effort */ }
    };
    check();
    window.speechSynthesis?.addEventListener?.("voiceschanged", check);
    const timer = window.setTimeout(check, 1500);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      window.speechSynthesis?.removeEventListener?.("voiceschanged", check);
    };
  }, [language]);

  const directory = usePothSource<ReturnType<typeof discoveryResponseSchema.parse>>(
    "/api/poth/facilities?" + new URLSearchParams({ view: "discovery", q, division, district: area, kind, source: src, page,
      ...(get("h24") === "1" ? { h24: "1" } : {}), ...(get("emerg") === "1" ? { emerg: "1" } : {}),
      ...(verified ? { verified: "1" } : {}),
      // The need chip, the chosen sort and the rounded centre go to the
      // server, which filters/ranks the whole directory before pagination:
      // a need chip never surfaces a dermatology/laser-only place, name
      // sort is a true A–Z, and the default first page is nearby relevant
      // care instead of a nationwide alphabetical mix.
      ...(["checkup", "scan", "birth", "after", "medicine"].includes(intent) ? { intent } : {}),
      ...(order === "name" || order === "near" ? { sort: order } : {}),
      ...(centre ? { lat: centre.lat.toFixed(3), lon: centre.lon.toFixed(3) } : {}),
      // Ticked access needs go to the server, which filters the whole
      // directory before pagination — not just the loaded page.
      ...(access.length ? { access: access.join(",") } : {}),
    }),
    discoveryResponseSchema.parse, retry,
  );
  const pointKey = centre ? [centre.lat, centre.lon, radius].join(",") : "";
  const nearbyUrl = centre && src !== "registry"
    ? "/api/poth/nearby?" + new URLSearchParams({
        lat: centre.lat.toFixed(3), lon: centre.lon.toFixed(3), radius: String(radius),
        ...(kind ? { kind } : {}),
        mode: livePoint === pointKey ? "live" : "snapshot" })
    : "";
  const nearby = usePothSource(nearbyUrl, nearbyResponseSchema.parse, retry);
  const names = normalizeSearch(q).split(" ").filter(Boolean);
  // Nearby places obey the same filters as the directory: kind through
  // alsoKinds (a maternity hospital matches "hospital"), Bangla name and
  // synonyms in search, and the 24-hour / emergency tags — all before the
  // window slice, so the window is never spent on places then filtered out.
  const nearbyBase: CarePlace[] = (nearby.data?.places ?? []).filter(place =>
    (!kind || place.kind === kind || (place.alsoKinds?.includes(kind) ?? false)) &&
    (get("h24") !== "1" || place.hours?.trim().toLowerCase() === "24/7") &&
    // Same relevance rule as the directory: emergency / a need chip means
    // general care, so a dental/dermatology/rehab-only place is removed
    // unless she searched that specialty by name.
    (get("emerg") !== "1" || (place.emergencyTagged &&
      (!place.specialtyOnly || queryMentionsSpecialty(q)))) &&
    (!intent || intent === "medicine" || !place.specialtyOnly || queryMentionsSpecialty(q)) &&
    names.every(term => [...termVariants(term), ...(SEARCH_SYNONYMS[term] ?? [])].some(variant =>
      // Kind words count as searchable, like the directory haystack: a
      // full-name search ending in "Hospital" keeps a hospital whose
      // mapped name ends at "College".
      normalizeSearch([place.name, place.nameBn ?? "", place.address ?? "",
        place.kind, ...(place.alsoKinds ?? [])].join(" ")).includes(variant))));
  const nearbyWindowKey = [nearbyUrl, q, kind, intent, get("h24"), get("emerg"), get("verified"), access.join(",")].join("|");
  const nearbyLimit = nearbyWindow.key === nearbyWindowKey ? nearbyWindow.limit : 10;
  const directoryPage = directory.data?.places ?? [];
  // Evidence is fetched for the directory page plus, when an access or
  // verified filter must judge nearby places too, every nearby match — the
  // filter is applied before the window slice, not to a 10-place sample.
  // Alias ids are included so evidence on a merged copy counts. A retry
  // changes the id set (a harmless sentinel id), so Retry really refetches.
  const evidenceIds = [...new Set([
    ...directoryPage.flatMap(place => [place.id, ...(place.aliasIds ?? [])]),
    ...(access.length || verified
      ? nearbyBase.map(place => place.id)
      : nearbyBase.slice(0, nearbyLimit).map(place => place.id)),
    ...(retry + evidenceRetry > 0 ? [`dghs/retry-${retry}-${evidenceRetry}`] : []),
  ])];
  const evidenceKey = [...evidenceIds].sort().join(",");
  useEffect(() => { evidenceKeyRef.current = evidenceKey; }, [evidenceKey]);
  const rawClaims = usePothEvidence(evidenceIds, state => {
    setEvidenceState(state);
    if (state !== "loading") setEvidenceSettled({ key: evidenceKeyRef.current, state });
  });
  const claims: Record<string, PlaceEvidence> = {};
  for (const place of directoryPage) {
    const merged: PlaceEvidence = {};
    for (const id of [place.id, ...(place.aliasIds ?? [])]) Object.assign(merged, rawClaims[id]);
    if (Object.keys(merged).length) claims[place.id] = merged;
  }
  for (const [id, evidence] of Object.entries(rawClaims)) claims[id] ??= evidence;
  const evidencePending = (verified || access.length > 0) && evidenceIds.length > 0 &&
    evidenceSettled.key !== evidenceKey;
  const claimValue = (place: { id: string; aliasIds?: string[] }, key: AccessFeature) =>
    claims[place.id]?.[key]?.value ??
    place.aliasIds?.map(id => claims[id]?.[key]?.value).find(Boolean);
  // Access/verified judgement for one place. While evidence is still
  // loading the place is kept (list dimmed, "loading" shown) so the list
  // never flashes empty and then refills; it settles once evidence lands.
  const evidenceFailed = evidenceSettled.key === evidenceKey && evidenceSettled.state === "error";
  const accessOk = (place: ResultPlace): boolean => {
    // While evidence loads, or if it failed, do not re-judge places the
    // server already filtered across the whole directory: an evidence
    // outage must not turn a correct list into a false empty one. The
    // loading/error note above the list says what is happening.
    if (evidencePending || evidenceFailed) return true;
    if (verified) {
      return access.length
        ? access.every(key => claimValue(place, key) === "reported_available")
        : accessKeys.some(key => claimValue(place, key) === "reported_available");
    }
    return access.every(key => {
      const value = claimValue(place, key) ?? place.accessibility[key];
      return value === "reported_available" || value === "reported_limited";
    });
  };
  const directoryById = new Map(directoryPage.flatMap(place =>
    [[place.id, place], ...(place.aliasIds ?? []).map(id => [id, place] as const)] as const));
  const nearbyFiltered = nearbyBase.filter(place => accessOk({
    id: place.id,
    accessibility: fillUnknownAccess(
      directoryById.get(place.id)?.accessibility, place.accessibility),
  } as ResultPlace));
  // Default nearby window: care places before pharmacies (nearest first
  // within each group), eye/dental/veterinary-only below general care,
  // unless she asked for a type or searched that specialty herself.
  const specialtyDemoted = (place: CarePlace) => place.specialtyOnly && kind !== "pharmacy" &&
    !queryMentionsSpecialty(q) ? 1 : 0;
  const nearbyOrdered = [...nearbyFiltered].sort((a, b) =>
    specialtyDemoted(a) - specialtyDemoted(b) ||
    (!kind && a.kind === "pharmacy" ? 1 : 0) - (!kind && b.kind === "pharmacy" ? 1 : 0) ||
    a.distanceKm - b.distanceKm || a.id.localeCompare(b.id));
  const nearbyShown = nearbyOrdered.slice(0, nearbyLimit);
  const nearbyShownIds = new Set(nearbyShown.map(place => place.id));
  const onFirstPage = page === "1";
  // Nearby places appear once, at the top of the first page. Later pages are
  // directory-only and never repeat a card already shown as nearby, so
  // paging forward always shows new places. Two exceptions keep the list
  // honest: an exact/near-exact name match outranks the nearby prepend (a
  // searched hospital is never pushed to #11 by nearer partial matches),
  // and a chosen name/nearest sort is one true order over the directory
  // result, so nearby cards are not appended out of order.
  const hybridOrder = order !== "name" && order !== "near";
  const candidates = onFirstPage && hybridOrder
    ? (() => {
        const merged = enrichFromNearby(
          dedupePlaces(mergePlaces(directoryPage, nearbyShown, centre)), nearbyShown);
        const nearbyRank = new Map(nearbyShown.map((place, index) => [place.id, index]));
        return merged
          .map((place, index) => ({ place, index, relevance: searchRelevance(place, q) }))
          .sort((a, b) => {
            if (q && a.relevance !== b.relevance) return a.relevance - b.relevance;
            const rankA = nearbyRank.get(a.place.id) ??
              a.place.aliasIds?.map(id => nearbyRank.get(id)).find(rank => rank !== undefined);
            const rankB = nearbyRank.get(b.place.id) ??
              b.place.aliasIds?.map(id => nearbyRank.get(id)).find(rank => rank !== undefined);
            if (rankA !== undefined && rankB !== undefined) return rankA - rankB;
            if (rankA !== undefined) return -1;
            if (rankB !== undefined) return 1;
            return a.index - b.index;
          })
          .map(entry => entry.place);
      })()
    : enrichFromNearby(dedupePlaces(mergePlaces(
        hybridOrder
          ? directoryPage.filter(place => !nearbyShownIds.has(place.id) &&
              !(place.aliasIds?.some(id => nearbyShownIds.has(id)) ?? false))
          : directoryPage,
        [], centre)), nearbyShown);
  const filtered = candidates.filter(place => accessOk(place) &&
    (get("h24") !== "1" || place.hours?.trim().toLowerCase() === "24/7") &&
    (get("emerg") !== "1" || (place.emergencyTagged &&
      (!place.specialtyOnly || queryMentionsSpecialty(q)))) &&
    (!intent || intent === "medicine" || !place.specialtyOnly || queryMentionsSpecialty(q)));
  const results = order === "name"
    ? [...filtered].sort((a, b) => junkScore(a.name) - junkScore(b.name) || a.name.localeCompare(b.name, language))
    : order === "near" && centre
      ? [...filtered].sort((a, b) =>
          (a.specialtyOnly && kind !== "pharmacy" ? 1 : 0) - (b.specialtyOnly && kind !== "pharmacy" ? 1 : 0) ||
          (a.distanceKm ?? Infinity) - (b.distanceKm ?? Infinity))
      : filtered;
  const pins = results.flatMap((place, index) => place.lat === null || place.lon === null ? [] : [{
    ...place, lat: place.lat, lon: place.lon, name: pinName(place, language, t), number: index + 1, place,
  }]);
  const pinless = results.length - pins.length;
  const mapCentre = centre ?? pins[0];
  const busy = directory.busy || nearby.busy;
  // One calm line for the whole list (never a warning per card) when most
  // shown places have no known access information yet, so "unknown" on a
  // card is not read as "no facility" or as verified either way.
  const knownAccessCount = results.filter(place =>
    accessKeys.some(key => place.accessibility[key] !== "unknown" || claims[place.id]?.[key])).length;
  const accessInfoSparse = results.length >= 3 && knownAccessCount * 2 < results.length;
  const stale = directory.stale || nearby.stale;

  /** Write changes, keeping a private (voice) search off the URL. The page
   *  number is part of the private search too: paging never writes the
   *  private filters, or a page that only makes sense with them, to the URL. */
  const applyChanges = (changes: Record<string, string>) => {
    if (privateFilters) {
      const nextPrivate: Record<string, string> = { ...privateFilters, page: changes.page ?? "" };
      const urlChanges: Record<string, string> = {};
      for (const [key, value] of Object.entries(changes)) {
        if (privateKeys.includes(key) || key === "page") nextPrivate[key] = value;
        else urlChanges[key] = value;
      }
      setPrivateFilters(nextPrivate);
      if (Object.keys(urlChanges).length) update(urlChanges);
    } else {
      update({ ...changes, page: changes.page ?? "" });
    }
  };
  const field = (key: string, value: string) => applyChanges({ [key]: value });

  // A map that failed once gets another chance when the search changes.
  const searchKey = [area, division, q, kind, radius, src, position ? `${position.lat},${position.lon}` : ""].join("|");
  const lastSearchKey = useRef(searchKey);
  useEffect(() => {
    if (lastSearchKey.current === searchKey) return;
    lastSearchKey.current = searchKey;
    setTilesFailed(false);
    setFailedProviders([]);
  }, [searchKey]);

  // Back/forward: the box and filters follow the URL again — unless a
  // private (voice) search is active and the URL carries no search of its
  // own, in which case paging/view changes must not throw the voice search
  // away. Navigating to a link that does carry filters ends the private one.
  useEffect(() => {
    const sync = () => {
      const urlParams = new URLSearchParams(window.location.search);
      const urlHasSearch = privateKeys.some(key => urlParams.get(key));
      if (privateFiltersRef.current && !urlHasSearch) return;
      setDraft(null); setPrivateFilters(null); setIntentNotice([]);
    };
    window.addEventListener("popstate", sync);
    return () => window.removeEventListener("popstate", sync);
  }, []);

  const noticeFor = (matched: string[]): string[] => matched.flatMap(entry => {
    const [tag, scope, value] = entry.split(":");
    if (tag === "also" && scope === "kind") {
      const label = kindNames[value as keyof typeof kindNames]?.[language] ?? value;
      return [t(`You also mentioned ${label}; one type is searched at a time, so the first type was kept. Change the type to search the other.`,
        `আপনি ${label}-এর কথাও বলেছেন; একবারে একটি ধরনেই খোঁজা যায়, তাই প্রথম ধরনটি রাখা হয়েছে। অন্য ধরন খুঁজতে ধরন বদলান।`)];
    }
    if (tag === "not" && scope === "need") {
      const label = needLabels[value as PothNeed]?.[language === "bn" ? 1 : 0] ?? value;
      return [t(`You said no to ${label}, so that call-ahead question was not added.`,
        `${label} চাননি বলে সেই ফোনের প্রশ্ন যোগ করা হয়নি।`)];
    }
    if (tag === "not" && scope === "district") {
      return [t(`You ruled out ${geoLabel(value, language)}, so it was not used.`,
        `${geoLabel(value, language)} বাদ দিয়েছেন, তাই সেটি ব্যবহার হয়নি।`)];
    }
    if (tag === "not" && scope === "kind") {
      const label = kindNames[value as keyof typeof kindNames]?.[language] ?? value;
      return [t(`You ruled out ${label}, so it was not used as the type.`,
        `${label} বাদ দিয়েছেন, তাই সেটি ধরন হিসেবে ব্যবহার হয়নি।`)];
    }
    if (tag === "not" && scope === "access") {
      const label = accessNames[value as keyof typeof accessNames]?.[language] ?? value;
      return [t(`You ruled out ${label}, so it was not added to your needs.`,
        `${label} বাদ দিয়েছেন, তাই সেটি প্রয়োজনে যোগ হয়নি।`)];
    }
    return [];
  });

  /**
   * A spoken search (voice handoff or the mic button) stays private: off the
   * URL and out of browser history. Area/type/access she already chose are
   * kept unless her words replace them, but refining toggles from an earlier
   * search (verified, 24-hour, emergency, source, distance) are not silently
   * inherited by the new spoken search.
   */
  function applyVoiceSearch(text: string, reveal = false) {
    const { filters, needs: detected, matched } = parsePothIntent(text);
    setDraft(text);
    const base = effectiveRef.current;
    setPrivateFilters({
      q: filters.q,
      division: filters.division || base.division || "",
      area: filters.district || base.area || "",
      kinds: filters.kind || base.kinds || "",
      access: filters.access || base.access || "",
      verified: "", h24: "", emerg: "", src: "", radius: "",
      need: detected.join(","),
      intent: "",
      page: "",
    });
    setIntentNotice(noticeFor(matched));
    onVoiceNeeds(detected, reveal);
    window.requestAnimationFrame(() => searchField.current?.focus());
  }

  useEffect(() => {
    function receive() {
      const handoff = takeVoiceHandoff("search_poth");
      if (!handoff) return;
      applyVoiceSearch(handoff.text, true);
    }
    const timer = window.setTimeout(receive, 0);
    const unsubscribe = subscribeVoiceHandoff(receive);
    return () => { window.clearTimeout(timer); unsubscribe(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [onVoiceNeeds]);

  function submit(event: FormEvent) {
    event.preventDefault();
    const text = (draft ?? q).trim();
    if (!text) {
      // An empty search clears the old query filter instead of keeping it.
      setDraft("");
      setIntentNotice([]);
      onVoiceNeeds([]);
      applyChanges({ q: "", need: "", intent: "" });
      return;
    }
    const { filters, needs: detected, matched } = parsePothIntent(text, true);
    setDraft(text);
    setIntentNotice(noticeFor(matched));
    onVoiceNeeds(detected);
    if (filters.district && filters.district !== area) {
      setPosition(null);
      setLivePoint("");
      locationRevision.current++;
    }
    const keptAccess = access.filter(key => !matched.includes(`not:access:${key}`));
    const ruledOutArea = area && matched.includes(`not:district:${area}`);
    const ruledOutKind = kind && matched.includes(`not:kind:${kind}`);
    // Filters her words did not mention stay, but they are now always shown
    // as removable chips above the results — nothing accumulates silently.
    applyChanges({
      q: filters.q,
      division: filters.division || (ruledOutArea ? "" : division),
      area: filters.district || (ruledOutArea ? "" : area),
      kinds: filters.kind || (ruledOutKind ? "" : kind),
      access: filters.access || keptAccess.join(","),
      need: detected.join(","),
      intent: "",
    });
  }

  function clear(all: boolean) {
    setIntentNotice([]);
    onVoiceNeeds([]);
    if (all) {
      setPrivateFilters(null);
      setDraft("");
      locationRevision.current++;
      setPosition(null);
      setLivePoint("");
      update({ ...Object.fromEntries([...filterKeys, "q"].map(key => [key, ""])), page: "" });
      return;
    }
    // "Reduce filters": drop the refining filters; if only the query is
    // holding results back, drop that instead so the button always works.
    const refining = ["kinds", "access", "verified", "h24", "emerg", "src", "intent", "need", "radius"];
    if (refining.some(key => get(key))) {
      applyChanges(Object.fromEntries(refining.map(key => [key, ""])));
    } else {
      setDraft("");
      applyChanges({ q: "", need: "", intent: "" });
    }
  }

  function locate() {
    const revision = ++locationRevision.current;
    function fail(status: LocationStatus) {
      if (revision !== locationRevision.current) return;
      setLocationStatus(status);
      areaButton.current?.focus();
    }
    if (!navigator.geolocation) { fail("unsupported"); return; }
    setLocationStatus("waiting");
    navigator.geolocation.getCurrentPosition(({ coords }) => {
      if (revision !== locationRevision.current) return;
      const point = { lat: coords.latitude, lon: coords.longitude };
      if (!insideBangladesh(point)) { fail("outside"); return; }
      setPosition(roundPoint(point));
      setLivePoint("");
      setLocationStatus(null);
      setTilesFailed(false);
      setFailedProviders([]);
    }, error => {
      fail(error.code === error.PERMISSION_DENIED ? "denied"
        : error.code === error.TIMEOUT ? "timeout" : "unavailable");
    }, { timeout: 12000, maximumAge: 60000 });
  }

  function openArea() {
    setAreaDraft({
      division, area,
      lat: position ? String(position.lat) : "",
      lon: position ? String(position.lon) : "",
    });
    setCoordError(null);
    setOverlay("area");
  }

  function applyArea(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const latText = areaDraft.lat.trim();
    const lonText = areaDraft.lon.trim();
    let point: GeoPoint | null = null;
    if (latText || lonText) {
      const lat = parseCoordinate(latText);
      const lon = parseCoordinate(lonText);
      if (lat === null || lon === null || !insideBangladesh({ lat, lon })) {
        setCoordError(t(
          "Enter both coordinates inside Bangladesh, like latitude 23.8103 and longitude 90.4125. Bangla digits and a comma decimal (23,8103) also work.",
          "বাংলাদেশের ভেতরের দুটি অবস্থানই লিখুন, যেমন অক্ষাংশ ২৩.৮১০৩ ও দ্রাঘিমাংশ ৯০.৪১২৫। বাংলা সংখ্যা ও কমা দশমিক (২৩,৮১০৩) চলবে।"));
        return;
      }
      point = roundPoint({ lat, lon });
    }
    setCoordError(null);
    locationRevision.current++;
    setPosition(point);
    setLivePoint("");
    setLocationStatus(null);
    setTilesFailed(false);
    setFailedProviders([]);
    applyChanges({ division: areaDraft.division, area: areaDraft.area });
    setOverlay(null);
  }

  function openFilters() {
    setFilterDraft({
      access: [...access], verified, h24: get("h24") === "1", emerg: get("emerg") === "1",
      kind, src, radius,
    });
    setFilterNote("");
    setOverlay("filters");
  }

  function applyFilters() {
    applyChanges({
      access: filterDraft.access.join(","),
      verified: filterDraft.verified ? "1" : "",
      h24: filterDraft.h24 ? "1" : "",
      emerg: filterDraft.emerg ? "1" : "",
      kinds: filterDraft.kind,
      src: filterDraft.src,
      radius: filterDraft.radius === 5000 ? "" : String(filterDraft.radius),
      intent: filterDraft.kind !== kind ? "" : intent,
    });
    setOverlay(null);
  }

  function clearFiltersNow() {
    // Clear only resets this dialog's draft, like every other change here:
    // it applies on "Show results", and Cancel/Escape really does bring the
    // previous filters back. Search words, area and call-ahead questions
    // live outside this dialog and are not touched.
    setFilterDraft({ access: [], verified: false, h24: false, emerg: false, kind: "", src: "", radius: 5000 });
    setFilterNote(t("Filters in this dialog are cleared in the draft. Tap “Show results” to apply, or Cancel to keep your current filters.",
      "এই ডায়ালগের ফিল্টার খসড়ায় মোছা হয়েছে। প্রয়োগ করতে “ফলাফল দেখুন” চাপুন, বা আগের ফিল্টার রাখতে “বাতিল করুন” চাপুন।"));
  }

  const savedIds = new Set(saved.map(place => place.id));
  const toggles = [
    ["verified", BadgeCheck, "Verified access info only", "শুধু যাচাইকৃত প্রবেশ তথ্য"],
    ["h24", Clock3, "Open 24 hours (tag)", "২৪ ঘণ্টা"],
    ["emerg", Siren, "Emergency tag", "জরুরি ট্যাগ"],
  ] as const;
  const accessIcons = { wheelchair: Accessibility, accessibleToilet: Bath, hearingLoop: Ear } as const;
  const provider: MapProvider | null = mapKey && !failedProviders.includes("maptiler") ? "maptiler" : !failedProviders.includes("free") ? "free" : null;
  const showMap = provider !== null;
  // The "more filters" badge counts only what that dialog holds, once each.
  const moreCount = access.length + (verified ? 1 : 0) + (get("h24") === "1" ? 1 : 0) +
    (get("emerg") === "1" ? 1 : 0) + (kind ? 1 : 0) + (src ? 1 : 0) + (radius !== 5000 ? 1 : 0);

  const setKind = (value: string) => applyChanges({ kinds: value === "all" ? "" : value, intent: "" });
  const filterChips = [
    ...accessKeys.map(key => ({ key: key as string, Icon: accessIcons[key], label: accessNames[key][language], on: access.includes(key),
      toggle: () => field("access", (access.includes(key) ? access.filter(item => item !== key) : [...access, key]).join(",")) })),
    ...toggles.map(([key, Icon, en, bn]) => ({ key: key as string, Icon, label: t(en, bn), on: get(key) === "1", toggle: () => field(key, get(key) === "1" ? "" : "1") })),
  ];

  type ActiveChip = { id: string; label: string; remove: () => void };
  const activeChips: ActiveChip[] = [
    ...(q ? [{ id: "q", label: `“${q}”`, remove: () => { setDraft(""); field("q", ""); } }] : []),
    ...(area ? [{ id: "area", label: geoLabel(area, language), remove: () => { setPosition(null); field("area", ""); } }]
      : division ? [{ id: "division", label: geoLabel(division, language), remove: () => { setPosition(null); applyChanges({ division: "", area: "" }); } }] : []),
    ...(kind ? [{ id: "kinds", label: kindNames[kind][language], remove: () => applyChanges({ kinds: "", intent: "" }) }] : []),
    ...access.map(key => ({ id: `access-${key}`, label: accessNames[key][language],
      remove: () => field("access", access.filter(item => item !== key).join(",")) })),
    ...(verified ? [{ id: "verified", label: t("Verified access info only", "শুধু যাচাইকৃত প্রবেশ তথ্য"), remove: () => field("verified", "") }] : []),
    ...(get("h24") === "1" ? [{ id: "h24", label: t("Open 24 hours (tag)", "২৪ ঘণ্টা ট্যাগ"), remove: () => field("h24", "") }] : []),
    ...(get("emerg") === "1" ? [{ id: "emerg", label: t("Emergency tag", "জরুরি ট্যাগ"), remove: () => field("emerg", "") }] : []),
    ...(src ? [{ id: "src", label: src === "registry" ? "DGHS" : "OpenStreetMap", remove: () => field("src", "") }] : []),
    ...(radius !== 5000 ? [{ id: "radius", label: t(`Nearby within ${(radius / 1000).toLocaleString("en")} km`, `কাছের ${(radius / 1000).toLocaleString("bn-BD")} কিমির মধ্যে`),
      remove: () => field("radius", "") }] : []),
    ...(intent ? [{ id: "intent", label: (() => { const chip = intentChips.find(([id]) => id === intent); return chip ? t(chip[1], chip[2]) : intent; })(),
      remove: () => applyChanges({ intent: "", kinds: "", need: "" }) }] : []),
    ...(position ? [{ id: "position", label: t("From your location", "আপনার অবস্থান থেকে"),
      remove: () => { setPosition(null); setLivePoint(""); } }] : []),
  ];

  function removeChip(index: number, chip: ActiveChip) {
    if (chip.id === "area" || chip.id === "division" || chip.id === "position") locationRevision.current++;
    chip.remove();
    // Focus lands on the next chip (or the results heading), never nowhere.
    window.requestAnimationFrame(() => {
      const buttons = document.getElementById("poth-active-filters")?.querySelectorAll<HTMLButtonElement>("button[data-chip]");
      const next = buttons?.[Math.min(index, (buttons?.length ?? 1) - 1)];
      if (next) next.focus();
      else heading.current?.focus();
    });
  }

  const locationMessage = locationStatus === "waiting" ? t("Waiting for location permission…", "অবস্থানের অনুমতির জন্য অপেক্ষা হচ্ছে…")
    : locationStatus === "denied" ? t("Location permission was refused. Choose an area or search without location.", "অবস্থানের অনুমতি দেওয়া হয়নি। এলাকা বেছে নিন বা অবস্থান ছাড়াই খুঁজুন।")
    : locationStatus === "timeout" ? t("Finding your location took too long. Try again, or choose an area.", "অবস্থান খুঁজতে বেশি সময় লাগছে। আবার চেষ্টা করুন, বা এলাকা বেছে নিন।")
    : locationStatus === "outside" ? t("Your location looks outside Bangladesh, so it was not used. Choose an area instead.", "আপনার অবস্থান বাংলাদেশের বাইরে মনে হচ্ছে, তাই ব্যবহার হয়নি। এলাকা বেছে নিন।")
    : locationStatus === "unsupported" ? t("This browser cannot share location. Choose an area or type coordinates.", "এই ব্রাউজারে অবস্থান দেওয়া যায় না। এলাকা বেছে নিন বা অবস্থান লিখুন।")
    : locationStatus === "unavailable" ? t("Location is unavailable right now. Choose an area or search without location.", "এখন অবস্থান পাওয়া যাচ্ছে না। এলাকা বেছে নিন বা অবস্থান ছাড়াই খুঁজুন।")
    : "";

  const registryShown = results.filter(place => place.source === "registry").length;
  const communityShown = results.length - registryShown;

  function pager(event: MouseEvent<HTMLButtonElement>, nextPage: number) {
    const button = event.currentTarget;
    applyChanges({ page: String(nextPage) });
    // Keep focus on the pager; if this button becomes disabled at the end,
    // focus the results heading instead of losing it to the page body.
    window.requestAnimationFrame(() => {
      if (!button.disabled) button.focus();
      else heading.current?.focus();
    });
  }

  return <div className={styles.findPage} hidden={!visible}>
    <header className={styles.findHero}>
      <h1 id="poth-find-heading" tabIndex={-1}>{t("Where do you need to go?", "কোথায় যাবেন?")}</h1>
      <p className={styles.lead}>{t("Search by name or in your own words. Location is optional, and every fact shows its source.", "নাম লিখে বা নিজের কথায় খুঁজুন। অবস্থান না দিলেও চলবে, আর প্রতিটি তথ্যের উৎস পাশে লেখা থাকে।")}</p>
      <form className={styles.searchBar} onSubmit={submit} role="search">
        <div className={styles.searchField}>
          <Search size={20} aria-hidden="true" className={styles.searchIcon} />
          <label className="sr-only" htmlFor="poth-search">{t("Search for care", "সেবা খুঁজুন")}</label>
          <input id="poth-search" ref={searchField} type="search" value={draft ?? q} maxLength={120} onChange={event => setDraft(event.currentTarget.value)}
            placeholder={t("e.g. a maternity centre in Gazipur", "যেমন: গাজীপুরে প্রসবের জায়গা")} />
          <PothMicButton language={language} value={draft ?? q} onChange={setDraft} t={t} resetKey={searchKey}
            onFinish={text => applyVoiceSearch(text)} />
        </div>
        <button type="button" ref={areaButton} className={styles.areaButton} aria-haspopup="dialog" onClick={openArea}>
          <MapPin size={17} aria-hidden="true" /><span>{position ? t("Your location", "আপনার অবস্থান") : area || division ? geoLabel(area || division, language) : t("Choose area", "এলাকা বাছুন")}</span></button>
        <button type="submit" className={styles.searchSubmit}>{t("Search", "খুঁজুন")}</button>
      </form>
      <div className={styles.heroLinks}>
        <button type="button" className={styles.linkButton} onClick={locate}><LocateFixed size={16} aria-hidden="true" />{t("Use my location", "আমার অবস্থান ব্যবহার করুন")}</button>
        {position && <button type="button" className={styles.linkButton} onClick={() => { locationRevision.current++; setPosition(null); setLivePoint(""); }}>{t("Clear my location", "আমার অবস্থান মুছুন")}</button>}
        <button className={styles.linkButton} type="button" aria-haspopup="dialog" onClick={() => setOverlay("types")}><Info size={16} aria-hidden="true" />{t("Hospital, clinic or midwife?", "হাসপাতাল, ক্লিনিক না ধাত্রী?")}</button>
      </div>
      <p className={styles.meta}>{t("If you share your location, a rounded version (about 100 m) goes to PROHOR to find nearby places. A live map refresh can pass that rounded point to the map data provider. Nothing is shared until you tap “Use my location”.",
        "অবস্থান দিলে সংক্ষেপ করা অবস্থান (প্রায় ১০০ মিটার) কাছের জায়গা খুঁজতে প্রহরে যাবে। সরাসরি মানচিত্র হালনাগাদ করলে সেই সংক্ষেপ অবস্থান মানচিত্রের তথ্যদাতার কাছেও যেতে পারে। “আমার অবস্থান ব্যবহার করুন” না চাপলে কিছুই যাবে না।")}</p>
      {position && !locationStatus && <p role="status" className={styles.meta}>{t("Showing nearby places from your location (rounded). Distances are from you.",
        "আপনার অবস্থান থেকে কাছের জায়গা দেখানো হচ্ছে (সংক্ষেপ করা)। দূরত্ব আপনার থেকে।")}</p>}
      {locationMessage && <p role="status" className={styles.meta}>{locationMessage}</p>}
      {privateFilters && <p role="status" className={styles.meta}>{t("This search is only on this screen; it is not in the link or browser history.",
        "এই খোঁজ শুধু এই পর্দায় আছে; লিংকে বা ব্রাউজারের ইতিহাসে যায়নি।")}
        <button type="button" className={styles.linkButton} onClick={() => {
          update({ ...Object.fromEntries(privateKeys.map(key => [key, privateFilters[key] ?? ""])),
            page: privateFilters.page ?? "" });
          setPrivateFilters(null);
        }}>{t("Put it in the link", "লিংকে রাখুন")}</button></p>}
      {intentNotice.length > 0 && <div className={styles.understood} aria-label={t("What was understood", "যা বোঝা হয়েছে")}>
        {intentNotice.map((note, index) => <span key={index} className={styles.softChip}>{note}</span>)}
        <button type="button" className={styles.linkButton} onClick={() => setIntentNotice([])}>{t("Dismiss", "বুঝেছি")}</button>
      </div>}
    </header>

    <div className={styles.refine}>
      <div className={styles.refineRow}>
        <span className={styles.refineLabel} id="poth-intent-label">{t("I need", "কী দরকার")}</span>
        <div className={styles.intentRow} role="group" aria-labelledby="poth-intent-label">
          <button type="button" className={styles.intent} aria-pressed={!intent} onClick={() => applyChanges({ intent: "", kinds: "", need: "" })}>
            {t("Everything", "সব")}</button>
          {intentChips.map(([id, en, bn, category, need, picture]) => <button key={id} type="button" className={styles.intent} aria-pressed={intent === id} onClick={() => {
            applyChanges({ intent: id, kinds: category, need });
          }}><span aria-hidden="true">{picture}</span>{t(en, bn)}</button>)}
        </div>
      </div>
      <div className={styles.refineRow}>
        <span className={styles.refineLabel} id="poth-needs-label">{t("Must have", "আমার প্রয়োজন")}</span>
        <div className={styles.filterBar} role="group" aria-labelledby="poth-needs-label">
          {filterChips.map(({ key, Icon, label, on, toggle }) => <label key={key} htmlFor={`poth-filter-${key}`} className={styles.checkChip} data-on={on || undefined}>
            <Checkbox id={`poth-filter-${key}`} checked={on} onCheckedChange={toggle} />
            <Icon size={16} aria-hidden="true" />{label}</label>)}
          <select className={styles.kindTrigger} aria-label={t("Facility type", "প্রতিষ্ঠানের ধরন")} value={kind || "all"} onChange={event => setKind(event.target.value)}>
            <option value="all">{t("All types", "সব ধরন")}</option>
            {directoryKinds.map(key => <option key={key} value={key}>{kindNames[key][language]}</option>)}
          </select>
          <button type="button" className={styles.filterMore} aria-haspopup="dialog" onClick={openFilters}
            aria-label={t(`More filters${moreCount ? `, ${moreCount} active` : ""}`, `আরও ফিল্টার${moreCount ? `, ${moreCount.toLocaleString("bn-BD")}টি সক্রিয়` : ""}`)}>
            <SlidersHorizontal size={16} aria-hidden="true" />{t("More filters", "আরও ফিল্টার")}{moreCount ? <span className={styles.countBadge}>{moreCount.toLocaleString(language)}</span> : null}</button>
        </div>
      </div>
      {(access.length > 0 || verified) && <p className={styles.meta}>{verified
        ? t("“Verified only” keeps just places with reviewer-verified information for your need, searched across the whole directory. Places without verified information are removed, even if they may have the facility — remove this filter to see them and ask by phone.",
            "“শুধু যাচাইকৃত” দিলে আপনার প্রয়োজনে পর্যালোচকের যাচাই করা তথ্য আছে এমন জায়গাই থাকবে, পুরো তালিকা জুড়ে খুঁজে। যাচাই করা তথ্য নেই এমন জায়গা বাদ যাবে, সুবিধা থাকলেও — সেগুলো দেখে ফোনে জিজ্ঞেস করতে ফিল্টারটি তুলুন।")
        : t("Ticking a need keeps only places reported or verified to meet it (available or limited). Places where it is unknown or reported unavailable are removed — remove the tick to see them and ask by phone.",
            "প্রয়োজনে টিক দিলে শুধু সেই সুবিধা আছে বা সীমিত বলে জানা/যাচাই করা জায়গাই থাকবে। অজানা বা নেই বলে জানা জায়গা বাদ যাবে — সেগুলো দেখে ফোনে জিজ্ঞেস করতে টিক তুলুন।")}</p>}
      {kind === "midwife" && <p className={styles.meta}>{t("Midwife results are places the community map tags as midwife care; the name may be an organisation or centre, not one midwife. Confirm who will attend you by phone.",
        "ধাত্রীর ফলাফলে কমিউনিটি মানচিত্রে ধাত্রীসেবা ট্যাগ দেওয়া জায়গা আসে; নামটি কোনো প্রতিষ্ঠান বা কেন্দ্রের হতে পারে, একজন ধাত্রীর নয়। কে আপনার পাশে থাকবেন, ফোনে নিশ্চিত করুন।")}</p>}
      {kind === "maternity" && <p className={styles.meta}>{t("Maternity results come from map tags and, where marked on the card, a guess from the place name. Neither is verified — confirm delivery care by phone.",
        "মাতৃসেবার ফলাফল মানচিত্রের ট্যাগ থেকে আসে, আর কার্ডে চিহ্নিত থাকলে নাম দেখে অনুমান থেকে। কোনোটিই যাচাই করা নয় — প্রসবের সেবা ফোনে নিশ্চিত করুন।")}</p>}
      {evidenceState === "error" && <p role="status" className={styles.meta}>{t("Verified access information could not be loaded, so cards may show “unknown” even where information exists. Try searching again.",
        "যাচাইকৃত প্রবেশ তথ্য আনা যায়নি, তাই তথ্য থাকলেও কার্ডে “জানা নেই” দেখাতে পারে। আবার খুঁজে দেখুন।")}
        <button type="button" className={styles.linkButton} onClick={() => setEvidenceRetry(value => value + 1)}>{t("Retry", "আবার চেষ্টা করুন")}</button></p>}
      {!!needs.length && <div className={styles.understood} aria-label={t("Call-ahead questions understood", "ফোনের জন্য বোঝা প্রশ্ন")}>
        <span className={styles.aiTag}>{t("Understood from your words", "আপনার কথা থেকে বোঝা")}</span>
        {needs.map(need => <button key={need} type="button" className={styles.softChip} onClick={() => {
          const remaining = needs.filter(item => item !== need);
          onVoiceNeeds(remaining);
          field("need", remaining.join(","));
        }}>
          {needQuestions[need][language]} <span aria-hidden="true">×</span><span className="sr-only"> {t("Remove", "সরান")}</span>
        </button>)}
      </div>}
    </div>

    <section className={styles.findSplit} data-view={view} aria-labelledby="poth-directory-title">
      <div className={styles.listColumn}>
      <div className={styles.listHead}>
        <h2 ref={heading} id="poth-directory-title" tabIndex={-1} aria-live="polite" className={styles.sectionTitle}>{busy || evidencePending ? t("Searching…", "খোঁজা হচ্ছে…")
          : t(`${results.length.toLocaleString("en")} places shown`, `${results.length.toLocaleString("bn-BD")}টি জায়গা দেখানো হচ্ছে`)}</h2>
        <select className={styles.sortTrigger} aria-label={t("Sort", "সাজান")} value={order || "directory"} onChange={event => field("sort", event.target.value === "directory" ? "" : event.target.value)}>
          <option value="directory">{t("Nearby first, then directory", "কাছেরটা আগে, তারপর তালিকা")}</option>
          <option value="near" disabled={!centre}>{t("Nearest first", "কাছেরটা আগে")}</option>
          <option value="name">{t("Name (A–Z)", "নাম অনুযায়ী")}</option>
        </select>
      </div>
      {!busy && !evidencePending && directory.data && <p className={styles.meta}>{t(
        `Showing ${results.length.toLocaleString("en")} here (${registryShown} from the DGHS government list, ${communityShown} from the OpenStreetMap community map). The directory has ${directory.data.total.toLocaleString("en")} place(s) matching these filters${directory.data.pages > 1 ? `, page ${directory.data.page} of ${directory.data.pages}` : ""}. ${nearbyFiltered.length} nearby map place(s) match these filters${onFirstPage ? `; the first ${Math.min(nearbyShown.length, nearbyFiltered.length)} are at the top of this page${nearbyFiltered.length > nearbyLimit ? " — use “Show more nearby places” for the rest" : ""}` : "; nearby places are shown once on the first page and are not repeated here"}. More places may exist than are shown.`,
        `এখানে ${results.length.toLocaleString("bn-BD")}টি দেখানো হচ্ছে (DGHS সরকারি তালিকা থেকে ${registryShown.toLocaleString("bn-BD")}টি, OpenStreetMap কমিউনিটি মানচিত্র থেকে ${communityShown.toLocaleString("bn-BD")}টি)। এই ফিল্টারে তালিকায় মোট ${directory.data.total.toLocaleString("bn-BD")}টি জায়গা মিলেছে${directory.data.pages > 1 ? `, পাতা ${directory.data.page.toLocaleString("bn-BD")}/${directory.data.pages.toLocaleString("bn-BD")}` : ""}। কাছের মানচিত্রে এই ফিল্টারে ${nearbyFiltered.length.toLocaleString("bn-BD")}টি মিলেছে${onFirstPage ? `; প্রথম ${Math.min(nearbyShown.length, nearbyFiltered.length).toLocaleString("bn-BD")}টি এই পাতার উপরে আছে${nearbyFiltered.length > nearbyLimit ? " — বাকিগুলোর জন্য “আরও কাছের জায়গা দেখুন” চাপুন" : ""}` : "; কাছের জায়গা প্রথম পাতায় একবারই দেখানো হয়, এখানে আবার আসে না"}। দেখানোর চেয়ে আরও জায়গা থাকতে পারে।`)}</p>}
      {!busy && directory.data?.truncated && <p role="status" className={styles.meta}>{t("The verified-access list was too long to check completely, so some verified places may be missing here.",
        "যাচাইকৃত প্রবেশ-তথ্যের তালিকা পুরোটা দেখা যায়নি, তাই যাচাই করা কিছু জায়গা এখানে বাদ পড়তে পারে।")}</p>}
      {!busy && directory.data && directory.data.requestedPage !== undefined &&
        directory.data.requestedPage > directory.data.page && <p role="status" className={styles.meta}>{t(
        `Page ${directory.data.requestedPage} does not exist for this search, so the last page (${directory.data.page}) is shown.`,
        `এই খোঁজে ${directory.data.requestedPage.toLocaleString("bn-BD")} নম্বর পাতা নেই, তাই শেষ পাতা (${directory.data.page.toLocaleString("bn-BD")}) দেখানো হচ্ছে।`)}</p>}
      {!busy && directory.data?.notice && <p role="status" className={styles.meta}>{language === "bn" ? directory.data.notice.bn : directory.data.notice.en}</p>}
      {activeChips.length > 0 && <div id="poth-active-filters" className={styles.activeRow} role="list" aria-label={t("Active search filters", "সক্রিয় খোঁজের ফিল্টার")}>
        <span className={styles.meta}>{t("Active filters:", "সক্রিয় ফিল্টার:")}</span>
        {activeChips.map((chip, index) => <span role="listitem" key={chip.id}>
          <button type="button" data-chip className={styles.softChip} onClick={() => removeChip(index, chip)}>
            {chip.label} <span aria-hidden="true">×</span><span className="sr-only"> {t("Remove this filter", "এই ফিল্টার সরান")}</span>
          </button></span>)}
        <button type="button" className={styles.linkButton} onClick={() => clear(true)}>{t("Clear all", "সব মুছুন")}</button>
      </div>}
      {centre && !position && !area && !division && <p className={styles.meta}>{t("The list covers Bangladesh. Nearby map records start around Dhaka, and distances are from there.", "তালিকায় সারা বাংলাদেশের তথ্য আছে। কাছের মানচিত্রের তথ্য ঢাকার আশপাশ দিয়ে শুরু হয়, দূরত্ব সেখান থেকে।")}</p>}
      {centre && !position && (area || division) && <p className={styles.meta}>{t("Distances are from the area centre, not from you.", "দূরত্ব এলাকার কেন্দ্র থেকে, আপনার থেকে নয়।")}</p>}
      {radius !== 5000 && <p className={styles.meta}>{t("The distance filter only limits nearby map places; directory places are not removed by distance.",
        "দূরত্বের ফিল্টার শুধু কাছের মানচিত্রের জায়গা সীমিত করে; তালিকার জায়গা দূরত্বে বাদ যায় না।")}</p>}
      {(directory.error || nearby.error) && <div role="status" className={styles.error}>
        <span>{[directory.error ? t("The directory could not load.", "তালিকা আনা যায়নি।") : "",
          nearby.error ? t("Nearby map records could not load.", "কাছের মানচিত্রের তথ্য আনা যায়নি।") : ""].filter(Boolean).join(" ")}
          {results.length > 0 && <> {t("Places already shown may be incomplete.", "দেখানো জায়গা অসম্পূর্ণ হতে পারে।")}</>}</span>
        <button type="button" className={styles.linkButton} onClick={() => setRetry(value => value + 1)}>{t("Retry", "আবার চেষ্টা করুন")}</button>
        {!results.length && <>
          <button type="button" className={styles.linkButton} onClick={() => clear(false)}>{t("Reduce filters", "ফিল্টার কমান")}</button>
          <button type="button" className={styles.linkButton} onClick={() => clear(true)}>{t("Search all areas", "সব এলাকায় দেখুন")}</button>
        </>}
      </div>}
      {tilesFailed && <p role="status" className={styles.meta}>{t("The map could not load. Use the list, or try the map again.", "মানচিত্র লোড হয়নি। তালিকা ব্যবহার করুন, বা মানচিত্র আবার চেষ্টা করুন।")}
        <button type="button" className={styles.linkButton} onClick={() => { setTilesFailed(false); setFailedProviders([]); }}>{t("Try the map again", "মানচিত্র আবার চেষ্টা করুন")}</button></p>}
      {busy && results.length > 0 && <p role="status" className={styles.meta}>{t("New results are loading; the list below is the previous one.", "নতুন ফলাফল আসছে; নিচের তালিকা আগেরটা।")}
        <button type="button" className={styles.linkButton} onClick={() => setRetry(value => value + 1)}>{t("Restart loading", "আবার লোড করুন")}</button></p>}
      {evidencePending && <p role="status" className={styles.meta}>{t("Loading verified access information…", "যাচাইকৃত প্রবেশ তথ্য আনা হচ্ছে…")}</p>}
      {voiceUnavailable && results.length > 0 && <p role="status" className={styles.meta}>{t("This device has no voice for reading aloud in this language. Pressing a card's listen button shows the text large, with a copy option.",
        "এই ডিভাইসে এই ভাষায় পড়ে শোনানোর কণ্ঠ নেই। কার্ডের শুনুন বোতাম চাপলে লেখা বড় করে দেখতে ও কপি করতে পারবেন।")}</p>}
      {!busy && accessInfoSparse && <p role="status" className={styles.meta}>{t("Verified access information is still limited for most places here, and many cards do not know yet whether a ramp, accessible toilet or hearing loop exists. “Unknown” does not mean it is missing — please phone the place to confirm before you go.",
        "এখানকার বেশিরভাগ জায়গার যাচাই করা প্রবেশ-তথ্য এখনো কম, আর অনেক কার্ডেই র‍্যাম্প, প্রবেশগম্য টয়লেট বা হিয়ারিং লুপ আছে কিনা জানা নেই। “জানা নেই” মানে সুবিধা নেই, তা নয় — যাওয়ার আগে ফোন করে নিশ্চিত করুন।")}</p>}
      {busy && !results.length && <div aria-hidden="true" className={styles.skeletonList}><span /><span /><span /></div>}
      {!busy && !evidencePending && !results.length && !directory.error && !nearby.error && <div className={styles.emptyState}>
        <p className={styles.emptyTitle}>{evidenceState === "error" && (verified || access.length > 0)
          ? t("Verified access information could not be loaded, so this empty list does not prove there is no verified place. Retry, or remove the access filter to see places and ask by phone.",
              "যাচাইকৃত প্রবেশ তথ্য আনা যায়নি, তাই এই খালি তালিকা প্রমাণ করে না যে যাচাই করা জায়গা নেই। আবার চেষ্টা করুন, বা প্রবেশ-ফিল্টার তুলে জায়গা দেখে ফোনে জিজ্ঞেস করুন।")
          : verified
            ? t("No place matching these filters has verified access information for this search. That does not mean there is no care here — the information has not been verified. Remove “verified only” to see places and ask by phone.",
                "এই ফিল্টারে মেলা কোনো জায়গার জন্যই এই খোঁজে যাচাই করা প্রবেশ তথ্য নেই। তার মানে এখানে সেবা নেই, তা নয় — তথ্য যাচাই হয়নি। “শুধু যাচাইকৃত” সরালে জায়গা দেখে ফোনে জিজ্ঞেস করতে পারবেন।")
            : access.length > 0
              ? t("No place matching these filters is reported or verified to meet your access need. Places where it is unknown were removed by this filter — remove the tick to see them and ask by phone.",
                  "এই ফিল্টারে মেলা কোনো জায়গার জন্যই আপনার প্রবেশ-প্রয়োজন মেটে বলে জানা বা যাচাই করা নেই। অজানা জায়গাগুলো এই ফিল্টারে বাদ গেছে — টিক তুললে সেগুলো দেখে ফোনে জিজ্ঞেস করতে পারবেন।")
              : position && area
                ? t("Nothing matches both your coordinates and the chosen district. Nearby places are searched around your coordinates, while the directory is limited to the district — clear one of them.",
                    "আপনার অবস্থান ও বাছা জেলা — দুটোতেই মেলে এমন কিছু নেই। কাছের জায়গা আপনার অবস্থানের আশপাশে খোঁজা হয়, আর তালিকা জেলায় সীমিত — যেকোনো একটি মুছুন।")
                : t("No places match this search.", "এই খোঁজে কিছু পাওয়া যায়নি।")}</p>
        <div className={styles.actions}>
          {evidenceState === "error" && (verified || access.length > 0) &&
            <button type="button" className={styles.pillSoft} onClick={() => setEvidenceRetry(value => value + 1)}>{t("Retry verified information", "যাচাইকৃত তথ্য আবার আনুন")}</button>}
          {verified && <button type="button" className={styles.pillSoft} onClick={() => field("verified", "")}>{t("Show places without verified info", "যাচাই ছাড়া জায়গাও দেখুন")}</button>}
          {access.length > 0 && <button type="button" className={styles.pillSoft} onClick={() => field("access", "")}>{t("Show places with unknown access", "অজানা সুবিধার জায়গাও দেখুন")}</button>}
          {position && area && <>
            <button type="button" className={styles.pillSoft} onClick={() => { locationRevision.current++; setPosition(null); }}>{t("Clear my coordinates", "আমার অবস্থান মুছুন")}</button>
            <button type="button" className={styles.pillSoft} onClick={() => field("area", "")}>{t("Clear the district", "জেলা মুছুন")}</button>
          </>}
          <button type="button" className={styles.pillSoft} onClick={() => clear(false)}>{t("Reduce filters", "ফিল্টার কমান")}</button>
          <button type="button" className={styles.pillSoft} onClick={() => clear(true)}>{t("Search all areas", "সব এলাকায় দেখুন")}</button>
        </div>
      </div>}
      <ol id="poth-facility-cards" className={styles.resultList} aria-busy={busy || evidencePending}
        inert={busy && stale && results.length > 0 ? true : undefined}
        style={(stale || evidencePending) && results.length ? { opacity: 0.55 } : undefined}
        aria-label={t("Places (accessible alternative to the map)", "জায়গার তালিকা (মানচিত্রের বিকল্প)")}>
        {results.map((place, index) => <li key={place.id} data-active={highlighted === place.id ? "true" : undefined}
          onPointerEnter={() => setHighlighted(place.id)} onPointerLeave={() => setHighlighted(null)}
          onFocus={() => setHighlighted(place.id)} onBlur={() => setHighlighted(null)}><PlaceRow place={place} number={index + 1} t={t} language={language}
          evidence={claims[place.id]} needs={access} saved={savedIds.has(place.id)} onSave={() => onSave(place)}
          onOpen={trigger => onOpen(place, trigger)} /></li>)}
      </ol>
      {directory.data && directory.data.pages > 1 && <nav className={styles.pager} aria-label={t("Directory pages", "তালিকার পাতা")}>
        <button type="button" className={styles.pillSoft} disabled={busy || evidencePending || directory.data.page <= 1}
          onClick={event => pager(event, directory.data!.page - 1)}>← {t("Previous", "আগের পাতা")}</button>
        <span>{directory.data.page.toLocaleString(language)} / {directory.data.pages.toLocaleString(language)}</span>
        <button type="button" className={styles.pillSoft} disabled={busy || evidencePending || directory.data.page >= directory.data.pages}
          onClick={event => pager(event, directory.data!.page + 1)}>{t("Next", "পরের পাতা")} →</button>
      </nav>}
      {nearbyUrl && <div className={styles.heroLinks}><button type="button" className={styles.linkButton} onClick={() => { setLivePoint(pointKey); setRetry(value => value + 1); }}>
        {t("Refresh nearby map records", "কাছের মানচিত্রের তথ্য আবার দেখুন")}</button>
        {onFirstPage && nearbyFiltered.length > nearbyLimit && <button type="button" className={styles.pillSoft}
          disabled={busy || evidencePending} onClick={() =>
          setNearbyWindow({ key: nearbyWindowKey, limit: nearbyLimit + 10 })}>{t("Show more nearby places", "আরও কাছের জায়গা দেখুন")}</button>}
      {nearby.data && <span className={styles.meta}>{nearby.data.dataMode === "live-plus-snapshot"
        ? t(`Live map records retrieved ${nearby.data.retrievedAt ? new Date(nearby.data.retrievedAt).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" }) : "just now"}, plus the saved snapshot (its capture date is not recorded)`,
            `সরাসরি মানচিত্রের তথ্য আনা হয়েছে ${nearby.data.retrievedAt ? new Date(nearby.data.retrievedAt).toLocaleTimeString("bn-BD", { hour: "2-digit", minute: "2-digit" }) : "এইমাত্র"}, সঙ্গে রাখা স্ন্যাপশট (এর ধারণের তারিখ লেখা নেই)`)
        : t("Saved map snapshot (its capture date is not recorded)", "রাখা মানচিত্রের তথ্য (এর ধারণের তারিখ লেখা নেই)")}
        {nearby.data.truncated && t(" · some records may be omitted", " · কিছু তথ্য বাদ পড়তে পারে")}
        {nearby.data.partial && t(" · the live map answer was partial", " · সরাসরি মানচিত্রের উত্তর আংশিক ছিল")}
        {nearby.data.stale && t(" · live refresh failed, saved records shown", " · সরাসরি হালনাগাদ হয়নি, রাখা তথ্য দেখানো হচ্ছে")}</span>}
      </div>}
      </div>

      <aside className={styles.mapColumn} aria-label={t("Map", "মানচিত্র")} aria-busy={busy} style={stale && pins.length ? { opacity: 0.55 } : undefined}>
        {mapCentre && pins.length
          ? showMap
            ? <PothMapLibre key={provider} provider={provider} apiKey={mapKey} center={mapCentre} places={pins} selectedId={highlighted} language={language}
              onSelect={(pin, trigger) => onOpen(pin.place, trigger)} onHover={setHighlighted} onError={() => setFailedProviders(list => provider && !list.includes(provider) ? [...list, provider] : list)} />
            : !tilesFailed
              ? <TileMap key={`${mapCentre.lat},${mapCentre.lon},${radius}`} center={mapCentre} radius={radius} places={pins} selected={pins.find(pin => pin.id === highlighted) ?? null}
                onSelect={(pin, trigger) => onOpen(pin.place, trigger)} onTileError={() => setTilesFailed(true)} />
              : <div className={styles.mapEmpty}><MapPin size={28} aria-hidden="true" /><p>{t("The map could not load.", "মানচিত্র লোড হয়নি।")}</p>
                <button type="button" className={styles.pillSoft} onClick={() => { setTilesFailed(false); setFailedProviders([]); }}>{t("Try the map again", "মানচিত্র আবার চেষ্টা করুন")}</button></div>
          : <div className={styles.mapEmpty}><MapPin size={28} aria-hidden="true" /><p>{busy ? t("Finding places…", "জায়গা খোঁজা হচ্ছে…") : t("These results have no map positions. The list has every place shown here.", "এই ফলাফলের মানচিত্র-অবস্থান নেই। এখানে দেখানো সব জায়গা তালিকায় আছে।")}</p></div>}
        {results.length > 0 && <p className={styles.mapNote}>{t("Numbers match the list. Pins are map positions, not checked entrances.", "নম্বরগুলো তালিকার সঙ্গে মেলে। পিন মানচিত্রের অবস্থান, যাচাই করা প্রবেশপথ নয়।")}
          {pinless > 0 && <> {t(`${pinless} place(s) have no known position, so they have no pin; they are still in the list.`, `${pinless.toLocaleString("bn-BD")}টি জায়গার অবস্থান জানা নেই বলে মানচিত্রে পিন নেই; তালিকায় সেগুলো আছে।`)}</>}
          {position && <> {t("Distances are from your location.", "দূরত্ব আপনার অবস্থান থেকে।")}</>}</p>}
      </aside>

      <button type="button" className={styles.viewSwitch} onClick={() => field("view", view === "map" ? "list" : "map")}>
        {view === "map" ? <><List size={18} aria-hidden="true" />{t("Show list", "তালিকা দেখুন")}</> : <><MapIcon size={18} aria-hidden="true" />{t("Show map", "মানচিত্র দেখুন")}</>}
      </button>
    </section>

    <AppDialog open={overlay === "area"} onClose={() => setOverlay(null)} labelledBy="poth-area-title" className={styles.sheet} bare>
      <h2 id="poth-area-title">{t("Search a location", "এলাকায় খুঁজুন")}</h2>
      <p className={styles.meta}>{t("Changes here apply only when you tap “Search this area”. Closing or pressing Escape cancels them.",
        "এখানকার বদল “এই এলাকায় খুঁজুন” চাপলেই প্রয়োগ হবে। বন্ধ করলে বা Escape চাপলে বাতিল হবে।")}</p>
      <form className={styles.stack} onSubmit={applyArea}>
        <label className={styles.field}>{t("Division", "বিভাগ")}<select value={areaDraft.division}
          onChange={event => setAreaDraft(draft => ({ ...draft, division: event.target.value, area: "" }))}>
          <option value="">{t("All divisions", "সব বিভাগ")}</option>{divisionNames.map(name => <option key={name} value={name}>{geoLabel(name, language)}</option>)}</select></label>
        <label className={styles.field}>{t("District", "জেলা")}<select value={areaDraft.area}
          onChange={event => setAreaDraft(draft => ({ ...draft, area: event.target.value }))}>
          <option value="">{t("All districts", "সব জেলা")}</option>
          {(areaDraft.division && Object.hasOwn(bdDistricts, areaDraft.division)
            ? [...bdDistricts[areaDraft.division as Division]] : allDistricts)
            .map(name => <option key={name} value={name}>{geoLabel(name, language)}</option>)}</select></label>
        <p>{t("GPS is optional. For nearby results, a rounded point (about 100 m) goes to PROHOR. A live refresh can forward that rounded point to the map data provider.",
          "জিপিএস ঐচ্ছিক। কাছের ফলাফলের জন্য সংক্ষেপ করা অবস্থান (প্রায় ১০০ মিটার) প্রহরে যায়। সরাসরি হালনাগাদ করলে সেই সংক্ষেপ অবস্থান মানচিত্রের তথ্যদাতার কাছে যেতে পারে।")}</p>
        <label className={styles.field}>{t("Latitude (optional)", "অক্ষাংশ (ঐচ্ছিক)")}
          <input value={areaDraft.lat} inputMode="decimal" placeholder={t("e.g. 23.8103", "যেমন: ২৩.৮১০৩")}
            aria-invalid={coordError ? true : undefined} aria-describedby={coordError ? "poth-coord-error" : "poth-coord-hint"}
            onChange={event => { setAreaDraft(draft => ({ ...draft, lat: event.target.value })); setCoordError(null); }} /></label>
        <label className={styles.field}>{t("Longitude (optional)", "দ্রাঘিমাংশ (ঐচ্ছিক)")}
          <input value={areaDraft.lon} inputMode="decimal" placeholder={t("e.g. 90.4125", "যেমন: ৯০.৪১২৫")}
            aria-invalid={coordError ? true : undefined} aria-describedby={coordError ? "poth-coord-error" : "poth-coord-hint"}
            onChange={event => { setAreaDraft(draft => ({ ...draft, lon: event.target.value })); setCoordError(null); }} /></label>
        <p id="poth-coord-hint" className={styles.meta}>{t("Bangla digits and a comma decimal work too: ২৩,৮১০৩ and ৯০,৪১২৫. Leave both empty to search by area only.",
          "বাংলা সংখ্যা ও কমা দশমিকও চলবে: ২৩,৮১০৩ ও ৯০,৪১২৫। শুধু এলাকায় খুঁজতে দুটোই খালি রাখুন।")}</p>
        {coordError && <p id="poth-coord-error" role="status">{coordError}</p>}
        <div className={styles.actions}>
          <button className={`${styles.button} ${styles.primary}`} type="submit">{t("Search this area", "এই এলাকায় খুঁজুন")}</button>
          <button type="button" className={styles.button} onClick={() => setOverlay(null)}>{t("Cancel", "বাতিল করুন")}</button>
        </div>
      </form>
    </AppDialog>

    <AppDialog open={overlay === "filters"} onClose={() => setOverlay(null)} labelledBy="poth-filter-title" className={styles.sheet} bare>
      <h2 id="poth-filter-title">{t("Filter places", "জায়গা ফিল্টার করুন")}</h2>
      <p className={styles.meta}>{t("Changes here apply only when you tap “Show results”. Closing or pressing Escape cancels them.",
        "এখানকার বদল “ফলাফল দেখুন” চাপলেই প্রয়োগ হবে। বন্ধ করলে বা Escape চাপলে বাতিল হবে।")}</p>
      <fieldset className={styles.stack}><legend>{t("My access needs", "আমার প্রবেশ ও যোগাযোগের প্রয়োজন")}</legend>
        <p>{t("Ticking a need keeps only places reported or verified to meet it (available or limited). Unknown places are removed; remove the tick to see them and ask by phone.",
          "প্রয়োজনে টিক দিলে শুধু সেই সুবিধা আছে বা সীমিত বলে জানা/যাচাই করা জায়গাই থাকবে। অজানা জায়গা বাদ যাবে; সেগুলো দেখে ফোনে জিজ্ঞেস করতে টিক তুলুন।")}</p>
        {accessKeys.map(key => <label className={styles.check} key={key}>
          <input type="checkbox" checked={filterDraft.access.includes(key)}
            onChange={event => setFilterDraft(draft => ({ ...draft, access: event.target.checked ? [...draft.access, key] : draft.access.filter(item => item !== key) }))} />
          {accessNames[key][language]}</label>)}
      </fieldset>
      {([["verified", "Only places with verified access information", "শুধু যাচাইকৃত প্রবেশ তথ্য আছে এমন জায়গা"],
        ["h24", "Tagged open 24 hours", "২৪ ঘণ্টা খোলা ট্যাগ"], ["emerg", "Emergency tag", "জরুরি ট্যাগ"]] as const).map(([key, en, bn]) =>
        <label key={key} className={styles.check}>
          <input type="checkbox" checked={filterDraft[key]}
            onChange={event => setFilterDraft(draft => ({ ...draft, [key]: event.target.checked }))} />{t(en, bn)}</label>)}
      <label className={styles.field}>{t("Facility type", "প্রতিষ্ঠানের ধরন")}
        <select value={filterDraft.kind} onChange={event => setFilterDraft(draft => ({ ...draft, kind: event.target.value }))}>
          <option value="">{t("All types", "সব ধরন")}</option>{directoryKinds.map(key => <option key={key} value={key}>{kindNames[key][language]}</option>)}</select></label>
      <label className={styles.field}>{t("Source", "তথ্যের উৎস")}
        <select value={filterDraft.src} onChange={event => setFilterDraft(draft => ({ ...draft, src: event.target.value }))}>
          <option value="">{t("All sources", "সব উৎস")}</option>
          <option value="registry">{t("DGHS registry (government list)", "DGHS রেজিস্ট্রি (সরকারি তালিকা)")}</option>
          <option value="community">{t("OpenStreetMap (community map, not verified)", "OpenStreetMap (কমিউনিটি মানচিত্র, যাচাই করা নয়)")}</option>
        </select></label>
      <label className={styles.field}>{t("Nearby distance (map places only)", "কাছের দূরত্ব (শুধু মানচিত্রের জায়গা)")}
        <select value={filterDraft.radius} onChange={event => setFilterDraft(draft => ({ ...draft, radius: Number(event.target.value) }))}>
          {ALLOWED_RADII.map(value => <option key={value} value={value}>{(value / 1000).toLocaleString(language)} {t("km", "কিমি")}</option>)}</select></label>
      <p className={styles.meta}>{t("Distance only limits nearby map places; directory places are not removed by distance.",
        "দূরত্ব শুধু কাছের মানচিত্রের জায়গা সীমিত করে; তালিকার জায়গা দূরত্বে বাদ যায় না।")}</p>
      {filterNote && <p role="status" className={styles.meta}>{filterNote}</p>}
      <div className={styles.actions}>
        <button type="button" className={styles.button} onClick={clearFiltersNow}>{t("Clear filters", "ফিল্টার মুছুন")}</button>
        <button type="button" className={styles.button} onClick={() => setOverlay(null)}>{t("Cancel", "বাতিল করুন")}</button>
        <button type="button" className={`${styles.button} ${styles.primary}`} onClick={applyFilters}>{t("Show results", "ফলাফল দেখুন")}</button>
      </div>
    </AppDialog>

    <AppDialog open={overlay === "types"} onClose={() => setOverlay(null)} labelledBy="poth-types-title" className={styles.sheet} bare>
      <h2 id="poth-types-title">{t("Understand facility types", "প্রতিষ্ঠানের ধরন জানুন")}</h2>
      <PothCareCoverage district={area} /><button type="button" className={styles.button} onClick={() => setOverlay(null)}>{t("Close", "বন্ধ করুন")}</button>
    </AppDialog>
  </div>;
}
