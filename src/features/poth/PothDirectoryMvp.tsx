"use client";

import { Suspense, useCallback, useEffect, useRef, useState, type MouseEvent } from "react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { Checkbox } from "@/components/ui/checkbox";
import { AlertTriangle, Check, ClipboardCheck, Heart, Phone, Search } from "lucide-react";
import { AccessPreferencesControl } from "@/components/accessibility/AccessPreferencesControl";
import { AppDialog } from "@/components/ui/AppDialog";
import { useLanguage } from "@/i18n/use-language";
import { directoryPlaceSchema } from "@/lib/contracts/poth-discovery";
import { readWatch, saveWatch } from "@/features/shonket/first-24h";
import { PothFind, readNeeds, type UpdatePothUrl } from "./PothFind";
import { CallScript, ComparePlaces, phoneHref, PlaceDetail, placeName, PlaceRow, RoleActions, usePothEvidence } from "./PothPlace";
import { PothPlan, type PothPreviousVisit } from "./PothPlan";
import { pothEmergencyText, readPothEmergency } from "./PothEmergencySOS";
import { emptyPlan, maxSavedPlaces, mergePlaces, parsePlan, parseRecentPlace, planKey, recentPlaceKey, removePlanPlace, setPlanRole, type PlanRole, type PothPlanData, type ResultPlace } from "./poth-plan";
import type { PothNeed } from "./poth-intent";
import styles from "./poth.module.css";

const tabs = [
  ["find", "Find", "খুঁজুন", Search],
  ["choose", "Choose", "বেছে নিন", Heart],
  ["plan", "Prepare", "প্রস্তুতি", ClipboardCheck],
] as const;
const tabHints = {
  find: ["Search nearby care and save places with ♡", "কাছের সেবা খুঁজুন, পছন্দের জায়গা ♡ দিয়ে রাখুন"],
  choose: ["Compare saved places and pick one for each need", "রাখা জায়গা মিলিয়ে দেখুন, কোনটা কিসের জন্য ঠিক করুন"],
  plan: ["Get questions, papers and travel ready", "যাওয়ার আগে প্রশ্ন, কাগজ ও যাতায়াত গুছিয়ে নিন"],
} as const;
type Tab = (typeof tabs)[number][0];

function urlFor(path: string, params: URLSearchParams, changes: Record<string, string>, hash = "") {
  const next = new URLSearchParams(params);
  for (const [key, value] of Object.entries(changes)) {
    if (value) next.set(key, value);
    else next.delete(key);
  }
  return path + (next.size ? "?" + next : "") + hash;
}

export function PothDirectoryMvp({ embedded = false, mapKey = "", previousVisit = null, account, initialPlan = null }: {
  embedded?: boolean; mapKey?: string; previousVisit?: PothPreviousVisit | null; account?: string; initialPlan?: PothPlanData | null;
}) {
  return <Suspense fallback={<p role="status">পথ লোড হচ্ছে… · Loading Poth…</p>}><PothModule key={account ?? "public"} embedded={embedded} mapKey={mapKey} previousVisit={previousVisit} account={account} initialPlan={initialPlan} /></Suspense>;
}

