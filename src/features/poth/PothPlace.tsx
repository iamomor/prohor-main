"use client";

import { useEffect, useState } from "react";
import { BadgeCheck, Check, ChevronRight, Clock3, ExternalLink, Heart, MapPin, Phone, PhoneOff, Users } from "lucide-react";
import { z } from "zod";
import { AACComposer, HeldAacText, ReadAloudButton, VoiceDictationButton, mergeAacText, useAdaptPreferences } from "@/features/adapt";
import { accessKeys, type AccessFeature } from "./directoryCore";
import { geoLabel } from "./geoLabels";
import { needQuestions, type PothNeed } from "./poth-intent";
import { roleNames, roles, type PlanRole, type PothPlanData, type ResultPlace } from "./poth-plan";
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

export function usePothEvidence(ids: string[]) {
  const key = [...new Set(ids)].sort().join(",");
  const [snapshot, setSnapshot] = useState<{ key: string; places: Record<string, PlaceEvidence> }>({ key: "", places: {} });
  useEffect(() => {
    if (!key) return;
    const controller = new AbortController();
    const all = key.split(",");
    const batches = Array.from({ length: Math.ceil(all.length / 20) }, (_, index) => all.slice(index * 20, index * 20 + 20));
    void Promise.all(batches.map(async batch => {
      try {
        const params = new URLSearchParams(batch.map(id => ["facilityId", id]));
        const response = await fetch("/api/poth/access-evidence?" + params, { signal: controller.signal });
        if (!response.ok) return [];
        return evidenceSchema.parse(await response.json()).claims;
      } catch { return []; }
    })).then(groups => {
      if (controller.signal.aborted) return;
      const places: Record<string, PlaceEvidence> = {};
      for (const claim of groups.flat()) (places[claim.facility_id] ??= {})[claim.attribute] = claim;
      setSnapshot({ key, places });
    });
    return () => controller.abort();
  }, [key]);
  return snapshot.key === key ? snapshot.places : {};
}

