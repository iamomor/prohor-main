"use client";

import { Suspense, useCallback, useEffect, useRef, useState, useSyncExternalStore, type MouseEvent } from "react";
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
import { PersonalOrganizer } from "./PersonalOrganizer";
import { visitSteps } from "./PothVisitPreparation";
import { rememberBirthPlace } from "./PothBirthReady";
import { pothEmergencyText, readPothEmergency } from "./PothEmergencySOS";
import { adoptLegacyPothDeviceData } from "./poth-device-storage";
import { clearRemovedVisitQuestion, readRemovedVisitQuestions, readVisitQuestions } from "@/features/shared/visit-questions";
import { emptyPlan, maxPlanQuestionLength, maxPlanQuestions, maxSavedPlaces, mergePlaces, mergePlans, parsePlan, parsePlanWithReport, parseRecentPlace, planIsEmpty, planKey, recentPlaceKey, removePlanPlace, roleNames, sanitizePlan, sanitizePlanWithReport, setPlanRole, isSeededDemoQuestion, type PlanRole, type PothPlanData, type ResultPlace } from "./poth-plan";
import type { PothNeed } from "./poth-intent";
import { useMotherhoodStage } from "@/features/jibonrekha/use-motherhood-stage";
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

/** Who is looking at Poth. Mother first: her flow is unchanged; other roles
 * see clearly whose preparation this is and where their own work lives. */
export type PothViewerRole = "mother" | "supporter" | "provider" | "chw" | "member" | "public";

export function PothDirectoryMvp({ embedded = false, mapKey = "", previousVisit = null, account, initialPlan = null, viewerRole = "public" }: {
  embedded?: boolean; mapKey?: string; previousVisit?: PothPreviousVisit | null; account?: string; initialPlan?: PothPlanData | null;
  viewerRole?: PothViewerRole;
}) {
  return <Suspense fallback={<p role="status">পথ লোড হচ্ছে… · Loading Poth…</p>}><PothModule key={account ?? "public"} embedded={embedded} mapKey={mapKey} previousVisit={previousVisit} account={account} initialPlan={initialPlan} viewerRole={viewerRole} /></Suspense>;
}

