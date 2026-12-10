"use client";

import { useEffect, useState } from "react";
import { ExternalLink, Heart, Phone } from "lucide-react";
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

function CallLink({ place, t }: { place: ResultPlace; t: PothCopy }) {
  const href = phoneHref(place.phone);
  return href ? <a className={styles.textButton} href={href}><Phone size={17} aria-hidden="true" />{t("Call", "কল করুন")}</a>
    : <span className={styles.meta}>{t("Phone number unavailable", "ফোন নম্বর নেই")}</span>;
}

export function PlaceRow({ place, number, t, language, evidence, needs, saved, onSave, onOpen }: Labels & {
  place: ResultPlace; number?: number; evidence?: PlaceEvidence; needs: AccessFeature[]; saved: boolean;
  onSave: () => void; onOpen: (trigger: HTMLElement) => void;
}) {
  const { prefs } = useAdaptPreferences();
  const name = placeName(place, language);
  const distance = place.distanceKm === null ? "" : `${place.distanceKm.toLocaleString(language, { maximumFractionDigits: 1 })} ${t("km", "কিমি")}`;
  const area = place.area ?? (place.district && geoLabel(place.district, language));
  return <article className={styles.placeRow}>
    <div className={styles.placeIdentity}>
      {number !== undefined && <span aria-hidden="true" className={styles.pinNumber}>{number.toLocaleString(language)}</span>}
      <div>
        <p className={styles.meta}>{[kindNames[place.kind][language], distance].filter(Boolean).join(" · ")}</p>
        <h3 dir="auto">{name}</h3>
        {area && <p dir="auto">{area}</p>}
      </div>
    </div>
    <div className={styles.chipRow}>
      <span className={`${styles.badge} ${place.source === "community" ? styles.badgeWarn : ""}`}>{sourceName(place, t)}</span>
      {place.emergencyTagged && <span className={`${styles.badge} ${styles.badgeWarn}`}>{t("Emergency tag · confirm", "জরুরি ট্যাগ · নিশ্চিত করুন")}</span>}
      {place.hours === "24/7" && <span className={`${styles.badge} ${styles.badgeWarn}`}>{t("24-hour tag · confirm", "২৪ ঘণ্টা ট্যাগ · নিশ্চিত করুন")}</span>}
    </div>
    {needs.length > 0 && <ul className={styles.accessMatches}>{needs.map(key => <li key={key}>{accessNames[key][language]} · {accessText(place, key, t, evidence?.[key])}</li>)}</ul>}
    <div className={styles.cardActions}>
      <CallLink place={place} t={t} />
      <button type="button" className={styles.chip} aria-pressed={saved} onClick={onSave}><Heart size={17} aria-hidden="true" />{saved ? t("✓ Saved", "✓ রাখা হয়েছে") : t("Save place", "জায়গা রাখুন")}</button>
      <button type="button" className={styles.button} aria-haspopup="dialog" onClick={event => onOpen(event.currentTarget)}>{t("Details & preparation", "বিস্তারিত ও প্রস্তুতি")}</button>
    </div>
    {prefs.readAloud && <ReadAloudButton language={language} text={[name, kindNames[place.kind][language], distance, area, sourceName(place, t)].filter(Boolean).join(". ")} />}
  </article>;
}

