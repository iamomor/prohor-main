"use client";

import { useEffect, useId, useRef, useState } from "react";
import { BadgeCheck, Check, ChevronRight, Clock3, ExternalLink, Heart, MapPin, Phone, PhoneOff, Users } from "lucide-react";
import { z } from "zod";
import { AACComposer, HeldAacText, ReadAloudButton, VoiceDictationButton, mergeAacText, useAdaptPreferences } from "@/features/adapt";
import { accessKeys, type AccessFeature } from "./directoryCore";
import { geoLabel } from "./geoLabels";
import { needQuestions, type PothNeed } from "./poth-intent";
import { roleNames, roles, type PlanRole, type PothPlanData, type ResultPlace } from "./poth-plan";
import { isPlausibleBdPhone, normalizeDigits, phoneDigits, truncateGraphemes } from "./poth-text";
import styles from "./poth.module.css";

export type PothCopy = (en: string, bn: string) => string;
type Labels = { t: PothCopy; language: "bn" | "en" };
export const kindNames = {
  hospital: { en: "Hospital", bn: "হাসপাতাল" }, clinic: { en: "Clinic", bn: "ক্লিনিক" },
  maternity: { en: "Maternity-tagged", bn: "মাতৃসেবা ট্যাগ" }, midwife: { en: "Midwife", bn: "ধাত্রী" },
  doctor: { en: "Doctor", bn: "চিকিৎসক" }, pharmacy: { en: "Pharmacy", bn: "ওষুধের দোকান" },
};
export const accessNames = {
  wheelchair: { en: "Step-free or wheelchair access", bn: "সিঁড়িবিহীন বা হুইলচেয়ার প্রবেশ" },
  accessibleToilet: { en: "Accessible toilet", bn: "প্রবেশগম্য টয়লেট" }, hearingLoop: { en: "Hearing loop", bn: "হিয়ারিং লুপ" },
};
const values = z.enum(["reported_available", "reported_limited", "reported_unavailable", "unknown"]);
const evidenceSchema = z.object({ claims: z.array(z.object({
  facility_id: z.string(), attribute: z.enum(accessKeys as [AccessFeature, ...AccessFeature[]]), value: values,
  verification_source: z.string().nullable(), verified_on: z.string().nullable(),
})) });
type Claim = z.infer<typeof evidenceSchema>["claims"][number];
export type PlaceEvidence = Partial<Record<AccessFeature, Claim>>;

/**
 * Verified access evidence per place. The return shape stays a plain map for
 * existing callers; failure is reported through the optional callback so the
 * UI can say "verified information could not be loaded" instead of silently
 * showing everything as unknown.
 */
export function usePothEvidence(ids: string[], onState?: (state: "loading" | "ready" | "error") => void) {
  const key = [...new Set(ids)].sort().join(",");
  const [snapshot, setSnapshot] = useState<{ key: string; places: Record<string, PlaceEvidence> }>({ key: "", places: {} });
  const report = useRef(onState);
  useEffect(() => { report.current = onState; });
  useEffect(() => {
    if (!key) { report.current?.("ready"); return; }
    report.current?.("loading");
    const controller = new AbortController();
    const all = key.split(",");
    const batches = Array.from({ length: Math.ceil(all.length / 20) }, (_, index) => all.slice(index * 20, index * 20 + 20));
    void Promise.all(batches.map(async batch => {
      const params = new URLSearchParams(batch.map(id => ["facilityId", id]));
      const response = await fetch("/api/poth/access-evidence?" + params, { signal: controller.signal });
      if (!response.ok) throw new Error("evidence unavailable");
      return evidenceSchema.parse(await response.json()).claims;
    })).then(groups => {
      if (controller.signal.aborted) return;
      const places: Record<string, PlaceEvidence> = {};
      for (const claim of groups.flat()) (places[claim.facility_id] ??= {})[claim.attribute] = claim;
      setSnapshot({ key, places });
      report.current?.("ready");
    }).catch(() => {
      if (!controller.signal.aborted) report.current?.("error");
    });
    return () => controller.abort();
  }, [key]);
  return snapshot.key === key ? snapshot.places : {};
}

export function placeName(place: ResultPlace, language: Labels["language"]) {
  return (language === "bn" ? place.nameBn : null) ?? place.name;
}
/**
 * A call link for the first plausible Bangladesh number in the text, so a
 * facility phone written with Bangla digits, an extension ("ext 12"), or two
 * numbers separated by "/" or ";" still gets a working call button.
 */