export function placeName(place: ResultPlace, language: Labels["language"]) {
  return (language === "bn" ? place.nameBn : null) ?? place.name;
}
export function phoneHref(phone: string | null) {
  return phone && /^\+?[0-9][0-9 ()-]{5,20}$/.test(phone) ? "tel:" + phone.replace(/[^+0-9]/g, "") : undefined;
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

function sourceName(place: ResultPlace, t: PothCopy) {
  return place.source === "registry" ? t("DGHS registry", "DGHS রেজিস্ট্রি") : t("OpenStreetMap · community", "OpenStreetMap · কমিউনিটি");
}

export function PlaceRow({ place, number, t, language, evidence, needs, saved, onSave, onOpen }: Labels & {
  place: ResultPlace; number?: number; evidence?: PlaceEvidence; needs: AccessFeature[]; saved: boolean;
  onSave: () => void; onOpen: (trigger: HTMLElement) => void;
}) {
  const { prefs } = useAdaptPreferences();
  const name = placeName(place, language);
  const distance = place.distanceKm === null ? "" : `${place.distanceKm.toLocaleString(language, { maximumFractionDigits: 1 })} ${t("km", "কিমি")}`;
  const area = place.area ?? (place.district && geoLabel(place.district, language));
  const phone = phoneHref(place.phone);
  return <article className={styles.placeRow}>
    {number !== undefined && <span aria-hidden="true" className={styles.pinNumber}>{number.toLocaleString(language)}</span>}
    <div className={styles.placeBody}>
      <p className={styles.placeMeta}>{[kindNames[place.kind][language], distance, area].filter(Boolean).join(" · ")}</p>
      <h3 dir="auto"><button type="button" className={styles.placeName} aria-haspopup="dialog" onClick={event => onOpen(event.currentTarget)}>{name}</button></h3>
      <p className={styles.placeFacts}>
        <span className={place.source === "registry" ? styles.factOk : styles.factSoft}>{place.source === "registry" ? <BadgeCheck size={15} aria-hidden="true" /> : <Users size={15} aria-hidden="true" />}{sourceName(place, t)}</span>
        {place.emergencyTagged && <span className={styles.factWarn}>{t("Emergency tag · confirm", "জরুরি ট্যাগ · নিশ্চিত করুন")}</span>}
        {place.hours === "24/7" && <span className={styles.factWarn}>{t("24-hour tag · confirm", "২৪ ঘণ্টা ট্যাগ · নিশ্চিত করুন")}</span>}
      </p>
      {needs.length > 0 && <ul className={styles.accessMatches}>{needs.map(key => <li key={key}>{accessNames[key][language]} · {accessText(place, key, t, evidence?.[key])}</li>)}</ul>}
      {prefs.readAloud !== false && <ReadAloudButton language={language} text={[name, kindNames[place.kind][language], distance, area, sourceName(place, t)].filter(Boolean).join(". ")} />}
    </div>
    <div className={styles.placeActions}>
      <button type="button" className={styles.iconButton} aria-pressed={saved} onClick={onSave}>
        <Heart size={19} aria-hidden="true" fill={saved ? "currentColor" : "none"} /><span className="sr-only">{saved ? t("✓ Saved", "✓ রাখা হয়েছে") : t("Save place", "জায়গা রাখুন")} · {name}</span></button>
      {phone ? <a className={styles.iconButton} href={phone}><Phone size={18} aria-hidden="true" /><span className="sr-only">{t(`Call ${name}`, `${name}-এ কল করুন`)}</span></a>
        : <span className={styles.iconMuted} title={t("Phone number unavailable", "ফোন নম্বর নেই")}><PhoneOff size={18} aria-hidden="true" /><span className="sr-only">{t("Phone number unavailable", "ফোন নম্বর নেই")}</span></span>}
      <button type="button" className={styles.detailsLink} aria-haspopup="dialog" onClick={event => onOpen(event.currentTarget)}>{t("Details & preparation", "বিস্তারিত ও প্রস্তুতি")}<ChevronRight size={17} aria-hidden="true" /></button>
    </div>
  </article>;
}

/** Approximate street address for places whose source has none (facility coordinates only). */
function useLookedUpAddress(place: ResultPlace, language: "en" | "bn"): string | null {
  const [found, setFound] = useState<{ id: string; address: string | null } | null>(null);
  const needed = !place.area && place.lat !== null && place.lon !== null;
  useEffect(() => {
    if (!needed) return;
    const controller = new AbortController();
    fetch("/api/poth/address?" + new URLSearchParams({ lat: String(place.lat), lon: String(place.lon), lang: language }), { signal: controller.signal })
      .then(response => response.ok ? response.json() : null)
      .then((body: unknown) => {
        const parsed = z.object({ address: z.string().nullable() }).safeParse(body);
        setFound({ id: place.id, address: parsed.success ? parsed.data.address : null });
      })
      .catch(() => { if (!controller.signal.aborted) setFound({ id: place.id, address: null }); });
    return () => controller.abort();
  }, [needed, place.id, place.lat, place.lon, language]);
  return needed && found?.id === place.id ? found.address : null;
}

export function PlaceDetail({ place, t, language, evidence, needs, plan, onSetRole, onSave, onQuestion }: Labels & {
  place: ResultPlace; evidence?: PlaceEvidence; needs: PothNeed[]; plan: PothPlanData;
  onSetRole: (role: PlanRole) => void; onSave: () => void; onQuestion: (question: string) => boolean;
}) {
  const { prefs } = useAdaptPreferences();
  const name = placeName(place, language);
  const directions = place.lat !== null && place.lon !== null
    ? "https://www.google.com/maps/dir/?api=1&destination=" + encodeURIComponent(`${place.lat},${place.lon}`) : "";
  const lookup = useLookedUpAddress(place, language);
  const sourceArea = [place.area, place.district && geoLabel(place.district, language)].filter(Boolean).join(", ");
  const facts: { key: string; Icon: typeof MapPin; label: string; value: string; source: string }[] = [
    sourceArea ? { key: "address", Icon: MapPin, label: t("Address", "ঠিকানা"), value: sourceArea, source: sourceName(place, t) }
      : lookup ? { key: "address", Icon: MapPin, label: t("Address (approximate, from the map)", "ঠিকানা (মানচিত্র থেকে, আনুমানিক)"), value: lookup, source: "OpenStreetMap Nominatim" } : null,
    place.phone ? { key: "phone", Icon: Phone, label: t("Phone", "ফোন"), value: place.phone, source: sourceName(place, t) } : null,
    place.hours ? { key: "hours", Icon: Clock3, label: t("Opening hours (as reported)", "খোলার সময় (উৎসে যেমন)"), value: place.hours === "24/7" ? t("Open 24 hours", "২৪ ঘণ্টা খোলা") : place.hours, source: sourceName(place, t) } : null,
  ].filter((fact): fact is NonNullable<typeof fact> => fact !== null);
  const knownAccess = accessKeys.filter(key => (evidence?.[key]?.value ?? place.accessibility[key]) !== "unknown");
  const saved = plan.places.some(item => item.id === place.id);
  return <>
    <p className={styles.detailKind}>{kindNames[place.kind][language]}</p>
    <h2 id="poth-place-title" tabIndex={-1} dir="auto" className={styles.detailTitle}>{name}</h2>
    <p className={styles.detailSource}>{place.source === "registry" ? <BadgeCheck size={15} aria-hidden="true" /> : <Users size={15} aria-hidden="true" />}
      <a className={styles.attribution} href={place.sourceUrl} target="_blank" rel="noreferrer">{sourceName(place, t)}<span className="sr-only"> · {t("opens in a new tab", "নতুন ট্যাবে খুলবে")}</span></a>{place.reviewedOn && <span> · {place.reviewedOn}</span>}</p>
    <div className={styles.detailActions}>
      {phoneHref(place.phone) && <a className={styles.detailPrimary} href={phoneHref(place.phone)}><Phone size={17} aria-hidden="true" />{t("Call", "কল করুন")}</a>}
      {directions && <a href={directions} target="_blank" rel="noreferrer" className={styles.detailSecondary}><ExternalLink size={17} aria-hidden="true" />{t("Directions (new tab)", "পথ দেখুন (নতুন ট্যাব)")}</a>}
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
          ? [evidence[key]?.verification_source ?? t("Verified evidence", "যাচাইকৃত তথ্য"), evidence[key]?.verified_on].filter(Boolean).join(" · ")
          : sourceName(place, t)}</span></dd>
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
        <span className={styles.roleHint} id={hintId} aria-hidden="true">{holder
          ? t(`Now: ${holder.name} · tap to switch`, `এখন: ${holder.nameBn ?? holder.name} · বদলাতে চাপুন`)
          : t(roleHints[role][0], roleHints[role][1])}</span>
      </button>;
    })}
  </div>;
}

