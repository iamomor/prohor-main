"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { SpeakButton } from "./voice/SpeakButton";
import { useLanguage } from "@/i18n/use-language";
import { getActivityPreferences, saveActivityPreferences, ShusthotaApiError } from "./api";
import { foodFor, type FoodStage } from "./nutrition";
import { getPublishedActivityPlans } from "./reviewed-content";
import { PublicEducationPick } from "./PublicEducationPick";
import { deviceKey, deviceOwnerId, ensureDeviceOwner, subscribeDeviceOwner } from "./device-prefs";
import { deviceDateWords } from "./format";
import { bdDigits } from "./V6Ui";

/** v6 "Food and movement": reviewed food rows for her stage, Google Health steps, and the movement she enjoys (same saved preferences as before). */
type Words = { en: string; bn: string };
const stageLabel: Record<FoodStage, Words> = {
  before_pregnancy: { en: "Before pregnancy", bn: "গর্ভধারণের আগে" }, pregnancy: { en: "During pregnancy", bn: "গর্ভকালে" }, after_birth: { en: "After birth", bn: "সন্তান জন্মের পরে" },
};
type Pref = "walking" | "gentle_movement" | "seated" | "assisted" | "resting" | "none";
const prefs: { value: Pref; label: Words }[] = [
  { value: "walking", label: { en: "Walking", bn: "হাঁটা" } }, { value: "gentle_movement", label: { en: "Gentle movement", bn: "হালকা নড়াচড়া" } },
  { value: "seated", label: { en: "Seated or wheelchair", bn: "বসে বা হুইলচেয়ারে" } }, { value: "assisted", label: { en: "Assisted activity", bn: "সহায়তায় কাজকর্ম" } },
  { value: "resting", label: { en: "Resting", bn: "বিশ্রাম" } }, { value: "none", label: { en: "No preference", bn: "কোনো পছন্দ নেই" } },
];