export function phoneHref(phone: string | null) {
  if (!phone) return undefined;
  const cleaned = normalizeDigits(phone).replace(/\b(?:ext|extension|x)\.?\s*\d+\s*$/i, "");
  for (const part of cleaned.split(/[;/,|]/)) {
    const digits = phoneDigits(part);
    if (isPlausibleBdPhone(digits)) return "tel:" + digits;
  }
  // Fall back to the whole string when it is one plain number.
  const digits = phoneDigits(cleaned);
  return isPlausibleBdPhone(digits) ? "tel:" + digits : undefined;
}
/** Phone number shown in the UI language's digits. */
export function displayPhone(phone: string, language: "bn" | "en") {
  const latin = normalizeDigits(phone);
  return language === "bn" ? latin.replace(/[0-9]/g, digit => "০১২৩৪৫৬৭৮৯"[Number(digit)]) : latin;
}
/** One rule everywhere for the 24-hour tag (trim + case), card/detail/compare. */
export function isOpen24(hours: string | null | undefined) {
  return (hours ?? "").trim().toLowerCase() === "24/7";
}
const statuses = {
  reported_available: ["✓ Available", "✓ আছে"],
  reported_limited: ["◐ Limited", "◐ সীমিত"],
  reported_unavailable: ["× Unavailable", "× নেই"],
  unknown: ["? Unknown", "? জানা নেই"],
} as const;
function accessText(place: ResultPlace, key: AccessFeature, t: PothCopy, claim?: Claim) {
  const value = claim?.value ?? place.accessibility[key];
  const suffix = claim && value !== "unknown" ? t("verified", "যাচাইকৃত")
    : value !== "unknown" ? t("reported", "উৎসে উল্লেখ") : "";
  return [t(statuses[value][0], statuses[value][1]), suffix].filter(Boolean).join(" · ");
}

export type AccessState = "verified-match" | "match" | "limited" | "unknown" | "mismatch";
export function accessState(place: ResultPlace, key: AccessFeature, claim?: Claim): AccessState {
  const value = claim?.value ?? place.accessibility[key];
  if (value === "reported_available") return claim ? "verified-match" : "match";
  if (value === "reported_limited") return "limited";
  if (value === "reported_unavailable") return "mismatch";
  return "unknown";
}
function sourceName(place: ResultPlace, t: PothCopy) {
  return place.source === "registry"
    ? t("DGHS registry (government facility list)", "DGHS রেজিস্ট্রি (সরকারি প্রতিষ্ঠানের তালিকা)")
    : t("OpenStreetMap · community map (not verified)", "OpenStreetMap · কমিউনিটি মানচিত্র (যাচাই করা নয়)");
}
function sourceNameShort(place: ResultPlace, t: PothCopy) {
  return place.source === "registry" ? t("DGHS registry", "DGHS রেজিস্ট্রি") : t("OpenStreetMap · community", "OpenStreetMap · কমিউনিটি");
}

