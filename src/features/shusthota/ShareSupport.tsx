"use client";

import Link from "next/link";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useModalFocus } from "@/components/accessibility/useModalFocus";
import { useLanguage } from "@/i18n/use-language";
import { z } from "zod";
import { consentGrantSchema, revokeConsentResponseSchema } from "@/lib/contracts/bondhon";
import { apiSuccessSchema } from "@/lib/contracts/transport";
import { loadWellnessEntries, type WellnessHistoryEntry } from "./api";
import { deviceKey, ensureDeviceOwner, subscribeDeviceOwner } from "./device-prefs";
import { AiBadge, Toggle } from "./V6Ui";
import { groupShares, isSampleSharePurpose } from "./share-groups";
import { countWithWord, shusthotaNumber } from "./format";

/** v6 "Share and get support". Sharing uses the same consent API as before: explicit consent, chosen fields, revocable. The diary is never included. */
type Field = "mood" | "energy" | "activityNote" | "restNote" | "occurredAt";
type Provider = { userId: string; role: "provider" | "supporter"; displayName: string; relationshipStatus: "active" | "pending" | "revoked" };
// Grants keep their raw purpose/expiry (and, for a just-created share, the
// record time and fields) so titles and dates render in the current
// language — never frozen in the language active when the list loaded.
type Grant = { id: string; who: string; purpose: string; expiresAt: string; summary?: { occurredAt: string; fields: Field[] };
  /** Server label: no Bondhon care request carries this grant, so nobody
   * can open the record yet — never present it as active sharing. */
  standalone?: boolean; requestId?: string | null };
type Words = { en: string; bn: string };
const fieldLabels: Record<Field, Words> = {
  mood: { en: "Mood", bn: "মন" }, energy: { en: "Energy", bn: "শক্তি" }, activityNote: { en: "Activity", bn: "কাজকর্ম" },
  restNote: { en: "Rest note", bn: "বিশ্রামের নোট" }, occurredAt: { en: "Time", bn: "সময়" },
};
const moodLabels: Record<string, Words> = {
  comfortable: { en: "Comfortable", bn: "স্বস্তিতে" }, mixed: { en: "Mixed", bn: "মিশ্র" },
  difficult: { en: "Difficult", bn: "কঠিন" }, prefer_not_to_say: { en: "Prefer not to say", bn: "বলতে চাই না" },
};
const energyLabels: Record<string, Words> = {
  low: { en: "Low", bn: "কম" }, medium: { en: "Medium", bn: "মাঝারি" },
  high: { en: "High", bn: "বেশি" }, prefer_not_to_say: { en: "Prefer not to say", bn: "বলতে চাই না" },
};
// Internal demo-fixture wording must never reach her or a provider, in any
// of its seeded variants (prefix or embedded), not just one exact phrase.
const fixturePattern = /\b(fixture|showcase|seeded|demo[- ]seed)\b|^\s*synthetic\b[^.]*\b(fixture|showcase|seed|data|record)\b/i;
const scrubFixture = (value: string | null, sample: string) => (value && fixturePattern.test(value.trim()) ? sample : value);
// Stored share purposes are internal wording, not her words: sample/demo
// grants and the app's own purpose render as a plain label in her current
// language. Any other purpose is shown exactly as stored.
function purposeLabel(purpose: string, language: string): string {
  if (isSampleSharePurpose(purpose)) return language === "bn" ? "নমুনা শেয়ার" : "Sample share";
  if (purpose.trim() === "Maternal wellness review and care coordination")
    return language === "bn" ? "সুস্থতার খোঁজখবর পর্যালোচনা" : "Wellness check-in review";
  // Stored purposes are internal wording, sometimes seeded in Bangla. In EN
  // mode a Bangla purpose must not sit untranslated in the share list (and
  // the reverse in BN): show the plain generic label instead.
  const hasBangla = /[\u0980-\u09FF]/u.test(purpose);
  if (language !== "bn" && hasBangla) return "Wellness check-in share";
  if (language === "bn" && !hasBangla && /[A-Za-z]/u.test(purpose)) return "সুস্থতার খোঁজখবর শেয়ার";
  return purpose;
}
/** Dispatch this after a check-in save/delete or sample seeding so the share
 * list refetches without a page reload. Overview already dispatches
 * "prohor-shusthota-checkin-changed" on save/clear; both are listened to. */
export const SHARE_REFRESH_EVENT = "prohor-shusthota-share-refresh";
const REMINDER_KEY = "prohor.shusthota.browser-reminders";
type ReminderFrequency = "once" | "daily" | "weekly";
type BrowserEveryHours = 1 | 3 | 6;