export function CallScript({ places, t, language, evidence, needs, onQuestion }: Labels & {
  places: ResultPlace[]; evidence: Record<string, PlaceEvidence>; needs: PothNeed[];
  onQuestion: (question: string) => boolean;
}) {
  const [edited, setEdited] = useState<string | null>(null);
  const [held, setHeld] = useState("");
  const [status, setStatus] = useState("");
  const missing = accessKeys.filter(key => places.some(place => (evidence[place.id]?.[key]?.value ?? place.accessibility[key]) !== "reported_available"));
  const questions = [
    ...needs.map(key => needQuestions[key][language]),
    ...missing.map(key => t(`Is ${accessNames[key].en.toLowerCase()} available?`, `${accessNames[key].bn} সুবিধা আছে কি?`)),
  ];
  const text = edited ?? [places.map(place => placeName(place, language)).join(" / "), ...questions].join("\n").slice(0, 1500);
  return <section className={`${styles.panel} ${styles.stack}`}>
    <h3>{t("Call-ahead draft", "ফোনে যা জিজ্ঞেস করবেন")}</h3>
    <p>{t("Edit the questions before calling. Your draft stays here until you copy it or add it to your plan.", "কলের আগে প্রশ্নগুলো বদলে নিন। কপি বা প্রস্তুতিতে যোগ করার আগ পর্যন্ত খসড়া এখানেই থাকে।")}</p>
    <label className={styles.field}>{t("Editable call-ahead script", "সম্পাদনাযোগ্য ফোনের কথা")}
      <textarea rows={5} maxLength={1500} value={text} onChange={event => setEdited(event.currentTarget.value)} />
    </label>
    <div className={styles.actions}>
      <button type="button" className={styles.button} disabled={!text.trim()} onClick={async () => {
        try { await navigator.clipboard.writeText(text); setStatus(t("Draft copied.", "খসড়া কপি হয়েছে।")); }
        catch { setStatus(t("Copy unavailable. You can select the draft text.", "কপি করা যায়নি। খসড়ার লেখা বেছে নিতে পারবেন।")); }
      }}>{t("Copy draft", "খসড়া কপি করুন")}</button>
      <button type="button" className={styles.button} disabled={!text.trim()} onClick={() => {
        if (onQuestion(text)) setStatus(t("Added to your plan.", "প্রস্তুতিতে যোগ হয়েছে।"));
      }}>{t("Add to plan questions", "প্রস্তুতির প্রশ্নে যোগ করুন")}</button>
      <button type="button" className={styles.textButton} onClick={() => { setEdited(""); setHeld(""); setStatus(""); }}>{t("Clear draft", "খসড়া মুছুন")}</button>
    </div>
    <VoiceDictationButton language={language} value={text} maxLength={1500} onChange={setEdited} />
    <AACComposer initialLanguage={language} targetLabel={t("Add to call-ahead script", "ফোনের কথায় যোগ করুন")} onInsert={phrase => {
      const next = mergeAacText(text, phrase);
      if (next.length <= 1500) { setEdited(next); setHeld(""); } else setHeld(phrase);
    }} />
    {held && <HeldAacText text={held} value={text} maxLength={1500} lang={language} onDismiss={() => setHeld("")} onAdd={next => { setEdited(next); setHeld(""); }} />}
    <ReadAloudButton language={language} text={text} label={t("Read call-ahead script aloud", "ফোনের কথাগুলো পড়ে শুনুন")} />
    <p role="status">{status}</p>
  </section>;
}

export function ComparePlaces({ places, evidence, t, language }: Labels & {
  places: ResultPlace[]; evidence: Record<string, PlaceEvidence>;
}) {
  const rows: [string, (place: ResultPlace) => string][] = [
    [t("Type", "ধরন"), place => kindNames[place.kind][language]],
    [t("Distance at search", "খোঁজার সময় দূরত্ব"), place => place.distanceKm == null ? t("Unknown", "জানা নেই") : `${place.distanceKm.toLocaleString(language, { maximumFractionDigits: 1 })} ${t("km", "কিমি")}`],
    [t("Hours", "সময়"), place => place.hours ?? t("Unknown", "জানা নেই")],
    [t("Phone", "ফোন"), place => place.phone ?? t("Unknown", "জানা নেই")],
    [t("Source", "উৎস"), place => sourceName(place, t)],
    ...accessKeys.map((key): [string, (place: ResultPlace) => string] => [accessNames[key][language], place => {
      const claim = evidence[place.id]?.[key];
      return [accessText(place, key, t, claim), claim?.verification_source].filter(Boolean).join(" · ");
    }]),
  ];
  return <>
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