export function PlaceRow({ place, number, t, language, evidence, needs, saved, onSave, onOpen }: Labels & {
  place: ResultPlace; number?: number; evidence?: PlaceEvidence; needs: AccessFeature[]; saved: boolean;
  onSave: () => void; onOpen: (trigger: HTMLElement) => void;
}) {
  const { prefs } = useAdaptPreferences();
  const name = placeName(place, language);
  const distance = place.distanceKm === null ? "" : `${place.distanceKm.toLocaleString(language, { maximumFractionDigits: 1 })} ${t("km", "কিমি")}`;
  const area = place.area ?? (place.district && (geoLabel(place.district, language) +
    (place.districtEstimated ? t(" (district estimated from the map point)", " (জেলা মানচিত্রের বিন্দু থেকে আনুমানিক)") : "")));
  const phone = phoneHref(place.phone);
  // A "name" that is really coordinates (some mapped pharmacies) is labelled
  // honestly instead of pretending to be a facility name.
  const coordinateName = /^[\d০-৯]+(?:[.。,][\d০-৯]+)?\s*[, ]\s*[\d০-৯]+(?:[.。,][\d০-৯]+)?$/.test(name.trim());
  const shownName = coordinateName
    ? t(`Unnamed ${kindNames[place.kind].en.toLowerCase()} (map point only)`, `নামহীন ${kindNames[place.kind].bn} (শুধু মানচিত্রের বিন্দু)`)
    : name;
  const matchBadge = (key: AccessFeature) => {
    const state = accessState(place, key, evidence?.[key]);
    const label = state === "verified-match" ? t("✓ Matches your need · verified", "✓ আপনার প্রয়োজনের সঙ্গে মেলে · যাচাইকৃত")
      : state === "match" ? t("✓ Matches your need · reported, not verified", "✓ আপনার প্রয়োজনের সঙ্গে মেলে · উৎসে উল্লেখ, যাচাই হয়নি")
      : state === "limited" ? t("◐ Limited for your need · confirm by phone", "◐ আপনার প্রয়োজনে সীমিত · ফোনে নিশ্চিত করুন")
      : state === "mismatch" ? t("× Does not match your need", "× আপনার প্রয়োজনের সঙ্গে মেলে না")
      : t("? Unknown for your need · ask by phone", "? আপনার প্রয়োজনে জানা নেই · ফোনে জিজ্ঞেস করুন");
    return <li key={key} data-state={state} className={state === "verified-match" || state === "match" ? styles.factOk : state === "unknown" ? styles.factSoft : styles.factWarn}>
      {accessNames[key][language]} · {label}</li>;
  };
  return <article className={styles.placeRow}>
    {number !== undefined && <span aria-hidden="true" className={styles.pinNumber}>{number.toLocaleString(language)}</span>}
    <div className={styles.placeBody}>
      <p className={styles.placeMeta}>{[kindNames[place.kind][language], distance, area].filter(Boolean).join(" · ")}
        {place.kind === "maternity" && <span> · {place.kindInferred
          ? t("maternity guessed from the name only; confirm delivery by phone", "নাম দেখে মাতৃসেবা অনুমান করা; প্রসব ফোনে নিশ্চিত করুন")
          : t("the listing mentions maternity care; confirm delivery by phone", "তালিকায় মায়ের সেবার উল্লেখ আছে; প্রসব ফোনে নিশ্চিত করুন")}</span>}</p>
      <h3 dir="auto"><button type="button" className={styles.placeName} aria-haspopup="dialog" onClick={event => onOpen(event.currentTarget)}>{shownName}</button></h3>
      <p className={styles.placeFacts}>
        <span className={place.source === "registry" ? styles.factOk : styles.factSoft} title={sourceName(place, t)}>{place.source === "registry" ? <BadgeCheck size={15} aria-hidden="true" /> : <Users size={15} aria-hidden="true" />}{sourceNameShort(place, t)}<span className="sr-only"> · {sourceName(place, t)}</span></span>
        {place.emergencyTagged && <span className={styles.factWarn}>{t("Emergency tag · confirm", "জরুরি ট্যাগ · নিশ্চিত করুন")}</span>}
        {isOpen24(place.hours) && <span className={styles.factWarn}>{t("24-hour tag · confirm", "২৪ ঘণ্টা ট্যাগ · নিশ্চিত করুন")}</span>}
      </p>
      {needs.length > 0 && <ul className={styles.accessMatches}>{needs.map(matchBadge)}</ul>}
      {prefs.readAloud !== false && <ReadAloudButton compact language={language} text={[shownName, kindNames[place.kind][language], distance, area, sourceNameShort(place, t)].filter(Boolean).join(". ")} />}
    </div>
    <div className={styles.placeActions}>
      <button type="button" className={styles.iconButton} aria-pressed={saved} onClick={onSave}>
        <Heart size={19} aria-hidden="true" fill={saved ? "currentColor" : "none"} /><span className="sr-only">{saved ? t("✓ Saved", "✓ রাখা হয়েছে") : t("Save place", "জায়গা রাখুন")} · {shownName}</span></button>
      {phone ? <a className={styles.iconButton} href={phone}><Phone size={18} aria-hidden="true" /><span className="sr-only">{t(`Call ${shownName}`, `${shownName}-এ কল করুন`)}</span></a>
        : <span className={styles.iconMuted} title={t("Phone number unavailable", "ফোন নম্বর নেই")}><PhoneOff size={18} aria-hidden="true" /><span className="sr-only">{t("Phone number unavailable", "ফোন নম্বর নেই")}</span></span>}
      <button type="button" className={styles.detailsLink} aria-haspopup="dialog" onClick={event => onOpen(event.currentTarget)}>{t("Details & preparation", "বিস্তারিত ও প্রস্তুতি")}<ChevronRight size={17} aria-hidden="true" /></button>
    </div>
  </article>;
}

