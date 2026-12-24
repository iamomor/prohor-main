"use client";

import { Baby, Car, Droplet, MapPin, Phone, Printer } from "lucide-react";
import Link from "next/link";
import { useEffect, useId, useState, useSyncExternalStore, type FormEvent } from "react";
import { AppCard } from "@/components/ui/AppCard";
import { ReadAloudButton } from "@/features/adapt";
import { useLanguage } from "@/i18n/use-language";
import { PENDING_SCOPE, bloodGroups, cleanPhone, EMPTY_WATCH, hasSavedPlan, parseWatchDraft, planPrintLines, readWatch, saveWatch, serializeWatchDraft, subscribeWatch, watchDraftKey, watchState, type Helper, type Watch } from "./first-24h";
import styles from "./shonket.module.css";
import { topicContent } from "./topic-content";
import { useLanguageSync } from "./care/CareFrame";
import { isOpen, loadMyRequests, type CareItem } from "./care/care-data";
import { useSafetyBase } from "./safety-base";

type Words = { en: string; bn: string };
const signs = topicContent.postpartum.groups[0];

function useNow() {
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => { const tick = () => setNow(new Date()); tick(); const id = window.setInterval(tick, 60_000); return () => window.clearInterval(id); }, []);
  return [now, setNow] as const;
}

/** Placeholder/QA contacts are not real people: a helper saved as
 * "TEST …", "QA …", "Demo …" (or with a placeholder number) must never
 * be presented as someone to call in an emergency. Her saved data is
 * untouched — it simply is not shown as an urgent call target. */
const placeholderHelper = (name: string, phone?: string) =>
  /^\s*(?:test|qa|demo|sample|synthetic|dummy|example|placeholder)\b/iu.test(name)
  || /^(?:01711000000|01[3-9]00000000|\+?8801[3-9]00000000|000+|1234567890?)$/u.test((phone ?? "").replace(/[\s-]/gu, ""));

/** Saved helpers as Call links; shown on urgent cards too. Nothing is sent: each call is her tap. */
export function SavedHelpers({ watch, w }: { watch: Watch; w: (words: Words) => string }) {
  const people = [...(watch.transport ? [{ ...watch.transport, role: w({ en: "Drives", bn: "গাড়ি" }) }] : []), ...watch.donors.map((d) => ({ ...d, role: w({ en: "Gives blood", bn: "রক্ত দেবেন" }) }))]
    .filter((p) => !placeholderHelper(p.name, p.phone));
  if (!people.length) return null;
  return (
    <ul className="grid gap-2" data-saved-helpers>
      {people.map((p, i) => (
        <li key={i} className="flex flex-wrap items-center gap-2">
          <span className="font-semibold">{p.name}</span>
          <span className="text-sm text-pro-muted">{p.role}{p.group ? ` · ${p.group}` : ""}</span>
          {p.phone && <a href={`tel:${p.phone}`} className="pro-btn pro-btn-secondary"><Phone size={16} aria-hidden="true" />{w({ en: `Call ${p.name}`, bn: `${p.name}-কে কল করুন` })}</a>}
        </li>
      ))}
    </ul>
  );
}

export function UrgentHelpers() {
  const [account, setAccount] = useState<string>(PENDING_SCOPE);
  useEffect(() => {
    const controller = new AbortController();
    fetch("/auth/account", { cache: "no-store", credentials: "same-origin", signal: controller.signal })
      .then(async response => {
        const body = response.ok ? await response.json() as { account?: { userId?: unknown } } : null;
        setAccount(typeof body?.account?.userId === "string" ? body.account.userId : "");
      })
      .catch(() => { if (!controller.signal.aborted) setAccount(""); });
    return () => controller.abort();
  }, []);
  const watch = useSyncExternalStore(subscribeWatch, () => readWatch(account || null), () => EMPTY_WATCH);
  const { language } = useLanguage();
  const w = (words: Words) => (language === "bn" ? words.bn : words.en);
  const realHelpers = [watch.transport, ...watch.donors]
    .filter((p) => p && !placeholderHelper(p.name, p.phone));
  if (!realHelpers.length) return null;
  return <div className="mt-3 w-full" data-urgent-helpers><p className="text-sm font-semibold">{w({ en: "Your people", bn: "আপনার মানুষজন" })}</p><SavedHelpers watch={watch} w={w} /></div>;
}