function PothModule({ embedded, mapKey, previousVisit, account, initialPlan, viewerRole }: {
  embedded: boolean; mapKey: string; previousVisit: PothPreviousVisit | null; account?: string; initialPlan: PothPlanData | null;
  viewerRole: PothViewerRole;
}) {
  const path = usePathname();
  // Record-derived stage for the signed-in mother only (other roles and
  // public Poth never fetch her records): after birth, the birth-place
  // role reads in the past tense and Find starts on "After birth & baby".
  const motherhood = useMotherhoodStage(viewerRole === "mother");
  const afterBirth = motherhood?.stage === "postpartum_recovery" || motherhood?.stage === "early_motherhood";
  const params = useSearchParams();
  const { language, setLanguage } = useLanguage();
  const t = (en: string, bn: string) => language === "bn" ? bn : en;
  const [hash, setHash] = useState("");
  // The server snapshot is always Bangla with an empty checklist; rendering it
  // would flash the wrong language and a wrong 0/8 count before hydration.
  // Show an honest bilingual loading line until the client has mounted, then
  // the first real render already has the right language and count.
  const mounted = useSyncExternalStore(useCallback(() => () => {}, []), () => true, () => false);
  const [initialRecovery] = useState(() => initialPlan ? sanitizePlanWithReport(initialPlan) : { plan: emptyPlan, notices: [] as string[] });
  const [plan, setPlan] = useState<PothPlanData>(initialRecovery.plan);
  const [saved, setSaved] = useState(Boolean(initialPlan));
  const [saving, setSaving] = useState(false);
  const saveRevision = useRef(0);
  const planRef = useRef(plan);
  const saveTimer = useRef<number | null>(null);
  const failedSave = useRef(false);
  const dirtySave = useRef(false);
  const saveInFlight = useRef(false);
  const queuedSave = useRef<{ plan: PothPlanData; options: SaveOptions; revision: number; retried?: boolean } | null>(null);
  const baseUpdatedAt = useRef<string | null>(null);
  const conflictSave = useRef(false);
  const editedPlan = useRef(false);
  const pendingBirthSync = useRef<{ birthId: string; facilityName?: string } | null>(null);
  const refreshFailed = useRef(false);
  const refreshedPlaces = useRef(new Set<string>());
  const tabSenderId = useRef(Math.random().toString(36).slice(2));
  type Status = { en: string; bn: string; kind?: "ok" | "error" | "info" };
  const [status, setStatus] = useState<Status | null>(null);
  // Checklist count comes straight from the plan, so the first render is
  // already correct instead of flashing 0/8 until a child effect reports.
  // Count matches the ticks actually shown, everywhere (tab, dock, Prepare).
  const count = plan.checklist.filter(Boolean).length;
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
    const flushOnLeave = () => {
      if (saveTimer.current !== null) { window.clearTimeout(saveTimer.current); saveTimer.current = null; save(planRef.current, { quiet: true }); }
      else if (dirtySave.current && !saveInFlight.current) save(planRef.current, { quiet: true });
    };
    const onVisibility = () => { if (document.visibilityState === "hidden") flushOnLeave(); };
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      // Only interrupt leaving when the last change truly cannot be flushed
      // (a failed save, or a plan too large for a keepalive request). The
      // on-device backup still restores it on the next visit either way.
      const bodyBytes = new Blob([JSON.stringify(planRef.current)]).size;
      if (account && dirtySave.current && (failedSave.current || conflictSave.current || bodyBytes > 60000)) {
        event.preventDefault();
      }
    };
    const timer = window.setTimeout(() => {
      syncHash(); syncOnline();
      try {
        if (account) {
          // One-time adoption of guest/legacy device data into this account:
          // emergency details, call notes, birth place, checklist, questions.
          const adopted = adoptLegacyPothDeviceData(account);
          let current = planRef.current;
          let mustSave = false;
          let restoredUnsaved = false;
          // A backup exists only when a change never reached the server
          // (reload, crash, offline): restore it and save it now, so the
          // last action — even a double-tap or a role picked a second ago —
          // is the one that survives.
          const backupRaw = localStorage.getItem(`${planKey}:${account}`);
          if (backupRaw) {
            const backup = parsePlan(backupRaw);
            if (JSON.stringify(backup) !== JSON.stringify(current)) {
              current = backup; mustSave = true; restoredUnsaved = true;
            }
          }
          // Guest plan from before sign-in merges in; account values win.
          const legacyRaw = localStorage.getItem(planKey);
          if (legacyRaw) {
            const legacy = parsePlan(legacyRaw);
            if (!planIsEmpty(legacy)) {
              const merged = mergePlans(current, legacy);
              if (JSON.stringify(merged) !== JSON.stringify(current)) { current = merged; mustSave = true; }
              adopted.push("plan");
            }
            localStorage.removeItem(planKey);
          }
          // Questions kept from Barta/Bujhi become part of the account plan,
          // so "saved under your account" is literally true and they survive
          // the tab closing. Overflow stays in the tab list, with a notice.
          const freshQuestions = readVisitQuestions(account).filter(q => !current.questions.includes(q) && !readRemovedVisitQuestions(account).includes(q));
          let questionsOverflow = 0;
          if (freshQuestions.length) {
            const room = Math.max(0, maxPlanQuestions - current.questions.length);
            if (room > 0) {
              current = { ...current, questions: [...current.questions, ...freshQuestions.slice(0, room)] };
              mustSave = true;
            }
            questionsOverflow = freshQuestions.length - Math.min(room, freshQuestions.length);
          }
          planRef.current = current;
          setPlan(current);
          const adoptedStatus: Status | undefined = adopted.length || restoredUnsaved
            ? { en: restoredUnsaved
                ? "Your last unsaved change was restored on this device and is being saved to your account."
                : "Information saved on this device earlier was brought into your account.",
              bn: restoredUnsaved
                ? "শেষ অসংরক্ষিত বদল এই ডিভাইস থেকে ফিরিয়ে আনা হয়েছে, অ্যাকাউন্টে সংরক্ষণ হচ্ছে।"
                : "এই ডিভাইসে আগে রাখা তথ্য আপনার অ্যাকাউন্টে আনা হয়েছে।", kind: "ok" }
            : undefined;
          if (initialRecovery.notices.length) setStatus(recoveryStatus(initialRecovery.notices));
          else if (questionsOverflow > 0) setStatus({ en: "Some saved questions could not fit in your plan list yet — they are still shown below. Remove a question to make room.", bn: "কিছু রাখা প্রশ্ন এখনো পরিকল্পনার তালিকায় জায়গা পায়নি — নিচে দেখানো হচ্ছে। জায়গা করতে একটি প্রশ্ন সরান।", kind: "info" });
          else if (adoptedStatus && !mustSave) setStatus(adoptedStatus);
          if (mustSave) save(current, initialRecovery.notices.length ? { quiet: true } : { success: adoptedStatus });
          // Learn the server's version stamp for conflict detection, and pick
          // up a newer plan saved from another tab since this page loaded.
          void fetch("/api/module-drafts", { credentials: "same-origin" }).then(async response => {
            if (!response.ok) return;
            const data = await response.json() as { drafts?: { module: string; payload: unknown; updated_at?: string }[] };
            const draft = data.drafts?.find(item => item.module === "poth");
            if (!draft) return;
            if (!dirtySave.current && !editedPlan.current) {
              const serverPlan = sanitizePlan(draft.payload);
              if (JSON.stringify(serverPlan) !== JSON.stringify(planRef.current)) {
                planRef.current = serverPlan;
                setPlan(serverPlan);
                setSaved(true);
                setStatus({ en: "Your plan was updated in another tab or device, so the newest version is shown here.", bn: "অন্য ট্যাব বা ডিভাইসে পরিকল্পনা বদলেছে, তাই সবচেয়ে নতুন সংস্করণ এখানে দেখানো হচ্ছে।", kind: "info" });
              }
            }
            if (draft.updated_at && !dirtySave.current) baseUpdatedAt.current = draft.updated_at;
          }).catch(() => {});
        } else {
          const raw = localStorage.getItem(planKey);
          const recovered = parsePlanWithReport(raw);
          planRef.current = recovered.plan;
          setPlan(recovered.plan);
          setSaved(Boolean(raw && !planIsEmpty(recovered.plan)));
          if (recovered.notices.length) setStatus(recoveryStatus(recovered.notices));
          // A signed-in mother following a "see my questions" link to the
          // public page would see the empty guest list; send her to her
          // account Poth instead (non-mother roles are redirected onward).
          if (window.location.hash.startsWith("#poth-visit-") || window.location.hash.startsWith("#poth-plan-")) {
            void fetch("/api/module-drafts", { credentials: "same-origin" }).then(async response => {
              if (!response.ok) return;
              const data = await response.json() as { userId?: unknown };
              if (typeof data.userId === "string" && data.userId) {
                window.location.replace("/app/poth" + window.location.search + window.location.hash);
              }
            }).catch(() => {});
          }
        }
        if (window.location.hash === "#poth-sos" || window.location.hash === "#emergency") setSos(readPothEmergency(account));
      } catch { /* Device storage is optional. */ }
    }, 0);
    window.addEventListener("hashchange", syncHash);
    window.addEventListener("popstate", syncHash);
    window.addEventListener("online", syncOnline);
    window.addEventListener("offline", syncOnline);
    window.addEventListener("storage", syncPlan);
    window.addEventListener("pagehide", flushOnLeave);
    window.addEventListener("beforeunload", onBeforeUnload);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("hashchange", syncHash);
      window.removeEventListener("popstate", syncHash);
      window.removeEventListener("online", syncOnline);
      window.removeEventListener("offline", syncOnline);
      window.removeEventListener("storage", syncPlan);
      window.removeEventListener("pagehide", flushOnLeave);
      window.removeEventListener("beforeunload", onBeforeUnload);
      document.removeEventListener("visibilitychange", onVisibility);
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
          const recent = parseRecentPlace(sessionStorage.getItem(account ? `${recentPlaceKey}:${account}` : recentPlaceKey), currentId);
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

  // Opening Choose or Prepare refreshes saved snapshots; a failed refresh
  // keeps the old data, says so once, and is retried on the next visit to
  // either tab instead of being marked done for the whole session.
  useEffect(() => {
    if (tab !== "choose" && tab !== "plan") return;
    const stale = planRef.current.places.filter(item => !refreshedPlaces.current.has(item.id) && /^(?:dghs|node|way|relation)\/[0-9]+$/.test(item.id));
    if (!stale.length) return;
    const controller = new AbortController();
    void Promise.all(stale.map(async item => {
      try {
        const response = await fetch("/api/poth/facilities?" + new URLSearchParams({ view: "discovery", id: item.id }), { signal: controller.signal });
        if (!response.ok) return null;
        const parsed = directoryPlaceSchema.parse((await response.json()).place);
        refreshedPlaces.current.add(item.id);
        return { ...mergePlaces([parsed], [], null)[0], distanceKm: item.distanceKm };
      } catch { return null; }
    })).then(records => {
      if (controller.signal.aborted) return;
      const fresh = records.filter((record): record is ResultPlace => Boolean(record));
      if (fresh.length < stale.length && !refreshFailed.current) {
        refreshFailed.current = true;
        setStatus({ en: "Saved place details could not be refreshed, so the earlier information is shown. It will be tried again.", bn: "রাখা জায়গার তথ্য হালনাগাদ করা যায়নি, তাই আগের তথ্যই দেখানো হচ্ছে। আবার চেষ্টা করা হবে।", kind: "info" });
      }
      if (!fresh.length) return;
      const current = planRef.current;
      const nextPlaces = current.places.map(item => fresh.find(record => record.id === item.id) ?? item);
      if (JSON.stringify(nextPlaces) !== JSON.stringify(current.places)) save({ ...current, places: nextPlaces }, { quiet: true });
    });
    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab]);

  // Another tab of the same account saving its plan: follow it when this tab
  // has no unsaved edits; warn instead of silently overwriting when it does.
  useEffect(() => {
    if (!account || typeof BroadcastChannel === "undefined") return;
    const channel = new BroadcastChannel("prohor-poth-plan");
    channel.onmessage = (event: MessageEvent) => {
      const data = event.data as { account?: string; sender?: string; updatedAt?: string; plan?: PothPlanData } | null;
      if (!data || data.account !== account || !data.plan || data.sender === tabSenderId.current) return;
      if (JSON.stringify(data.plan) === JSON.stringify(planRef.current)) {
        if (data.updatedAt) baseUpdatedAt.current = data.updatedAt;
        return;
      }
      if (dirtySave.current || editedPlan.current) {
        setStatus({ en: "Your plan was changed in another tab. This tab still has unsaved changes — saving here will replace the other tab's version.", bn: "অন্য ট্যাবে আপনার পরিকল্পনা বদলেছে। এই ট্যাবে অসংরক্ষিত বদল আছে — এখানে সংরক্ষণ করলে অন্য ট্যাবের সংস্করণ বদলে যাবে।", kind: "error" });
        return;
      }
      const next = sanitizePlan(data.plan);
      planRef.current = next;
      setPlan(next);
      setSaved(true);
      if (data.updatedAt) baseUpdatedAt.current = data.updatedAt;
      setStatus({ en: "Your plan was updated in another tab, so the newest version is shown here.", bn: "অন্য ট্যাবে পরিকল্পনা বদলেছে, তাই সবচেয়ে নতুন সংস্করণ এখানে দেখানো হচ্ছে।", kind: "info" });
    };
    return () => channel.close();
  }, [account]);

  // Emergency details are re-read fresh every time the dialog opens (hash or button).
  useEffect(() => {
    if (!emergencyOpen) return;
    const timer = window.setTimeout(() => setSos(readPothEmergency(account)), 0);
    return () => window.clearTimeout(timer);
  }, [emergencyOpen, account]);

  // Flush a pending save when leaving, so the last typing is not lost. A
  // keepalive request is capped near 64KB by browsers, so it is only used
  // when the plan fits; larger plans rely on the on-device backup, which is
  // restored and saved on the next visit.
  useEffect(() => () => {
    if (saveTimer.current !== null) window.clearTimeout(saveTimer.current);
    if (account && (saveTimer.current !== null || dirtySave.current)) {
      const body = JSON.stringify({ module: "poth", payload: planRef.current });
      if (new Blob([body]).size <= 60000) {
        void fetch("/api/module-drafts", { method: "PUT", credentials: "same-origin", keepalive: true,
          headers: { "Content-Type": "application/json", "X-Prohor-Account": account,
            ...(baseUpdatedAt.current ? { "X-Prohor-Base-Updated-At": baseUpdatedAt.current } : {}) },
          body }).catch(() => {});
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

  function recoveryStatus(notices: string[]): Status {
    const what = notices.includes("unreadable")
      ? { en: "Your earlier plan could not be read, so a fresh plan is shown. Nothing has been overwritten yet.", bn: "আগের পরিকল্পনা পড়া যায়নি, তাই নতুন পরিকল্পনা দেখানো হচ্ছে। এখনো কিছু বদলে লেখা হয়নি।" }
      : { en: "Part of your earlier plan could not be kept as it was (a place, question or note was too long or no longer valid), so the rest was restored. Check your plan — saving will keep this restored version.", bn: "আগের পরিকল্পনার কিছু অংশ আগের মতো রাখা যায়নি (কোনো জায়গা, প্রশ্ন বা নোট বেশি লম্বা বা আর বৈধ নয়), বাকিটা ফিরিয়ে আনা হয়েছে। পরিকল্পনা দেখে নিন — সংরক্ষণ করলে এই ফিরিয়ে আনা সংস্করণই থাকবে।" };
    return { ...what, kind: "error" };
  }

  function writeBackup(next: PothPlanData) {
    if (!account) return;
    try { localStorage.setItem(`${planKey}:${account}`, JSON.stringify(next)); } catch { /* backup is best-effort */ }
  }
  function clearBackup(savedPlan: PothPlanData) {
    if (!account) return;
    try {
      const raw = localStorage.getItem(`${planKey}:${account}`);
      if (raw && JSON.stringify(parsePlan(raw)) === JSON.stringify(savedPlan)) localStorage.removeItem(`${planKey}:${account}`);
    } catch { /* ignore */ }
  }

  /** Shonket watch + remembered birth place follow only a confirmed save. */
  function syncBirthSideEffects() {
    const pending = pendingBirthSync.current;
    if (!pending || planRef.current.roles.birth !== pending.birthId) return true;
    const watch = readWatch();
    const watchSaved = saveWatch({ ...watch, facilityName: pending.facilityName, facilityId: pending.birthId || undefined });
    const idSaved = rememberBirthPlace(pending.birthId || null, account);
    if (watchSaved && idSaved) pendingBirthSync.current = null;
    return watchSaved && idSaved;
  }

  /**
   * Account save pump: at most one PUT in flight, and a newer change replaces
   * the queued one instead of lining up behind it — the last action is the
   * one that reaches the server. Every change is also backed up on this
   * device (account-namespaced) until the server confirms, so a reload a
   * second after tapping save/unsave/role restores the final state.
   */
  function pumpSave() {
    if (!account || saveInFlight.current) return;
    const job = queuedSave.current;
    if (!job) return;
    queuedSave.current = null;
    saveInFlight.current = true;
    const body = JSON.stringify({ module: "poth", payload: job.plan });
    void (async () => {
      try {
        // A hung request must never leave "Saving…" forever: time out
        // and fall into the honest unconfirmed-save path below.
        const response = await fetch("/api/module-drafts", { method: "PUT", credentials: "same-origin",
          signal: AbortSignal.timeout(15000),
          // keepalive bodies are capped near 64KB by browsers; larger plans
          // use a normal request so they are not silently dropped.
          keepalive: new Blob([body]).size <= 60000,
          headers: { "Content-Type": "application/json", "X-Prohor-Account": account,
            ...(baseUpdatedAt.current ? { "X-Prohor-Base-Updated-At": baseUpdatedAt.current } : {}) },
          body });
        const data = await response.json().catch(() => null) as { code?: string; updatedAt?: string } | null;
        if (!response.ok) {
          const error = new Error(data?.code ?? "save-unconfirmed") as Error & { code?: string };
          error.code = data?.code;
          throw error;
        }
        if (data?.updatedAt) baseUpdatedAt.current = data.updatedAt;
        clearBackup(job.plan);
        try {
          if (typeof BroadcastChannel !== "undefined") {
            const channel = new BroadcastChannel("prohor-poth-plan");
            channel.postMessage({ account, sender: tabSenderId.current, updatedAt: data?.updatedAt, plan: job.plan });
            channel.close();
          }
        } catch { /* other tabs still get the conflict check on save */ }
        if (job.revision === saveRevision.current && !queuedSave.current) {
          failedSave.current = false;
          conflictSave.current = false;
          dirtySave.current = false;
          editedPlan.current = false;
          setSaving(false);
          setSaved(true);
          const sideEffectsOk = syncBirthSideEffects();
          if (!sideEffectsOk) {
            setStatus({ en: "Your plan was saved to your account, but the linked Shonket plan could not be updated on this device.", bn: "পরিকল্পনা অ্যাকাউন্টে সংরক্ষিত হয়েছে, কিন্তু শঙ্কেতের পরিকল্পনা এই ডিভাইসে হালনাগাদ করা যায়নি।", kind: "error" });
          } else if (!job.options.quiet) {
            setStatus(job.options.success ?? { en: "Preparation saved to your account.", bn: "প্রস্তুতি আপনার অ্যাকাউন্টে সংরক্ষিত হয়েছে।", kind: "ok" });
          }
        }
      } catch (error) {
        if (job.revision === saveRevision.current && !queuedSave.current) {
          failedSave.current = true;
          setSaving(false);
          setSaved(false);
          const code = (error as { code?: string }).code;
          if (code === "plan-changed-elsewhere" && !job.retried) {
            // Our own earlier save (rapid reload / double-tap) can move the
            // server stamp first. Refresh the base and retry once silently
            // instead of frightening her with a conflict banner.
            try {
              const latest = await fetch("/api/module-drafts", { credentials: "same-origin" });
              const latestData = latest.ok ? await latest.json() as { drafts?: { module: string; updated_at?: string }[] } : null;
              const stamp = latestData?.drafts?.find(item => item.module === "poth")?.updated_at;
              if (stamp) baseUpdatedAt.current = stamp;
            } catch { /* retry below still runs */ }
            failedSave.current = false;
            setSaving(true);
            queuedSave.current = { ...job, retried: true };
            return;
          } else if (code === "plan-changed-elsewhere") {
            conflictSave.current = true;
            setStatus({ en: "Your plan was changed in another tab or device, so this version was not saved over it. Your changes are kept on this device — press Save to keep this version instead.", bn: "অন্য ট্যাব বা ডিভাইসে পরিকল্পনা বদলেছে, তাই এই সংস্করণ তার ওপর লেখা হয়নি। আপনার বদল এই ডিভাইসে রাখা আছে — এই সংস্করণই রাখতে সংরক্ষণ চাপুন।", kind: "error" });
          } else if (code === "payload-too-large") {
            setStatus({ en: "This plan is too large to save to your account. Shorten some questions or notes, then save again. Your draft is kept on this device.", bn: "এই পরিকল্পনা অ্যাকাউন্টে রাখার জন্য বেশি বড়। কিছু প্রশ্ন বা নোট ছোট করে আবার সংরক্ষণ করুন। খসড়া এই ডিভাইসে রাখা আছে।", kind: "error" });
          } else {
            setStatus({ en: "Save could not be confirmed. Your changes are kept on this device and will be restored here; try saving again.", bn: "সংরক্ষণ নিশ্চিত হয়নি। বদল এই ডিভাইসে রাখা আছে, এখানেই ফিরে আসবে; আবার সংরক্ষণ করুন।", kind: "error" });
          }
        }
      } finally {
        saveInFlight.current = false;
        if (queuedSave.current) pumpSave();
        else if (job.revision !== saveRevision.current) { /* a newer save already reported */ }
      }
    })();
  }

  /**
   * Every plan change goes through here. "Saved" is only claimed after the
   * write is confirmed; until then the status says saving/unsaved honestly.
   */
  function save(next: PothPlanData, options: SaveOptions = {}) {
    if (saveTimer.current !== null) { window.clearTimeout(saveTimer.current); saveTimer.current = null; }
    planRef.current = next;
    setPlan(next);
    if (account) {
      editedPlan.current = true;
      dirtySave.current = true;
      writeBackup(next);
      const revision = ++saveRevision.current;
      setSaved(false);
      setSaving(true);
      if (!options.quiet) setStatus({ en: "Saving your preparation…", bn: "আপনার প্রস্তুতি সংরক্ষণ হচ্ছে…", kind: "info" });
      queuedSave.current = { plan: next, options, revision };
      pumpSave();
      return;
    }
    try {
      localStorage.setItem(planKey, JSON.stringify(next));
      failedSave.current = false;
      dirtySave.current = false;
      editedPlan.current = false;
      setSaved(true);
      const sideEffectsOk = syncBirthSideEffects();
      if (!sideEffectsOk) {
        setStatus({ en: "Your plan was saved on this device, but the linked Shonket plan could not be updated.", bn: "পরিকল্পনা এই ডিভাইসে রাখা হয়েছে, কিন্তু শঙ্কেতের পরিকল্পনা হালনাগাদ করা যায়নি।", kind: "error" });
      } else if (!options.quiet) {
        setStatus(options.success ?? { en: "Saved on this device. Nothing was sent.", bn: "এই ডিভাইসে রাখা হয়েছে। কিছুই পাঠানো হয়নি।", kind: "ok" });
      }
    } catch {
      failedSave.current = true;
      dirtySave.current = true;
      setSaved(false);
      setStatus({ en: "Could not save on this device. Your draft is still open, and the linked Shonket plan was not changed.", bn: "এই ডিভাইসে রাখা যায়নি। খসড়া এখনো খোলা আছে, শঙ্কেতের পরিকল্পনাও বদলানো হয়নি।", kind: "error" });
    }
  }

  /** Typing-frequency changes: coalesce into one save of the final state. */
  function scheduleSave(next: PothPlanData) {
    planRef.current = next;
    setPlan(next);
    editedPlan.current = true;
    dirtySave.current = true;
    writeBackup(next);
    setSaved(false);
    setStatus({ en: "Unsaved changes — saving automatically…", bn: "অসংরক্ষিত বদল — নিজে থেকে সংরক্ষিত হচ্ছে…", kind: "info" });
    if (saveTimer.current !== null) window.clearTimeout(saveTimer.current);
    saveTimer.current = window.setTimeout(() => { saveTimer.current = null; save(planRef.current); }, 800);
  }

  function changePlan(next: PothPlanData, options: { debounce?: boolean; success?: Status } = {}) {
    // Birth-place side effects (Shonket watch, remembered place) wait for the
    // save to be confirmed; a failed save must not leave Shonket claiming a
    // birth place the account plan does not have.
    if (next.roles.birth !== planRef.current.roles.birth) {
      const facility = next.places.find(item => item.id === next.roles.birth);
      pendingBirthSync.current = { birthId: next.roles.birth, facilityName: facility ? displayName(facility) : undefined };
    }
    if (options.debounce && account) scheduleSave(next);
    else save(next, { success: options.success });
  }

  function flushSave() {
    // After a conflict, pressing Save is the mother's explicit choice to keep
    // this tab's version, so the version check is dropped for that save.
    if (conflictSave.current) { conflictSave.current = false; baseUpdatedAt.current = null; }
    save(planRef.current);
  }
  function showLimit() {
    setStatus({ en: `You can save up to ${maxSavedPlaces} places. Remove a place to make room.`, bn: "সর্বোচ্চ ছয়টি জায়গা রাখতে পারবেন। আরেকটি রাখতে একটি সরান।", kind: "error" });
  }
  function savePlace(item: ResultPlace) {
    const current = planRef.current;
    if (current.places.some(place => place.id === item.id)) {
      changePlan(removePlanPlace(current, item.id), { success: { en: "Place removed from your preparation.", bn: "জায়গাটি প্রস্তুতি থেকে সরানো হয়েছে।", kind: "ok" } });
      setChoice(previous => previous.filter(id => id !== item.id));
    } else if (current.places.length < maxSavedPlaces) save({ ...current, places: [...current.places, item] });
    else showLimit();
  }
  function chooseRole(role: PlanRole, item: ResultPlace | null) {
    const next = setPlanRole(planRef.current, role, item);
    if (!next) { showLimit(); return; }
    const label = roleNames[role][language === "en" ? 0 : 1];
    changePlan(next, { success: item
      ? { en: `${displayName(item)} is now your ${label.toLowerCase()}. Saved — you can keep browsing or open Prepare.`, bn: `${displayName(item)} এখন আপনার ${label}। সংরক্ষিত হয়েছে — খোঁজা চালিয়ে যেতে বা প্রস্তুতি খুলতে পারেন।`, kind: "ok" }
      : { en: `${label} cleared. Saved.`, bn: `${label} সরানো হয়েছে। সংরক্ষিত হয়েছে।`, kind: "ok" } });
  }
  function addQuestion(input: string) {
    const text = input.trim();
    if (!text) return false;
    if (text.length > maxPlanQuestionLength) {
      setStatus({ en: `That question is longer than ${maxPlanQuestionLength} characters, so it was not added. Shorten it and try again.`, bn: "প্রশ্নটি ১৫০০ অক্ষরের বেশি, তাই যোগ হয়নি। ছোট করে আবার চেষ্টা করুন।", kind: "error" });
      return false;
    }
    const current = planRef.current;
    if ((current.questions.includes(text) || readVisitQuestions(account).includes(text)) && !readRemovedVisitQuestions(account).includes(text)) {
      setStatus({ en: "That question is already in your plan, so it was not added again.", bn: "এই প্রশ্নটি ইতিমধ্যে পরিকল্পনায় আছে, তাই আবার যোগ হয়নি।", kind: "info" });
      return true;
    }
    if (current.questions.length >= maxPlanQuestions) {
      setStatus({ en: "Your question list is full. Remove a question before adding more.", bn: "প্রশ্নের তালিকা ভরে গেছে। আরও যোগ করতে একটি প্রশ্ন সরান।", kind: "error" });
      return false;
    }
    clearRemovedVisitQuestion(text, account);
    save({ ...current, questions: current.questions.includes(text) ? current.questions : [...current.questions, text] });
    return true;
  }
  function openPlace(item: ResultPlace, trigger: HTMLElement) {
    setOpener(trigger);
    setPlaceCache(item);
    try { sessionStorage.setItem(account ? `${recentPlaceKey}:${account}` : recentPlaceKey, JSON.stringify({ ...item, distanceKm: null })); } catch { /* Optional tab storage. */ }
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

  if (!mounted) return <p role="status">পথ লোড হচ্ছে… · Loading Poth…</p>;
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
      <PothFind params={params} update={update} t={t} language={language} afterBirth={afterBirth} visible={tab === "find"} saved={plan.places} onSave={savePlace} onOpen={openPlace} onVoiceNeeds={voice} mapKey={mapKey} />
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
            <RoleActions place={item} plan={plan} t={t} afterBirth={afterBirth} onSetRole={role => chooseRole(role, plan.roles[role] === item.id ? null : item)} />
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
          {combined && <CallScript places={chosen} t={t} language={language} evidence={evidence} needs={currentNeeds} account={account} existingQuestions={plan.questions} onQuestion={addQuestion} />}
        </div>}
      </div>

      <PothPlan visible={tab === "plan"} plan={plan} t={t} language={language} embedded={embedded} saved={saved} count={count} onProgress={() => {}} previousVisit={previousVisit} accountSaved={Boolean(account)}
        account={account} saving={saving} routeKind={embedded ? (path.startsWith("/account/") ? "account" : "mother") : "public"}
        onChange={changePlan} onSave={flushSave} onRole={chooseRole} onQuestion={addQuestion} chooseHref={tabHref("choose")} />

      {account && embedded && path === "/app/poth" && <div hidden={tab !== "plan"}>
        <div className="flex flex-wrap gap-2">
          <a className="pro-btn pro-btn-secondary" href="/app/bondhon#doctor-invitations">{t("Invite your doctor through Bondhon", "বন্ধনের মাধ্যমে আপনার চিকিৎসককে আমন্ত্রণ জানান")}</a>
          <a className="pro-btn pro-btn-secondary" href="/app/account#care-benefits">{t("Explore consultation savings", "পরামর্শের খরচে সম্ভাব্য সাশ্রয় দেখুন")}</a>
        </div>
        <PersonalOrganizer account={account}
          existingQuestions={plan.demoSampleConfirmed ? plan.questions : plan.questions.filter(text => !isSeededDemoQuestion(text))}
          checklistItems={visitSteps.filter((_, index) => plan.checklist[index]).map(step => step[language === "en" ? 0 : 1])} />
      </div>}
      {tab !== "plan" && <div className={styles.planDock}>{planDock}</div>}

      <AppDialog open={detailOpen} onClose={() => update({ place: "" }, true)} labelledBy="poth-place-title" className={styles.sheet} returnFocusTo={opener} bare>
        <button type="button" className={`${styles.button} ${styles.sheetClose}`} onClick={() => update({ place: "" }, true)}>{t("Close details", "বিবরণ বন্ধ করুন")}</button>
        {detailOpen && (place ? <PlaceDetail key={place.id} place={place} t={t} language={language} needs={currentNeeds} evidence={evidence[place.id]} plan={plan} account={account} afterBirth={afterBirth}
          onSetRole={role => chooseRole(role, plan.roles[role] === place.id ? null : place)} onSave={() => savePlace(place)} onQuestion={addQuestion} /> : <>
          <h2 id="poth-place-title" tabIndex={-1}>{t("Place details", "জায়গার বিবরণ")}</h2>
          {request.id === currentId && request.state === "error" ? <>
            <p role="status">{t("This place could not be loaded — the connection or server failed. It may still exist.", "এই জায়গার তথ্য আনা যায়নি — সংযোগ বা সার্ভারে সমস্যা। জায়গাটি থাকতে পারে।")}</p>
            <button type="button" className={styles.button} onClick={() => setDetailRetry(value => value + 1)}>{t("Try again", "আবার চেষ্টা করুন")}</button>
          </> : <p role="status">{request.id === currentId && request.state === "not-found"
            ? t("This place is not in the directory. Search again to find current map records.", "এই জায়গাটি তালিকায় নেই। বর্তমান মানচিত্রের তথ্যের জন্য আবার খুঁজুন।")
            : t("Loading place…", "জায়গার তথ্য আনা হচ্ছে…")}</p>}</>)}
        {reviewer && place && <Link className={styles.textButton} href={(path.startsWith("/account/") ? "/account/poth/review?" : "/app/poth/review?") + new URLSearchParams({ place: place.id })}>{t("Review access evidence", "প্রবেশের প্রমাণ পর্যালোচনা করুন")}</Link>}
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