/** Approximate street address for places whose source has none (facility coordinates only). */
function useLookedUpAddress(place: ResultPlace, language: "en" | "bn"):
  { address: string | null; state: "idle" | "loading" | "ready" | "error" } {
  const needed = !place.area && place.lat !== null && place.lon !== null && !(place.lat === 0 && place.lon === 0);
  const requestKey = needed ? `${place.id}|${language}` : "";
  const [found, setFound] = useState<{ key: string; address: string | null; failed: boolean }>({ key: "", address: null, failed: false });
  useEffect(() => {
    if (!needed) return;
    const controller = new AbortController();
    // The key includes the language, and a superseded request is aborted, so a
    // slow answer in the old language can never land after a language switch.
    fetch("/api/poth/address?" + new URLSearchParams({ lat: String(place.lat), lon: String(place.lon), lang: language }), { signal: controller.signal })
      .then(response => response.ok ? response.json() : Promise.reject(new Error("address unavailable")))
      .then((body: unknown) => {
        if (controller.signal.aborted) return;
        const parsed = z.object({ address: z.string().nullable() }).safeParse(body);
        setFound({ key: requestKey, address: parsed.success ? parsed.data.address : null, failed: !parsed.success });
      })
      .catch(() => { if (!controller.signal.aborted) setFound({ key: requestKey, address: null, failed: true }); });
    return () => controller.abort();
  }, [needed, place.id, place.lat, place.lon, language, requestKey]);
  if (!needed) return { address: null, state: "idle" };
  if (found.key !== requestKey) return { address: null, state: "loading" };
  return { address: found.address, state: found.failed ? "error" : "ready" };
}

/** A source date shown with a label, in the UI language; raw text if unparsable. */
function localDate(value: string | null | undefined, language: "bn" | "en") {
  if (!value) return "";
  const date = new Date(value + (value.length === 10 ? "T00:00:00" : ""));
  return Number.isNaN(date.getTime()) ? value
    : date.toLocaleDateString(language === "bn" ? "bn-BD" : "en-GB", { day: "numeric", month: "long", year: "numeric" });
}

