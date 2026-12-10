"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { Accessibility, MapPin, Search, SlidersHorizontal } from "lucide-react";
import { AppDialog } from "@/components/ui/AppDialog";
import { VoiceDictationButton } from "@/features/adapt";
import { useAdaptPreferences } from "@/features/adapt/hooks/useAdaptPreferences";
import { discoveryResponseSchema } from "@/lib/contracts/poth-discovery";
import { nearbyResponseSchema } from "@/lib/contracts/poth-current";
import { subscribeVoiceHandoff, takeVoiceHandoff } from "@/features/voice/voice-handoff";
import { bdDistricts, divisionNames, type Division } from "./bdDistricts";
import { accessKeys, directoryKinds, normalizeSearch, type DirectoryResult } from "./directoryCore";
import { geoLabel } from "./geoLabels";
import { ALLOWED_RADII, insideBangladesh, type CarePlace, type GeoPoint } from "./nearbyCore";
import { needQuestions, parsePothIntent, type PothNeed } from "./poth-intent";
import { TileMap, pothMapCities } from "./PothNearbyMap";
import { PothCareCoverage } from "./PothCareCoverage";
import { accessNames, kindNames, PlaceRow, usePothEvidence, type PothCopy } from "./PothPlace";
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
const defaultCentre = pothMapCities[0];
const allDistricts = Object.values(bdDistricts).flat().sort();

export function readNeeds(value: string): PothNeed[] {
  return value.split(",").filter((item): item is PothNeed => Object.hasOwn(needQuestions, item));
}

function usePothSource<T>(url: string, parse: (data: unknown) => T, retry: number) {
  const [state, setState] = useState<{ url: string; retry: number; data?: T }>({ url: "", retry: 0 });
  useEffect(() => {
    if (!url) return;
    const controller = new AbortController();
    const timeout = window.setTimeout(() => { setState({ url, retry }); controller.abort(); }, 24_000);
    void fetch(url, { signal: controller.signal }).then(async response => {
      if (!response.ok) throw new Error("Poth data unavailable");
      const data = parse(await response.json());
      if (!controller.signal.aborted) setState({ url, retry, data });
    }).catch(() => {
      if (!controller.signal.aborted) setState({ url, retry });
    }).finally(() => window.clearTimeout(timeout));
    return () => { controller.abort(); window.clearTimeout(timeout); };
  }, [url, parse, retry]);
  const ready = state.url === url && state.retry === retry;
  return { data: url && ready ? state.data : undefined, busy: Boolean(url && !ready), error: Boolean(url && ready && !state.data) };
}