export function PlaceDetail({ place, t, language, evidence, needs, plan, onSetRole, onSave, onQuestion }: Labels & {
  place: ResultPlace; evidence?: PlaceEvidence; needs: PothNeed[]; plan: PothPlanData;
  onSetRole: (role: PlanRole) => void; onSave: () => void; onQuestion: (question: string) => boolean;
}) {
  const { prefs } = useAdaptPreferences();
  const name = placeName(place, language);
  const directions = place.lat !== null && place.lon !== null
    ? "https://www.google.com/maps/dir/?api=1&destination=" + encodeURIComponent(`${place.lat},${place.lon}`) : "";
  const facts = [
    [t("Address", "ঠিকানা"), [place.area, place.district && geoLabel(place.district, language)].filter(Boolean).join(" · ")],
    [t("Phone", "ফোন"), place.phone],
    [t("Reported opening hours", "উৎসে উল্লেখিত সময়"), place.hours],
  ];
  return <>
    <p className={styles.meta}>{kindNames[place.kind][language]}</p>
    <h2 id="poth-place-title" tabIndex={-1} dir="auto">{name}</h2>
    <p><a className={styles.attribution} href={place.sourceUrl} target="_blank" rel="noreferrer">{sourceName(place, t)} · {t("opens in a new tab", "নতুন ট্যাবে খুলবে")}</a>{place.reviewedOn && ` · ${place.reviewedOn}`}</p>
    <div className={styles.actions}>
      <CallLink place={place} t={t} />
      {directions && <a href={directions} target="_blank" rel="noreferrer" className={styles.button}><ExternalLink size={17} aria-hidden="true" />{t("Directions (new tab)", "পথ দেখুন (নতুন ট্যাব)")}</a>}
      <button type="button" className={styles.chip} aria-pressed={plan.places.some(item => item.id === place.id)} onClick={onSave}>{plan.places.some(item => item.id === place.id) ? t("✓ Saved", "✓ রাখা হয়েছে") : t("Save place", "জায়গা রাখুন")}</button>
    </div>
    {prefs.readAloud && <ReadAloudButton language={language} text={[name, ...facts.flat().filter(Boolean)].join(". ")} />}
    <RoleActions place={place} plan={plan} t={t} onSetRole={role => onSetRole(role)} />
    <table className={styles.factTable}>
      <caption>{t("What is known", "যা জানা আছে")}</caption>
      <thead><tr><th scope="col">{t("Information", "তথ্য")}</th><th scope="col">{t("Details", "বিবরণ")}</th><th scope="col">{t("Source", "উৎস")}</th></tr></thead>
      <tbody>{facts.map(([label, value]) => <tr key={label}><th scope="row">{label}</th><td>{value || t("Unknown", "জানা নেই")}</td><td>{value ? sourceName(place, t) : "—"}</td></tr>)}</tbody>
    </table>
    <table className={styles.factTable}>
      <caption>{t("Access and communication", "প্রবেশ ও যোগাযোগ")}</caption>
      <thead><tr><th scope="col">{t("Feature", "সুবিধা")}</th><th scope="col">{t("Status", "অবস্থা")}</th><th scope="col">{t("Source", "উৎস")}</th></tr></thead>
      <tbody>{accessKeys.map(key => <tr key={key}><th scope="row">{accessNames[key][language]}</th><td>{accessText(place, key, t, evidence?.[key])}</td><td>{evidence?.[key]
        ? [evidence[key]?.verification_source ?? t("Verified evidence", "যাচাইকৃত তথ্য"), evidence[key]?.verified_on].filter(Boolean).join(" · ")
        : place.accessibility[key] === "unknown" ? "—" : sourceName(place, t)}</td></tr>)}</tbody>
    </table>
    <p className={styles.meta}>{t("Call to confirm unknown details, services and the entrance before you travel.", "যাওয়ার আগে অজানা তথ্য, সেবা ও প্রবেশপথ ফোনে জেনে নিন।")}</p>
    <CallScript places={[place]} t={t} language={language} evidence={{ [place.id]: evidence ?? {} }} needs={needs} onQuestion={onQuestion} />
  </>;
}

export function RoleActions({ place, plan, t, onSetRole }: {
  place: ResultPlace; plan: PothPlanData; t: PothCopy; onSetRole: (role: PlanRole) => void;
}) {
  return <div className={styles.chipRow} role="group" aria-label={t("Choose this place for", "এই জায়গা বেছে নিন")}>
    {roles.map(role => <button type="button" key={role} className={styles.chip} aria-pressed={plan.roles[role] === place.id} onClick={() => onSetRole(role)}>
      {plan.roles[role] === place.id && "✓ "}{t(roleNames[role][0], roleNames[role][1])}</button>)}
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