function HelperFields({ label, value, onChange, withGroup }: { label: string; value?: Helper; onChange: (h: Helper | undefined) => void; withGroup?: boolean }) {
  const id = useId();
  const { language } = useLanguage();
  const w = (words: Words) => (language === "bn" ? words.bn : words.en);
  const set = (patch: Partial<Helper>) => onChange({ name: "", ...value, ...patch });
  const badPhone = Boolean(value?.phone?.trim()) && !cleanPhone(value?.phone);
  const missingName = Boolean(value?.phone?.trim() || value?.group) && !value?.name.trim();
  return (
    <fieldset className="grid min-w-0 grid-cols-1 gap-2 rounded-field border border-pro-control-border p-3">
      <legend className="px-1 font-semibold">{label}</legend>
      <label className="grid min-w-0 grid-cols-1 gap-1" htmlFor={`${id}-name`}>{w({ en: "Name", bn: "নাম" })}
        <input id={`${id}-name`} className="min-h-11 w-full min-w-0 rounded-field border border-pro-control-border bg-pro-bg px-3" value={value?.name ?? ""} maxLength={60} aria-invalid={missingName || undefined} aria-describedby={missingName ? `${id}-name-err` : undefined} onChange={(e) => set({ name: e.target.value })} />
      </label>
      {missingName && <p id={`${id}-name-err`} className="text-sm text-pro-danger [overflow-wrap:anywhere]">{w({ en: "Enter a name for this person.", bn: "এই ব্যক্তির নাম লিখুন।" })}</p>}
      <label className="grid min-w-0 grid-cols-1 gap-1" htmlFor={`${id}-phone`}>{w({ en: "Phone (optional)", bn: "ফোন (চাইলে)" })}
        <input id={`${id}-phone`} type="tel" inputMode="tel" placeholder={w({ en: "01711000000", bn: "০১৭১১০০০০০০" })} className="min-h-11 w-full min-w-0 rounded-field border border-pro-control-border bg-pro-bg px-3" value={value?.phone ?? ""} maxLength={20} aria-invalid={badPhone || undefined} aria-describedby={badPhone ? `${id}-err` : undefined} onChange={(e) => set({ phone: e.target.value })} />
      </label>
      <p className="text-sm text-pro-muted [overflow-wrap:anywhere]">{w({ en: "Bangla or English digits both work. Example: 01711000000 or +8801711000000.", bn: "বাংলা বা ইংরেজি সংখ্যা দুটোই চলবে। যেমন: ০১৭১১০০০০০০ বা +8801711000000।" })}</p>
      {badPhone && <p id={`${id}-err`} className="text-sm text-pro-danger [overflow-wrap:anywhere]">{w({ en: "Check the phone number: digits only, 6 to 15, with an optional + at the start. Correct this number or leave it blank.", bn: "ফোন নম্বরটি দেখুন: শুধু সংখ্যা, ৬ থেকে ১৫টি, শুরুতে চাইলে +। নম্বরটি ঠিক করুন অথবা খালি রাখুন।" })}</p>}
      {withGroup && (
        <label className="grid min-w-0 grid-cols-1 gap-1" htmlFor={`${id}-group`}>{w({ en: "Blood group, as they told you", bn: "রক্তের গ্রুপ, তাঁরা যেমন বলেছেন" })}
          <select id={`${id}-group`} className="min-h-11 w-full min-w-0 rounded-field border border-pro-control-border bg-pro-bg px-3" value={value?.group ?? ""} onChange={(e) => set({ group: (bloodGroups.find((g) => g === e.target.value)) })}>
            <option value="">{w({ en: "Not known", bn: "জানা নেই" })}</option>
            {bloodGroups.map((g) => <option key={g} value={g}>{g}</option>)}
          </select>
        </label>
      )}
    </fieldset>
  );
}

const REQUEST_STATUS: Record<CareItem["status"], Words> = {
  submitted: { en: "Sent", bn: "পাঠানো হয়েছে" },
  delivered: { en: "Delivered to the provider queue", bn: "সেবাদাতার তালিকায় পৌঁছেছে" },
  acknowledged: { en: "Acknowledged", bn: "প্রাপ্তি স্বীকার করা হয়েছে" },
  responded: { en: "Provider replied", bn: "সেবাদাতা উত্তর দিয়েছেন" },
  closed: { en: "Closed · sharing stopped", bn: "বন্ধ · শেয়ার থেমেছে" },
};