export function PothFind({ params, update, t, language, visible, saved, onSave, onOpen, onVoiceNeeds }: {
  params: URLSearchParams; update: UpdatePothUrl; t: PothCopy; language: "bn" | "en"; visible: boolean;
  saved: readonly ResultPlace[]; onSave: (place: ResultPlace) => void;
  onOpen: (place: ResultPlace, trigger: HTMLElement) => void;
  onVoiceNeeds: (needs: PothNeed[], reveal?: boolean) => void;
}) {
  const { prefs } = useAdaptPreferences();
  const [draft, setDraft] = useState<string | null>(null);
  const [speech, setSpeech] = useState(false);
  const [privateFilters, setPrivateFilters] = useState<Record<string, string> | null>(null);
  const [position, setPosition] = useState<GeoPoint | null>(null);
  const [livePoint, setLivePoint] = useState("");
  const [retry, setRetry] = useState(0);
  const [overlay, setOverlay] = useState<"area" | "filters" | "types" | null>(null);
  const [locationStatus, setLocationStatus] = useState<"waiting" | "denied" | "invalid" | null>(null);
  const [tilesFailed, setTilesFailed] = useState(false);
  const [highlighted, setHighlighted] = useState<string | null>(null);
  const [nearbyWindow, setNearbyWindow] = useState<{ key: string; limit: number }>({ key: "", limit: 10 });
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
  const city = pothMapCities.find(item => item.name === (area || division));
  const centre = position ?? city ?? (area || division ? null : defaultCentre);
  const directory = usePothSource<DirectoryResult>(
    "/api/poth/facilities?" + new URLSearchParams({ view: "discovery", q, division, district: area, kind, source: src, page,
      ...(get("h24") === "1" ? { h24: "1" } : {}), ...(get("emerg") === "1" ? { emerg: "1" } : {}),
      ...(verified ? { verified: "1" } : {}),
    }),
    discoveryResponseSchema.parse, retry,
  );
  const pointKey = centre ? [centre.lat, centre.lon, radius].join(",") : "";
  const nearbyUrl = centre && src !== "registry"
    ? "/api/poth/nearby?" + new URLSearchParams({ lat: String(centre.lat), lon: String(centre.lon), radius: String(radius), mode: livePoint === pointKey ? "live" : "snapshot" })
    : "";
  const nearby = usePothSource(nearbyUrl, nearbyResponseSchema.parse, retry);
  const names = normalizeSearch(q).split(" ").filter(Boolean);
  const nearbyPlaces: CarePlace[] = (nearby.data?.places ?? []).filter(place => (!kind || place.kind === kind) &&
    names.every(term => normalizeSearch(place.name + " " + (place.address ?? "")).includes(term)));
  const nearbyWindowKey = [nearbyUrl, q, kind, get("h24"), get("emerg"), get("verified")].join("|");
  const nearbyLimit = nearbyWindow.key === nearbyWindowKey ? nearbyWindow.limit : 10;
  const candidates = mergePlaces(directory.data?.places ?? [], nearbyPlaces.slice(0, nearbyLimit), centre);
  const claims = usePothEvidence(candidates.map(place => place.id));
  const directoryIds = new Set(directory.data?.places.map(place => place.id));
  const filtered = candidates.filter(place => {
    return (!verified || directoryIds.has(place.id) || accessKeys.some(key => claims[place.id]?.[key]?.value === "reported_available")) &&
      (get("h24") !== "1" || place.hours?.trim() === "24/7") &&
      (get("emerg") !== "1" || place.emergencyTagged);
  });
  const order = get("sort");
  const results = order === "name" ? [...filtered].sort((a, b) => a.name.localeCompare(b.name))
    : order === "near" && centre ? [...filtered].sort((a, b) => (a.distanceKm ?? Infinity) - (b.distanceKm ?? Infinity)) : filtered;
  const pins = results.flatMap((place, index) => place.lat === null || place.lon === null ? [] : [{
    ...place, lat: place.lat, lon: place.lon, name: (language === "bn" ? place.nameBn : null) ?? place.name, number: index + 1, place,
  }]);
  const mapCentre = centre ?? pins[0];
  const field = (key: string, value: string) => {
    if (privateFilters && Object.hasOwn(privateFilters, key)) {
      setPrivateFilters({ ...privateFilters, [key]: value });
      update({ page: "" });
    } else update({ [key]: value, page: "" });
  };

  useEffect(() => {
    function receive() {
      const handoff = takeVoiceHandoff("search_poth");
      if (!handoff) return;
      const { filters, needs: detected } = parsePothIntent(handoff.text);
      setDraft(handoff.text);
      setPrivateFilters({ q: filters.q, division: filters.division, area: filters.district, kinds: filters.kind, access: filters.access, need: detected.join(","), intent: "" });
      onVoiceNeeds(detected, true);
      window.requestAnimationFrame(() => searchField.current?.focus());
    }
    const timer = window.setTimeout(receive, 0);
    const unsubscribe = subscribeVoiceHandoff(receive);
    return () => { window.clearTimeout(timer); unsubscribe(); };
  }, [onVoiceNeeds]);

  function submit(event: FormEvent) {
    event.preventDefault();
    const { filters, needs: detected } = parsePothIntent(draft ?? q, true);
    setPrivateFilters(null);
    onVoiceNeeds([]);
    if (filters.district && filters.district !== area) {
      setPosition(null);
      setLivePoint("");
      locationRevision.current++;
    }
    update({ q: filters.q, division: filters.division || division, area: filters.district || area, kinds: filters.kind || kind,
      access: filters.access || access.join(","), need: detected.join(","), intent: "", page: "" });
  }

  function clear(all: boolean) {
    setPrivateFilters(null);
    onVoiceNeeds([]);
    setDraft("");
    if (all) { locationRevision.current++; setPosition(null); setLivePoint(""); }
    update({ ...Object.fromEntries((all ? [...filterKeys, "q"] : ["kinds", "access", "verified", "h24", "emerg", "src", "intent", "need"]).map(key => [key, ""])), page: "" });
  }

  function locate() {
    const revision = ++locationRevision.current;
    function unavailable() {
      if (revision !== locationRevision.current) return;
      setLocationStatus("denied");
      areaButton.current?.focus();
    }
    if (!navigator.geolocation) { unavailable(); return; }
    setLocationStatus("waiting");
    navigator.geolocation.getCurrentPosition(({ coords }) => {
      if (revision !== locationRevision.current) return;
      const point = { lat: coords.latitude, lon: coords.longitude };
      if (!insideBangladesh(point)) { unavailable(); return; }
      setPosition(point); setLivePoint(""); setLocationStatus(null); setTilesFailed(false);
    }, unavailable, { timeout: 12000, maximumAge: 60000 });
  }

  function applyArea(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const lat = String(data.get("latitude") ?? "").trim();
    const lon = String(data.get("longitude") ?? "").trim();
    const point = { lat: Number(lat), lon: Number(lon) };
    if ((lat || lon) && (!lat || !lon || !insideBangladesh(point))) { setLocationStatus("invalid"); return; }
    locationRevision.current++;
    setPosition(lat ? point : null);
    setLivePoint("");
    setLocationStatus(null); setOverlay(null); setTilesFailed(false);
  }

  function remove(key: string, value = "") {
    if (key === "need" && privateFilters) onVoiceNeeds(readNeeds(value));
    if (key === "q") setDraft("");
    if (key === "area" || key === "division") { locationRevision.current++; setPosition(null); }
    field(key, value);
    window.requestAnimationFrame(() => heading.current?.focus());
  }

  const active = filterKeys.filter(key => Boolean(get(key))).length;
  const busy = directory.busy || nearby.busy;
  const savedIds = new Set(saved.map(place => place.id));

  return <div className={styles.stack} hidden={!visible}>
    <header className={`${styles.panel} ${styles.hero} ${styles.stack}`}>
      <h1 id="poth-find-heading" tabIndex={-1}>{t("Where do you need to go?", "কোথায় যাবেন?")}</h1>
      <p>{t("Search by name or in your own words. Location is optional.", "নাম লিখে বা নিজের কথায় খুঁজুন। অবস্থান না দিলেও চলবে।")}</p>
      <form className={styles.command} onSubmit={submit}>
        <label className={styles.field}><span>{t("Search for care", "সেবা খুঁজুন")}</span>
          <input ref={searchField} type="search" value={draft ?? q} maxLength={120} onChange={event => setDraft(event.currentTarget.value)}
            placeholder={t("e.g. a maternity centre in Gazipur", "যেমন গাজীপুরে প্রসবের স্থান")} />
        </label>
        <div className={styles.commandActions}>
          <button type="submit" className={`${styles.button} ${styles.primary}`}><Search size={18} aria-hidden="true" />{t("Search", "খুঁজুন")}</button>
          <button type="button" className={styles.textButton} aria-expanded={speech} onClick={() => setSpeech(!speech)}>{t("Use voice input", "কণ্ঠে লিখুন")}</button>
        </div>
      </form>
      {speech && visible && <VoiceDictationButton language={language} value={draft ?? q} maxLength={120} onChange={setDraft} focusTargetRef={searchField} />}
      <div className={styles.actions}>
        <button type="button" ref={areaButton} className={styles.button} aria-haspopup="dialog" onClick={() => setOverlay("area")}><MapPin size={18} aria-hidden="true" />{area || division ? geoLabel(area || division, language) : t("Choose area", "এলাকা বাছুন")}</button>
        <button type="button" className={styles.textButton} onClick={locate}>{t("Use my location", "আমার অবস্থান")}</button>
        {position && <button type="button" className={styles.textButton} onClick={() => { locationRevision.current++; setPosition(null); }}>{t("Clear precise location", "সঠিক অবস্থান মুছুন")}</button>}
      </div>
      {locationStatus && <p role="status">{locationStatus === "waiting" ? t("Waiting for location permission…", "অবস্থানের অনুমতির জন্য অপেক্ষা হচ্ছে…")
        : locationStatus === "invalid" ? t("Enter valid coordinates in Bangladesh.", "বাংলাদেশের সঠিক অক্ষাংশ ও দ্রাঘিমাংশ লিখুন।")
        : t("Location is unavailable. Choose an area or search without location.", "অবস্থান পাওয়া যায়নি। এলাকা বেছে নিন বা অবস্থান ছাড়াই খুঁজুন।")}</p>}
      <div className={styles.chipRow} role="group" aria-label={t("What do you need?", "কী দরকার?")}>
        <button type="button" className={styles.chip} aria-pressed={!get("intent")} onClick={() => { setPrivateFilters(null); update({ intent: "", kinds: "", need: "", page: "" }); }}>{t("All", "সব")}</button>
        {intentChips.map(([id, en, bn, category, need, picture]) => <button key={id} type="button" className={styles.chip} aria-pressed={get("intent") === id} onClick={() => {
          setPrivateFilters(null); update({ intent: id, kinds: category, need, page: "" });
        }}>{prefs.communication === "aac" && <span aria-hidden="true">{picture}</span>}{t(en, bn)}</button>)}
        <button className={styles.textButton} type="button" aria-haspopup="dialog" onClick={() => setOverlay("types")}>{t("Understand facility types", "ধরনগুলোর পার্থক্য")}</button>
      </div>
      {!!needs.length && <div className={styles.chipRow} aria-label={t("Call-ahead questions understood", "ফোনের জন্য বোঝা প্রশ্ন")}>
        <span>{t("Questions to ask", "ফোনে জিজ্ঞেস করবেন")}</span>
        {needs.map(need => <button key={need} type="button" className={styles.chip} onClick={() => remove("need", needs.filter(item => item !== need).join(","))}>
          {needQuestions[need][language]} <span aria-hidden="true">×</span><span className="sr-only"> {t("Remove", "সরান")}</span>
        </button>)}
      </div>}
    </header>

    <section className={styles.stack} aria-labelledby="poth-directory-title">
      <div className={styles.resultBar}>
        <h2 ref={heading} id="poth-directory-title" tabIndex={-1} aria-live="polite" className={styles.sectionTitle}>{busy ? t("Searching…", "খোঁজা হচ্ছে…")
          : t(`${results.length} places shown`, `${results.length.toLocaleString("bn-BD")}টি জায়গা দেখানো হচ্ছে`)}</h2>
        <div className={styles.actions}>
          <button type="button" className={styles.button} aria-haspopup="dialog" onClick={() => setOverlay("filters")}><SlidersHorizontal size={17} aria-hidden="true" />{t("Filters", "ফিল্টার")}{active ? ` (${active.toLocaleString(language)})` : ""}</button>
          <label className={styles.field}>{t("Sort", "সাজান")}<select value={order} onChange={event => field("sort", event.target.value)}>
            <option value="">{t("Directory order", "তালিকার ক্রম")}</option><option value="near" disabled={!centre}>{t("Nearest shown first", "দেখানো কাছের স্থান আগে")}</option>
            <option value="name">{t("Name", "নাম")}</option>
          </select></label>
          <div className={styles.chipRow} role="group" aria-label={t("Results view", "ফলাফল দেখার ধরন")}>
            <button type="button" className={styles.chip} aria-pressed={view === "list" || tilesFailed} onClick={() => field("view", "list")}>{t("List", "তালিকা")}</button>
            <button type="button" className={styles.chip} aria-pressed={view === "map" && !tilesFailed} onClick={() => { setTilesFailed(false); field("view", "map"); }}>{t("Map", "মানচিত্র")}</button>
          </div>
        </div>
      </div>
      {(area || q || kind || src || access.length > 0 || verified || get("h24") === "1" || get("emerg") === "1") && <div className={styles.chipRow} role="list" aria-label={t("Active filters", "সক্রিয় ফিল্টার")}>
        {[
          ["q", q], ["area", area && geoLabel(area, language)], ["kinds", kind && kindNames[kind][language]],
          ["src", src === "registry" ? "DGHS" : src && "OpenStreetMap"],
          ["verified", verified ? t("Verified access", "যাচাইকৃত প্রবেশ") : ""],
          ["h24", get("h24") === "1" ? t("Tagged 24 hours", "২৪ ঘণ্টা ট্যাগ") : ""],
          ["emerg", get("emerg") === "1" ? t("Emergency tag", "জরুরি ট্যাগ") : ""],
        ].filter(([, value]) => value).map(([key, value]) => <span role="listitem" key={key}><button type="button" className={styles.chip} onClick={() => remove(key)}>{value} ×<span className="sr-only"> {t("Remove", "সরান")}</span></button></span>)}
        {access.map(key => <span role="listitem" key={key}><button type="button" className={styles.chip} onClick={() => remove("access", access.filter(item => item !== key).join(","))}><Accessibility size={16} aria-hidden="true" />{accessNames[key][language]} ×<span className="sr-only"> {t("Remove", "সরান")}</span></button></span>)}
      </div>}
      {centre && !position && !area && !division && <p className={styles.meta}>{t("The directory covers Bangladesh. Nearby map records start around Dhaka.", "তালিকায় সারা বাংলাদেশের তথ্য আছে। কাছের মানচিত্রের তথ্য ঢাকার আশপাশ দিয়ে শুরু হয়।")}</p>}
      {(directory.error || nearby.error) && <div role="status" className={styles.error}><span>{directory.error ? t("The directory could not load.", "তালিকা আনা যায়নি।") : t("Nearby map records could not load. You can still use the directory.", "কাছের মানচিত্রের তথ্য আনা যায়নি। তালিকা ব্যবহার করতে পারবেন।")}</span>
        <button type="button" className={styles.button} onClick={() => setRetry(value => value + 1)}>{t("Retry", "আবার চেষ্টা করুন")}</button></div>}
      {tilesFailed && <p role="status">{t("The map could not load. The list is available below.", "মানচিত্র লোড হয়নি। নিচে তালিকা আছে।")}</p>}
      {busy && !results.length && <div aria-hidden="true" className={styles.resultSkeleton} />}
      {!busy && !results.length && !directory.error && <div className={`${styles.panel} ${styles.stack}`}>
        <p>{nearbyPlaces.length > nearbyLimit
          ? t("No matches among the places loaded so far. You can load more nearby places.", "এখন পর্যন্ত আনা জায়গাগুলোতে মিল নেই। আরও কাছের জায়গা দেখতে পারেন।")
          : t("No places match this search.", "এই খোঁজে কিছু পাওয়া যায়নি।")}</p>
        <div className={styles.actions}><button type="button" className={styles.button} onClick={() => clear(false)}>{t("Reduce filters", "ফিল্টার কমান")}</button>
          <button type="button" className={styles.button} onClick={() => clear(true)}>{t("Search all areas", "সব এলাকায় দেখুন")}</button></div>
      </div>}
      <div className={view === "map" && !tilesFailed ? styles.mapLayout : undefined}>
        <ol id="poth-facility-cards" className={styles.resultList} aria-label={t("Places (accessible alternative to the map)", "জায়গার তালিকা (মানচিত্রের বিকল্প)")}>
          {results.map((place, index) => <li key={place.id} onPointerEnter={() => setHighlighted(place.id)} onPointerLeave={() => setHighlighted(null)}
            onFocus={() => setHighlighted(place.id)} onBlur={() => setHighlighted(null)}><PlaceRow place={place} number={index + 1} t={t} language={language}
            evidence={claims[place.id]} needs={access} saved={savedIds.has(place.id)} onSave={() => onSave(place)}
            onOpen={trigger => onOpen(place, trigger)} /></li>)}
        </ol>
        {view === "map" && !tilesFailed && <div className={styles.mapAside}>{mapCentre && pins.length
          ? <TileMap key={`${mapCentre.lat},${mapCentre.lon},${radius}`} center={mapCentre} radius={radius} places={pins} selected={pins.find(pin => pin.id === highlighted) ?? null}
            onSelect={(pin, trigger) => onOpen(pin.place, trigger)}
            onTileError={() => setTilesFailed(true)} />
          : <p className={styles.notice}>{t("These results have no map positions. Use the list.", "এই ফলাফলের মানচিত্র অবস্থান নেই। তালিকা ব্যবহার করুন।")}</p>}</div>}
      </div>
      {directory.data && directory.data.pages > 1 && <div className={styles.actions}>
        <button type="button" className={styles.button} disabled={directory.data.page <= 1} onClick={() => update({ page: String(directory.data!.page - 1) })}>{t("Previous directory page", "তালিকার আগের পাতা")}</button>
        <span>{directory.data.page.toLocaleString(language)} / {directory.data.pages.toLocaleString(language)}</span>
        <button type="button" className={styles.button} disabled={directory.data.page >= directory.data.pages} onClick={() => update({ page: String(directory.data!.page + 1) })}>{t("Next directory page", "তালিকার পরের পাতা")}</button>
      </div>}
      {nearbyUrl && <div className={styles.actions}><button type="button" className={styles.textButton} onClick={() => { setLivePoint(pointKey); setRetry(value => value + 1); }}>
        {t("Refresh nearby map records", "কাছের মানচিত্রের তথ্য আবার দেখুন")}</button>
        {nearbyPlaces.length > nearbyLimit && <button type="button" className={styles.button} onClick={() =>
          setNearbyWindow({ key: nearbyWindowKey, limit: nearbyLimit + 10 })}>{t("Show more nearby places", "আরও কাছের জায়গা দেখুন")}</button>}
      {nearby.data && <span className={styles.meta}>{nearby.data.dataMode === "live-plus-snapshot" ? t("Live and saved map records", "সরাসরি ও রাখা মানচিত্রের তথ্য") : t("Saved map snapshot", "রাখা মানচিত্রের তথ্য")}
        {nearby.data.truncated && t(" · some records may be omitted", " · কিছু তথ্য বাদ পড়তে পারে")}</span>}
      </div>}
    </section>

    <AppDialog open={overlay === "area"} onClose={() => setOverlay(null)} labelledBy="poth-area-title" className={styles.sheet} bare>
      <h2 id="poth-area-title">{t("Search a location", "এলাকায় খুঁজুন")}</h2>
      <form className={styles.stack} onSubmit={applyArea}>
        <label className={styles.field}>{t("Division", "বিভাগ")}<select value={division} onChange={event => {
          setPrivateFilters(null); update({ division: event.target.value, area: "", page: "" });
        }}><option value="">{t("All divisions", "সব বিভাগ")}</option>{divisionNames.map(name => <option key={name} value={name}>{geoLabel(name, language)}</option>)}</select></label>
        <label className={styles.field}>{t("District", "জেলা")}<select value={area} onChange={event => field("area", event.target.value)}>
          <option value="">{t("All districts", "সব জেলা")}</option>{districts.map(name => <option key={name} value={name}>{geoLabel(name, language)}</option>)}</select></label>
        <p>{t("GPS is optional. For nearby results, coordinates go to PROHOR. A live refresh can forward the search point to the map data provider.", "জিপিএস ঐচ্ছিক। কাছের ফলাফলের জন্য অবস্থান প্রহরে যায়। সরাসরি হালনাগাদ করলে খোঁজার অবস্থান মানচিত্রের তথ্যদাতার কাছে যেতে পারে।")}</p>
        <label className={styles.field}>{t("Latitude (optional)", "অক্ষাংশ (ঐচ্ছিক)")}<input name="latitude" inputMode="decimal" /></label>
        <label className={styles.field}>{t("Longitude (optional)", "দ্রাঘিমাংশ (ঐচ্ছিক)")}<input name="longitude" inputMode="decimal" /></label>
        {locationStatus === "invalid" && <p role="alert">{t("Enter valid coordinates in Bangladesh.", "বাংলাদেশের সঠিক অক্ষাংশ ও দ্রাঘিমাংশ লিখুন।")}</p>}
        <div className={styles.actions}><button className={`${styles.button} ${styles.primary}`} type="submit">{t("Search this area", "এই এলাকায় খুঁজুন")}</button><button type="button" className={styles.button} onClick={() => setOverlay(null)}>{t("Close", "বন্ধ করুন")}</button></div>
      </form>
    </AppDialog>

    <AppDialog open={overlay === "filters"} onClose={() => setOverlay(null)} labelledBy="poth-filter-title" className={styles.sheet} bare>
      <h2 id="poth-filter-title">{t("Filter places", "জায়গা ফিল্টার করুন")}</h2>
      <fieldset className={styles.stack}><legend>{t("My access needs", "আমার প্রবেশ ও যোগাযোগের প্রয়োজন")}</legend>
        <p>{t("Used to show matches. Unknown facilities remain in the results.", "মিল দেখাতে ব্যবহার হয়। অজানা সুবিধার জায়গাও ফলাফলে থাকে।")}</p>
        {accessKeys.map(key => <label className={styles.check} key={key}><input type="checkbox" checked={access.includes(key)} onChange={event => field("access", (event.target.checked ? [...access, key] : access.filter(item => item !== key)).join(","))} />{accessNames[key][language]}</label>)}
      </fieldset>
      {([["verified", "Only verified access available", "শুধু যাচাইকৃত প্রবেশ সুবিধা"], ["h24", "Tagged open 24 hours", "২৪ ঘণ্টা খোলা ট্যাগ"], ["emerg", "Emergency tag", "জরুরি ট্যাগ"]] as const).map(([key, en, bn]) => <label key={key} className={styles.check}><input type="checkbox" checked={get(key) === "1"} onChange={event => field(key, event.target.checked ? "1" : "")} />{t(en, bn)}</label>)}
      <label className={styles.field}>{t("Facility type", "প্রতিষ্ঠানের ধরন")}<select value={kind} onChange={event => { setPrivateFilters(null); update({ kinds: event.target.value, intent: "", page: "" }); }}>
        <option value="">{t("All types", "সব ধরন")}</option>{directoryKinds.map(key => <option key={key} value={key}>{kindNames[key][language]}</option>)}</select></label>
      <label className={styles.field}>{t("Source", "তথ্যের উৎস")}<select value={src} onChange={event => field("src", event.target.value)}>
        <option value="">{t("All sources", "সব উৎস")}</option><option value="registry">DGHS</option><option value="community">OpenStreetMap</option></select></label>
      <label className={styles.field}>{t("Nearby distance", "কাছের দূরত্ব")}<select value={radius} onChange={event => field("radius", event.target.value)}>
        {ALLOWED_RADII.map(value => <option key={value} value={value}>{(value / 1000).toLocaleString(language)} {t("km", "কিমি")}</option>)}</select></label>
      <div className={styles.actions}><button type="button" className={styles.button} onClick={() => clear(false)}>{t("Clear filters", "ফিল্টার মুছুন")}</button>
        <button type="button" className={`${styles.button} ${styles.primary}`} onClick={() => setOverlay(null)}>{t("Show results", "ফলাফল দেখুন")}</button></div>
    </AppDialog>

    <AppDialog open={overlay === "types"} onClose={() => setOverlay(null)} labelledBy="poth-types-title" className={styles.sheet} bare>
      <h2 id="poth-types-title">{t("Understand facility types", "প্রতিষ্ঠানের ধরন জানুন")}</h2>
      <PothCareCoverage /><button type="button" className={styles.button} onClick={() => setOverlay(null)}>{t("Close", "বন্ধ করুন")}</button>
    </AppDialog>
  </div>;
}