export function PlaceDetail({ place, t, language, evidence, needs, plan, onSetRole, onSave, onQuestion }: Labels & {
  place: ResultPlace; evidence?: PlaceEvidence; needs: PothNeed[]; plan: PothPlanData;
  onSetRole: (role: PlanRole) => void; onSave: () => void; onQuestion: (question: string) => boolean;
}) {
  const { prefs } = useAdaptPreferences();
  const name = placeName(place, language);
  const lookup = useLookedUpAddress(place, language);
  const sourceArea = [place.area, place.district && geoLabel(place.district, language)].filter(Boolean).join(", ");
  const hasPoint = place.lat !== null && place.lon !== null && !(place.lat === 0 && place.lon === 0)
    && place.lat >= 20.5 && place.lat <= 26.8 && place.lon >= 88 && place.lon <= 92.8;
  // Name + address as the destination (not bare coordinates), so the map app
  // can match the actual place; the point is only a fallback.
  const destination = [name, sourceArea || lookup.address].filter(Boolean).join(", ");
  const directions = hasPoint || destination
    ? "https://www.google.com/maps/dir/?api=1&destination=" + encodeURIComponent(destination || `${place.lat},${place.lon}`) : "";
  const facts: { key: string; Icon: typeof MapPin; label: string; value: string; source: string }[] = [
    sourceArea ? { key: "address", Icon: MapPin, label: t("Address", "ঠিকানা"), value: sourceArea, source: sourceNameShort(place, t) }
      : lookup.address ? { key: "address", Icon: MapPin, label: t("Address (approximate, from the map)", "ঠিকানা (মানচিত্র থেকে, আনুমানিক)"), value: lookup.address, source: "OpenStreetMap Nominatim" }
      : lookup.state === "loading" ? { key: "address", Icon: MapPin, label: t("Address", "ঠিকানা"), value: t("Looking up the approximate address…", "আনুমানিক ঠিকানা খোঁজা হচ্ছে…"), source: "OpenStreetMap Nominatim" }
      : lookup.state === "error" ? { key: "address", Icon: MapPin, label: t("Address", "ঠিকানা"), value: t("The approximate address could not be loaded. Ask the facility for directions.", "আনুমানিক ঠিকানা আনা যায়নি। প্রতিষ্ঠানে ফোন করে পথ জেনে নিন।"), source: "OpenStreetMap Nominatim" } : null,
    place.distanceKm !== null && place.distanceKm !== undefined ? { key: "distance", Icon: MapPin, label: t("Distance at search", "খোঁজার সময় দূরত্ব"), value: `${place.distanceKm.toLocaleString(language, { maximumFractionDigits: 1 })} ${t("km (straight line, not road distance)", "কিমি (সরলরেখায়, রাস্তার দূরত্ব নয়)")}`, source: t("From the search centre", "খোঁজার কেন্দ্র থেকে") } : null,
    place.phone ? { key: "phone", Icon: Phone, label: t("Phone", "ফোন"), value: displayPhone(place.phone, language), source: sourceNameShort(place, t) } : null,
    place.hours ? { key: "hours", Icon: Clock3, label: t("Opening hours (as reported)", "খোলার সময় (উৎসে যেমন)"), value: isOpen24(place.hours) ? t("Tagged open 24 hours · confirm", "২৪ ঘণ্টা খোলা ট্যাগ · নিশ্চিত করুন") : place.hours, source: sourceNameShort(place, t) } : null,
    place.emergencyTagged ? { key: "emergency", Icon: Clock3, label: t("Emergency", "জরুরি"), value: t("Emergency tag in the source · confirm by phone", "উৎসে জরুরি ট্যাগ আছে · ফোনে নিশ্চিত করুন"), source: sourceNameShort(place, t) } : null,
  ].filter((fact): fact is NonNullable<typeof fact> => fact !== null);
  const knownAccess = accessKeys.filter(key => (evidence?.[key]?.value ?? place.accessibility[key]) !== "unknown");
  const saved = plan.places.some(item => item.id === place.id);
  return <>
    <p className={styles.detailKind}>{kindNames[place.kind][language]}{place.kind === "maternity" && <> · {t("the listing mentions maternity care; that alone does not confirm delivery services", "তালিকায় মায়ের সেবার উল্লেখ আছে; শুধু এতে প্রসবসেবা নিশ্চিত হয় না")}</>}</p>
    <h2 id="poth-place-title" tabIndex={-1} dir="auto" className={styles.detailTitle}>{name}</h2>
    <p className={styles.detailSource}>{place.source === "registry" ? <BadgeCheck size={15} aria-hidden="true" /> : <Users size={15} aria-hidden="true" />}
      <a className={styles.attribution} href={place.sourceUrl} target="_blank" rel="noreferrer">{sourceName(place, t)}<span className="sr-only"> · {t("opens in a new tab", "নতুন ট্যাবে খুলবে")}</span></a>{place.reviewedOn && <span> · {t("Registry reviewed on", "রেজিস্ট্রিতে পর্যালোচনা")}: {localDate(place.reviewedOn, language)}</span>}</p>
    <div className={styles.detailActions}>
      {phoneHref(place.phone) && <a className={styles.detailPrimary} href={phoneHref(place.phone)}><Phone size={17} aria-hidden="true" />{t("Call", "কল করুন")}</a>}
      {directions && <a href={directions} target="_blank" rel="noreferrer" className={styles.detailSecondary}><ExternalLink size={17} aria-hidden="true" />{t("Directions (new tab)", "পথ দেখুন (নতুন ট্যাব)")}</a>}
      {directions && <span className={styles.meta}>{t("Directions go to the place name/address; the entrance itself is not verified.", "পথ জায়গার নাম/ঠিকানা অনুযায়ী; প্রবেশপথ যাচাই করা নয়।")}</span>}
      <button type="button" className={styles.detailSecondary} aria-pressed={saved} onClick={onSave}><Heart size={17} aria-hidden="true" fill={saved ? "currentColor" : "none"} />{saved ? t("✓ Saved", "✓ রাখা হয়েছে") : t("Save place", "জায়গা রাখুন")}</button>
    </div>
    {prefs.readAloud !== false && <ReadAloudButton language={language} text={[name, ...facts.map(fact => `${fact.label}: ${fact.value}`)].join(". ")} />}
    {facts.length > 0 && <section className={styles.detailBlock} aria-labelledby="poth-facts-title">
      <h3 id="poth-facts-title" className={styles.detailHeading}>{t("Contact and location", "যোগাযোগ ও অবস্থান")}</h3>
      <dl className={styles.factList}>{facts.map(fact => <div key={fact.key} className={styles.factItem}>
        <fact.Icon size={18} aria-hidden="true" />
        <dt>{fact.label}</dt><dd dir="auto">{fact.value}<span className={styles.factSource}>{t("Source", "উৎস")}: {fact.source}</span></dd>
      </div>)}</dl>
    </section>}
    {knownAccess.length > 0 && <section className={styles.detailBlock} aria-labelledby="poth-access-title">
      <h3 id="poth-access-title" className={styles.detailHeading}>{t("Access and communication", "প্রবেশ ও যোগাযোগ")}</h3>
      <dl className={styles.factList}>{knownAccess.map(key => <div key={key} className={styles.factItem}>
        <BadgeCheck size={18} aria-hidden="true" />
        <dt>{accessNames[key][language]}</dt><dd>{accessText(place, key, t, evidence?.[key])}<span className={styles.factSource}>{t("Source", "উৎস")}: {evidence?.[key]
          ? [evidence[key]?.verification_source ?? t("Verified evidence", "যাচাইকৃত তথ্য"),
             evidence[key]?.verified_on ? `${t("verified on", "যাচাই")}: ${localDate(evidence[key]?.verified_on, language)}` : ""].filter(Boolean).join(" · ")
          : sourceNameShort(place, t)}</span></dd>
      </div>)}</dl>
    </section>}
    <p className={styles.detailNote}>{t("Only what the source lists is shown. Confirm services and the entrance by phone before you travel.", "উৎসে যা আছে শুধু তা-ই দেখানো হলো। যাওয়ার আগে সেবা ও প্রবেশপথ ফোনে নিশ্চিত করুন।")}</p>
    <RoleActions place={place} plan={plan} t={t} onSetRole={role => onSetRole(role)} />
    <CallScript places={[place]} t={t} language={language} evidence={{ [place.id]: evidence ?? {} }} needs={needs} onQuestion={onQuestion} />
  </>;
}