export function FoodMovement({ stage, stageLoaded = false, fromRecords, refreshVersion = 0, onSaved }: {
  stage: FoodStage;
  /** False until her stage has actually loaded: show neutral loading rather
   * than flashing the pregnancy default as "chosen by you". Choosing a stage
   * herself always counts as known. */
  stageLoaded?: boolean;
  fromRecords: boolean; refreshVersion?: number; onSaved?: () => void;
}) {
  const { language, t } = useLanguage();
  const [chosen, setChosen] = useState<FoodStage | null>(null);
  const [changing, setChanging] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ kind: "ok" | "error"; text: Words } | null>(null);
  const [steps, setSteps] = useState<{ date: string; steps?: number; activeMinutes?: number } | null>(null);
  const submitting = useRef(false);
  // Stable retry key for one intended save: reused when the same selection is
  // retried after a failure, minted fresh after success or when the
  // selection changes, so a double-tap cannot save twice.
  const saveAttempt = useRef<{ selection: string; retryKey: string; occurredAt: string } | null>(null);
  // Her own stage choice persists on this device (namespaced to the verified
  // signed-in user, like other Shusthota device prefs) so it survives reload.
  const stageOwnerRef = useRef<string | null | undefined>(undefined);
  useEffect(() => {
    const read = () => {
      const owner = deviceOwnerId();
      if (stageOwnerRef.current !== undefined && stageOwnerRef.current !== owner) {
        // Account switch: the previous user's stage choice must not stay.
        setChosen(null);
      }
      stageOwnerRef.current = owner;
      const key = deviceKey("prohor.shusthota.food-stage");
      if (!key) return;
      try {
        const saved = window.localStorage.getItem(key);
        if (saved === "before_pregnancy" || saved === "pregnancy" || saved === "after_birth") {
          setChosen(previous => previous ?? saved);
        }
      } catch { /* storage unavailable: choice lasts this visit */ }
    };
    void ensureDeviceOwner().then(read);
    return subscribeDeviceOwner(read);
  }, []);
  function chooseStage(next: FoodStage | null) {
    setChosen(next);
    setMessage(null);
    void ensureDeviceOwner().then(() => {
      const key = deviceKey("prohor.shusthota.food-stage");
      if (!key) return;
      try {
        if (next) window.localStorage.setItem(key, next);
        else window.localStorage.removeItem(key);
      } catch { /* storage unavailable */ }
    });
  }
  const current = chosen ?? stage;
  const stageKnown = stageLoaded || chosen !== null;
  const locale = language === "bn" ? "bn-BD-u-nu-beng" : "en-BD";
  const items = stageKnown ? foodFor(current, language === "bn" ? "bn" : "en") : [];
  const reviewDate = (value: string) => {
    const date = new Date(`${value}T12:00:00Z`);
    return Number.isNaN(date.getTime()) ? value : new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeZone: "Asia/Dhaka" }).format(date);
  };
  const plans = getPublishedActivityPlans(language === "bn" ? "bn" : "en");

  const loadSeq = useRef(0);
  const dirtyRef = useRef(false);
  const load = useCallback(async () => {
    const seq = ++loadSeq.current;
    try {
      const entries = await getActivityPreferences();
      if (seq !== loadSeq.current) return;
      // A background reload must never overwrite toggles she just made.
      if (!dirtyRef.current) {
        const latest = [...entries].sort((a, b) => Date.parse(b.occurred_at) - Date.parse(a.occurred_at))[0];
        setSelected(latest?.preferences ?? []);
      }
      setLoaded(true);
      setLoadFailed(false);
    } catch {
      if (seq !== loadSeq.current) return;
      setLoaded(false);
      setLoadFailed(true);
      setMessage({ kind: "error", text: { en: "Movement choices could not be loaded, so the choices below are off until they load.", bn: "নড়াচড়ার পছন্দ আনা যায়নি, তাই সেগুলো না আসা পর্যন্ত নিচের পছন্দগুলো বন্ধ আছে।" } });
    }
  }, []);
  useEffect(() => { void Promise.resolve().then(load); }, [load, refreshVersion]);
  useEffect(() => {
    const controller = new AbortController();
    void fetch("/api/google-health/wellbeing?days=1", { cache: "no-store", signal: controller.signal })
      .then(response => (response.ok ? response.json() : null))
      .then((body: { steps?: { date: string; steps?: number; activeMinutes?: number }[] } | null) => {
        const latest = [...(body?.steps ?? [])]
          .filter(day => /^\d{4}-\d{2}-\d{2}$/.test(day.date))
          .sort((a, b) => b.date.localeCompare(a.date))[0];
        if (latest) setSteps(latest);
      })
      .catch(() => { /* not connected: the line does not show */ });
    return () => controller.abort();
  }, []);

  function toggle(value: Pref) {
    dirtyRef.current = true;
    setSelected(list => (value === "none" ? (list.includes("none") ? [] : ["none"]) : list.includes(value) ? list.filter(item => item !== value) : [...list.filter(item => item !== "none"), value]));
    setMessage(null);
  }
  async function save() {
    if (busy || !loaded || submitting.current) return;
    submitting.current = true;
    setBusy(true);
    setMessage(null);
    const selection = [...selected].sort().join(",");
    if (saveAttempt.current?.selection !== selection) {
      saveAttempt.current = { selection, retryKey: crypto.randomUUID(), occurredAt: new Date().toISOString() };
    }
    const attempt = saveAttempt.current;
    try {
      await saveActivityPreferences(
        selected as Parameters<typeof saveActivityPreferences>[0],
        { retryKey: attempt.retryKey, occurredAt: attempt.occurredAt },
      );
      saveAttempt.current = null;
      dirtyRef.current = false;
      setMessage({ kind: "ok", text: { en: "Saved. It shows in Looking back.", bn: "সংরক্ষিত। এটি ‘পেছনে ফিরে দেখা’ অংশে দেখা যাবে।" } });
      onSaved?.();
    } catch (cause) {
      setMessage({ kind: "error", text: cause instanceof ShusthotaApiError && cause.status === 403
        ? { en: "This feature is available to confirmed mother accounts.", bn: "এই সুবিধাটি যাচাইকৃত মায়ের অ্যাকাউন্টের জন্য।" }
        : { en: "The server did not confirm this change. Try again.", bn: "সার্ভার পরিবর্তনটি নিশ্চিত করেনি। আবার চেষ্টা করুন।" } });
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }
  const listen = items.map(item => `${item.question}. ${item.text}`).join(" ");

  return (
    <section className="sec" id="food" lang={language}>
      <div className="sh"><div><h2>{t({ en: "Food and movement", bn: "খাবার ও নড়াচড়া" })}</h2><p>{t({ en: "Reviewed information with its source. Not a plan made for you.", bn: "উৎসসহ যাচাই করা তথ্য। আপনার জন্য বানানো পরিকল্পনা নয়।" })}</p></div>
        {listen && <SpeakButton allowHosted text={listen} label={t({ en: "Listen to all", bn: "সব শুনুন" })} />}</div>
      <div className="two">
        <div>
          <p className="sm" aria-live="polite">{stageKnown
            ? <><b>{t(stageLabel[current])}</b> <span className="mu">{chosen !== null ? t({ en: "· chosen by you, kept on this device ·", bn: "· আপনার বাছাই, এই ডিভাইসে রাখা ·" }) : fromRecords ? t({ en: "· from your Jibonrekha profile ·", bn: "· আপনার জীবনরেখা থেকে ·" }) : t({ en: "· a starting suggestion, not from your profile — change it if it does not fit ·", bn: "· শুরুতে ধরে নেওয়া, আপনার প্রোফাইল থেকে নয় — না মিললে বদলে নিন ·" })}</span></>
            : <><b>—</b> <span className="mu">{t({ en: "· loading your stage… ·", bn: "· আপনার ধাপ আনা হচ্ছে… ·" })}</span></>}
            {" "}<button type="button" className="link plain sm" style={{ minHeight: 44 }} aria-expanded={changing} onClick={() => setChanging(value => !value)}>{t({ en: "change", bn: "বদলান" })}</button></p>
          {changing && <div className="opts" role="group" aria-label={t({ en: "Life stage", bn: "জীবনের ধাপ" })}>
            {(Object.keys(stageLabel) as FoodStage[]).map(key => <button key={key} type="button" className="opt" aria-pressed={current === key} onClick={() => chooseStage(key)}>{t(stageLabel[key])}</button>)}
          </div>}
          {chosen !== null && fromRecords && chosen !== stage && <p className="note" role="status" style={{ marginTop: 8 }}>{t({ en: `Your Jibonrekha profile says “${t(stageLabel[stage])}”, but you are seeing “${t(stageLabel[chosen])}” food information. `, bn: `আপনার জীবনরেখা প্রোফাইলে আছে “${t(stageLabel[stage])}”, কিন্তু আপনি দেখছেন “${t(stageLabel[chosen])}” সময়ের খাবারের তথ্য। ` })}<button type="button" className="link plain sm" style={{ minHeight: 44 }} onClick={() => chooseStage(null)}>{t({ en: "Use my profile stage", bn: "প্রোফাইলের ধাপ ব্যবহার করুন" })}</button></p>}
          <div style={{ marginTop: 6 }}>
            {!stageKnown ? <p className="sm mu" role="status" style={{ marginTop: 8 }}>{t({ en: "Loading…", bn: "আনা হচ্ছে…" })}</p>
              : items.length === 0 ? <p className="note" style={{ marginTop: 8 }}>{t({ en: "PROHOR has no reviewed food information for this stage yet, so none is shown. A health worker can advise you.", bn: "এই সময়ের জন্য প্রহরে এখনও যাচাই করা খাবারের তথ্য নেই, তাই কিছু দেখানো হচ্ছে না। একজন স্বাস্থ্যকর্মী পরামর্শ দিতে পারবেন।" })}</p>
              : items.map(item => (
                <details className="faq" key={item.topic}>
                  <summary>{item.question}</summary>
                  <div><p className="sm">{item.text}</p>
                    <p className="xs mu" style={{ marginTop: 6 }}>{item.reviewDue && item.reviewDue < new Date().toISOString().slice(0, 10)
                    ? t({ en: "Review overdue", bn: "পর্যালোচনার সময় পেরিয়ে গেছে" })
                    : t({ en: "Reviewed", bn: "যাচাই করা" })}{item.reviewDue && <> · {t({ en: "next review", bn: "পরবর্তী পর্যালোচনা" })} <time dateTime={item.reviewDue}>{reviewDate(item.reviewDue)}</time></>} · <a href={item.url}>{t({ en: "Source", bn: "উৎস" })}</a></p>
                    <SpeakButton allowHosted text={`${item.question}. ${item.text}`} /></div>
                </details>
              ))}
            {stageKnown && current === "after_birth" && <p className="xs mu">{t({ en: "Reviewed information about your own meals after birth is not available yet; only breastfeeding information is shown.", bn: "জন্মের পরে আপনার নিজের খাবার নিয়ে যাচাই করা তথ্য এখনও নেই; শুধু বুকের দুধ খাওয়ানোর তথ্য দেখানো হচ্ছে।" })}</p>}
          </div>
          <p style={{ marginTop: 6 }}><a className="link sm" href="/app/ask">{t({ en: "Ask a follow-up in Barta", bn: "বার্তায় আরও জিজ্ঞাসা করুন" })}</a></p>
          {stageKnown && <PublicEducationPick focus="food" stage={current} />}
        </div>
        <div>
          {steps && <p className="device" style={{ background: "var(--sf)", margin: 0 }}><span className="src"><b>Google Health</b> · {t({ en: "via Jibonrekha", bn: "জীবনরেখার মাধ্যমে" })}</span><br />{t(deviceDateWords(steps.date, language))}{" "}{steps.steps !== undefined && <b>{steps.steps.toLocaleString(locale)} {t({ en: "steps", bn: "ধাপ" })}</b>}{steps.steps !== undefined && steps.activeMinutes !== undefined && " · "}{steps.activeMinutes !== undefined && <b>{steps.activeMinutes.toLocaleString(locale)} {t({ en: "active minutes", bn: "সক্রিয় মিনিট" })}</b>} <span className="mu xs">{t({ en: "(information only)", bn: "(শুধু তথ্য)" })}</span></p>}
          <h3 style={{ marginTop: 16 }}>{t({ en: "Movement you enjoy", bn: "যে নড়াচড়া আপনার ভালো লাগে" })}</h3>
          <div className="vlist" role="group" aria-label={t({ en: "Movement you enjoy", bn: "যে নড়াচড়া আপনার ভালো লাগে" })} style={{ marginTop: 4 }}>
            {prefs.map(item => <button key={item.value} type="button" className="opt topic-chip" aria-pressed={selected.includes(item.value)} disabled={!loaded || busy} aria-describedby={!loaded ? "movement-load-state" : undefined} onClick={() => toggle(item.value)}>{t(item.label)}</button>)}
          </div>
          {!loaded && <p className="sm mu" id="movement-load-state" role="status" style={{ marginTop: 8 }}>{loadFailed
            ? <>{t({ en: "Your saved choices could not be loaded. ", bn: "আপনার সংরক্ষিত পছন্দ আনা যায়নি। " })}<button type="button" className="link plain sm" style={{ minHeight: 44 }} onClick={() => void load()}>{t({ en: "Try again", bn: "আবার চেষ্টা করুন" })}</button></>
            : t({ en: "Loading your saved choices…", bn: "আপনার সংরক্ষিত পছন্দ আনা হচ্ছে…" })}</p>}
          <button type="button" className="btn" style={{ minHeight: 44, marginTop: 10 }} disabled={busy || !loaded} aria-describedby={!loaded ? "movement-load-state" : undefined} onClick={() => void save()}>{busy ? t({ en: "Saving…", bn: "সংরক্ষণ হচ্ছে…" }) : t({ en: "Save what I enjoy", bn: "যা ভালো লাগে তা সংরক্ষণ করুন" })}</button>
          <p className={message?.kind === "ok" ? "note sm" : "sm"} role={message?.kind === "error" ? "alert" : "status"} aria-live="polite" style={{ marginTop: message ? 8 : 0, color: message?.kind === "error" ? "var(--warn)" : undefined }}>{message ? t(message.text) : null}</p>
          <p className="xs mu" style={{ marginTop: 6 }}>{t({ en: "These choices do not indicate ability or disability and do not affect care access. No exercise instructions are given here.", bn: "এই পছন্দ সক্ষমতা বা প্রতিবন্ধিতা বোঝায় না এবং সেবা পাওয়াকে প্রভাবিত করে না। এখানে কোনো ব্যায়ামের নির্দেশনা নেই।" })}</p>
          {plans.length === 0
            ? <p className="note" style={{ marginTop: 12 }}>{t({ en: "Clinician-approved plans: none published yet. One appears only with a named clinician, source and version. ", bn: "চিকিৎসক-অনুমোদিত পরিকল্পনা: এখনও কিছু প্রকাশিত হয়নি। নামধারী চিকিৎসক, উৎস ও সংস্করণ থাকলেই কেবল একটি দেখানো হবে। " })}<a href="/app/bondhon">{t({ en: "Add your clinician in Bondhon", bn: "বন্ধনে আপনার চিকিৎসককে যোগ করুন" })}</a></p>
            : plans.map(plan => <div key={plan.id} className="rcard" style={{ marginTop: 12 }}><b>{plan.title}</b><p className="sm">{plan.instructions}</p><p className="xs mu">{plan.review.qualification} · {plan.sourceReference} · v{bdDigits(plan.version, language)}</p><SpeakButton allowHosted text={`${plan.title}. ${plan.instructions}`} label={t({ en: "Listen to this plan", bn: "এই পরিকল্পনা শুনুন" })} /></div>)}
          <details className="more"><summary>{t({ en: "What a plan will show", bn: "একটি পরিকল্পনায় কী দেখানো হবে" })}</summary><div>{t({ en: "Clinician name and qualification (e.g. FCPS Ob/Gyn), clinical source and protocol version, approval date, publication status. Never written by AI.", bn: "চিকিৎসকের নাম ও যোগ্যতা (যেমন FCPS Ob/Gyn), ক্লিনিক্যাল উৎস ও প্রোটোকলের সংস্করণ, অনুমোদনের তারিখ, প্রকাশের অবস্থা। কখনো এআই লেখে না।" })}</div></details>
          {stageKnown && <PublicEducationPick focus="movement" stage={current} />}
        </div>
      </div>
    </section>
  );
}
