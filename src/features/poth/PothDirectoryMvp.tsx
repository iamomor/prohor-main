"use client";

import { Suspense, useCallback, useEffect, useRef, useState, type MouseEvent } from "react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { Checkbox } from "@/components/ui/checkbox";
import { AlertTriangle, Check, ClipboardCheck, Heart, Info, Phone, Search } from "lucide-react";
import { AccessPreferencesControl } from "@/components/accessibility/AccessPreferencesControl";
import { AppDialog } from "@/components/ui/AppDialog";
import { useLanguage } from "@/i18n/use-language";
import { directoryPlaceSchema } from "@/lib/contracts/poth-discovery";
import { readWatch, saveWatch } from "@/features/shonket/first-24h";
import { PothFind, readNeeds, type UpdatePothUrl } from "./PothFind";
import { CallScript, ComparePlaces, phoneHref, PlaceDetail, placeName, PlaceRow, RoleActions, usePothEvidence } from "./PothPlace";
import { PothPlan, type PothPreviousVisit } from "./PothPlan";
import { rememberBirthPlace } from "./PothBirthReady";
import { pothEmergencyText, readPothEmergency } from "./PothEmergencySOS";
import { emptyPlan, maxSavedPlaces, mergePlaces, parsePlan, parseRecentPlace, planKey, recentPlaceKey, removePlanPlace, roleNames, sanitizePlan, setPlanRole, type PlanRole, type PothPlanData, type ResultPlace } from "./poth-plan";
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
  const [plan, setPlan] = useState<PothPlanData>(() => initialPlan ? sanitizePlan(initialPlan) : emptyPlan);
  const [saved, setSaved] = useState(Boolean(initialPlan));
  const [saving, setSaving] = useState(false);
  const pendingSave = useRef(Promise.resolve());
  const saveRevision = useRef(0);
  const planRef = useRef(plan);
  const saveTimer = useRef<number | null>(null);
  const failedSave = useRef(false);
  const refreshedPlaces = useRef(new Set<string>());
  type Status = { en: string; bn: string; kind?: "ok" | "error" | "info" };
  const [status, setStatus] = useState<Status | null>(null);
  const [count, setCount] = useState(0);
  const [choice, setChoice] = useState<string[]>([]);
  const [compare, setCompare] = useState(false);
  const [combined, setCombined] = useState(false);
  const [online, setOnline] = useState(true);
  const [reviewer, setReviewer] = useState(false);
  const [placeCache, setPlaceCache] = useState<ResultPlace | null>(null);
  const [request, setRequest] = useState<{ id: string; place: ResultPlace | null; state: "loading" | "not-found" | "error" }>({ id: "", place: null, state: "loading" });
  const [detailRetry, setDetailRetry] = useState(0);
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
  const displayName = (item: ResultPlace) => placeName(item, language).trim() || item.name;
  const currentNeeds = [...new Set([...readNeeds(params.get("need") ?? ""), ...voiceNeeds])];

  useEffect(() => {
    const syncHash = () => setHash(window.location.hash);
    const syncOnline = () => {
      setOnline(navigator.onLine);
      if (navigator.onLine && failedSave.current) save(planRef.current);
    };
    const syncPlan = (event: StorageEvent) => {
      if (account) return;
      if (event.key !== planKey) return;
      const next = parsePlan(event.newValue);
      planRef.current = next;
      setPlan(next);
      setSaved(Boolean(event.newValue && next !== emptyPlan));
    };
    const timer = window.setTimeout(() => {
      syncHash(); syncOnline();
      try {
        const raw = account ? null : localStorage.getItem(planKey);
        const stored = parsePlan(raw);
        if (!account) {
          planRef.current = stored;
          setPlan(stored);
          setSaved(Boolean(raw && stored !== emptyPlan));
        }
        if (window.location.hash === "#poth-sos" || window.location.hash === "#emergency") setSos(readPothEmergency(account));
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
    // save reads only refs, state setters and `account` (already a dep).
    // eslint-disable-next-line react-hooks/exhaustive-deps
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

  // Detail by direct link: distinguish "no such place" from a failed load (with retry),
  // and refresh a saved/cached snapshot from the API so phone/hours do not go stale.
  useEffect(() => {
    if (!currentId) return;
    if (!/^(?:dghs|node|way|relation)\/[0-9]+$/.test(currentId)) {
      if (!place) { const timer = window.setTimeout(() => setRequest({ id: currentId, place: null, state: "not-found" }), 0); return () => window.clearTimeout(timer); }
      return;
    }
    if (place && refreshedPlaces.current.has(currentId)) return;
    const controller = new AbortController();
    const known = place;
    const loadingTimer = known ? null : window.setTimeout(() => setRequest({ id: currentId, place: null, state: "loading" }), 0);
    void (async () => {
      if (!known) {
        try {
          const recent = parseRecentPlace(sessionStorage.getItem(recentPlaceKey), currentId);
          if (recent) return recent;
        } catch { /* Optional tab storage. */ }
      }
      const response = await fetch("/api/poth/facilities?" + new URLSearchParams({ view: "discovery", id: currentId }), { signal: controller.signal });
      if (response.status === 404) return null;
      if (!response.ok) throw new Error("Place load failed");
      const parsed = directoryPlaceSchema.parse((await response.json()).place);
      return mergePlaces([parsed], [], null)[0];
    })().then(record => {
      if (controller.signal.aborted) return;
      if (!record) {
        if (!known) setRequest({ id: currentId, place: null, state: "not-found" });
        return;
      }
      refreshedPlaces.current.add(currentId);
      const fresh = { ...record, distanceKm: known?.distanceKm ?? record.distanceKm };
      setPlaceCache(fresh);
      setRequest({ id: currentId, place: fresh, state: "loading" });
      const current = planRef.current;
      if (current.places.some(item => item.id === currentId && JSON.stringify(item) !== JSON.stringify(fresh))) {
        save({ ...current, places: current.places.map(item => item.id === currentId ? fresh : item) }, { quiet: true });
      }
    }).catch(() => {
      if (controller.signal.aborted || known) return; // keep the saved snapshot on failure
      setRequest({ id: currentId, place: null, state: "error" });
    });
    return () => { controller.abort(); if (loadingTimer !== null) window.clearTimeout(loadingTimer); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentId, detailRetry]);

  // Opening Choose refreshes saved snapshots once per session; failures keep the old data.
  useEffect(() => {
    if (tab !== "choose") return;
    const stale = planRef.current.places.filter(item => !refreshedPlaces.current.has(item.id) && /^(?:dghs|node|way|relation)\/[0-9]+$/.test(item.id));
    if (!stale.length) return;
    stale.forEach(item => refreshedPlaces.current.add(item.id));
    const controller = new AbortController();
    void Promise.all(stale.map(async item => {
      try {
        const response = await fetch("/api/poth/facilities?" + new URLSearchParams({ view: "discovery", id: item.id }), { signal: controller.signal });
        if (!response.ok) return null;
        const parsed = directoryPlaceSchema.parse((await response.json()).place);
        return { ...mergePlaces([parsed], [], null)[0], distanceKm: item.distanceKm };
      } catch { return null; }
    })).then(records => {
      if (controller.signal.aborted) return;
      const fresh = records.filter((record): record is ResultPlace => Boolean(record));
      if (!fresh.length) return;
      const current = planRef.current;
      const nextPlaces = current.places.map(item => fresh.find(record => record.id === item.id) ?? item);
      if (JSON.stringify(nextPlaces) !== JSON.stringify(current.places)) save({ ...current, places: nextPlaces }, { quiet: true });
    });
    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab]);

  // Emergency details are re-read fresh every time the dialog opens (hash or button).
  useEffect(() => {
    if (!emergencyOpen) return;
    const timer = window.setTimeout(() => setSos(readPothEmergency(account)), 0);
    return () => window.clearTimeout(timer);
  }, [emergencyOpen, account]);

  // Flush a pending debounced save when leaving, so the last typing is not lost.
  useEffect(() => () => {
    if (saveTimer.current !== null) {
      window.clearTimeout(saveTimer.current);
      if (account) {
        void fetch("/api/module-drafts", { method: "PUT", credentials: "same-origin", keepalive: true,
          headers: { "Content-Type": "application/json", "X-Prohor-Account": account },
          body: JSON.stringify({ module: "poth", payload: planRef.current }) }).catch(() => {});
      }
    }
  }, [account]);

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

  type SaveOptions = { success?: Status; quiet?: boolean };
  /**
   * Every plan change goes through here. Account mode PUTs to the account
   * (queued in order, last revision wins the status); public mode writes
   * localStorage. "Saved" is only claimed after the write is confirmed.
   */
  function save(next: PothPlanData, options: SaveOptions = {}) {
    if (saveTimer.current !== null) { window.clearTimeout(saveTimer.current); saveTimer.current = null; }
    planRef.current = next;
    setPlan(next);
    if (account) {
      const revision = ++saveRevision.current;
      setSaved(false);
      setSaving(true);
      if (!options.quiet) setStatus({ en: "Saving your preparation…", bn: "আপনার প্রস্তুতি সংরক্ষণ হচ্ছে…", kind: "info" });
      pendingSave.current = pendingSave.current.then(async () => {
        try {
          const response = await fetch("/api/module-drafts", { method: "PUT", credentials: "same-origin", keepalive: true,
            headers: { "Content-Type": "application/json", "X-Prohor-Account": account },
            body: JSON.stringify({ module: "poth", payload: next }) });
          if (!response.ok) throw new Error("Save not confirmed");
          if (revision !== saveRevision.current) return;
          failedSave.current = false;
          setSaving(false);
          setSaved(true);
          if (!options.quiet) setStatus(options.success ?? { en: "Preparation saved to your account.", bn: "প্রস্তুতি আপনার অ্যাকাউন্টে সংরক্ষিত হয়েছে।", kind: "ok" });
        } catch {
          if (revision !== saveRevision.current) return;
          failedSave.current = true;
          setSaving(false);
          setSaved(false);
          setStatus({ en: "Save could not be confirmed. Keep this draft open and try saving again.", bn: "সংরক্ষণ নিশ্চিত হয়নি। খসড়া খোলা রেখে আবার সংরক্ষণ করুন।", kind: "error" });
        }
      });
      return;
    }
    try {
      localStorage.setItem(planKey, JSON.stringify(next));
      failedSave.current = false;
      setSaved(true);
      if (!options.quiet) setStatus(options.success ?? { en: "Saved on this device. Nothing was sent.", bn: "এই ডিভাইসে রাখা হয়েছে। কিছুই পাঠানো হয়নি।", kind: "ok" });
    } catch {
      failedSave.current = true;
      setSaved(false);
      setStatus({ en: "Could not save on this device. Your draft is still open.", bn: "এই ডিভাইসে রাখা যায়নি। খসড়া এখনো খোলা আছে।", kind: "error" });
    }
  }

  /** Typing-frequency changes: coalesce into one save of the final state. */
  function scheduleSave(next: PothPlanData) {
    planRef.current = next;
    setPlan(next);
    setSaved(false);
    setStatus({ en: "Unsaved changes — saving automatically…", bn: "অসংরক্ষিত বদল — নিজে থেকে সংরক্ষিত হচ্ছে…", kind: "info" });
    if (saveTimer.current !== null) window.clearTimeout(saveTimer.current);
    saveTimer.current = window.setTimeout(() => { saveTimer.current = null; save(planRef.current); }, 800);
  }

  function changePlan(next: PothPlanData, options: { debounce?: boolean; success?: Status } = {}) {
    let success = options.success;
    if (next.roles.birth !== plan.roles.birth) {
      const watch = readWatch();
      const facility = next.places.find(item => item.id === next.roles.birth);
      const watchSaved = saveWatch({ ...watch, facilityName: facility ? displayName(facility) : undefined, facilityId: facility?.id });
      const idSaved = rememberBirthPlace(facility ? facility.id : null, account);
      if (!watchSaved || !idSaved) {
        success = { en: "Your plan was saved, but the linked Shonket plan could not be updated on this device.", bn: "পরিকল্পনা সংরক্ষিত হয়েছে, কিন্তু শঙ্কেতের পরিকল্পনা এই ডিভাইসে হালনাগাদ করা যায়নি।", kind: "error" };
      }
    }
    if (options.debounce && account) scheduleSave(next);
    else save(next, { success });
  }

  function flushSave() {
    if (saveTimer.current !== null || !saving) save(planRef.current);
  }
  function showLimit() {
    setStatus({ en: `You can save up to ${maxSavedPlaces} places. Remove a place to make room.`, bn: "সর্বোচ্চ ছয়টি জায়গা রাখতে পারবেন। আরেকটি রাখতে একটি সরান।", kind: "error" });
  }
  function savePlace(item: ResultPlace) {
    if (plan.places.some(place => place.id === item.id)) {
      changePlan(removePlanPlace(plan, item.id), { success: { en: "Place removed from your preparation.", bn: "জায়গাটি প্রস্তুতি থেকে সরানো হয়েছে।", kind: "ok" } });
      setChoice(previous => previous.filter(id => id !== item.id));
    } else if (plan.places.length < maxSavedPlaces) save({ ...plan, places: [...plan.places, item] });
    else showLimit();
  }
  function chooseRole(role: PlanRole, item: ResultPlace | null) {
    const next = setPlanRole(plan, role, item);
    if (!next) { showLimit(); return; }
    const label = roleNames[role][language === "en" ? 0 : 1];
    changePlan(next, { success: item
      ? { en: `${displayName(item)} is now your ${label.toLowerCase()}. Saved — you can keep browsing or open Prepare.`, bn: `${displayName(item)} এখন আপনার ${label}। সংরক্ষিত হয়েছে — খোঁজা চালিয়ে যেতে বা প্রস্তুতি খুলতে পারেন।`, kind: "ok" }
      : { en: `${label} cleared. Saved.`, bn: `${label} সরানো হয়েছে। সংরক্ষিত হয়েছে।`, kind: "ok" } });
  }
  function addQuestion(input: string) {
    const text = input.trim();
    if (!text) return false;
    if (text.length > 1500) {
      setStatus({ en: "That question is longer than 1500 characters, so it was not added. Shorten it and try again.", bn: "প্রশ্নটি ১৫০০ অক্ষরের বেশি, তাই যোগ হয়নি। ছোট করে আবার চেষ্টা করুন।", kind: "error" });
      return false;
    }
    if (plan.questions.includes(text)) {
      setStatus({ en: "That question is already in your plan, so it was not added again.", bn: "এই প্রশ্নটি ইতিমধ্যে পরিকল্পনায় আছে, তাই আবার যোগ হয়নি।", kind: "info" });
      return true;
    }
    if (plan.questions.length >= 20) {
      setStatus({ en: "Your question list is full. Remove a question before adding more.", bn: "প্রশ্নের তালিকা ভরে গেছে। আরও যোগ করতে একটি প্রশ্ন সরান।", kind: "error" });
      return false;
    }
    save({ ...plan, questions: [...plan.questions, text] });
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
    setSos(readPothEmergency(account));
    setSosStatus("");
    setOverlay("emergency");
  }, [account]);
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
  const dockRole = (["birth", "visit", "backup"] as PlanRole[]).find(role => plan.places.some(item => item.id === plan.roles[role]));
  const dockPlace = dockRole ? plan.places.find(item => item.id === plan.roles[dockRole]) : undefined;
  const dockText = dockPlace && dockRole
    ? `${roleNames[dockRole][language === "en" ? 0 : 1]} · ${displayName(dockPlace)}`
    : plan.places.length
      ? t(`${plan.places.length} place(s) saved · no role chosen yet`, `${plan.places.length.toLocaleString("bn-BD")}টি জায়গা রাখা · এখনো ভূমিকা বাছা হয়নি`)
      : t("No place chosen yet", "কোনো জায়গা বাছা হয়নি");
  const planDock = <div className={styles.planDockInner} role="region" aria-label={t("Your visit preparation", "আপনার সাক্ষাতের প্রস্তুতি")}>
    <span className={styles.planDockDot} aria-hidden="true" />
    <p className={styles.planDockText}>
      <strong>{t("My preparation", "আমার প্রস্তুতি")}</strong>
      <span>{dockText} · {Math.min(count, 8).toLocaleString(language)}/{(8).toLocaleString(language)}</span>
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
      {!online && <p role="status" className={styles.notice}>{account
        ? t("Offline. Your account plan shown here may be out of date; changes save when the connection returns.", "অফলাইন। এখানে দেখানো অ্যাকাউন্টের পরিকল্পনা পুরনো হতে পারে; সংযোগ ফিরলে বদল সংরক্ষিত হবে।")
        : t("Offline. Saved places and your plan are available on this device.", "অফলাইন। রাখা জায়গা ও পরিকল্পনা এই ডিভাইসে দেখা যাবে।")}</p>}
      <p className={status ? styles.statusNote : styles.srStatus} role="status">{status && <>{status.kind === "error"
        ? <AlertTriangle size={15} aria-hidden="true" />
        : status.kind === "info" ? <Info size={15} aria-hidden="true" /> : <Check size={15} aria-hidden="true" />}{t(status.en, status.bn)}</>}</p>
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
              {t("Include in comparison", "তুলনায় রাখুন")}<span className="sr-only"> {placeName(item, language)}</span>{choice.length >= 3 && !choice.includes(item.id) && <span> · {t("up to three places", "সর্বোচ্চ তিনটি জায়গা")}</span>}
            </label>
          </li>)}
        </ul>
        {!!plan.places.length && <div className={styles.actions}>
          <button type="button" className={styles.button} disabled={chosen.length < 2} aria-expanded={compare && chosen.length >= 2} onClick={() => setCompare(!compare)}>{compare && chosen.length >= 2 ? t("Hide comparison", "তুলনা লুকান") : t("Compare selected places", "বাছা জায়গা তুলনা করুন")}</button>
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
        account={account} saving={saving}
        onChange={changePlan} onSave={flushSave} onRole={chooseRole} onQuestion={addQuestion} chooseHref={tabHref("choose")} />

      {tab !== "plan" && <div className={styles.planDock}>{planDock}</div>}

      <AppDialog open={detailOpen} onClose={() => update({ place: "" }, true)} labelledBy="poth-place-title" className={styles.sheet} returnFocusTo={opener} bare>
        <button type="button" className={`${styles.button} ${styles.sheetClose}`} onClick={() => update({ place: "" }, true)}>{t("Close details", "বিবরণ বন্ধ করুন")}</button>
        {detailOpen && (place ? <PlaceDetail key={place.id} place={place} t={t} language={language} needs={currentNeeds} evidence={evidence[place.id]} plan={plan}
          onSetRole={role => chooseRole(role, plan.roles[role] === place.id ? null : place)} onSave={() => savePlace(place)} onQuestion={addQuestion} /> : <>
          <h2 id="poth-place-title" tabIndex={-1}>{t("Place details", "জায়গার বিবরণ")}</h2>
          {request.id === currentId && request.state === "error" ? <>
            <p role="status">{t("This place could not be loaded — the connection or server failed. It may still exist.", "এই জায়গার তথ্য আনা যায়নি — সংযোগ বা সার্ভারে সমস্যা। জায়গাটি থাকতে পারে।")}</p>
            <button type="button" className={styles.button} onClick={() => setDetailRetry(value => value + 1)}>{t("Try again", "আবার চেষ্টা করুন")}</button>
          </> : <p role="status">{request.id === currentId && request.state === "not-found"
            ? t("This place is not in the directory. Search again to find current map records.", "এই জায়গাটি তালিকায় নেই। বর্তমান মানচিত্রের তথ্যের জন্য আবার খুঁজুন।")
            : t("Loading place…", "জায়গার তথ্য আনা হচ্ছে…")}</p>}</>)}
        {reviewer && place && <Link className={styles.textButton} href={"/app/poth/review?" + new URLSearchParams({ place: place.id })}>{t("Review access evidence", "প্রবেশের প্রমাণ পর্যালোচনা করুন")}</Link>}
        {detailOpen && status && <p role="status">{t(status.en, status.bn)}</p>}
      </AppDialog>

      <AppDialog open={emergencyOpen} onClose={closeEmergency} labelledBy="poth-emergency-title" className={styles.sheet} returnFocusTo={emergencyOpener} bare>
        <h2 id="poth-emergency-title">{t("Emergency help", "জরুরি সহায়তা")}</h2>
        <a ref={firstCall} href="tel:999" className={styles.dangerButton}><Phone size={21} aria-hidden="true" />{t("Call 999", "৯৯৯-এ কল করুন")}</a>
        {personalPhone && <a href={personalPhone} className={styles.button}>{t("Call trusted contact", "বিশ্বস্ত মানুষকে কল করুন")}{sos?.contact.name && ` · ${sos.contact.name}`}</a>}
        {birthPhone && birth && <a href={birthPhone} className={styles.button}>{t("Call birth place", "প্রসবের স্থানে কল করুন")} · {displayName(birth)}</a>}
        {sos?.address && <p>{t("My address", "আমার ঠিকানা")} · {sos.address}</p>}
        {sos?.contact.address && <p>{t("Contact address", "যোগাযোগের ঠিকানা")} · {sos.contact.address}</p>}
        <button type="button" className={styles.button} onClick={async () => {
          const data = readPothEmergency(account);
          setSos(data);
          if (!data.address.trim() && !data.contact.name.trim() && !data.contact.phone.trim() && !data.contact.address.trim()) {
            setSosStatus(t("Nothing saved to copy yet. You can still call 999 above.", "কপি করার মতো এখনো কিছু রাখা হয়নি। ওপরে ৯৯৯-এ কল করতে পারবেন।"));
            return;
          }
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