/** What each role means, in the mother's words. One place per role; a place may hold several roles. */
const roleHints: Record<PlanRole, readonly [string, string]> = {
  visit: ["Where your next check-up or test happens", "পরের চেকআপ বা পরীক্ষা যেখানে করাবেন"],
  birth: ["Where you plan to give birth", "যেখানে প্রসব করাতে চান"],
  backup: ["Where to go if the first place cannot help", "প্রথম জায়গায় না হলে যেখানে যাবেন"],
};

export function RoleActions({ place, plan, t, onSetRole }: {
  place: ResultPlace; plan: PothPlanData; t: PothCopy; onSetRole: (role: PlanRole) => void;
}) {
  return <div className={styles.roleGrid} role="group" aria-label={t("Use this place for", "এই জায়গা কিসের জন্য")}>
    {roles.map(role => {
      const chosen = plan.roles[role] === place.id;
      const holder = !chosen && plan.roles[role] ? plan.places.find(item => item.id === plan.roles[role]) : undefined;
      const hintId = `poth-role-${place.id}-${role}`;
      return <button type="button" key={role} className={styles.roleTile} aria-pressed={chosen} aria-describedby={hintId} onClick={() => onSetRole(role)}>
        <span className={styles.roleTitle}>{t(roleNames[role][0], roleNames[role][1])}<Check size={16} aria-hidden="true" className={styles.roleCheck} /></span>
        <span className={styles.roleHint} id={hintId}>{holder
          ? t(`Now: ${holder.name} · tap to switch`, `এখন: ${holder.nameBn ?? holder.name} · বদলাতে চাপুন`)
          : t(roleHints[role][0], roleHints[role][1])}</span>
      </button>;
    })}
  </div>;
}

const CALL_SCRIPT_LIMIT = 1500;
const callDraftKey = (places: ResultPlace[]) => "prohor-poth-call-draft:" + places.map(place => place.id).sort().join(",");