export function FirstDayWatch() {
  useLanguageSync();
  const base = useSafetyBase();
  const inApp = base.startsWith("/app/");
  const [account, setAccount] = useState<string>(inApp ? PENDING_SCOPE : "");
  const scope = account || null;
  const saved = useSyncExternalStore(subscribeWatch, () => readWatch(scope), () => EMPTY_WATCH);
  const [mounted, setMounted] = useState(false);
  const [showPrint, setShowPrint] = useState(false);
  const [request, setRequest] = useState<{ kind: "loading" | "none" | "error" } | { kind: "ready"; item: CareItem }>({ kind: "loading" });
  const [draft, setDraft] = useState<Watch | null>(null);
  const [undo, setUndo] = useState<Watch | null>(null);
  const [message, setMessage] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const [confirmEmptySave, setConfirmEmptySave] = useState(false);
  const [now, setNow] = useNow();
  const { language } = useLanguage();
  const w = (words: Words) => (language === "bn" ? words.bn : words.en);
  const watch = draft ?? saved;
  // The saved plan is account-scoped: until the account is known, the empty
  // pending scope must never read as "no plan saved" (false-empty flash).
  const planReady = mounted && account !== PENDING_SCOPE;
  const state = now ? watchState(saved, now) : { state: "not_started" as const };
  const n = (v: number) => v.toLocaleString(language === "bn" ? "bn-BD" : "en");
  const time = (d: Date) => d.toLocaleTimeString(language === "bn" ? "bn-BD" : "en", { hour: "numeric", minute: "2-digit" });
  const signText = signs.items.map((s) => w(s)).join("। ");
  const clearDraftStore = () => { try { localStorage.removeItem(watchDraftKey(scope)); } catch { /* private mode */ } };
  useEffect(() => { void Promise.resolve().then(() => setMounted(true)); }, []);
  // Latest request status, signed-in surface only — the same list My requests
  // reads. Public page: no account, no fetch, no strip.
  useEffect(() => {
    if (!inApp) return;
    const controller = new AbortController();
    fetch("/auth/account", { cache: "no-store", credentials: "same-origin", signal: controller.signal })
      .then(async response => {
        if (!response.ok) throw new Error("signed-out");
        const body = await response.json() as { account?: { userId?: unknown } };
        if (typeof body.account?.userId !== "string") throw new Error("signed-out");
        setAccount(body.account.userId);
        return loadMyRequests(body.account.userId, controller.signal);
      })
      .then(({ items }) => {
        const item = items.find(entry => isOpen(entry)) ?? items[0];
        setRequest(item ? { kind: "ready", item } : { kind: "none" });
      })
      .catch(() => { if (!controller.signal.aborted) { setAccount(current => current === PENDING_SCOPE ? "" : current); setRequest({ kind: "error" }); } });
    return () => controller.abort();
  }, [inApp]);
  // Restore an unsaved edit left on this phone, so leaving the page loses
  // nothing — unless it is stale: an empty/equal draft must never cover a
  // plan saved since (e.g. on Get ready), which showed empty fields here
  // while the saved plan existed. Discarding is the safe direction; clearing
  // a plan still needs the explicit Clear confirmation below.
  useEffect(() => {
    if (account === PENDING_SCOPE) return;
    let restored: Watch | null = null;
    let raw: string | null = null;
    try { raw = localStorage.getItem(watchDraftKey(scope)); restored = parseWatchDraft(raw); } catch { /* private mode */ }
    if (raw && !restored) {
      try { localStorage.removeItem(watchDraftKey(scope)); } catch { /* private mode */ }
      void Promise.resolve().then(() => setMessage({ kind: "error", text: w({ en: "Your earlier unsaved edit on this phone could not be read (or was too old), so it was removed. Your saved plan is unchanged.", bn: "এই ফোনে আগের না-রাখা বদল পড়া যায়নি (বা বেশি পুরোনো ছিল), তাই সরিয়ে ফেলা হয়েছে। রাখা পরিকল্পনা আগের মতোই আছে।" }) }));
      return;
    }
    if (!restored) return;
    const current = readWatch(scope);
    const samePlan = (restored.facilityName ?? "") === (current.facilityName ?? "")
      && JSON.stringify(restored.transport ?? null) === JSON.stringify(current.transport ?? null)
      && JSON.stringify(restored.donors.filter(d => d?.name?.trim())) === JSON.stringify(current.donors.filter(d => d?.name?.trim()));
    if (samePlan || (!hasSavedPlan(restored) && hasSavedPlan(current))) {
      try { localStorage.removeItem(watchDraftKey(scope)); } catch { /* private mode */ }
      return;
    }
    void Promise.resolve().then(() => setDraft(existing => existing ?? restored));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [account]);
  const edit = (patch: Partial<Watch>) => {
    const next = { ...watch, ...patch };
    setDraft(next); setMessage(null); setConfirmClear(false); setConfirmEmptySave(false);
    try { localStorage.setItem(watchDraftKey(scope), serializeWatchDraft(next)); }
    catch { setMessage({ kind: "error", text: w({ en: "This phone could not keep your unsaved edit, so do not leave before saving.", bn: "এই ফোন না-রাখা বদল রাখতে পারেনি, তাই রাখার আগে পাতা ছাড়বেন না।" }) }); }
  };
  const storageError = () => setMessage({ kind: "error", text: w({ en: "Could not save on this phone. Your saved plan is unchanged.", bn: "এই ফোনে রাখা গেল না। আগের পরিকল্পনা আগের মতোই আছে।" }) });
  function savePlan(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const invalid = event.currentTarget.querySelector<HTMLInputElement>('[aria-invalid="true"]');
    if (invalid) {
      setMessage({ kind: "error", text: w({ en: "Correct the highlighted fields before saving. Nothing was saved yet.", bn: "রাখার আগে চিহ্নিত ঘরগুলো ঠিক করুন। এখনও কিছু রাখা হয়নি।" }) });
      invalid.focus();
      return;
    }
    const next = { ...watch, birthAt: saved.birthAt, checkins: saved.checkins };
    if (!hasSavedPlan(next)) {
      if (!hasSavedPlan(saved)) {
        setMessage({ kind: "error", text: w({ en: "Nothing to save yet. Write where to go, who drives, or who gives blood first.", bn: "এখনও রাখার মতো কিছু নেই। আগে কোথায় যাবেন, কে নিয়ে যাবেন, বা কে রক্ত দেবেন লিখুন।" }) });
        return;
      }
      // An empty form must never silently destroy the saved plan.
      if (!confirmEmptySave) {
        setConfirmEmptySave(true);
        setMessage({ kind: "error", text: w({ en: "The form is empty, so nothing was saved. Your saved plan is still here. Press Save again only if you really want to clear it — that cannot be undone.", bn: "ঘরগুলো খালি, তাই কিছু রাখা হয়নি। আগের পরিকল্পনা এখনও আছে। সত্যিই মুছতে চাইলে আবার রাখুন চাপুন — মুছলে আর ফেরানো যাবে না।" }) });
        return;
      }
    }
    if (!saveWatch(next, scope)) return storageError();
    clearDraftStore();
    setDraft(null);
    setConfirmEmptySave(false);
    setMessage({ kind: "ok", text: hasSavedPlan(next) ? w({ en: "Saved on this phone.", bn: "এই ফোনে রাখা হয়েছে।" }) : w({ en: "Plan cleared from this phone.", bn: "পরিকল্পনা এই ফোন থেকে মুছে ফেলা হয়েছে।" }) });
  }

  const printLabels = {
    facility: w({ en: "Where to go", bn: "কোথায় যাবেন" }), driver: w({ en: "Who takes you", bn: "কে নিয়ে যাবেন" }),
    donor: w({ en: "Who gives blood", bn: "কে রক্ত দেবেন" }), contact: w({ en: "Emergency contact", bn: "জরুরি যোগাযোগ" }),
    none: w({ en: "No plan saved on this phone yet.", bn: "এই ফোনে এখনও কোনো পরিকল্পনা রাখা হয়নি।" }),
    birth: w({ en: "Baby born", bn: "শিশুর জন্ম" }), nextCheckin: w({ en: "Next look at the signs", bn: "পরের বার লক্ষণ দেখুন" }),
  };
  const printExtra = {
    birth: saved.birthAt ? new Date(saved.birthAt).toLocaleString(language === "bn" ? "bn-BD" : "en-GB", { timeZone: "Asia/Dhaka", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }) : undefined,
    nextCheckin: state.state === "first_day" && state.nextCheckin ? time(state.nextCheckin) : undefined,
  };
  return (
    <>
    <section className={styles.planPrint} aria-hidden="true">
      <h2>{w({ en: "First 24 hours — emergency plan for the family", bn: "প্রথম ২৪ ঘণ্টা — পরিবারের জন্য জরুরি পরিকল্পনা" })}</h2>
      <ul>{planPrintLines(saved, null, printExtra).map((line, i) => <li key={i}>{line.label === "none" ? printLabels.none : <><b>{printLabels[line.label]}:</b> {line.value}</>}</li>)}</ul>
      <p className={styles.planPrintUrgent}>{w({ en: "Emergency: call 999. Health advice: 16263.", bn: "জরুরি অবস্থায় ৯৯৯-এ কল করুন। স্বাস্থ্য পরামর্শ: ১৬২৬৩।" })}</p>
      <h2>{w(signs.title)}</h2>
      <ul>{signs.items.map((item) => <li key={item.en}>{w(item)}</li>)}</ul>
      <p>{w({ en: "Source", bn: "সূত্র" })}: {signs.cite}. {w({ en: "Clinical review of this wording is pending.", bn: "এই লেখার চিকিৎসকীয় যাচাই বাকি।" })}</p>
    </section>
    <div className={`grid grid-cols-1 gap-5 ${styles.planNoPrint}`} lang={language}>
      <header className="grid grid-cols-1 gap-2">
        <p className="font-semibold text-pro-primary">{w({ en: "Shonket", bn: "সংকেত" })}</p>
        <h1 id="shonket-screen-title" tabIndex={-1} className="text-3xl font-semibold">{w({ en: "The first 24 hours", bn: "প্রথম ২৪ ঘণ্টা" })}</h1>
        <p className="max-w-prose">{w({ en: "The first day after birth matters most. If you see any one of these signs, call 999 without waiting.", bn: "প্রসবের পর প্রথম ২৪ ঘণ্টা সবচেয়ে গুরুত্বপূর্ণ। এই লক্ষণগুলোর যেকোনো একটি দেখলে দেরি না করে ৯৯৯ নম্বরে ফোন করুন।" })}</p>
        <div className="flex flex-wrap gap-2">
          <a href="tel:999" className="pro-btn pro-btn-primary"><Phone size={18} aria-hidden="true" />{w({ en: "Call 999", bn: "৯৯৯-এ কল করুন" })}</a>
          <button type="button" className="pro-btn pro-btn-secondary" aria-expanded={showPrint} onClick={() => setShowPrint(v => !v)}><Printer size={18} aria-hidden="true" />{w({ en: "Print for the family", bn: "পরিবারের জন্য প্রিন্ট করুন" })}</button>
        </div>
      </header>

      {showPrint && (
        <AppCard as="section" aria-labelledby="watch-print-preview">
          <h2 id="watch-print-preview" className="text-xl font-semibold">{w({ en: "First 24 hours — emergency plan for the family", bn: "প্রথম ২৪ ঘণ্টা — পরিবারের জন্য জরুরি পরিকল্পনা" })}</h2>
          <ul className="mt-2 grid list-disc gap-1 ps-5">{planPrintLines(saved, null, printExtra).map((line, i) => <li key={i}>{line.label === "none" ? printLabels.none : <><b>{printLabels[line.label]}:</b> {line.value}</>}</li>)}</ul>
          <p className="mt-2 font-semibold">{w({ en: "Emergency: call 999. Health advice: 16263.", bn: "জরুরি অবস্থায় ৯৯৯-এ কল করুন। স্বাস্থ্য পরামর্শ: ১৬২৬৩।" })}</p>
          <h3 className="mt-3 font-semibold">{w(signs.title)}</h3>
          <ul className="mt-1 grid list-disc gap-1 ps-5">{signs.items.map((item) => <li key={item.en}>{w(item)}</li>)}</ul>
          {draft && <p role="status" className="mt-2 text-sm font-semibold">{w({ en: "This preview shows the saved plan, not your unsaved edit. Save first, then print.", bn: "এই প্রিভিউতে রাখা পরিকল্পনাই আছে, না-রাখা বদল নয়। আগে রাখুন, তারপর প্রিন্ট করুন।" })}</p>}
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" className="pro-btn pro-btn-primary" onClick={() => requestAnimationFrame(() => window.print())}><Printer size={18} aria-hidden="true" />{w({ en: "Print this plan", bn: "এই পরিকল্পনা প্রিন্ট করুন" })}</button>
            <button type="button" className="pro-btn pro-btn-secondary" onClick={() => setShowPrint(false)}>{w({ en: "Close preview", bn: "প্রিভিউ বন্ধ করুন" })}</button>
          </div>
          <p className="mt-2 text-sm text-pro-muted">{w({ en: "If no print window opens on this phone or browser, show this preview to your family or take a screenshot of it.", bn: "এই ফোনে বা ব্রাউজারে প্রিন্টের জানালা না খুললে এই প্রিভিউ পরিবারকে দেখান, বা এর স্ক্রিনশট নিন।" })}</p>
        </AppCard>
      )}

      {inApp && (
        <AppCard as="section" aria-labelledby="watch-request-status">
          <h2 id="watch-request-status" className="text-xl font-semibold">{w({ en: "Your latest request", bn: "আপনার সর্বশেষ অনুরোধ" })}</h2>
          {request.kind === "loading" && <p role="status" className="mt-2">{w({ en: "Loading your request status…", bn: "আপনার অনুরোধের অবস্থা আনা হচ্ছে…" })}</p>}
          {request.kind === "none" && <p className="mt-2">{w({ en: "No requests sent yet.", bn: "এখনও কোনো অনুরোধ পাঠাননি।" })} <Link className="underline" href="/app/care/new">{w({ en: "Tell a person", bn: "একজন মানুষকে জানান" })}</Link></p>}
          {request.kind === "error" && <p role="status" className="mt-2">{w({ en: "Your request status could not be loaded here. That does not mean you have none.", bn: "এখানে অনুরোধের অবস্থা আনা যায়নি। এর মানে এই নয় যে কোনো অনুরোধ নেই।" })} <Link className="underline" href="/app/care/requests">{w({ en: "See my requests", bn: "আমার অনুরোধ দেখুন" })}</Link></p>}
          {request.kind === "ready" && <p className="mt-2">
            <span className="font-semibold">{w(REQUEST_STATUS[request.item.status])}</span>
            {" · "}{new Date(request.item.createdAt).toLocaleString(language === "bn" ? "bn-BD" : "en-GB", { timeZone: "Asia/Dhaka", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}
            {" "}<Link className="underline" href={`/app/care/status?id=${encodeURIComponent(request.item.id)}`}>{w({ en: "See status", bn: "অবস্থা দেখুন" })}</Link>
          </p>}
        </AppCard>
      )}

      <AppCard as="section" aria-labelledby="watch-status">
        <h2 id="watch-status" className="flex items-center gap-2 text-xl font-semibold"><Baby size={20} aria-hidden="true" />{w({ en: "Watch", bn: "নজর" })}</h2>
        <div role="status" className="mt-2" data-watch-state={planReady ? state.state : "loading"}>
          {!planReady && <p>{w({ en: "Loading your saved watch…", bn: "রাখা নজর আনা হচ্ছে…" })}</p>}
          {planReady && state.state === "not_started" && <p>{w({ en: "Not started. Tap when the baby is born, or set the time.", bn: "শুরু হয়নি। শিশু জন্মালে চাপুন, অথবা সময় লিখুন।" })}</p>}
          {planReady && state.state === "first_day" && <p className="font-semibold">{w({ en: `First day: about ${n(state.hoursLeft)} hours left.`, bn: `প্রথম দিন: আর প্রায় ${n(state.hoursLeft)} ঘণ্টা।` })}</p>}
          {planReady && state.state === "first_day" && state.nextCheckin && <p>{w({ en: `Next look at the signs: ${time(state.nextCheckin)}. Look at the signs list now. If you see any of them, press Call 999.`, bn: `পরের বার লক্ষণ দেখার সময়: ${time(state.nextCheckin)}। এখনই লক্ষণের তালিকা দেখুন। কোনোটি দেখলে ৯৯৯-এ কল চাপুন।` })}</p>}
          {planReady && state.state === "second_day" && <p>{w({ en: "Second day. The signs stay here; reminders have stopped.", bn: "দ্বিতীয় দিন। লক্ষণগুলো এখানে থাকবে; মনে করানো বন্ধ।" })}</p>}
          {planReady && state.state === "ended" && <p>{w({ en: "The first two days are over. The signs list stays in Shonket.", bn: "প্রথম দুই দিন শেষ। লক্ষণের তালিকা সংকেতে থাকবে।" })} <Link className="underline" href="/safety/information/postpartum">{w({ en: "Signs after birth", bn: "প্রসবের পরের লক্ষণ" })}</Link></p>}
        </div>
        <div className="mt-3 flex flex-wrap items-end gap-2">
          {!saved.birthAt && <button type="button" className="pro-btn pro-btn-primary" onClick={() => { const birth = new Date(); if (!saveWatch({ ...saved, birthAt: birth.toISOString() }, scope)) { setMessage({ kind: "error", text: w({ en: "Could not start the watch on this phone.", bn: "এই ফোনে নজর রাখা শুরু করা গেল না।" }) }); return; } setNow(birth); setMessage({ kind: "ok", text: w({ en: "Started. The watch runs for 24 hours on this phone.", bn: "শুরু হয়েছে। এই ফোনে ২৪ ঘণ্টা চলবে।" }) }); }}>{w({ en: "Baby is here", bn: "শিশু জন্মেছে" })}</button>}
          <label className="grid min-w-0 max-w-full grid-cols-1 gap-1">{w({ en: "Birth time", bn: "জন্মের সময়" })}
            <input type="datetime-local" className="min-h-11 w-full min-w-0 rounded-field border border-pro-control-border bg-pro-bg px-3" value={saved.birthAt ? toLocalInput(saved.birthAt) : ""} onChange={(e) => {
              const d = new Date(e.target.value); const current = new Date();
              if (Number.isNaN(d.getTime())) { setMessage({ kind: "error", text: w({ en: "That birth time could not be read. Nothing was changed.", bn: "জন্মের সময় পড়া যায়নি। কিছু বদলানো হয়নি।" }) }); return; }
              if (d > current) { setMessage({ kind: "error", text: w({ en: "Birth time cannot be in the future. Nothing was changed.", bn: "জন্মের সময় ভবিষ্যতে হতে পারে না। কিছু বদলানো হয়নি।" }) }); return; }
              if (!saveWatch({ ...saved, birthAt: d.toISOString() }, scope)) { storageError(); return; }
              setNow(current); setMessage(null);
            }} />
          </label>
          <p className="w-full text-sm text-pro-muted">{w({ en: "Times are shown in Bangladesh time (Asia/Dhaka).", bn: "সময় বাংলাদেশের সময়ে (Asia/Dhaka) দেখানো হয়।" })}</p>
          <label className="inline-flex min-h-11 items-center gap-2"><input type="checkbox" role="switch" aria-label={w({ en: "Remind us to look at the signs every 4 hours (on this screen)", bn: "প্রতি ৪ ঘণ্টায় লক্ষণ দেখতে মনে করান (এই পাতায়)" })} className="size-5 accent-pro-primary" checked={saved.checkins} onChange={(e) => { if (!saveWatch({ ...saved, checkins: e.target.checked }, scope)) storageError(); }} />{w({ en: "Remind us to look at the signs every 4 hours (on this screen)", bn: "প্রতি ৪ ঘণ্টায় লক্ষণ দেখতে মনে করান (এই পাতায়)" })}</label>
        </div>
      </AppCard>

      <AppCard as="section" aria-labelledby="watch-signs">
        <h2 id="watch-signs" className="text-xl font-semibold">{w(signs.title)}</h2>
        <ul className="mt-3 grid list-disc gap-1 ps-5">{signs.items.map((s) => <li key={s.en}>{w(s)}</li>)}</ul>
        <p className="mt-2 text-sm text-pro-muted">{w({ en: "Source", bn: "সূত্র" })}: {signs.cite}. {w({ en: "Clinical review of this wording is pending.", bn: "এই লেখার চিকিৎসকীয় যাচাই বাকি।" })}</p>
        <div className="mt-2"><ReadAloudButton text={signText} language={language} label={w({ en: "Listen to the signs", bn: "লক্ষণগুলো শুনুন" })} /></div>
        <p className="mt-1 text-sm text-pro-muted">{w({ en: "Listen needs a voice installed on this phone or browser. If the button stays grey while it looks for a voice, this device has no matching voice yet — the signs above stay readable, and a family member can read them aloud.", bn: "শুনতে এই ফোনে বা ব্রাউজারে একটি কণ্ঠ থাকা দরকার। কণ্ঠ খোঁজার সময় বোতাম ধূসর থেকে গেলে এই ডিভাইসে এখনও মেলার মতো কণ্ঠ নেই — উপরের লক্ষণগুলো পড়া যাবে, পরিবারের কেউ পড়ে শোনাতে পারবেন।" })}</p>
      </AppCard>

      <AppCard as="section" aria-labelledby="watch-plan">
        <h2 id="watch-plan" className="text-xl font-semibold">{w({ en: "Where to go, who drives, who gives blood", bn: "কোথায় যাবেন, কে নিয়ে যাবেন, কে রক্ত দেবেন" })}</h2>
        {!planReady
          ? <p role="status" className="mt-2">{w({ en: "Loading your saved plan…", bn: "রাখা পরিকল্পনা আনা হচ্ছে…" })}</p>
          : hasSavedPlan(saved)
            ? <ul className="mt-2 grid gap-1" data-saved-plan>{planPrintLines(saved).map((line, i) => <li key={i}><b>{printLabels[line.label]}:</b> {line.value}</li>)}</ul>
            : <p className="mt-2">{w({ en: "No plan saved on this phone yet. The plan you save here is the same one on Get ready.", bn: "এই ফোনে এখনও কোনো পরিকল্পনা রাখা হয়নি। এখানে রাখা পরিকল্পনাই তৈরি থাকুন পাতার পরিকল্পনা।" })}</p>}
        <SavedHelpers watch={saved} w={w} />
        {saved.facilityName && <p className="mt-2 flex items-center gap-2"><MapPin size={17} aria-hidden="true" />{saved.facilityName}</p>}
        <details className="mt-3" open={planReady && !saved.facilityName && !saved.transport && !saved.donors.length}>
          <summary className="min-h-11 cursor-pointer font-semibold text-pro-primary">{w({ en: "Edit the plan", bn: "পরিকল্পনা বদলান" })}</summary>
          <form className="mt-3 grid grid-cols-1 gap-3" onSubmit={savePlan}>
            <label className="grid min-w-0 grid-cols-1 gap-1"><span className="flex items-center gap-2 font-semibold"><MapPin size={16} aria-hidden="true" />{w({ en: "Chosen facility", bn: "বেছে নেওয়া হাসপাতাল" })}</span>
              <input className="min-h-11 w-full min-w-0 rounded-field border border-pro-control-border bg-pro-bg px-3" maxLength={120} value={watch.facilityName ?? ""} onChange={(e) => edit({ facilityName: e.target.value })} />
            </label>
            <HelperFields label={w({ en: "Who drives", bn: "কে গাড়ি নিয়ে যাবেন" })} value={watch.transport} onChange={(transport) => edit({ transport })} />
            {[0, 1, 2].map((i) => (
              <HelperFields key={i} withGroup label={w({ en: `Blood donor ${i + 1}`, bn: `রক্তদাতা ${n(i + 1)}` })} value={watch.donors[i]}
                onChange={(d) => edit({ donors: [0, 1, 2].map((j) => (j === i ? d : watch.donors[j])) as Helper[] })} />
            ))}
            <div className="flex flex-wrap gap-2">
              <button type="submit" className="pro-btn pro-btn-primary"><Car size={17} aria-hidden="true" /><Droplet size={17} aria-hidden="true" />{w({ en: "Save the plan", bn: "পরিকল্পনা রাখুন" })}</button>
              {confirmClear
                ? <><button type="button" className="pro-btn pro-btn-primary" onClick={() => { if (!saveWatch(null, scope)) return storageError(); setUndo(saved); setDraft(null); clearDraftStore(); setConfirmClear(false); setMessage({ kind: "ok", text: w({ en: "Cleared from this phone.", bn: "এই ফোন থেকে মুছে ফেলা হয়েছে।" }) }); }}>{w({ en: "Yes, clear everything", bn: "হ্যাঁ, সব মুছুন" })}</button>
                    <button type="button" className="pro-btn pro-btn-secondary" onClick={() => setConfirmClear(false)}>{w({ en: "Keep it", bn: "রেখে দিন" })}</button></>
                : <button type="button" className="pro-btn pro-btn-secondary" onClick={() => { setConfirmClear(true); setMessage({ kind: "error", text: w({ en: "Clearing everything cannot be undone after you leave this page.", bn: "এই পাতা ছাড়ার পর সব মুছে ফেলা আর ফেরানো যাবে না।" }) }); }}>{w({ en: "Clear everything", bn: "সব মুছুন" })}</button>}
              {undo && <button type="button" className="pro-btn pro-btn-secondary" onClick={() => { if (!saveWatch(undo, scope)) return storageError(); setUndo(null); setMessage({ kind: "ok", text: w({ en: "Restored.", bn: "ফিরিয়ে আনা হয়েছে।" }) }); }}>{w({ en: "Undo", bn: "ফিরিয়ে আনুন" })}</button>}
            </div>
          </form>
        </details>
        {draft && <p role="status" className="mt-3 text-sm font-semibold">{w({ en: "Not saved yet. This edit is kept on this phone until you press Save the plan.", bn: "এখনও রাখা হয়নি। পরিকল্পনা রাখুন না চাপা পর্যন্ত এই বদল এই ফোনেই থাকবে।" })}</p>}
        <p className="mt-3 text-sm text-pro-muted">{w({ en: "Everything here stays on this phone. Nothing is sent. To share it, print it or show this screen. Print shows the saved plan, so save first if you changed anything.", bn: "এখানের সব এই ফোনেই থাকে। কিছু পাঠানো হয় না। শেয়ার করতে প্রিন্ট করুন বা এই পাতা দেখান। প্রিন্টে রাখা পরিকল্পনাই আসবে, তাই কিছু বদলে থাকলে আগে রাখুন।" })}</p>
      </AppCard>
      {message && <p role={message.kind === "error" ? "alert" : "status"} className="text-sm">{message.text}</p>}
    </div>
    </>
  );
}

function toLocalInput(iso: string) {
  const d = new Date(iso);
  const pad = (v: number) => String(v).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