function icsFile(time: string, frequency: ReminderFrequency) {
  const now = new Date();
  const [hour, minute] = time.split(":").map(Number);
  const start = new Date(now.getTime() + 86400000);
  start.setHours(Number.isFinite(hour) ? hour : 10, Number.isFinite(minute) ? minute : 0, 0, 0);
  const end = new Date(start.getTime() + 15 * 60000);
  const stamp = (date: Date) => date.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//PROHOR//Maternal Wellness//EN", "CALSCALE:GREGORIAN", "METHOD:PUBLISH", "BEGIN:VEVENT",
    `UID:prohor-wellness-${Date.now()}@prohor.care`, `DTSTAMP:${stamp(now)}`, `DTSTART:${stamp(start)}`, `DTEND:${stamp(end)}`,
    "SUMMARY:PROHOR · Quiet Self-Care Moment", "DESCRIPTION:A gentle reminder to pause, notice how you feel, and drink water. Take what is useful, leave the rest.",
    ...(frequency === "daily" ? ["RRULE:FREQ=DAILY"] : frequency === "weekly" ? ["RRULE:FREQ=WEEKLY"] : []),
    "STATUS:CONFIRMED", "END:VEVENT", "END:VCALENDAR"].join("\r\n");
  const url = URL.createObjectURL(new Blob([lines], { type: "text/calendar;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = "prohor-wellness-moment.ics";
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
  return start;
}

export function ShareSupport({ onShares }: {
  /** Null until sharing state is known (loading or failed load), so the
   * rail never shows a false 0. */
  onShares?: (count: number | null) => void;
}) {
  const { language, t } = useLanguage();
  const id = useId();
  const locale = language === "bn" ? "bn-BD" : "en-GB";
  const [records, setRecords] = useState<WellnessHistoryEntry[]>([]);
  const [providers, setProviders] = useState<Provider[]>([]);
  const [pendingProviders, setPendingProviders] = useState(0);
  const [justShared, setJustShared] = useState<Grant | null>(null);
  const [stopping, setStopping] = useState("");
  // Stop-all for the sample / no-named-recipient group: explicit confirm
  // first, then the existing per-grant revoke API one by one. The result
  // is structured counts so a language switch re-renders it, and any grant
  // the server did not confirm stays listed — nothing is silently dropped.
  const [confirmStopAll, setConfirmStopAll] = useState(false);
  const [stoppingAll, setStoppingAll] = useState<{ done: number; total: number } | null>(null);
  const [stopAllResult, setStopAllResult] = useState<{ stopped: number; remaining: number } | null>(null);
  const [open, setOpen] = useState(false);
  const [recordId, setRecordId] = useState("");
  const [providerId, setProviderId] = useState("");
  const [fields, setFields] = useState<Field[]>(["mood", "energy", "occurredAt"]);
  const [agreed, setAgreed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<Words | null>(null);
  const [grants, setGrants] = useState<Grant[]>([]);
  // Until records and providers have loaded, "not sharing anything" /
  // "No check-ins" / "No provider" would be false-empty claims.
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  // Confirmations are structured, not pre-translated strings, so a language
  // switch re-renders them instead of leaving stale wording behind. Any
  // change to the choice they describe clears them (RemindersGuide pattern).
  const [icsTime, setIcsTime] = useState("10:00");
  const [icsFrequency, setIcsFrequency] = useState<ReminderFrequency>("once");
  const [icsDone, setIcsDone] = useState<{ startIso: string; frequency: ReminderFrequency } | null>(null);
  const [browserOn, setBrowserOn] = useState(false);
  const [browserEvery, setBrowserEvery] = useState<BrowserEveryHours>(3);
  const [browserNote, setBrowserNote] = useState<"on" | "denied" | "unsupported" | null>(null);
  const retryKey = useRef<string | null>(null);
  const loadSeq = useRef(0);
  const loadedOnce = useRef(false);
  const opener = useRef<HTMLButtonElement>(null);
  const close = useCallback(() => { setOpen(false); opener.current?.focus(); }, []);
  const dialog = useModalFocus<HTMLDivElement>(open, close);

  const load = useCallback(async () => {
    const seq = ++loadSeq.current;
    if (!loadedOnce.current) setLoading(true);
    const [wellness, consents, care] = await Promise.allSettled([
      loadWellnessEntries(),
      fetch("/api/consents", { credentials: "same-origin", cache: "no-store" }).then(async response => {
        if (!response.ok) throw new Error("Consents unavailable");
        const parsed = apiSuccessSchema(z.array(consentGrantSchema)).safeParse(await response.json());
        if (!parsed.success) throw new Error("Consents unavailable");
        return parsed.data.data;
      }),
      fetch("/api/care-recipients", { credentials: "same-origin", cache: "no-store" }).then(async response => {
        if (!response.ok) throw new Error("Care recipients unavailable");
        return response.json() as Promise<{ data?: Provider[] } | Provider[]>;
      }),
    ]);
    if (seq !== loadSeq.current) return; // a newer load superseded this one
    if (wellness.status === "fulfilled") {
      setRecords(wellness.value);
      // Reconcile: a deleted/changed selection must not linger as a stale
      // preview she could agree to.
      setRecordId(current => (wellness.value.some(item => item.id === current) ? current : wellness.value[0]?.id || ""));
    }
    if (care.status === "fulfilled") {
      const raw = Array.isArray(care.value) ? care.value : care.value.data ?? [];
      const list = raw.filter(item => item.role === "provider" && item.relationshipStatus === "active");
      setProviders(list);
      setPendingProviders(raw.filter(item => item.role === "provider" && item.relationshipStatus === "pending").length);
      setProviderId(current => (list.some(item => item.userId === current) ? current : list[0]?.userId || ""));
    }
    // A failed load is an error state, never an empty list: the dialog and
    // "Sharing now" say so, and the share count stays unknown (null).
    if (consents.status === "fulfilled") {
      const names = new Map<string, string>();
      if (care.status === "fulfilled") {
        const rawAll = Array.isArray(care.value) ? care.value : care.value.data ?? [];
        for (const item of rawAll) names.set(item.userId, item.displayName);
      }
      const serverGrants: Grant[] = consents.value.map(grant => ({
        id: grant.id,
        who: names.get(grant.granteeUserId) ?? "",
        purpose: grant.purpose,
        expiresAt: grant.expiresAt,
        standalone: grant.standalone,
        requestId: grant.requestId ?? null,
      }));
      // Server list is the truth across visits; keep a just-shared grant the
      // list may not include yet, deduped by id.
      setGrants(current => [...serverGrants, ...current.filter(item => !serverGrants.some(g => g.id === item.id))]);
    }
    setLoadError(wellness.status === "rejected" || care.status === "rejected" || consents.status === "rejected");
    loadedOnce.current = true;
    setLoading(false);
  }, []);
  useEffect(() => { void Promise.resolve().then(load); }, [load]);
  // Stale-list fix: refetch when a check-in is saved/cleared anywhere on the
  // page, when sample data is seeded, or when a coordinator dispatches the
  // refresh event — never only once on mount.
  useEffect(() => {
    const refresh = () => void load();
    window.addEventListener("prohor-shusthota-checkin-changed", refresh);
    window.addEventListener(SHARE_REFRESH_EVENT, refresh);
    return () => {
      window.removeEventListener("prohor-shusthota-checkin-changed", refresh);
      window.removeEventListener(SHARE_REFRESH_EVENT, refresh);
    };
  }, [load]);
  const activeShareCount = grants.filter(grant => grant.standalone !== true).length;
  useEffect(() => {
    onShares?.(loading || (loadError && grants.length === 0) ? null : activeShareCount);
  }, [loading, loadError, grants.length, activeShareCount, onShares]);

  // Browser reminders run only while this tab is open, and only after she grants the browser's permission.
  // The on/off choice is stored under a key namespaced to the signed-in user
  // (see device-prefs), so it is not inherited by the next user of this browser.
  useEffect(() => {
    const read = () => {
      const key = deviceKey(REMINDER_KEY);
      try {
        // Stored as "on:<hours>"; the older plain "on" means every 3 hours.
        const stored = key ? window.localStorage.getItem(key) : null;
        const hours = stored?.startsWith("on:") ? Number(stored.slice(3)) : 3;
        const on = Boolean(stored?.startsWith("on")) && Notification.permission === "granted";
        setBrowserOn(on);
        if (hours === 1 || hours === 3 || hours === 6) setBrowserEvery(hours);
        if (!on) setBrowserNote(current => (current === "on" ? null : current));
      } catch { /* unsupported */ }
    };
    void ensureDeviceOwner().then(read);
    const offOwner = subscribeDeviceOwner(read);
    window.addEventListener("prohor-shusthota-browser-reminders-changed", read);
    return () => { offOwner(); window.removeEventListener("prohor-shusthota-browser-reminders-changed", read); };
  }, []);
  useEffect(() => {
    if (!browserOn) return;
    const timer = window.setInterval(() => {
      try { new Notification("PROHOR", { body: language === "bn" ? "একটু থামুন, কেমন লাগছে খেয়াল করুন, আর একটু পানি খান।" : "A gentle moment to pause, notice how you feel, and drink some water." }); } catch { /* ignore */ }
    }, browserEvery * 60 * 60 * 1000);
    return () => window.clearInterval(timer);
  }, [browserOn, browserEvery, language]);
  function persistBrowserReminders(value: string) {
    // Persist only under the verified owner's key; if identity is still
    // resolving, write once it is known rather than to a shared key.
    void ensureDeviceOwner().then(() => {
      const key = deviceKey(REMINDER_KEY);
      try { if (key) window.localStorage.setItem(key, value); } catch { /* ignore */ }
    });
  }
  async function setBrowserReminders(next: boolean) {
    setBrowserNote(null);
    if (!next) { setBrowserOn(false); persistBrowserReminders("off"); return; }
    if (typeof Notification === "undefined") { setBrowserNote("unsupported"); return; }
    const permission = Notification.permission === "granted" ? "granted" : await Notification.requestPermission();
    if (permission !== "granted") { setBrowserNote("denied"); return; }
    setBrowserOn(true);
    persistBrowserReminders(`on:${browserEvery}`);
    setBrowserNote("on");
  }
  function chooseBrowserEvery(hours: BrowserEveryHours) {
    setBrowserEvery(hours);
    // The old "every N hours" confirmation no longer describes the choice:
    // clear it, then re-confirm with the new spacing if reminders are on.
    if (browserOn) { persistBrowserReminders(`on:${hours}`); setBrowserNote("on"); }
    else setBrowserNote(null);
  }

  const record = records.find(item => item.id === recordId);
  const provider = providers.find(item => item.userId === providerId);
  const stamp = (value: string) => new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Dhaka" }).format(new Date(value));
  const grantWhat = (grant: Grant) => grant.summary
    ? `${stamp(grant.summary.occurredAt)} · ${grant.summary.fields.map(field => t(fieldLabels[field])).join(", ")}`
    : purposeLabel(grant.purpose, language);
  const shown = record ? fields.filter(field => field === "occurredAt" || (field === "mood" && record.mood) || (field === "energy" && record.energy) || (field === "activityNote" && record.activity_note) || (field === "restNote" && record.rest_note)) : [];

  // Any change to what would be shared voids the agreement: she must re-agree
  // to the new preview before "Share now" enables again. The idempotency key
  // is also dropped, since it must never be reused for a different payload.
  const resetAgreement = () => { setAgreed(false); retryKey.current = null; };

  async function share() {
    if (!record || !providerId || !agreed || busy || shown.length === 0) return;
    setBusy(true);
    setError(null);
    try {
      const now = new Date();
      const response = await fetch("/api/consents", {
        method: "POST", credentials: "same-origin",
        headers: { "Content-Type": "application/json", Accept: "application/json", "Idempotency-Key": retryKey.current ?? (retryKey.current = crypto.randomUUID()) },
        body: JSON.stringify({ granteeUserId: providerId, record: { type: "wellness_entry", id: record.id, fields: shown }, purpose: "Maternal wellness review and care coordination", startsAt: now.toISOString(), expiresAt: new Date(now.getTime() + 14 * 86_400_000).toISOString(), reviewConfirmed: true }),
      });
      if (!response.ok) { await response.json().catch(() => ({})); throw new Error("rejected"); }
      const parsed = apiSuccessSchema(consentGrantSchema).safeParse(await response.json());
      if (!parsed.success) throw new Error("The server response did not confirm the consent grant.");
      retryKey.current = null;
      const grant: Grant = { id: parsed.data.data.id, who: provider?.displayName ?? "", purpose: "Maternal wellness review and care coordination", expiresAt: new Date(now.getTime() + 14 * 86_400_000).toISOString(), summary: { occurredAt: record.occurred_at, fields: shown }, standalone: parsed.data.data.standalone ?? true, requestId: parsed.data.data.requestId ?? null };
      setGrants(list => [grant, ...list]);
      setAgreed(false);
      // Stay in the dialog with an honest success state: permission was
      // created; this does not claim the provider has seen anything.
      setJustShared(grant);
    } catch {
      setError({ en: "Sharing was not confirmed. Nothing was shared — check the connection and try again.", bn: "শেয়ার নিশ্চিত হয়নি। কিছুই শেয়ার হয়নি — সংযোগ দেখে আবার চেষ্টা করুন।" });
    } finally {
      setBusy(false);
    }
  }
  async function stop(grant: Grant, quiet = false): Promise<boolean> {
    if (stopping) return false;
    setStopping(grant.id);
    try {
      const response = await fetch(`/api/consents/${encodeURIComponent(grant.id)}/revoke`, { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json", Accept: "application/json" } });
      if (!response.ok) throw new Error("Revocation failed");
      const parsed = apiSuccessSchema(revokeConsentResponseSchema).safeParse(await response.json());
      if (!parsed.success || parsed.data.data.id !== grant.id) throw new Error("not confirmed");
      setGrants(list => list.filter(item => item.id !== grant.id));
      setJustShared(current => (current?.id === grant.id ? null : current));
      return true;
    } catch {
      // Bulk stop reports its own stopped/remaining summary once.
      if (!quiet) setError({ en: "Sharing could not be stopped. Try again, or stop it in Bondhon.", bn: "শেয়ার বন্ধ করা যায়নি। আবার চেষ্টা করুন, অথবা বন্ধনে বন্ধ করুন।" });
      return false;
    } finally {
      setStopping("");
    }
  }
  const groups = groupShares(grants);
  const bulkGroup = [...groups.sample, ...groups.unnamed];
  async function stopAllBulk() {
    if (stoppingAll || bulkGroup.length === 0) return;
    const targets = [...bulkGroup];
    setConfirmStopAll(false);
    setStopAllResult(null);
    setError(null);
    let stopped = 0;
    for (const grant of targets) {
      setStoppingAll({ done: stopped, total: targets.length });
      if (await stop(grant, true)) stopped += 1;
    }
    setStoppingAll(null);
    setStopAllResult({ stopped, remaining: targets.length - stopped });
    void load();
  }
  const grantRow = (grant: Grant) => (
    <div className="sw" key={grant.id}><span><b>{grant.who || (isSampleSharePurpose(grant.purpose)
      ? t({ en: "Sample / demo share", bn: "নমুনা / ডেমো শেয়ার" })
      : t({ en: "Recipient not shown", bn: "প্রাপক দেখানো হচ্ছে না" }))}</b><br />
      <span className="sm mu">{grantWhat(grant)} · {t({ en: "until", bn: "পর্যন্ত" })} {stamp(grant.expiresAt)}</span>
      {grant.standalone === true && <><br /><span className="sm mu">{t({ en: "Permission saved, but not sent to anyone yet — no Bondhon request carries it, so they cannot open it. Send it through a Bondhon request to share, or stop it here.", bn: "অনুমতি রাখা আছে, কিন্তু এখনও কাউকে পাঠানো হয়নি — বন্ধনের কোনো অনুরোধে এটি নেই, তাই তাঁরা খুলতে পারবেন না। শেয়ার করতে বন্ধনের অনুরোধে পাঠান, অথবা এখানেই বন্ধ করুন।" })}</span></>}</span>
      <button type="button" className="btn" disabled={stopping === grant.id || stoppingAll !== null} onClick={() => void stop(grant)}>{stopping === grant.id ? t({ en: "Stopping…", bn: "বন্ধ হচ্ছে…" }) : t({ en: "Stop sharing", bn: "শেয়ার বন্ধ করুন" })}</button></div>
  );
  const icon = (path: React.ReactNode) => <span className="ico"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">{path}</svg></span>;

  return (
    <section className="sec" id="share" lang={language}>
      <div className="sh"><div><h2>{t({ en: "Share and get support", bn: "শেয়ার করুন ও সহায়তা নিন" })}</h2><p>{t({ en: "Nothing leaves this page unless you choose. You can stop sharing any time.", bn: "আপনি না চাইলে কিছুই এই পাতা ছাড়ে না। যেকোনো সময় শেয়ার বন্ধ করতে পারবেন।" })}</p></div></div>
      <div className="who">
        <div>{icon(<path d="M12 21s-7-4.5-7-11a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 6.5-7 11-7 11z" />)}<b>{t({ en: "Your doctor or midwife", bn: "আপনার ডাক্তার বা মিডওয়াইফ" })}</b><p className="sm mu">{t({ en: "Share one check-in. You see exactly what they will see.", bn: "একটি খোঁজখবর শেয়ার করুন। তাঁরা ঠিক কী দেখবেন তা আপনি আগেই দেখতে পাবেন।" })}</p>
          <button type="button" className="link" ref={opener} aria-haspopup="dialog" onClick={() => { setError(null); setJustShared(null); resetAgreement(); setOpen(true); void load(); }}>{t({ en: "Choose what to share", bn: "কী শেয়ার করবেন বেছে নিন" })}</button></div>
        <div>{icon(<><circle cx="9" cy="8" r="3" /><circle cx="17" cy="9" r="2.5" /><path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6M15 20c0-2 1-3.8 3-4.6" /></>)}<b>{t({ en: "Someone close to you", bn: "আপনার কাছের কেউ" })}</b><p className="sm mu">{t({ en: "Ask a supporter to help, like reminding you to drink water.", bn: "একজন সহায়ককে বলুন সাহায্য করতে, যেমন পানি খেতে মনে করিয়ে দেওয়া।" })}</p><Link className="link" href="/app/bondhon">{t({ en: "Ask in Bondhon", bn: "বন্ধনে বলুন" })}</Link></div>
        <div>{icon(<><rect x="4" y="4" width="16" height="17" rx="2" /><path d="M8 2v4M16 2v4M4 10h16" /></>)}<b>{t({ en: "Your next visit", bn: "আপনার পরের ভিজিট" })}</b><p className="sm mu">{t({ en: "Write a wellbeing question or note for your next visit.", bn: "পরের ভিজিটের জন্য সুস্থতা নিয়ে একটি প্রশ্ন বা নোট লিখুন।" })}</p><Link className="link" href="/app/poth?tab=plan#poth-plan-questions">{t({ en: "Open visit preparation", bn: "ভিজিটের প্রস্তুতি খুলুন" })}</Link><span className="xs mu"><AiBadge>{t({ en: "AI · later", bn: "এআই · পরে" })}</AiBadge> {t({ en: "Private AI drafting is unavailable.", bn: "ব্যক্তিগত তথ্য দিয়ে এআই খসড়া এখন পাওয়া যাচ্ছে না।" })}</span></div>
      </div>
      <div className="active">
        <h3>{t({ en: "Sharing now", bn: "এখন শেয়ার হচ্ছে" })}</h3>
        <div aria-live="polite">{loading ? <p className="sm mu" role="status" style={{ padding: "10px 0" }}>{t({ en: "Loading sharing…", bn: "শেয়ারের তথ্য আনা হচ্ছে…" })}</p>
          : grants.length > 0 ? <>
              {groups.named.length > 0 && <>
                <p className="sm" style={{ paddingTop: 10 }}><b>{t(groups.named.every(grant => grant.standalone === true) ? { en: "Permission saved for a named person — not sent yet", bn: "নাম জানা ব্যক্তির জন্য অনুমতি রাখা আছে — এখনও পাঠানো হয়নি" } : { en: "Shared with a named person", bn: "নাম জানা ব্যক্তির সাথে শেয়ার" })}</b> <span className="mu">({countWithWord(groups.named.length, t({ en: groups.named.length === 1 ? "share" : "shares", bn: "টি শেয়ার" }), language)})</span></p>
                {groups.named.map(grantRow)}
              </>}
              {bulkGroup.length > 0 && <>
                <p className="sm" style={{ paddingTop: 10 }}><b>{t({ en: "Sample / demo shares and shares with no named recipient", bn: "নমুনা / ডেমো শেয়ার ও নাম জানা প্রাপক ছাড়া শেয়ার" })}</b> <span className="mu">({countWithWord(bulkGroup.length, t({ en: bulkGroup.length === 1 ? "share" : "shares", bn: "টি শেয়ার" }), language)})</span></p>
                <p className="sm mu">{providers.length === 0 && !loadError
                  ? t({ en: "No doctor or midwife is connected in Bondhon, so these shares have no named recipient here and nobody connected can open them from Bondhon. Sample shares come from demo data. You can stop them all at once, or one by one below.", bn: "বন্ধনে কোনো ডাক্তার বা মিডওয়াইফ সংযুক্ত নেই, তাই এই শেয়ারগুলোর এখানে নাম জানা প্রাপক নেই এবং সংযুক্ত কেউ বন্ধন থেকে এগুলো খুলতে পারবেন না। নমুনা শেয়ার ডেমো তথ্য থেকে আসে। সবগুলো একবারে বন্ধ করতে পারেন, অথবা নিচে একটি একটি করে।" })
                  : t({ en: "These are sample shares from demo data, or shares whose recipient is not among your connected care recipients, so no name is shown. You can stop them all at once, or one by one below.", bn: "এগুলো ডেমো তথ্যের নমুনা শেয়ার, অথবা এমন শেয়ার যার প্রাপক আপনার সংযুক্ত সেবাদাতাদের মধ্যে নেই, তাই নাম দেখানো হচ্ছে না। সবগুলো একবারে বন্ধ করতে পারেন, অথবা নিচে একটি একটি করে।" })}</p>
                {stoppingAll ? <p className="sm" role="status" style={{ padding: "8px 0" }}>{t({ en: `Stopping… ${shusthotaNumber(stoppingAll.done, language)} of ${shusthotaNumber(stoppingAll.total, language)} done.`, bn: `বন্ধ হচ্ছে… ${shusthotaNumber(stoppingAll.total, language)} টির মধ্যে ${shusthotaNumber(stoppingAll.done, language)} টি হয়ে গেছে।` })}</p>
                  : confirmStopAll ? <div className="row" style={{ gap: 10, flexWrap: "wrap", padding: "8px 0" }} role="group" aria-label={t({ en: "Confirm stopping these shares", bn: "এই শেয়ারগুলো বন্ধ করা নিশ্চিত করুন" })}>
                      <span className="sm">{t({ en: `Stop all ${countWithWord(bulkGroup.length, bulkGroup.length === 1 ? "share" : "shares", language)} in this group? This stops sample shares and any share whose recipient is not shown. Shares with a named person above are not touched. This cannot be undone.`, bn: `এই দলের সব ${countWithWord(bulkGroup.length, "টি শেয়ার", language)} বন্ধ করবেন? এতে নমুনা শেয়ার ও প্রাপক দেখানো হচ্ছে না এমন সব শেয়ার বন্ধ হবে। ওপরে নাম জানা ব্যক্তির শেয়ারে হাত দেওয়া হবে না। এটি ফেরানো যাবে না।` })}</span>
                      <button type="button" className="btn" onClick={() => void stopAllBulk()}>{t({ en: "Yes, stop them all", bn: "হ্যাঁ, সব বন্ধ করুন" })}</button>
                      <button type="button" className="btn" onClick={() => setConfirmStopAll(false)}>{t({ en: "Keep them", bn: "রেখে দিন" })}</button>
                    </div>
                  : <p style={{ padding: "8px 0" }}><button type="button" className="btn" onClick={() => { setStopAllResult(null); setConfirmStopAll(true); }}>{t({ en: `Stop all ${countWithWord(bulkGroup.length, bulkGroup.length === 1 ? "share" : "shares", language)} in this group`, bn: `এই দলের সব ${countWithWord(bulkGroup.length, "টি শেয়ার", language)} বন্ধ করুন` })}</button></p>}
                <details className="more"><summary>{t({ en: "See each share in this group", bn: "এই দলের প্রতিটি শেয়ার দেখুন" })}</summary>
                  <div>{bulkGroup.map(grantRow)}</div></details>
              </>}
            </>
          : loadError ? <p className="sm mu" style={{ padding: "10px 0" }}>{t({ en: "Sharing information could not be loaded, so this may not be complete. ", bn: "শেয়ারের তথ্য আনা যায়নি, তাই এটি সম্পূর্ণ নাও হতে পারে। " })}<button type="button" className="link plain sm" onClick={() => void load()}>{t({ en: "Try again", bn: "আবার চেষ্টা করুন" })}</button></p>
          : <p className="sm mu" style={{ padding: "10px 0" }}>{t({ en: "You are not sharing anything right now.", bn: "এখন আপনি কিছু শেয়ার করছেন না।" })}</p>}</div>
        {stopAllResult && <p className="sm" role="status" style={{ padding: "8px 0" }}>{stopAllResult.remaining === 0
                ? t({ en: `Stopped ${countWithWord(stopAllResult.stopped, stopAllResult.stopped === 1 ? "share" : "shares", language)}. None of them are sharing now.`, bn: `${countWithWord(stopAllResult.stopped, "টি শেয়ার", language)} বন্ধ হয়েছে। এগুলোর কোনোটিই এখন শেয়ার হচ্ছে না।` })
                : t({ en: `Stopped ${countWithWord(stopAllResult.stopped, stopAllResult.stopped === 1 ? "share" : "shares", language)}. ${countWithWord(stopAllResult.remaining, stopAllResult.remaining === 1 ? "share" : "shares", language)} could not be stopped and ${stopAllResult.remaining === 1 ? "is" : "are"} still listed above — try again, or stop ${stopAllResult.remaining === 1 ? "it" : "them"} in Bondhon.`, bn: `${countWithWord(stopAllResult.stopped, "টি শেয়ার", language)} বন্ধ হয়েছে। ${countWithWord(stopAllResult.remaining, "টি শেয়ার", language)} বন্ধ করা যায়নি এবং ওপরে এখনও আছে — আবার চেষ্টা করুন, অথবা বন্ধনে বন্ধ করুন।` })}</p>}
        {error && !open && <p className="sm" role="alert" style={{ color: "var(--warn)" }}>{t(error)}</p>}
        <p className="xs mu" style={{ marginTop: 6 }}>{t({ en: "Every share and stop is recorded on the server. Shown here: your shares and saved permissions. See and manage all sharing in ", bn: "প্রতিটি শেয়ার ও বন্ধ করা সার্ভারে নথিভুক্ত হয়। এখানে আপনার শেয়ার ও রাখা অনুমতি দেখানো হয়েছে। সব শেয়ার দেখুন ও পরিচালনা করুন " })}<Link href="/app/bondhon">{t({ en: "Bondhon", bn: "বন্ধনে" })}</Link>.</p>
      </div>
      <div className="active">
        <h3>{t({ en: "Reminders", bn: "রিমাইন্ডার" })}</h3>
        <div className="sw"><span><b>{t({ en: "Phone calendar", bn: "ফোনের ক্যালেন্ডার" })}</b><br /><span className="sm mu">{t({ en: "A .ics file you add yourself", bn: "একটি .ics ফাইল, যা আপনি নিজে যোগ করবেন" })}</span>
          <span className="row" style={{ gap: 10, marginTop: 8, alignItems: "end" }}>
            <label className="f" style={{ flex: "0 1 auto" }}>{t({ en: "Remind me at (this device's time)", bn: "কখন মনে করাবেন (এই ডিভাইসের সময়)" })}
              <input type="time" value={icsTime} onChange={event => { setIcsTime(event.target.value); setIcsDone(null); }} /></label>
            <span className="opts" role="group" aria-label={t({ en: "How often", bn: "কতবার" })}>
              {([["once", { en: "Once", bn: "একবার" }], ["daily", { en: "Every day", bn: "প্রতিদিন" }], ["weekly", { en: "Every week", bn: "প্রতি সপ্তাহে" }]] as const).map(([value, label]) => (
                <button key={value} type="button" className="opt" aria-pressed={icsFrequency === value} onClick={() => { setIcsFrequency(value); setIcsDone(null); }}>{t(label)}</button>
              ))}
            </span>
          </span>
          {icsDone && <span className="xs" role="status" style={{ display: "block", marginTop: 6 }}>{t({
            en: `File ready. Open it to add it to your calendar: first reminder ${new Intl.DateTimeFormat(locale, { weekday: "long", day: "numeric", month: "long", hour: "numeric", minute: "2-digit" }).format(new Date(icsDone.startIso))}${icsDone.frequency === "daily" ? ", then every day at that time" : icsDone.frequency === "weekly" ? ", then every week at that time" : ", once only"}. PROHOR itself does not send it.`,
            bn: `ফাইল প্রস্তুত। খুলে ক্যালেন্ডারে যোগ করুন: প্রথম রিমাইন্ডার ${new Intl.DateTimeFormat(locale, { weekday: "long", day: "numeric", month: "long", hour: "numeric", minute: "2-digit" }).format(new Date(icsDone.startIso))}${icsDone.frequency === "daily" ? ", তারপর প্রতিদিন ওই সময়ে" : icsDone.frequency === "weekly" ? ", তারপর প্রতি সপ্তাহে ওই সময়ে" : ", শুধু একবার"}। প্রহর নিজে এটি পাঠায় না।`,
          })}</span>}
          </span><button type="button" className="btn" onClick={() => { const start = icsFile(icsTime, icsFrequency); setIcsDone({ startIso: start.toISOString(), frequency: icsFrequency }); }}>{t({ en: "Get file", bn: "ফাইল নিন" })}</button></div>
        <div className="sw"><span><b>{t({ en: "Reminders in this browser", bn: "এই ব্রাউজারে রিমাইন্ডার" })}</b><br /><span className="sm mu">{t({ en: "Only while this tab is open", bn: "শুধু এই ট্যাব খোলা থাকলে" })}</span>
          <span className="opts" role="group" aria-label={t({ en: "How often", bn: "কতবার" })} style={{ marginTop: 4 }}>
            {([1, 3, 6] as const).map(hours => (
              <button key={hours} type="button" className="opt" aria-pressed={browserEvery === hours} onClick={() => chooseBrowserEvery(hours)}>{t({ en: `Every ${hours} ${hours === 1 ? "hour" : "hours"}`, bn: `প্রতি ${hours.toLocaleString("bn-BD")} ঘণ্টায়` })}</button>
            ))}
          </span>
          {browserNote && <span className="xs" role="status" style={{ display: "block" }}>{browserNote === "on"
            ? t({ en: `On. A quiet reminder about every ${browserEvery} ${browserEvery === 1 ? "hour" : "hours"} while this tab is open, starting from now.`, bn: `চালু। এই ট্যাব খোলা থাকলে এখন থেকে প্রায় প্রতি ${browserEvery.toLocaleString("bn-BD")} ঘণ্টায় একটি শান্ত রিমাইন্ডার।` })
            : browserNote === "denied"
              ? t({ en: "The browser did not give permission, so reminders stay off.", bn: "ব্রাউজার অনুমতি দেয়নি, তাই রিমাইন্ডার বন্ধ থাকছে।" })
              : t({ en: "This browser does not support notifications.", bn: "এই ব্রাউজার নোটিফিকেশন সমর্থন করে না।" })}</span>}
          </span><Toggle on={browserOn} label={t({ en: "Browser reminders", bn: "ব্রাউজারে রিমাইন্ডার" })} onChange={next => void setBrowserReminders(next)} /></div>
        <div className="sw"><span><b>{t({ en: "Phone notifications", bn: "ফোনের নোটিফিকেশন" })}</b><br /><span className="sm mu">{t({ en: "Not available yet", bn: "এখনও পাওয়া যায় না" })}</span></span><Toggle on={false} disabled label={t({ en: "Phone notifications", bn: "ফোনের নোটিফিকেশন" })} onChange={() => undefined} /></div>
      </div>
      {open && createPortal(
        <div className="sv6 share-dialog-wrap" lang={language}>
          <div className="scrim" onClick={close} aria-hidden="true" />
          <div className="drawer sheet share-dialog" ref={dialog} role="dialog" aria-modal="true" aria-labelledby={`${id}-sh`} tabIndex={-1}>
            <div className="row" style={{ justifyContent: "space-between" }}><h2 id={`${id}-sh`}>{t({ en: "Share a check-in", bn: "একটি খোঁজখবর শেয়ার করুন" })}</h2><button type="button" className="btn" onClick={close}>{t({ en: "Close", bn: "বন্ধ করুন" })}</button></div>
            {justShared && <div className="note" role="status">
                <p><b>{t({ en: "Sharing permission created.", bn: "শেয়ারের অনুমতি তৈরি হয়েছে।" })}</b></p>
                <p className="sm">{justShared.who} · {grantWhat(justShared)} · {t({ en: "until", bn: "পর্যন্ত" })} {stamp(justShared.expiresAt)}. {t({ en: justShared.standalone === true ? "It has not been sent to anyone yet — no Bondhon request carries it, so they cannot open it. Send it through a Bondhon request to share. Your diary was not included." : "This does not mean they have seen it yet. Your diary was not included.", bn: justShared.standalone === true ? "এটি এখনও কাউকে পাঠানো হয়নি — বন্ধনের কোনো অনুরোধে এটি নেই, তাই তাঁরা খুলতে পারবেন না। শেয়ার করতে বন্ধনের অনুরোধে পাঠান। আপনার ডায়েরি অন্তর্ভুক্ত হয়নি।" : "এর মানে এই নয় যে তাঁরা ইতিমধ্যে দেখেছেন। আপনার ডায়েরি অন্তর্ভুক্ত হয়নি।" })}</p>
                {error && <p className="sm" role="alert" style={{ color: "var(--warn)" }}>{t(error)}</p>}
                <div className="row" style={{ gap: 10, flexWrap: "wrap" }}>
                  <button type="button" className="btn" disabled={stopping === justShared.id} onClick={() => void stop(justShared)}>{stopping === justShared.id ? t({ en: "Stopping…", bn: "বন্ধ হচ্ছে…" }) : t({ en: "Stop this sharing", bn: "এই শেয়ার বন্ধ করুন" })}</button>
                  <button type="button" className="btn p" onClick={close}>{t({ en: "Done", bn: "হয়ে গেছে" })}</button>
                </div>
              </div>}
            {!justShared && (loading ? <p className="note" role="status">{t({ en: "Loading your check-ins and providers…", bn: "আপনার খোঁজখবর ও সেবাদাতার তথ্য আনা হচ্ছে…" })}</p>
            : loadError ? <p className="note" role="alert">{t({ en: "Your check-ins or providers could not be loaded, so sharing cannot be set up right now. ", bn: "আপনার খোঁজখবর বা সেবাদাতার তথ্য আনা যায়নি, তাই এখন শেয়ার সেট করা যাচ্ছে না। " })}<button type="button" className="link plain sm" onClick={() => void load()}>{t({ en: "Try again", bn: "আবার চেষ্টা করুন" })}</button></p>
            : records.length === 0 ? <div className="note"><p>{t({ en: "No check-ins saved yet. Save one first, then you can share it here.", bn: "এখনও কোনো খোঁজখবর সংরক্ষিত নেই। আগে একটি সংরক্ষণ করুন, তারপর এখানেই শেয়ার করতে পারবেন।" })}</p><a className="link" href="#checkin" onClick={close}>{t({ en: "Go to today's check-in", bn: "আজকের খোঁজখবরে যান" })}</a></div>
            : providers.length === 0 ? <div className="note">
                <p><b>{pendingProviders > 0 ? t({ en: "Your provider connection is still waiting for approval.", bn: "আপনার সেবাদাতার সংযোগ এখনও অনুমোদনের অপেক্ষায়।" }) : t({ en: "No doctor or midwife is connected yet, so there is no one to share with.", bn: "এখনও কোনো ডাক্তার বা মিডওয়াইফ সংযুক্ত নেই, তাই শেয়ার করার মতো কেউ নেই।" })}</b></p>
                <p className="sm">{grants.length > 0
                  ? t({ en: `You already have ${grants.length} share${grants.length === 1 ? "" : "s"} or saved permission${grants.length === 1 ? "" : "s"} listed under “Sharing now” below — those stay as they are and you can stop any of them there. A new check-in share needs a connected doctor or midwife: open Bondhon, add or approve yours there, then come back and open this again.`, bn: `নিচে “এখন শেয়ার হচ্ছে”-তে আপনার ${grants.length.toLocaleString("bn-BD")} টি শেয়ার বা রাখা অনুমতি আছে — সেগুলো যেমন আছে থাকবে, চাইলে সেখান থেকে বন্ধ করতে পারবেন। নতুন খোঁজখবর শেয়ার করতে সংযুক্ত ডাক্তার বা মিডওয়াইফ লাগবে: বন্ধন খুলে সেখানে যোগ বা অনুমোদন দিয়ে ফিরে এসে আবার এটি খুলুন।` })
                  : t({ en: "Nothing has been shared. To share a check-in: open Bondhon, add or approve your doctor or midwife there, then come back to this page and open this again — you will choose exactly what they see and agree before anything is sent.", bn: "কিছুই শেয়ার হয়নি। খোঁজখবর শেয়ার করতে: বন্ধন খুলুন, সেখানে আপনার ডাক্তার বা মিডওয়াইফকে যোগ করুন বা অনুমোদন দিন, তারপর এই পাতায় ফিরে এসে আবার এটি খুলুন — কিছু পাঠানোর আগেই আপনি ঠিক বেছে নেবেন তাঁরা কী দেখবেন এবং সম্মতি দেবেন।" })}</p>
                <div className="row" style={{ gap: 10, flexWrap: "wrap" }}>
                  <Link className="btn p" href="/app/bondhon#bondhon-circle">{t({ en: "Add a provider in Bondhon", bn: "বন্ধনে সেবাদাতা যোগ করুন" })}</Link>
                  <button type="button" className="btn" onClick={() => void load()}>{t({ en: "I added one — check again", bn: "যোগ করেছি — আবার দেখুন" })}</button>
                </div>
              </div> : (
              <>
                <label className="f">{t({ en: "Which check-in", bn: "কোন খোঁজখবর" })}
                  <select value={recordId} onChange={event => { setRecordId(event.target.value); resetAgreement(); }}>{records.map(item => <option key={item.id} value={item.id}>{stamp(item.occurred_at)}</option>)}</select></label>
                <div><h3>{t({ en: "What they can see", bn: "তাঁরা কী দেখতে পাবেন" })}</h3>
                  {(Object.keys(fieldLabels) as Field[]).map(field => {
                    const present = field === "occurredAt" || Boolean(record && (field === "mood" ? record.mood : field === "energy" ? record.energy : field === "activityNote" ? record.activity_note : record.rest_note));
                    return <label className="fieldck" key={field}><input type="checkbox" checked={present && fields.includes(field)} disabled={!present || field === "occurredAt"} aria-describedby={!present ? `${id}-absent-${field}` : undefined} onChange={() => { setFields(list => (list.includes(field) ? list.filter(item => item !== field) : [...list, field])); resetAgreement(); }} /> {t(fieldLabels[field])}{field === "occurredAt" ? <span className="xs mu">({t({ en: "always included", bn: "সবসময় থাকে" })})</span> : !present ? <span className="xs mu" id={`${id}-absent-${field}`}>({t({ en: "not in this check-in, so it cannot be shared", bn: "এই খোঁজখবরে নেই, তাই শেয়ার করা যাবে না" })})</span> : null}</label>;
                  })}
                  <p className="xs mu">{t({ en: "Your diary, water and habits are never included. The time is always included.", bn: "আপনার ডায়েরি, পানি ও অভ্যাস কখনো অন্তর্ভুক্ত হয় না। সময় সবসময় থাকে।" })}</p></div>
                <label className="f">{t({ en: "With", bn: "কার সাথে" })}
                  <select value={providerId} onChange={event => { setProviderId(event.target.value); resetAgreement(); }}>{providers.map(item => <option key={item.userId} value={item.userId}>{item.displayName} · {t({ en: "verified", bn: "যাচাইকৃত" })}</option>)}</select></label>
                <div className="preview"><b>{provider?.displayName}</b> {t({ en: "will see: ", bn: "দেখবেন: " })}{shown.map(field => t(fieldLabels[field])).join(", ") || t({ en: "nothing yet", bn: "এখনও কিছু নয়" })}.
                  {record && <ul className="facts" style={{ marginTop: 6 }}>{shown.map(field => <li key={field}><b>{t(fieldLabels[field])}</b> {field === "occurredAt" ? stamp(record.occurred_at) : field === "mood" ? (record.mood && moodLabels[record.mood] ? t(moodLabels[record.mood]) : t({ en: "Recorded", bn: "লেখা আছে" })) : field === "energy" ? (record.energy && energyLabels[record.energy] ? t(energyLabels[record.energy]) : t({ en: "Recorded", bn: "লেখা আছে" })) : field === "activityNote" ? scrubFixture(record.activity_note, t({ en: "Sample record", bn: "নমুনা রেকর্ড" })) : <span style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{scrubFixture(record.rest_note, t({ en: "Sample record", bn: "নমুনা রেকর্ড" }))}</span>}</li>)}</ul>}</div>
                <label className="fieldck"><input type="checkbox" checked={agreed} onChange={event => setAgreed(event.target.checked)} /> <span className="sm">{t({ en: "I allow this provider to see only what is shown above, for 14 days. I can stop it any time.", bn: "আমি এই সেবাদাতাকে ১৪ দিনের জন্য শুধু ওপরে দেখানো তথ্য দেখার অনুমতি দিচ্ছি। যেকোনো সময় বন্ধ করতে পারব।" })}</span></label>
                {error && <p className="sm" role="alert" style={{ color: "var(--warn)" }}>{t(error)}</p>}
                <button type="button" className="btn p" disabled={!agreed || busy || shown.length === 0} onClick={() => void share()}>{busy ? t({ en: "Sharing…", bn: "শেয়ার হচ্ছে…" }) : t({ en: "Share now", bn: "এখনই শেয়ার করুন" })}</button>
              </>
            )) }
          </div>
        </div>,
        document.body,
      )}
    </section>
  );
}