function PothModule({ embedded, mapKey, previousVisit, account, initialPlan }: {
  embedded: boolean; mapKey: string; previousVisit: PothPreviousVisit | null; account?: string; initialPlan: PothPlanData | null;
}) {
  const path = usePathname();
  const params = useSearchParams();
  const { language, setLanguage } = useLanguage();
  const t = (en: string, bn: string) => language === "bn" ? bn : en;
  const [hash, setHash] = useState("");
  const [plan, setPlan] = useState(initialPlan ?? emptyPlan);
  const [saved, setSaved] = useState(Boolean(initialPlan));
  const pendingSave = useRef(Promise.resolve());
  const saveRevision = useRef(0);
  const [status, setStatus] = useState<{ en: string; bn: string } | null>(null);
  const [count, setCount] = useState(0);
  const [choice, setChoice] = useState<string[]>([]);
  const [compare, setCompare] = useState(false);
  const [combined, setCombined] = useState(false);
  const [online, setOnline] = useState(true);
  const [reviewer, setReviewer] = useState(false);
  const [placeCache, setPlaceCache] = useState<ResultPlace | null>(null);
  const [request, setRequest] = useState<{ id: string; place: ResultPlace | null }>({ id: "", place: null });
  const [voiceNeeds, setVoiceNeeds] = useState<PothNeed[]>([]);
  const [overlay, setOverlay] = useState<"emergency" | null>(null);
  const [sos, setSos] = useState<ReturnType<typeof readPothEmergency> | null>(null);
  const [sosStatus, setSosStatus] = useState("");
  const [opener, setOpener] = useState<HTMLElement | null>(null);
  const [emergencyOpener, setEmergencyOpener] = useState<HTMLElement | null>(null);
  const firstCall = useRef<HTMLAnchorElement>(null);
  const tabAnchor = useRef<Tab | null>(null);
  const currentId = params.get("place") ?? "";
  const legacyPlan = hash.startsWith("#poth-visit-") || hash.startsWith("#poth-plan-");
  const tab = tabs.find(([id]) => id === params.get("tab"))?.[0] ?? (legacyPlan ? "plan" : "find");
  const legacyEmergency = hash === "#poth-sos" && tab !== "plan" || hash === "#emergency";
  const emergencyOpen = overlay === "emergency" || legacyEmergency;
  const place = placeCache?.id === currentId ? placeCache
    : plan.places.find(item => item.id === currentId) ?? (request.id === currentId ? request.place : null);
  const detailOpen = Boolean(currentId) && !emergencyOpen;
  const chosen = plan.places.filter(item => choice.includes(item.id));
  const evidence = usePothEvidence([...plan.places.map(item => item.id), ...(place ? [place.id] : [])]);
  const birth = plan.places.find(item => item.id === plan.roles.birth);
  const currentNeeds = [...new Set([...readNeeds(params.get("need") ?? ""), ...voiceNeeds])];

  useEffect(() => {
    const syncHash = () => setHash(window.location.hash);
    const syncOnline = () => setOnline(navigator.onLine);
    const syncPlan = (event: StorageEvent) => {
      if (account) return;
      if (event.key !== planKey) return;
      const next = parsePlan(event.newValue);
      setPlan(next);
      setSaved(Boolean(event.newValue && next !== emptyPlan));
    };
    const timer = window.setTimeout(() => {
      syncHash(); syncOnline();
      try {
        const raw = account ? null : localStorage.getItem(planKey);
        const stored = parsePlan(raw);
        if (!account) {
          setPlan(stored);
          setSaved(Boolean(raw && stored !== emptyPlan));
        }
        if (window.location.hash === "#poth-sos" || window.location.hash === "#emergency") setSos(readPothEmergency());
      } catch { /* Device storage is optional. */ }
    }, 0);
    window.addEventListener("hashchange", syncHash);
    window.addEventListener("popstate", syncHash);
    window.addEventListener("online", syncOnline);
    window.addEventListener("offline", syncOnline);
    window.addEventListener("storage", syncPlan);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("hashchange", syncHash);
      window.removeEventListener("popstate", syncHash);
      window.removeEventListener("online", syncOnline);
      window.removeEventListener("offline", syncOnline);
      window.removeEventListener("storage", syncPlan);
    };
  }, [account]);

  useEffect(() => {
    if (!embedded) return;
    const controller = new AbortController();
    void fetch("/api/poth/access-evidence/review", { signal: controller.signal }).then(async response => {
      if (response.ok) {
        const data = await response.json();
        if (!controller.signal.aborted) setReviewer(data.reviewer === true);
      }
    }).catch(() => {});
    return () => controller.abort();
  }, [embedded]);

  useEffect(() => {
    if (!currentId || place || !/^(?:dghs|node|way|relation)\/[0-9]+$/.test(currentId)) return;
    const controller = new AbortController();
    void (async () => {
      let recent: ResultPlace | null = null;
      try { recent = parseRecentPlace(sessionStorage.getItem(recentPlaceKey), currentId); } catch { /* Optional tab storage. */ }
      if (recent) return recent;
      const response = await fetch("/api/poth/facilities?" + new URLSearchParams({ view: "discovery", id: currentId }), { signal: controller.signal });
      if (!response.ok) throw new Error("Place unavailable");
      const parsed = directoryPlaceSchema.parse((await response.json()).place);
      return mergePlaces([parsed], [], null)[0];
    })().then(record => { if (!controller.signal.aborted) setRequest({ id: currentId, place: record }); })
      .catch(() => { if (!controller.signal.aborted) setRequest({ id: currentId, place: null }); });
    return () => controller.abort();
  }, [currentId, place]);

  useEffect(() => {
    if (!detailOpen && !emergencyOpen) return;
    const frame = window.requestAnimationFrame(() => {
      if (emergencyOpen) firstCall.current?.focus();
      else document.getElementById("poth-place-title")?.focus();
    });
    return () => window.cancelAnimationFrame(frame);
  }, [detailOpen, emergencyOpen, currentId]);

  useEffect(() => {
    const target = tabAnchor.current;
    if (target !== tab && !legacyPlan) return;
    tabAnchor.current = null;
    const frame = window.requestAnimationFrame(() => {
      document.getElementById(legacyPlan ? hash.slice(1) : `poth-${tab}-heading`)?.focus();
    });
    return () => window.cancelAnimationFrame(frame);
  }, [tab, hash, legacyPlan]);

  const update: UpdatePothUrl = (changes, replace = false) => {
    const url = urlFor(path, new URLSearchParams(window.location.search), changes);
    if (url === window.location.pathname + window.location.search + window.location.hash) return;
    if (replace) window.history.replaceState(null, "", url);
    else window.history.pushState(null, "", url);
    setHash("");
  };
  const voice = useCallback((needs: PothNeed[], reveal = false) => {
    setVoiceNeeds(needs);
    if (!reveal) return;
    const url = urlFor(window.location.pathname, new URLSearchParams(window.location.search), { tab: "", place: "" });
    window.history.replaceState(null, "", url);
    setHash("");
  }, []);

  function save(next: PothPlanData) {
    setPlan(next);
    if (account) {
      const revision = ++saveRevision.current;
      setSaved(false);
      setStatus({ en: "Saving your preparation…", bn: "আপনার প্রস্তুতি সংরক্ষণ হচ্ছে…" });
      pendingSave.current = pendingSave.current.then(async () => {
        try {
          const response = await fetch("/api/module-drafts", { method: "PUT", credentials: "same-origin",
            headers: { "Content-Type": "application/json", "X-Prohor-Account": account },
            body: JSON.stringify({ module: "poth", payload: next }) });
          if (!response.ok) throw new Error("Save not confirmed");
          if (revision !== saveRevision.current) return;
          setSaved(true);
          setStatus({ en: "Preparation saved to your account.", bn: "প্রস্তুতি আপনার অ্যাকাউন্টে সংরক্ষিত হয়েছে।" });
        } catch {
          if (revision !== saveRevision.current) return;
          setSaved(false);
          setStatus({ en: "Save could not be confirmed. Keep this draft open and try saving again.", bn: "সংরক্ষণ নিশ্চিত হয়নি। খসড়া খোলা রেখে আবার সংরক্ষণ করুন।" });
        }
      });
      return;
    }
    try {
      localStorage.setItem(planKey, JSON.stringify(next));
      setSaved(true);
      setStatus({ en: "Saved on this device. Nothing was sent.", bn: "এই ডিভাইসে রাখা হয়েছে। কিছুই পাঠানো হয়নি।" });
    } catch {
      setSaved(false);
      setStatus({ en: "Could not save on this device. Your draft is still open.", bn: "এই ডিভাইসে রাখা যায়নি। খসড়া এখনো খোলা আছে।" });
    }
  }

  function changePlan(next: PothPlanData) {
    if (account) { saveRevision.current++; setPlan(next); setSaved(false); }
    else save(next);
    if (next.roles.birth !== plan.roles.birth) {
      const watch = readWatch();
      const facility = next.places.find(item => item.id === next.roles.birth);
      if (!saveWatch({ ...watch, facilityName: facility ? placeName(facility, language) : undefined })) {
        setStatus({ en: "Could not update the linked Shonket plan.", bn: "শঙ্কেতের পরিকল্পনা হালনাগাদ করা যায়নি।" });
      }
    }
  }

  function showLimit() {
    setStatus({ en: "You can save up to six places. Remove a place to make room.", bn: "সর্বোচ্চ ছয়টি জায়গা রাখতে পারবেন। আরেকটি রাখতে একটি সরান।" });
  }
  function savePlace(item: ResultPlace) {
    if (plan.places.some(place => place.id === item.id)) {
      changePlan(removePlanPlace(plan, item.id));
      setChoice(previous => previous.filter(id => id !== item.id));
    } else if (plan.places.length < maxSavedPlaces) save({ ...plan, places: [...plan.places, item] });
    else showLimit();
  }
  function chooseRole(role: PlanRole, item: ResultPlace | null, goToPlan = false) {
    const next = setPlanRole(plan, role, item);
    if (!next) { showLimit(); return; }
    changePlan(next);
    if (goToPlan) {
      tabAnchor.current = "plan";
      update({ tab: "plan", place: "" });
      if (tab === "plan") window.requestAnimationFrame(() => document.getElementById("poth-plan-heading")?.focus());
    }
  }
  function addQuestion(input: string) {
    const text = input.trim();
    if (!text) return false;
    if (plan.questions.includes(text)) return true;
    if (plan.questions.length >= 20) {
      setStatus({ en: "Remove a question before adding more.", bn: "আরও প্রশ্ন যোগ করতে একটি প্রশ্ন সরান।" });
      return false;
    }
    save({ ...plan, questions: [...plan.questions, text.slice(0, 1500)] });
    return true;
  }
  function openPlace(item: ResultPlace, trigger: HTMLElement) {
    setOpener(trigger);
    setPlaceCache(item);
    try { sessionStorage.setItem(recentPlaceKey, JSON.stringify({ ...item, distanceKm: null })); } catch { /* Optional tab storage. */ }
    update({ place: item.id });
  }
  const openEmergency = useCallback((trigger: HTMLElement) => {
    setEmergencyOpener(trigger);
    setSos(readPothEmergency());
    setSosStatus("");
    setOverlay("emergency");
  }, []);
  useEffect(() => {
    if (!embedded) return;
    const receive = (event: Event) => {
      if (event instanceof CustomEvent && event.detail instanceof HTMLElement) {
        event.preventDefault();
        openEmergency(event.detail);
      }
    };
    window.addEventListener("prohor:poth-emergency", receive);
    return () => window.removeEventListener("prohor:poth-emergency", receive);
  }, [embedded, openEmergency]);
  function closeEmergency() {
    setOverlay(null);
    if (legacyEmergency) update({}, true);
  }

  const personalPhone = phoneHref(sos?.contact.phone ?? null);
  const birthPhone = phoneHref(birth?.phone ?? null);
  const tabHref = (id: Tab) => urlFor(path, params, { tab: id === "find" ? "" : id, place: "" });

  const openPlan = (event: MouseEvent<HTMLAnchorElement>) => {
    if (event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
    event.preventDefault();
    tabAnchor.current = "plan";
    update({ tab: "plan", place: "" });
  };
  const planDock = <div className={styles.planDockInner} role="region" aria-label={t("Your visit preparation", "আপনার সাক্ষাতের প্রস্তুতি")}>
    <span className={styles.planDockDot} aria-hidden="true" />
    <p className={styles.planDockText}>
      <strong>{t("My preparation", "আমার প্রস্তুতি")}</strong>
      <span>{birth ? placeName(birth, language) : t("No place chosen yet", "কোনো জায়গা বাছা হয়নি")} · {count.toLocaleString(language)}/{(8).toLocaleString(language)}</span>
    </p>
    <Link className={styles.planDockButton} href={tabHref("plan")} scroll={false} onClick={openPlan}>{t("Open", "খুলুন")} <span aria-hidden="true">→</span></Link>
  </div>;

  return <div lang={language} className={`${styles.root} ${embedded ? "" : styles.public}`}>
    <div className={`${styles.container} ${styles.stack}`}>
      <div className={styles.moduleHeader}>
        {!embedded && <div className={styles.topbar}>
          <Link className={styles.brand} href="/">PROHOR | প্রহর</Link>
          <button type="button" className={styles.emergencyTrigger} onClick={event => openEmergency(event.currentTarget)} aria-haspopup="dialog"><AlertTriangle size={17} aria-hidden="true" />{t("Emergency", "জরুরি")}</button>
          <div className={styles.publicPreferences}>
            <AccessPreferencesControl />
            <div className={styles.languageControls} role="group" aria-label="Language / ভাষা">
              <button type="button" className={styles.chip} aria-pressed={language === "bn"} onClick={() => setLanguage("bn")}>বাংলা</button>
              <button type="button" className={styles.chip} aria-pressed={language === "en"} onClick={() => setLanguage("en")}>English</button>
            </div>
          </div>
        </div>}
        <div className={styles.resultBar}>
          <nav className={styles.stepNav} aria-label={t("Poth sections", "পথের অংশ")}>
            {tabs.map(([id, en, bn, Icon], index) => <Link key={id} className={styles.step} aria-current={tab === id ? "page" : undefined} href={tabHref(id)} scroll={false} onClick={event => {
              if (event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
              event.preventDefault();
              tabAnchor.current = id;
              update({ tab: id === "find" ? "" : id, place: "" });
            }} aria-describedby={`poth-step-hint-${id}`}><span className={styles.stepNo} aria-hidden="true">{(index + 1).toLocaleString(language)}</span>
              <span className={styles.stepBody}>
                <span className={styles.stepTitle}>
                  <Icon size={16} aria-hidden="true" className={styles.stepIcon} /><span className={styles.stepLabel}>{t(en, bn)}</span>
                  {id !== "find" && <>
                    <span className="sr-only"> ({id === "choose" ? plan.places.length.toLocaleString(language) : `${count.toLocaleString(language)}/${(8).toLocaleString(language)}`})</span>
                    <span className={styles.stepCount} aria-hidden="true">{id === "choose" ? plan.places.length.toLocaleString(language) : `${count.toLocaleString(language)}/${(8).toLocaleString(language)}`}</span>
                  </>}
                </span>
                <span className={styles.stepHint} id={`poth-step-hint-${id}`}>{t(tabHints[id][0], tabHints[id][1])}</span>
              </span>
            </Link>)}
          </nav>
        </div>
      </div>
      {!online && <p role="status" className={styles.notice}>{t("Offline. Saved places and your plan are available on this device.", "অফলাইন। রাখা জায়গা ও পরিকল্পনা এই ডিভাইসে দেখা যাবে।")}</p>}
      <p className={status ? styles.statusNote : styles.srStatus} role="status">{status && <><Check size={15} aria-hidden="true" />{t(status.en, status.bn)}</>}</p>
      <PothFind params={params} update={update} t={t} language={language} visible={tab === "find"} saved={plan.places} onSave={savePlace} onOpen={openPlace} onVoiceNeeds={voice} mapKey={mapKey} />
      {tab === "find" && <p className={styles.meta}><a className={styles.attribution} href="tel:999">{t("Call 999 in an emergency", "এখনই বিপদ হলে ৯৯৯-এ কল করুন")}</a> · {t("Confirm service details directly with the facility.", "সেবার তথ্য সরাসরি প্রতিষ্ঠানে নিশ্চিত করুন।")}</p>}

      <div hidden={tab !== "choose"} className={styles.stack}>
        <header className={styles.chooseHead}>
          <h1 id="poth-choose-heading" tabIndex={-1}>{t("Choose a place", "জায়গা বেছে নিন")}</h1>
          <p>{t("These are the places you saved with ♡. For each one, decide what you would use it for. You can also tick up to three to compare them side by side.",
            "♡ দিয়ে রাখা জায়গাগুলো এখানে। প্রতিটি জায়গা আপনার কোন কাজে লাগবে তা ঠিক করুন। চাইলে তিনটি পর্যন্ত টিক দিয়ে পাশাপাশি মিলিয়ে দেখুন।")}</p>
        </header>
        {plan.places.length === 0 && <div className={styles.chooseEmpty}>
          <Heart size={28} aria-hidden="true" />
          <p><strong>{t("Nothing saved yet", "এখনো কিছু রাখা হয়নি")}</strong><br />{t("In Find, tap ♡ on a place to keep it here.", "খুঁজুন-এ কোনো জায়গার ♡ চাপলে সেটা এখানে চলে আসবে।")}</p>
          <Link href={tabHref("find")} className={`${styles.button} ${styles.primary}`}>{t("Find care", "খুঁজতে যান")}</Link>
        </div>}
        <ul className={styles.chooseList}>
          {plan.places.map(item => <li className={styles.chooseItem} key={item.id}>
            <PlaceRow place={item} t={t} language={language} needs={[]} evidence={evidence[item.id]} saved onSave={() => savePlace(item)} onOpen={trigger => openPlace(item, trigger)} />
            <p className={styles.chooseAsk}>{t("What is this place for?", "এই জায়গাটা কিসের জন্য?")}</p>
            <RoleActions place={item} plan={plan} t={t} onSetRole={role => chooseRole(role, plan.roles[role] === item.id ? null : item)} />
            <label className={styles.checkChip} data-on={choice.includes(item.id)}>
              <Checkbox checked={choice.includes(item.id)} disabled={choice.length >= 3 && !choice.includes(item.id)}
                onCheckedChange={value => setChoice(previous => value === true ? [...previous, item.id] : previous.filter(id => id !== item.id))} />
              {t("Include in comparison", "তুলনায় রাখুন")}<span className="sr-only"> {placeName(item, language)}</span>
            </label>
          </li>)}
        </ul>
        {!!plan.places.length && <div className={styles.actions}>
          <button type="button" className={styles.button} disabled={chosen.length < 2} aria-expanded={compare && chosen.length >= 2} onClick={() => setCompare(!compare)}>{t("Compare selected places", "বাছা জায়গা তুলনা করুন")}</button>
          <Link href={tabHref("plan")} className={`${styles.button} ${styles.primary}`}>{t("Go to preparation", "প্রস্তুতিতে যান")}</Link>
          <Link href={tabHref("find")} className={styles.textButton}>{t("Find more places", "আরও খুঁজুন")}</Link>
        </div>}
        {compare && chosen.length >= 2 && <div className={`${styles.panel} ${styles.stack}`}>
          <ComparePlaces places={chosen} evidence={evidence} language={language} t={t} />
          <button type="button" className={styles.button} aria-expanded={combined} onClick={() => setCombined(!combined)}>{t("Combine call-ahead questions", "ফোনের প্রশ্ন একসাথে দেখুন")}</button>
          {combined && <CallScript places={chosen} t={t} language={language} evidence={evidence} needs={currentNeeds} onQuestion={addQuestion} />}
        </div>}
      </div>

      <PothPlan visible={tab === "plan"} plan={plan} t={t} language={language} embedded={embedded} saved={saved} count={count} onProgress={setCount} previousVisit={previousVisit} accountSaved={Boolean(account)}
        onChange={changePlan} onSave={() => save(plan)} onRole={chooseRole} onQuestion={addQuestion} chooseHref={tabHref("choose")} />

      {tab !== "plan" && <div className={styles.planDock}>{planDock}</div>}

      <AppDialog open={detailOpen} onClose={() => update({ place: "" }, true)} labelledBy="poth-place-title" className={styles.sheet} returnFocusTo={opener} bare>
        <button type="button" className={`${styles.button} ${styles.sheetClose}`} onClick={() => update({ place: "" }, true)}>{t("Close details", "বিবরণ বন্ধ করুন")}</button>
        {detailOpen && (place ? <PlaceDetail key={place.id} place={place} t={t} language={language} needs={currentNeeds} evidence={evidence[place.id]} plan={plan}
          onSetRole={role => chooseRole(role, place, true)} onSave={() => savePlace(place)} onQuestion={addQuestion} /> : <>
          <h2 id="poth-place-title" tabIndex={-1}>{t("Place details", "জায়গার বিবরণ")}</h2>
          <p role="status">{request.id === currentId || !/^(?:dghs|node|way|relation)\/[0-9]+$/.test(currentId)
            ? t("This place is unavailable here. Search again to find current map records.", "এই জায়গার তথ্য এখানে নেই। বর্তমান মানচিত্রের তথ্যের জন্য আবার খুঁজুন।")
            : t("Loading place…", "জায়গার তথ্য আনা হচ্ছে…")}</p></>)}
        {reviewer && place && <Link className={styles.textButton} href={"/app/poth/review?" + new URLSearchParams({ place: place.id })}>{t("Review access evidence", "প্রবেশের প্রমাণ পর্যালোচনা করুন")}</Link>}
        {detailOpen && status && <p role="status">{t(status.en, status.bn)}</p>}
      </AppDialog>

      <AppDialog open={emergencyOpen} onClose={closeEmergency} labelledBy="poth-emergency-title" className={styles.sheet} returnFocusTo={emergencyOpener} bare>
        <h2 id="poth-emergency-title">{t("Emergency help", "জরুরি সহায়তা")}</h2>
        <a ref={firstCall} href="tel:999" className={styles.dangerButton}><Phone size={21} aria-hidden="true" />{t("Call 999", "৯৯৯-এ কল করুন")}</a>
        {personalPhone && <a href={personalPhone} className={styles.button}>{t("Call trusted contact", "বিশ্বস্ত মানুষকে কল করুন")}{sos?.contact.name && ` · ${sos.contact.name}`}</a>}
        {birthPhone && birth && <a href={birthPhone} className={styles.button}>{t("Call birth place", "প্রসবের স্থানে কল করুন")} · {placeName(birth, language)}</a>}
        {sos?.address && <p>{t("My address", "আমার ঠিকানা")} · {sos.address}</p>}
        <button type="button" className={styles.button} onClick={async () => {
          const data = sos ?? readPothEmergency();
          try { await navigator.clipboard.writeText(pothEmergencyText(data.address, data.contact)); setSosStatus(t("SOS text copied. Nothing was sent.", "জরুরি লেখা কপি হয়েছে। কিছুই পাঠানো হয়নি।")); }
          catch { setSosStatus(t("Could not copy. You can still use the call buttons.", "কপি করা যায়নি। কলের বোতাম ব্যবহার করতে পারবেন।")); }
        }}>{t("Copy SOS text", "জরুরি বার্তা কপি করুন")}</button>
        <p>{t("PROHOR does not call or dispatch help automatically.", "প্রহর নিজে কল করে না বা জরুরি সেবা পাঠায় না।")}</p>
        <Link href="/safety" className={styles.textButton}>{t("Reviewed urgent help in Shonket", "শঙ্কেতের পর্যালোচিত জরুরি সহায়তা")}</Link>
        <a href="https://www.police.gov.bd/en/hot_line_number" target="_blank" rel="noreferrer" className={styles.attribution}>{t("Number source · Bangladesh Police (new tab)", "নম্বরের উৎস · বাংলাদেশ পুলিশ (নতুন ট্যাব)")}</a>
        <Link href={tabHref("plan") + "#poth-sos"} className={styles.button} onClick={() => { closeEmergency(); setHash("#poth-sos"); }}>{t("Edit emergency information", "জরুরি তথ্য বদলান")}</Link>
        <p role="status">{sosStatus}</p>
        <button type="button" className={styles.button} onClick={closeEmergency}>{t("Close", "বন্ধ করুন")}</button>
      </AppDialog>

    </div>
  </div>;
}