export function CallScript({ places, t, language, evidence, needs, onQuestion }: Labels & {
  places: ResultPlace[]; evidence: Record<string, PlaceEvidence>; needs: PothNeed[];
  onQuestion: (question: string) => boolean;
}) {
  const storageKey = callDraftKey(places);
  const countId = useId();
  const namesLine = places.map(place => placeName(place, language)).join(" / ");
  const [edited, setEditedState] = useState<string | null>(null);
  const [restored, setRestored] = useState(false);
  const [held, setHeld] = useState("");
  const [status, setStatus] = useState("");
  const missing = accessKeys.filter(key => places.some(place => (evidence[place.id]?.[key]?.value ?? place.accessibility[key]) !== "reported_available"));
  const questions = [
    ...needs.map(key => needQuestions[key][language]),
    ...missing.map(key => t(`Is ${accessNames[key].en.toLowerCase()} available?`, `${accessNames[key].bn} সুবিধা আছে কি?`)),
  ];
  const generated = [namesLine, ...questions].join("\n");
  const truncated = generated.length > CALL_SCRIPT_LIMIT;
  const text = edited ?? truncateGraphemes(generated, CALL_SCRIPT_LIMIT);

  // The draft survives closing the dialog (Escape included): it is kept in
  // this tab's session storage per place set and restored on reopen. It is
  // never sent anywhere by this component.
  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        const saved = sessionStorage.getItem(storageKey);
        if (saved !== null) { setEditedState(saved); setRestored(true); }
        else { setEditedState(null); setRestored(false); }
      } catch { setEditedState(null); }
      setStatus("");
      setHeld("");
    }, 0);
    return () => window.clearTimeout(timer);
  }, [storageKey]);
  const setEdited = (value: string) => {
    setEditedState(value);
    setRestored(false);
    setStatus("");
    try { sessionStorage.setItem(storageKey, value); } catch { /* Session storage is optional. */ }
  };
  const clearDraft = () => {
    setEditedState("");
    setRestored(false);
    setHeld("");
    setStatus(t("Draft cleared.", "খসড়া মোছা হয়েছে।"));
    try { sessionStorage.removeItem(storageKey); } catch { /* Session storage is optional. */ }
  };
  // If the compared places changed, a restored/edited draft may name a place
  // that is no longer in the set: say so and offer the fresh names line.
  const staleNames = edited !== null && edited.trim() !== "" && !places.every(place => edited.includes(placeName(place, language)));
  const refreshNames = () => {
    const lines = (edited ?? "").split("\n");
    setEdited([namesLine, ...lines.slice(1)].join("\n").slice(0, CALL_SCRIPT_LIMIT));
    setStatus(t("Place names in the draft were updated.", "খসড়ায় জায়গার নাম হালনাগাদ হয়েছে।"));
  };

  return <section className={`${styles.panel} ${styles.stack}`}>
    <h3>{t("Call-ahead draft", "ফোনে যা জিজ্ঞেস করবেন")}</h3>
    <p>{t("Edit the questions before calling. Your draft is kept in this tab, so closing this view does not lose it.", "কলের আগে প্রশ্নগুলো বদলে নিন। খসড়া এই ট্যাবেই থাকে, এই পর্দা বন্ধ করলেও হারাবে না।")}</p>
    {restored && <p role="status" className={styles.meta}>{t("Your earlier draft was restored.", "আপনার আগের খসড়া ফিরিয়ে আনা হয়েছে।")}</p>}
    {staleNames && <p role="status" className={styles.meta}>{t("The places changed since this draft was written; its names may be out of date.", "খসড়া লেখার পর জায়গা বদলেছে; নাম পুরনো হতে পারে।")}
      <button type="button" className={styles.textButton} onClick={refreshNames}>{t("Update names in draft", "খসড়ায় নাম হালনাগাদ করুন")}</button></p>}
    <label className={styles.field}>{t("Editable call-ahead script", "সম্পাদনাযোগ্য ফোনের কথা")}
      <textarea rows={5} maxLength={CALL_SCRIPT_LIMIT} value={text} aria-describedby={countId}
        onChange={event => setEdited(event.currentTarget.value)} />
    </label>
    <p id={countId} className={styles.meta} role="status">
      {t(`${text.length.toLocaleString("en")} / ${CALL_SCRIPT_LIMIT.toLocaleString("en")} characters`, `${text.length.toLocaleString("bn-BD")} / ${CALL_SCRIPT_LIMIT.toLocaleString("bn-BD")} অক্ষর`)}
      {text.length >= CALL_SCRIPT_LIMIT && <> · {t("The limit is reached; shorten the draft to add more.", "সীমা পূর্ণ হয়েছে; আরও যোগ করতে খসড়া ছোট করুন।")}</>}
      {truncated && edited === null && <> · {t("Some generated questions did not fit and were left out; shorten or edit to include them.", "কিছু তৈরি প্রশ্ন জায়গা না পেয়ে বাদ পড়েছে; ছোট করে বা বদলে যোগ করুন।")}</>}
    </p>
    <div className={styles.actions}>
      <button type="button" className={styles.button} disabled={!text.trim()} onClick={async () => {
        try { await navigator.clipboard.writeText(text); setStatus(t("Draft copied.", "খসড়া কপি হয়েছে।")); }
        catch { setStatus(t("Copy unavailable. You can select the draft text.", "কপি করা যায়নি। খসড়ার লেখা বেছে নিতে পারবেন।")); }
      }}>{t("Copy draft", "খসড়া কপি করুন")}</button>
      <button type="button" className={styles.button} disabled={!text.trim()} onClick={() => {
        // Never leave an old success message standing after a failed add.
        setStatus(onQuestion(text)
          ? t("Added to your plan.", "প্রস্তুতিতে যোগ হয়েছে।")
          : t("Could not add: it may already be in your plan, or the plan is full.", "যোগ করা যায়নি: হয়তো আগেই প্রস্তুতিতে আছে, বা প্রস্তুতি পূর্ণ।"));
      }}>{t("Add to plan questions", "প্রস্তুতির প্রশ্নে যোগ করুন")}</button>
      <button type="button" className={styles.textButton} onClick={clearDraft}>{t("Clear draft", "খসড়া মুছুন")}</button>
    </div>
    <VoiceDictationButton language={language} value={text} maxLength={CALL_SCRIPT_LIMIT} onChange={setEdited} />
    <AACComposer initialLanguage={language} targetLabel={t("Add to call-ahead script", "ফোনের কথায় যোগ করুন")} onInsert={phrase => {
      const next = mergeAacText(text, phrase);
      if (next.length <= CALL_SCRIPT_LIMIT) { setEdited(next); setHeld(""); } else setHeld(phrase);
    }} />
    {held && <HeldAacText text={held} value={text} maxLength={CALL_SCRIPT_LIMIT} lang={language} onDismiss={() => setHeld("")} onAdd={next => { setEdited(next); setHeld(""); }} />}
    <ReadAloudButton language={language} text={text} label={t("Read call-ahead script aloud", "ফোনের কথাগুলো পড়ে শুনুন")} />
    <p role="status">{status}</p>
  </section>;
}

export function ComparePlaces({ places, evidence, t, language }: Labels & {
  places: ResultPlace[]; evidence: Record<string, PlaceEvidence>;
}) {
  const rows: [string, (place: ResultPlace) => string][] = [
    [t("Type", "ধরন"), place => kindNames[place.kind][language] + (place.kind === "maternity" ? t(" (listing mentions maternity care)", " (তালিকায় মায়ের সেবার উল্লেখ)") : "")],
    [t("Distance at search", "খোঁজার সময় দূরত্ব"), place => place.distanceKm == null ? t("Unknown", "জানা নেই") : `${place.distanceKm.toLocaleString(language, { maximumFractionDigits: 1 })} ${t("km", "কিমি")}`],
    [t("Hours", "সময়"), place => isOpen24(place.hours) ? t("Tagged open 24 hours · confirm", "২৪ ঘণ্টা খোলা ট্যাগ · নিশ্চিত করুন") : place.hours ?? t("Unknown", "জানা নেই")],
    [t("Emergency", "জরুরি"), place => place.emergencyTagged ? t("Emergency tag · confirm", "জরুরি ট্যাগ · নিশ্চিত করুন") : t("No emergency tag in the source", "উৎসে জরুরি ট্যাগ নেই")],
    [t("Phone", "ফোন"), place => place.phone ? displayPhone(place.phone, language) : t("Unknown", "জানা নেই")],
    [t("Source", "উৎস"), place => sourceName(place, t)],
    ...accessKeys.map((key): [string, (place: ResultPlace) => string] => [accessNames[key][language], place => {
      const claim = evidence[place.id]?.[key];
      return [accessText(place, key, t, claim), claim?.verification_source].filter(Boolean).join(" · ");
    }]),
  ];
  return <>
  <p className={styles.meta}>{t("Up to three places can be compared at once. Distance is from when you searched, in a straight line.", "একসঙ্গে সর্বোচ্চ তিনটি জায়গা তুলনা করা যায়। দূরত্ব খোঁজার সময়ের, সরলরেখায়।")}</p>
  <table className={`${styles.factTable} ${styles.comparison}`}>
    <caption>{t("Compare saved places", "রাখা জায়গাগুলো তুলনা করুন")}</caption>
    <thead><tr><th scope="col">{t("Information", "তথ্য")}</th>{places.map(place => <th key={place.id} scope="col">{placeName(place, language)}</th>)}</tr></thead>
    <tbody>{rows.map(([label, read]) => <tr key={label}><th scope="row">{label}</th>{places.map(place => <td key={place.id}>{read(place)}</td>)}</tr>)}</tbody>
  </table>
  <div className={styles.comparisonCards}>
    <h2>{t("Compare saved places", "রাখা জায়গাগুলো তুলনা করুন")}</h2>
    {places.map(place => <article className={styles.placeRow} key={place.id}>
      <h3>{placeName(place, language)}</h3>
      <dl className={styles.facts}>{rows.map(([label, read]) => <div key={label}><dt>{label}</dt><dd>{read(place)}</dd></div>)}</dl>
    </article>)}
  </div>
  </>;
}
