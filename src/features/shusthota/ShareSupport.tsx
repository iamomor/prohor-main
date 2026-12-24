"use client";

import Link from "next/link";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useModalFocus } from "@/components/accessibility/useModalFocus";
import { useLanguage } from "@/i18n/use-language";
import { careRecipientsSchema, consentGrantPageSchema, revokeConsentResponseSchema, supportRequestSchema } from "@/lib/contracts/bondhon";
import { bondhonDetailSchema } from "@/lib/contracts/bondhon-detail";
import { bondhonTermsVersion } from "@/lib/contracts/coordination";
import { apiSuccessSchema, pageSchema } from "@/lib/contracts/transport";
import { loadWellnessEntries, type WellnessHistoryEntry } from "./api";
import { deviceKey, ensureDeviceOwner, subscribeDeviceOwner } from "./device-prefs";
import { AiBadge, Toggle } from "./V6Ui";
import { groupByRecipient, groupShares, isSampleSharePurpose } from "./share-groups";
import { countWithWord, shusthotaNumber } from "./format";

/** v6 "Share and get support". Sharing creates a coordinated care request
 * (POST /api/care-requests) carrying the chosen check-in fields, so the
 * doctor/midwife actually sees the consented record in Bondhon; explicit
 * consent, chosen fields, revocable. The diary is never included. */
type Field = "mood" | "energy" | "activityNote" | "restNote" | "occurredAt";
// The care-recipients DTO as the server sends it: {id, displayName,
// providerMode, canReceiveRecords}. Only explicit canReceiveRecords=false
// (a CHW) is barred from a record share; the field is absent from the
// pre-20261218193000 RPC and absence must not empty the doctor list.
type Provider = { id: string; displayName: string; providerMode: "simulated"; canReceiveRecords?: boolean };
// Grants keep their raw purpose/expiry (and, for a just-created share, the
// record time and fields) so titles and dates render in the current
// language — never frozen in the language active when the list loaded.
type Grant = { id: string; who: string; purpose: string; expiresAt: string; summary?: { occurredAt: string; fields: Field[] };
  /** Server label: no Bondhon care request carries this grant, so nobody
   * can open the record yet — never present it as active sharing. */
  standalone?: boolean; requestId?: string | null; granteeUserId?: string };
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

function icsFile(time: string, frequency: ReminderFrequency, language: string) {
  const now = new Date();
  const [hour, minute] = time.split(":").map(Number);
  // First reminder today if that time is still ahead, otherwise tomorrow.
  const start = new Date(now);
  start.setHours(Number.isFinite(hour) ? hour : 10, Number.isFinite(minute) ? minute : 0, 0, 0);
  if (start.getTime() <= now.getTime()) start.setDate(start.getDate() + 1);
  const end = new Date(start.getTime() + 15 * 60000);
  const stamp = (date: Date) => date.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  // Floating local time (no Z): the calendar reads it in this device's zone
  // and a daily/weekly RRULE stays at the same wall-clock time instead of
  // drifting with UTC offsets. DTSTAMP stays UTC, as the spec requires.
  const localStamp = (date: Date) => {
    const pad = (value: number) => String(value).padStart(2, "0");
    return `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}T${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`;
  };
  const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//PROHOR//Maternal Wellness//EN", "CALSCALE:GREGORIAN", "METHOD:PUBLISH", "BEGIN:VEVENT",
    `UID:prohor-wellness-${Date.now()}@prohor.care`, `DTSTAMP:${stamp(now)}`, `DTSTART:${localStamp(start)}`, `DTEND:${localStamp(end)}`,
    language === "bn" ? "SUMMARY:প্রহর · নিজের জন্য শান্ত মুহূর্ত" : "SUMMARY:PROHOR · Quiet Self-Care Moment",
    language === "bn"
      ? "DESCRIPTION:একটু থামুন, কেমন লাগছে খেয়াল করুন, আর একটু পানি খান। যা কাজে লাগে নিন, বাকিটা ছেড়ে দিন।"
      : "DESCRIPTION:A gentle reminder to pause, notice how you feel, and drink water. Take what is useful, leave the rest.",
    ...(frequency === "daily" ? ["RRULE:FREQ=DAILY"] : frequency === "weekly" ? ["RRULE:FREQ=WEEKLY"] : []),
    "BEGIN:VALARM", "ACTION:DISPLAY",
    language === "bn" ? "DESCRIPTION:প্রহর · নিজের জন্য শান্ত মুহূর্ত" : "DESCRIPTION:PROHOR · Quiet Self-Care Moment",
    "TRIGGER:PT0M", "END:VALARM",
    "STATUS:CONFIRMED", "END:VEVENT", "END:VCALENDAR"];
  // RFC 5545: content lines fold at 75 octets (Bangla DESCRIPTION lines
  // exceed that unfolded, and strict calendar parsers truncate them) and
  // the file ends with a final CRLF.
  const fold = (line: string) => {
    const bytes = new TextEncoder().encode(line);
    if (bytes.length <= 75) return line;
    const parts: string[] = [];
    let current = "";
    let currentBytes = 0;
    for (const char of line) {
      const size = new TextEncoder().encode(char).length;
      const limit = parts.length === 0 ? 75 : 74;
      if (currentBytes + size > limit) { parts.push(current); current = char; currentBytes = size; }
      else { current += char; currentBytes += size; }
    }
    parts.push(current);
    return parts.join("\r\n ");
  };
  const text = lines.map(fold).join("\r\n") + "\r\n";
  const url = URL.createObjectURL(new Blob([text], { type: "text/calendar;charset=utf-8" }));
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
  const locale = language === "bn" ? "bn-BD-u-nu-beng" : "en-BD";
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
  // Failures are per source: one failed read must not block the parts that
  // loaded (a failed consents list does not stop a new share; a failed
  // recipients read does not hide her existing shares).
  const [wellnessFailed, setWellnessFailed] = useState(false);
  const [consentsFailed, setConsentsFailed] = useState(false);
  // Clock tick so a share that expires while the page sits open leaves the
  // list (and the rail count) without a reload.
  const [nowMs, setNowMs] = useState(() => Date.now());
  // Care-recipients failed: recipient names are unknown, so grouping into
  // "no named recipient" and bulk stop would be false claims. Disabled then.
  const [careFailed, setCareFailed] = useState(false);
  const [confirmStopId, setConfirmStopId] = useState<string | null>(null);
  // Confirmations are structured, not pre-translated strings, so a language
  // switch re-renders them instead of leaving stale wording behind. Any
  // change to the choice they describe clears them (RemindersGuide pattern).
  const [icsTime, setIcsTime] = useState("10:00");
  const [icsFrequency, setIcsFrequency] = useState<ReminderFrequency>("once");
  const [icsDone, setIcsDone] = useState<{ startIso: string; frequency: ReminderFrequency } | null>(null);
  const [browserOn, setBrowserOn] = useState(false);
  const [browserEvery, setBrowserEvery] = useState<BrowserEveryHours>(3);
  const [browserNote, setBrowserNote] = useState<"on" | "off" | "denied" | "unsupported" | "busy" | "timeout" | null>(null);
  // Next fire time (epoch ms), persisted with the choice so a remount or a
  // language switch does not restart the clock, and a reminder that fell
  // due while the section was unmounted fires once on return.
  const [browserNextFire, setBrowserNextFire] = useState<number | null>(null);
  const languageRef = useRef(language);
  languageRef.current = language;
  const [browserSupported, setBrowserSupported] = useState<boolean | null>(null);
  // Frozen share attempt: the idempotency key and the expiry it was first
  // sent with. Regenerating expiresAt on a retry made the same key carry a
  // different payload, which the server rightly conflicts (409) — she saw a
  // false failure for a share that may already exist.
  const retryAttempt = useRef<{ key: string; expiresAt: string } | null>(null);
  // Every care recipient (not only record receivers), for naming grants.
  const allRecipients = useRef<Provider[]>([]);
  // A just-created share is kept locally only until the next successful
  // consents load; after that the server list alone is the truth.
  const justSharedId = useRef<string | null>(null);
  const stopAllButton = useRef<HTMLButtonElement>(null);
  const confirmStopAllYes = useRef<HTMLButtonElement>(null);
  const loadSeq = useRef(0);
  const loadedOnce = useRef(false);
  const opener = useRef<HTMLButtonElement>(null);
  const busyRef = useRef(false);
  // Closing mid-share would lose the confirmation (or the may-or-may-not
  // error): the dialog stays until the attempt settles (bounded by the
  // share fetch timeout), then Close works again.
  const close = useCallback(() => { if (busyRef.current) return; setOpen(false); opener.current?.focus(); }, []);
  const dialog = useModalFocus<HTMLDivElement>(open, close);

  // Every active grant, walking all consent pages: stop-all and the share
  // count must never silently truncate at the first page.
  const fetchAllGrants = useCallback(async (names: Map<string, string>): Promise<Grant[]> => {
    // Consents and care requests walk in parallel: sequentially they were
    // two paged round-trips back to back, and "Sharing now" sat on its
    // loading line for both. The request walk also decides which grants
    // are truly active (see below), so it is not optional decoration.
    const walkConsents = async (): Promise<Grant[]> => {
      const grants: Grant[] = [];
      let cursor: string | null = null;
      for (let page = 0; page < 50; page += 1) {
        const query = cursor ? `?limit=100&cursor=${encodeURIComponent(cursor)}` : "?limit=100";
        const response = await fetch(`/api/consents${query}`, { credentials: "same-origin", cache: "no-store", signal: AbortSignal.timeout(20_000) });
        if (!response.ok) throw new Error("Consents unavailable");
        const parsed = apiSuccessSchema(consentGrantPageSchema).safeParse(await response.json());
        if (!parsed.success) throw new Error("Consents unavailable");
        for (const grant of parsed.data.data.items) {
          grants.push({
            id: grant.id,
            // Server-sent grantee name first: a supporter/CHW grantee is not
            // in the care-recipients DTO, and an unnamed-looking share would
            // fall into the bulk-stop group.
            who: grant.granteeDisplayName?.trim() || names.get(grant.granteeUserId) || "",
            purpose: grant.purpose,
            expiresAt: grant.expiresAt,
            standalone: grant.standalone,
            requestId: grant.requestId ?? undefined,
            granteeUserId: grant.granteeUserId,
          });
        }
        cursor = parsed.data.data.nextCursor;
        if (!cursor) break;
        // Past the sanity bound the list would be silently truncated and
        // stop-all could miss shares: fail honestly instead.
        if (page === 49) throw new Error("Too many shares to list safely");
      }
      return grants;
    };
    // Map grants back to their coordinated request so Stop can revoke the
    // whole request, not only the record grant, and so a grant whose only
    // request is closed or permission-revoked never reappears as active
    // sharing (live: stop dropped the count to 24, reload brought back 25
    // while Bondhon and the doctor queue agreed it was stopped — the
    // consents list on a database without the newest list migration still
    // returns the unrevoked grant row). Null when this read could not
    // complete: then nothing is filtered on its word.
    const walkRequests = async (): Promise<Map<string, { requestId: string; active: boolean }> | null> => {
      const byGrant = new Map<string, { requestId: string; active: boolean }>();
      let requestCursor: string | null = null;
      for (let page = 0; page < 50; page += 1) {
        const query = requestCursor ? `?limit=50&cursor=${encodeURIComponent(requestCursor)}` : "?limit=50";
        const response = await fetch(`/api/care-requests${query}`, { credentials: "same-origin", cache: "no-store", signal: AbortSignal.timeout(20_000) });
        if (!response.ok) return null;
        const parsed = apiSuccessSchema(pageSchema(supportRequestSchema)).safeParse(await response.json());
        if (!parsed.success) return null;
        for (const request of parsed.data.data.items) {
          const active = request.status !== "closed" && request.coordination?.revokedAt == null;
          for (const grantId of request.consentGrantIds) {
            const prior = byGrant.get(grantId);
            if (!prior || (active && !prior.active)) byGrant.set(grantId, { requestId: request.id, active });
          }
        }
        requestCursor = parsed.data.data.nextCursor;
        if (!requestCursor) return byGrant;
      }
      return null;
    };
    const [grants, byGrant] = await Promise.all([walkConsents(), walkRequests().catch(() => null)]);
    if (!byGrant) return grants;
    return grants.flatMap((grant): Grant[] => {
      const carried = byGrant.get(grant.id);
      if (carried) {
        // Carried only by a closed/revoked request: stopped, whatever the
        // consents list still returns. Never list or count it again.
        if (!carried.active) return [];
        return [{ ...grant, requestId: grant.requestId ?? carried.requestId, standalone: false }];
      }
      // No request carries it. A server-labelled standalone permission
      // stays as saved-not-sent; an unlabelled one (older list RPC) cannot
      // be proven sent to anyone, so it is shown the same honest way and
      // never counted as active sharing.
      return [{ ...grant, standalone: true }];
    });
  }, []);

  const load = useCallback(async () => {
    const seq = ++loadSeq.current;
    if (!loadedOnce.current) setLoading(true);
    // All three reads start together: consents used to wait for the
    // check-in and recipient reads, stacking three round-trips before
    // "Sharing now" could settle. Recipient names are filled in below
    // once both answers are in.
    const [wellness, care, consents] = await Promise.allSettled([
      loadWellnessEntries(),
      fetch("/api/care-recipients", { credentials: "same-origin", cache: "no-store", signal: AbortSignal.timeout(20_000) }).then(async response => {
        if (!response.ok) throw new Error("Care recipients unavailable");
        const parsed = apiSuccessSchema(careRecipientsSchema).safeParse(await response.json());
        if (!parsed.success) throw new Error("Care recipients unavailable");
        return parsed.data.data;
      }),
      fetchAllGrants(new Map()),
    ]);
    if (seq !== loadSeq.current) return; // a newer load superseded this one
    if (wellness.status === "fulfilled") {
      setRecords(wellness.value);
      // Reconcile: a deleted/changed selection must not linger as a stale
      // preview she could agree to.
      setRecordId(current => (wellness.value.some(item => item.id === current) ? current : wellness.value[0]?.id || ""));
    }
    const names = new Map<string, string>();
    if (care.status === "fulfilled") {
      for (const item of care.value) names.set(item.id, item.displayName);
      allRecipients.current = care.value;
      // Offer every approved recipient the server does not explicitly bar
      // from records. canReceiveRecords is explicit false for a CHW; it is
      // absent from the pre-20261218193000 recipients RPC, and filtering on
      // === true emptied the doctor list entirely on such a database
      // ("no doctor connected" while shares existed). The server trigger
      // still refuses record grants to a non-doctor.
      const list = care.value.filter(item => item.canReceiveRecords !== false);
      setProviders(list);
      // The recipients DTO carries approved recipients only; it has no
      // pending state to report, so never claim one is waiting.
      setPendingProviders(0);
      setProviderId(current => (list.some(item => item.id === current) ? current : list[0]?.id || ""));
    }
    // A failed load is an error state, never an empty list: the dialog and
    // "Sharing now" say so, and the share count stays unknown (null). The
    // server list replaces local state exactly — a grant the server no
    // longer lists (stopped/expired elsewhere) never lingers here.
    setCareFailed(care.status === "rejected");
    setWellnessFailed(wellness.status === "rejected");
    let consentsLoadFailed = false;
    if (consents.status === "fulfilled") {
      const loadedAt = Date.now();
      const serverGrants = consents.value
        .filter(grant => Date.parse(grant.expiresAt) > loadedAt)
        // Names come from the recipients read by grantee id; the parallel
        // consents walk could not know them yet, so fill any still blank.
        .map(grant => (grant.who || !grant.granteeUserId ? grant : { ...grant, who: names.get(grant.granteeUserId) ?? "" }));
      setGrants(serverGrants);
      setNowMs(loadedAt);
    } else {
      consentsLoadFailed = true;
    }
    if (seq !== loadSeq.current) return;
    setConsentsFailed(consentsLoadFailed);
    loadedOnce.current = true;
    setLoading(false);
  }, [fetchAllGrants]);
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
  // Expired grants leave at render time too, not only on the next load.
  const visibleGrants = grants.filter(grant => Date.parse(grant.expiresAt) > nowMs);
  const activeShareCount = visibleGrants.filter(grant => grant.standalone !== true).length;
  useEffect(() => {
    // The count is known whenever the consents list loaded, even if the
    // check-in or recipient reads failed.
    onShares?.(loading || consentsFailed ? null : activeShareCount);
  }, [loading, consentsFailed, activeShareCount, onShares]);
  useEffect(() => {
    const tick = window.setInterval(() => setNowMs(Date.now()), 60_000);
    // A share stopped/expired elsewhere (Bondhon, another device) leaves
    // this list when she returns to the tab, not only on a full reload.
    const refresh = () => { if (document.visibilityState === "visible") void load(); };
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.clearInterval(tick);
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [load]);

  // Browser reminders run only while this tab is open, and only after she grants the browser's permission.
  // The on/off choice is stored under a key namespaced to the signed-in user
  // (see device-prefs), so it is not inherited by the next user of this browser.
  useEffect(() => {
    const read = () => {
      const key = deviceKey(REMINDER_KEY);
      try {
        // Stored as "on:<hours>:<nextFireEpochMs>"; older "on:<hours>" and
        // plain "on" (every 3 hours, no next fire) still read correctly.
        const stored = key ? window.localStorage.getItem(key) : null;
        const parts = stored?.startsWith("on:") ? stored.slice(3).split(":") : [];
        const hours = parts.length ? Number(parts[0]) : 3;
        const nextFire = parts.length > 1 ? Number(parts[1]) : NaN;
        setBrowserSupported(typeof Notification !== "undefined");
        const permissionGranted = typeof Notification !== "undefined" && Notification.permission === "granted";
        const on = Boolean(stored?.startsWith("on")) && permissionGranted;
        setBrowserOn(on);
        // Permission revoked in browser settings while the stored choice
        // says on: show the truth (off + why), never a stuck ON switch.
        if (stored?.startsWith("on") && !permissionGranted && typeof Notification !== "undefined")
          setBrowserNote("denied");
        else if (!on) setBrowserNote(current => (current === "on" ? null : current));
        if (hours === 1 || hours === 3 || hours === 6) setBrowserEvery(hours);
        if (on) setBrowserNextFire(current => current
          ?? (Number.isFinite(nextFire) && nextFire > 0 ? nextFire : Date.now() + (hours === 1 || hours === 3 || hours === 6 ? hours : 3) * 3600000));
      } catch { setBrowserSupported(false); }
    };
    void ensureDeviceOwner().then(read);
    const offOwner = subscribeDeviceOwner(read);
    window.addEventListener("prohor-shusthota-browser-reminders-changed", read);
    return () => { offOwner(); window.removeEventListener("prohor-shusthota-browser-reminders-changed", read); };
  }, []);
  useEffect(() => {
    if (!browserOn || browserNextFire === null) return;
    // Poll against the persisted next-fire time: language switches and
    // remounts keep the same schedule (language is read through a ref, so
    // it is not an effect dependency that resets the interval). A fire
    // time that passed while unmounted fires once, then re-arms.
    const check = () => {
      if (Date.now() < browserNextFire) return;
      if (typeof Notification !== "undefined" && Notification.permission === "granted") {
        try { new Notification("PROHOR", { body: languageRef.current === "bn" ? "একটু থামুন, কেমন লাগছে খেয়াল করুন, আর একটু পানি খান।" : "A gentle moment to pause, notice how you feel, and drink some water." }); } catch { /* ignore */ }
      }
      const next = Date.now() + browserEvery * 3600000;
      setBrowserNextFire(next);
      persistBrowserReminders(`on:${browserEvery}:${next}`);
    };
    check();
    const timer = window.setInterval(check, 30_000);
    return () => window.clearInterval(timer);
  }, [browserOn, browserEvery, browserNextFire]);
  // Permission can be revoked in browser settings at any time: re-sync on
  // focus and on the Permissions API change event so the switch never
  // claims ON while the browser will not deliver.
  useEffect(() => {
    const resync = () => {
      if (typeof Notification !== "undefined" && Notification.permission !== "granted") {
        setBrowserOn(current => {
          if (current) setBrowserNote("denied");
          return false;
        });
      }
    };
    window.addEventListener("focus", resync);
    let permissionStatus: PermissionStatus | null = null;
    try {
      void navigator.permissions?.query({ name: "notifications" as PermissionName })
        .then(status => { permissionStatus = status; status.addEventListener("change", resync); })
        .catch(() => undefined);
    } catch { /* Permissions API unavailable: focus resync still applies */ }
    return () => {
      window.removeEventListener("focus", resync);
      permissionStatus?.removeEventListener("change", resync);
    };
  }, []);
  function persistBrowserReminders(value: string) {
    // Persist only under the verified owner's key; if identity is still
    // resolving, write once it is known rather than to a shared key. After
    // the write, announce it so the read effect re-syncs from storage —
    // without this, an owner-resolution read that ran before the write
    // flipped the switch back off and it looked dead.
    const write = () => {
      const key = deviceKey(REMINDER_KEY);
      try { if (key) window.localStorage.setItem(key, value); } catch { /* ignore */ }
      try { window.dispatchEvent(new Event("prohor-shusthota-browser-reminders-changed")); } catch { /* no window */ }
    };
    if (deviceKey(REMINDER_KEY)) write();
    else void ensureDeviceOwner().then(write);
  }
  async function setBrowserReminders(next: boolean) {
    // Every tap gets visible feedback: on, off, busy, denied or unsupported
    // — never a silent no-op.
    if (!next) { setBrowserOn(false); setBrowserNextFire(null); persistBrowserReminders("off"); setBrowserNote("off"); return; }
    if (typeof Notification === "undefined") { setBrowserSupported(false); setBrowserNote("unsupported"); return; }
    setBrowserNote("busy");
    try {
      // Bounded wait: some browsers never show the prompt (blocked site
      // setting, embedded webview) and requestPermission() then never
      // settles — the switch sat disabled on "asking…" for minutes with no
      // recovery. After 15s she gets the switch back with a plain reason;
      // if permission is granted later, focus resync + a fresh tap work.
      const permission = Notification.permission === "granted" ? "granted"
        : await Promise.race([
            Notification.requestPermission(),
            new Promise<"timeout">(resolve => window.setTimeout(() => resolve("timeout"), 15_000)),
          ]);
      if (permission === "timeout") { setBrowserOn(false); setBrowserNote("timeout"); return; }
      if (permission !== "granted") { setBrowserOn(false); setBrowserNote("denied"); return; }
    } catch {
      setBrowserOn(false);
      setBrowserNote("denied");
      return;
    }
    const nextFire = Date.now() + browserEvery * 3600000;
    setBrowserOn(true);
    setBrowserNextFire(nextFire);
    persistBrowserReminders(`on:${browserEvery}:${nextFire}`);
    setBrowserNote("on");
  }
  function chooseBrowserEvery(hours: BrowserEveryHours) {
    setBrowserEvery(hours);
    // The old "every N hours" confirmation no longer describes the choice:
    // clear it, then re-confirm with the new spacing if reminders are on.
    if (browserOn) {
      const nextFire = Date.now() + hours * 3600000;
      setBrowserNextFire(nextFire);
      persistBrowserReminders(`on:${hours}:${nextFire}`);
      setBrowserNote("on");
    }
    else setBrowserNote(null);
  }

  const record = records.find(item => item.id === recordId);
  const provider = providers.find(item => item.id === providerId);
  const stamp = (value: string) => new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Dhaka" }).format(new Date(value));
  const grantWhat = (grant: Grant) => grant.summary
    ? `${stamp(grant.summary.occurredAt)} · ${grant.summary.fields.map(field => t(fieldLabels[field])).join(", ")}`
    : purposeLabel(grant.purpose, language);
  const shown = record ? fields.filter(field => field === "occurredAt" || (field === "mood" && record.mood) || (field === "energy" && record.energy) || (field === "activityNote" && record.activity_note) || (field === "restNote" && record.rest_note)) : [];

  // Any change to what would be shared voids the agreement: she must re-agree
  // to the new preview before "Share now" enables again. The idempotency key
  // is also dropped, since it must never be reused for a different payload.
  const resetAgreement = () => { setAgreed(false); retryAttempt.current = null; };

  async function share() {
    if (!record || !providerId || !agreed || busy || shown.length === 0) return;
    setBusy(true);
    busyRef.current = true;
    setError(null);
    try {
      // Freeze key + expiry together: a retry after a lost response sends
      // the identical payload, so the server returns the first share
      // instead of conflicting on a regenerated expiry.
      const attempt = retryAttempt.current
        ?? (retryAttempt.current = { key: crypto.randomUUID(), expiresAt: new Date(Date.now() + 14 * 86_400_000).toISOString() });
      const expiresAt = attempt.expiresAt;
      // Coordinated care request, not a bare consent grant: the request is
      // what the doctor/midwife opens in Bondhon, and its consentedRecords
      // carry exactly the fields she previewed and agreed to. A grant alone
      // never reached any provider surface.
      const response = await fetch("/api/care-requests", {
        method: "POST", credentials: "same-origin",
        headers: { "Content-Type": "application/json", Accept: "application/json", "Idempotency-Key": attempt.key },
        // Bounded: a hung request must not trap her in the dialog.
        signal: AbortSignal.timeout(30_000),
        body: JSON.stringify({
          coordination: {
            termsVersion: bondhonTermsVersion, expiresAt, allowReplies: true,
            language: language === "bn" ? "bn" : "en", accommodations: [],
            records: [{ type: "wellness_entry", id: record.id, fields: shown }],
          },
          recipientUserId: providerId,
          message: language === "bn"
            ? "আমি আমার এই সুস্থতার খোঁজখবর আপনার পর্যালোচনার জন্য শেয়ার করছি।"
            : "I am sharing this wellness check-in for your review.",
          method: "text",
          purpose: "Maternal wellness review and care coordination",
          consentGrantIds: [], reviewConfirmed: true,
        }),
      });
      if (!response.ok) { await response.json().catch(() => ({})); throw new Error("rejected"); }
      const parsed = apiSuccessSchema(supportRequestSchema).safeParse(await response.json());
      if (!parsed.success || parsed.data.data.recipientUserId !== providerId
        || parsed.data.data.consentGrantIds.length === 0)
        throw new Error("The server response did not confirm the share.");
      retryAttempt.current = null;
      const grant: Grant = { id: parsed.data.data.consentGrantIds[0], requestId: parsed.data.data.id, who: provider?.displayName ?? "", purpose: "Maternal wellness review and care coordination", expiresAt, standalone: false, summary: { occurredAt: record.occurred_at, fields: shown } };
      justSharedId.current = grant.id;
      setGrants(list => [grant, ...list.filter(item => item.id !== grant.id)]);
      setAgreed(false);
      // Stay in the dialog with an honest success state: permission was
      // created; this does not claim the provider has seen anything.
      setJustShared(grant);
      // Reconcile with the server list at once: the expiry/count shown
      // must be the server's, not this client's frozen attempt values
      // (timestamp mismatch between the dialog and "Sharing now").
      void load();
    } catch {
      setError({ en: "Sharing could not be confirmed — it may or may not have been created. Check “Sharing now” below before trying again, so you do not share twice.", bn: "শেয়ার নিশ্চিত করা যায়নি — এটি তৈরি হয়ে থাকতেও পারে, নাও পারে। আবার চেষ্টার আগে নিচে “এখন শেয়ার হচ্ছে” দেখুন, যাতে দুবার শেয়ার না হয়।" });
    } finally {
      setBusy(false);
      busyRef.current = false;
    }
  }
  async function stop(grant: Grant, quiet = false): Promise<boolean> {
    if (stopping) return false;
    setStopping(grant.id);
    try {
      if (grant.requestId) {
        // Revoke the coordinated request itself: that withdraws the
        // provider's Bondhon access (records and messages) for this share.
        const response = await fetch(`/api/care-requests/${encodeURIComponent(grant.requestId)}/revoke`, { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json", Accept: "application/json" }, signal: AbortSignal.timeout(30_000) });
        if (!response.ok) throw new Error("Revocation failed");
        const parsed = apiSuccessSchema(bondhonDetailSchema).safeParse(await response.json());
        const detail = parsed.success ? parsed.data.data : null;
        const stopped = detail !== null && detail.request.id === grant.requestId
          && (detail.grants.some(item => item.id === grant.id && item.revokedAt !== null)
            || ("coordination" in detail.request && detail.request.coordination?.revokedAt != null));
        if (!stopped) throw new Error("not confirmed");
        // Revoke the grant row too: on a database whose request-revoke
        // does not cascade to grants, the unrevoked grant kept returning
        // in the consents list after reload (count 24 -> 25) even though
        // Bondhon and the provider queue already excluded it. The consent
        // revoke is idempotent; a failure here is verified against a
        // fresh list in the catch below before anything is claimed.
        const consentResponse = await fetch(`/api/consents/${encodeURIComponent(grant.id)}/revoke`, { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json", Accept: "application/json" }, signal: AbortSignal.timeout(30_000) });
        if (!consentResponse.ok) throw new Error("grant revoke not confirmed");
        const consentParsed = apiSuccessSchema(revokeConsentResponseSchema).safeParse(await consentResponse.json());
        if (!consentParsed.success || consentParsed.data.data.id !== grant.id) throw new Error("grant revoke not confirmed");
      } else {
        const response = await fetch(`/api/consents/${encodeURIComponent(grant.id)}/revoke`, { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json", Accept: "application/json" }, signal: AbortSignal.timeout(30_000) });
        if (!response.ok) throw new Error("Revocation failed");
        const parsed = apiSuccessSchema(revokeConsentResponseSchema).safeParse(await response.json());
        if (!parsed.success || parsed.data.data.id !== grant.id) throw new Error("not confirmed");
      }
      setGrants(list => list.filter(item => item.id !== grant.id));
      setJustShared(current => (current?.id === grant.id ? null : current));
      return true;
    } catch {
      // Already stopped/expired elsewhere is the desired end state, not a
      // failure: verify against a fresh server list before reporting.
      try {
        const names = new Map(allRecipients.current.map(item => [item.id, item.displayName]));
        const fresh = await fetchAllGrants(names);
        setGrants(fresh);
        if (!fresh.some(item => item.id === grant.id)) {
          setJustShared(current => (current?.id === grant.id ? null : current));
          return true;
        }
      } catch { /* fall through to the honest error */ }
      // Bulk stop reports its own stopped/remaining summary once.
      if (!quiet) setError({ en: "Stopping could not be confirmed — it may still be sharing. Check the list, try again, or stop it in Bondhon.", bn: "বন্ধ করা নিশ্চিত করা যায়নি — শেয়ার এখনও চলতে পারে। তালিকা দেখুন, আবার চেষ্টা করুন, অথবা বন্ধনে বন্ধ করুন।" });
      return false;
    } finally {
      setStopping("");
    }
  }
  const groups = groupShares(visibleGrants);
  const bulkGroup = [...groups.sample, ...groups.unnamed];
  async function stopAllBulk() {
    if (careFailed || stoppingAll || bulkGroup.length === 0) return;
    // Exactly the labelled scope: snapshot the ids she confirmed. The
    // re-walk only verifies which of those are still active (and picks up
    // their request ids) — it must never widen the set. Two widenings bit
    // before: names were rebuilt from the record-receiver subset, so
    // CHW/supporter-named shares looked unnamed and were bulk-stopped; and
    // shares added after the label rendered joined the stop set unseen.
    const confirmedIds = new Set(bulkGroup.map(grant => grant.id));
    let targets: Grant[];
    try {
      const names = new Map(allRecipients.current.map(item => [item.id, item.displayName]));
      const fresh = await fetchAllGrants(names);
      const freshGroups = groupShares(fresh);
      targets = [...freshGroups.sample, ...freshGroups.unnamed]
        .filter(grant => confirmedIds.has(grant.id));
      setGrants(fresh);
    } catch {
      setError({ en: "Sharing could not be stopped. Try again, or stop it in Bondhon.", bn: "শেয়ার বন্ধ করা যায়নি। আবার চেষ্টা করুন, অথবা বন্ধনে বন্ধ করুন।" });
      return;
    }
    setConfirmStopAll(false);
    setStopAllResult(null);
    setError(null);
    // Confirmed shares already gone from the server list are stopped.
    let stopped = confirmedIds.size - targets.length;
    for (const grant of targets) {
      setStoppingAll({ done: stopped, total: confirmedIds.size });
      if (await stop(grant, true)) stopped += 1;
    }
    setStoppingAll(null);
    setStopAllResult({ stopped, remaining: confirmedIds.size - stopped });
    void load();
  }
  const grantRow = (grant: Grant) => (
    <div className="sw" key={grant.id}><span><b>{grant.who || (isSampleSharePurpose(grant.purpose)
      ? t({ en: "Sample / demo share", bn: "নমুনা / ডেমো শেয়ার" })
      : t({ en: "Recipient not shown", bn: "প্রাপক দেখানো হচ্ছে না" }))}</b><br />
      <span className="sm mu">{grantWhat(grant)} · {t({ en: "until", bn: "পর্যন্ত" })} {stamp(grant.expiresAt)}</span>
      {grant.standalone === true && <><br /><span className="sm mu">{t({ en: "Permission saved, but not sent to anyone yet — no Bondhon request carries it, so they cannot open it. Send it through a Bondhon request to share, or stop it here.", bn: "অনুমতি রাখা আছে, কিন্তু এখনও কাউকে পাঠানো হয়নি — বন্ধনের কোনো অনুরোধে এটি নেই, তাই তাঁরা খুলতে পারবেন না। শেয়ার করতে বন্ধনের অনুরোধে পাঠান, অথবা এখানেই বন্ধ করুন।" })}</span></>}</span>
      {confirmStopId === grant.id ? <span className="row" style={{ gap: 8, flexWrap: "wrap" }} role="group" aria-label={t({ en: "Confirm stopping this share", bn: "এই শেয়ার বন্ধ করা নিশ্চিত করুন" })}>
        <span className="sm">{t({ en: "Stop this share? It cannot be undone.", bn: "এই শেয়ার বন্ধ করবেন? এটি ফেরানো যাবে না।" })}</span>
        <button type="button" className="btn" autoFocus disabled={stopping === grant.id} onClick={() => { setConfirmStopId(null); void stop(grant); }}>{stopping === grant.id ? t({ en: "Stopping…", bn: "বন্ধ হচ্ছে…" }) : t({ en: "Yes, stop it", bn: "হ্যাঁ, বন্ধ করুন" })}</button>
        <button type="button" className="btn" onClick={() => setConfirmStopId(null)}>{t({ en: "Keep sharing", bn: "শেয়ার রাখুন" })}</button>
      </span> : <button type="button" className="btn" disabled={stopping === grant.id || stoppingAll !== null} aria-describedby={stoppingAll !== null ? `${id}-stopping-all` : undefined} onClick={() => setConfirmStopId(grant.id)}>{stopping === grant.id ? t({ en: "Stopping…", bn: "বন্ধ হচ্ছে…" }) : t({ en: "Stop sharing", bn: "শেয়ার বন্ধ করুন" })}</button>}</div>
  );
  const icon = (path: React.ReactNode) => <span className="ico"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">{path}</svg></span>;

  return (
    <section className="sec" id="share" lang={language}>
      <div className="sh"><div><h2>{t({ en: "Share and get support", bn: "শেয়ার করুন ও সহায়তা নিন" })}</h2><p>{t({ en: "Nothing leaves this page unless you choose. You can stop sharing any time.", bn: "আপনি না চাইলে কিছুই এই পাতা ছাড়ে না। যেকোনো সময় শেয়ার বন্ধ করতে পারবেন।" })}</p></div></div>
      <div className="who">
        <div>{icon(<path d="M12 21s-7-4.5-7-11a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 6.5-7 11-7 11z" />)}<b>{t({ en: "Your doctor or midwife", bn: "আপনার ডাক্তার বা মিডওয়াইফ" })}</b><p className="sm mu">{t({ en: "Share one check-in. You see exactly what they will see.", bn: "একটি খোঁজখবর শেয়ার করুন। তাঁরা ঠিক কী দেখবেন তা আপনি আগেই দেখতে পাবেন।" })}</p>
          <button type="button" className="link" ref={opener} aria-haspopup="dialog" onClick={() => { setError(null); resetAgreement(); setOpen(true); void load(); }}>{t({ en: "Choose what to share", bn: "কী শেয়ার করবেন বেছে নিন" })}</button></div>
        <div>{icon(<><circle cx="9" cy="8" r="3" /><circle cx="17" cy="9" r="2.5" /><path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6M15 20c0-2 1-3.8 3-4.6" /></>)}<b>{t({ en: "Someone close to you", bn: "আপনার কাছের কেউ" })}</b><p className="sm mu">{t({ en: "Ask a supporter to help, like reminding you to drink water.", bn: "একজন সহায়ককে বলুন সাহায্য করতে, যেমন পানি খেতে মনে করিয়ে দেওয়া।" })}</p><Link className="link" href="/app/bondhon">{t({ en: "Ask in Bondhon", bn: "বন্ধনে বলুন" })}</Link></div>
        <div>{icon(<><rect x="4" y="4" width="16" height="17" rx="2" /><path d="M8 2v4M16 2v4M4 10h16" /></>)}<b>{t({ en: "Your next visit", bn: "আপনার পরের ভিজিট" })}</b><p className="sm mu">{t({ en: "Write a wellbeing question or note for your next visit.", bn: "পরের ভিজিটের জন্য সুস্থতা নিয়ে একটি প্রশ্ন বা নোট লিখুন।" })}</p><Link className="link" href="/app/poth?tab=plan#poth-plan-questions">{t({ en: "Open visit preparation", bn: "ভিজিটের প্রস্তুতি খুলুন" })}</Link><span className="xs mu"><AiBadge>{t({ en: "AI · later", bn: "এআই · পরে" })}</AiBadge> {t({ en: "Private AI drafting is unavailable.", bn: "ব্যক্তিগত তথ্য দিয়ে এআই খসড়া এখন পাওয়া যাচ্ছে না।" })}</span></div>
      </div>
      <div className="active">
        <h3>{t({ en: "Sharing now", bn: "এখন শেয়ার হচ্ছে" })}</h3>
        <div aria-live="polite">{loading ? <p className="sm mu" role="status" style={{ padding: "10px 0" }}>{t({ en: "Loading sharing…", bn: "শেয়ারের তথ্য আনা হচ্ছে…" })}</p>
          : visibleGrants.length > 0 ? <>
              {consentsFailed && <p className="sm mu" role="alert" style={{ padding: "10px 0" }}>{t({ en: "This list could not be refreshed, so it may be behind. ", bn: "এই তালিকা হালনাগাদ করা যায়নি, তাই এটি পিছিয়ে থাকতে পারে। " })}<button type="button" className="link plain sm" onClick={() => void load()}>{t({ en: "Try again", bn: "আবার চেষ্টা করুন" })}</button></p>}
              {groups.named.length > 0 && <>
                <p className="sm" style={{ paddingTop: 10 }}><b>{t(groups.named.every(grant => grant.standalone === true) ? { en: "Permission saved for a named person — not sent yet", bn: "নাম জানা ব্যক্তির জন্য অনুমতি রাখা আছে — এখনও পাঠানো হয়নি" } : { en: "Shared with a named person", bn: "নাম জানা ব্যক্তির সাথে শেয়ার" })}</b> <span className="mu">({countWithWord(groups.named.length, t({ en: groups.named.length === 1 ? "share" : "shares", bn: "টি শেয়ার" }), language)})</span></p>
                <div className="scroll-box" role="region" tabIndex={0} aria-label={t({ en: "Shares with named people", bn: "নাম জানা ব্যক্তির সাথে শেয়ার" })}>{groupByRecipient(groups.named).map(shares => shares.length === 1 ? grantRow(shares[0]) : <details className="who-group" key={shares[0].granteeUserId ?? shares[0].who}>
                  <summary>{shares[0].who} <span className="mu">({countWithWord(shares.length, t({ en: "shares", bn: "টি শেয়ার" }), language)})</span></summary>
                  {shares.map(grantRow)}</details>)}</div>
              </>}
              {bulkGroup.length > 0 && <>
                <p className="sm" style={{ paddingTop: 10 }}><b>{careFailed ? t({ en: "Sample / demo shares and shares whose recipient could not be checked", bn: "নমুনা / ডেমো শেয়ার ও যেসব শেয়ারের প্রাপক যাচাই করা যায়নি" }) : t({ en: "Sample / demo shares and shares with no named recipient", bn: "নমুনা / ডেমো শেয়ার ও নাম জানা প্রাপক ছাড়া শেয়ার" })}</b> <span className="mu">({countWithWord(bulkGroup.length, t({ en: bulkGroup.length === 1 ? "share" : "shares", bn: "টি শেয়ার" }), language)})</span></p>
                <p className="sm mu">{careFailed
                  ? t({ en: "Your connected people could not be loaded, so recipient names may be missing here. These shares are not grouped as “no named recipient” and stopping them all at once is off until that loads — you can still stop one by one below, or try again.", bn: "আপনার সংযুক্ত ব্যক্তিদের তথ্য আনা যায়নি, তাই এখানে প্রাপকের নাম নাও থাকতে পারে। এই শেয়ারগুলোকে “নাম জানা প্রাপক নেই” বলে দল করা হচ্ছে না এবং সব একবারে বন্ধ করা বন্ধ আছে যতক্ষণ না তা আসে — নিচে একটি একটি করে বন্ধ করতে পারেন, অথবা আবার চেষ্টা করুন।" })
                  : providers.length === 0
                  ? t({ en: "No doctor or midwife is connected in Bondhon, so these shares have no named recipient here and nobody connected can open them from Bondhon. Sample shares come from demo data. You can stop them all at once, or one by one below.", bn: "বন্ধনে কোনো ডাক্তার বা মিডওয়াইফ সংযুক্ত নেই, তাই এই শেয়ারগুলোর এখানে নাম জানা প্রাপক নেই এবং সংযুক্ত কেউ বন্ধন থেকে এগুলো খুলতে পারবেন না। নমুনা শেয়ার ডেমো তথ্য থেকে আসে। সবগুলো একবারে বন্ধ করতে পারেন, অথবা নিচে একটি একটি করে।" })
                  : t({ en: "These are sample shares from demo data, or shares whose recipient is not among your connected care recipients, so no name is shown. You can stop them all at once, or one by one below.", bn: "এগুলো ডেমো তথ্যের নমুনা শেয়ার, অথবা এমন শেয়ার যার প্রাপক আপনার সংযুক্ত সেবাদাতাদের মধ্যে নেই, তাই নাম দেখানো হচ্ছে না। সবগুলো একবারে বন্ধ করতে পারেন, অথবা নিচে একটি একটি করে।" })}</p>
                {stoppingAll ? <p className="sm" role="status" id={`${id}-stopping-all`} style={{ padding: "8px 0" }}>{t({ en: `Stopping… ${shusthotaNumber(stoppingAll.done, language)} of ${shusthotaNumber(stoppingAll.total, language)} done.`, bn: `বন্ধ হচ্ছে… ${shusthotaNumber(stoppingAll.total, language)} টির মধ্যে ${shusthotaNumber(stoppingAll.done, language)} টি হয়ে গেছে।` })}</p>
                  : confirmStopAll ? <div className="row" style={{ gap: 10, flexWrap: "wrap", padding: "8px 0" }} role="group" aria-label={t({ en: "Confirm stopping these shares", bn: "এই শেয়ারগুলো বন্ধ করা নিশ্চিত করুন" })}>
                      <span className="sm">{t({ en: `Stop all ${countWithWord(bulkGroup.length, bulkGroup.length === 1 ? "share" : "shares", language)} in this group? This stops sample shares and any share whose recipient is not shown. Shares with a named person above are not touched. This cannot be undone.`, bn: `এই দলের সব ${countWithWord(bulkGroup.length, "টি শেয়ার", language)} বন্ধ করবেন? এতে নমুনা শেয়ার ও প্রাপক দেখানো হচ্ছে না এমন সব শেয়ার বন্ধ হবে। ওপরে নাম জানা ব্যক্তির শেয়ারে হাত দেওয়া হবে না। এটি ফেরানো যাবে না।` })}</span>
                      <button type="button" className="btn" ref={confirmStopAllYes} autoFocus onClick={() => void stopAllBulk()}>{t({ en: "Yes, stop them all", bn: "হ্যাঁ, সব বন্ধ করুন" })}</button>
                      <button type="button" className="btn" onClick={() => { setConfirmStopAll(false); stopAllButton.current?.focus(); }}>{t({ en: "Keep them", bn: "রেখে দিন" })}</button>
                    </div>
                  : <p style={{ padding: "8px 0" }}><button type="button" className="btn" ref={stopAllButton} disabled={careFailed} aria-describedby={careFailed ? `${id}-stopall-off` : undefined} onClick={() => { setStopAllResult(null); setConfirmStopAll(true); }}>{t({ en: `Stop all ${countWithWord(bulkGroup.length, bulkGroup.length === 1 ? "share" : "shares", language)} in this group`, bn: `এই দলের সব ${countWithWord(bulkGroup.length, "টি শেয়ার", language)} বন্ধ করুন` })}</button>{careFailed && <span className="xs mu" id={`${id}-stopall-off`} style={{ display: "block", marginTop: 4 }}>{t({ en: "Off until your connected people load, so a named person's share is never stopped by mistake.", bn: "সংযুক্ত ব্যক্তিদের তথ্য না আসা পর্যন্ত বন্ধ, যাতে নাম জানা ব্যক্তির শেয়ার ভুলে বন্ধ না হয়।" })}</span>}</p>}
                <details className="more"><summary>{t({ en: "See each share in this group", bn: "এই দলের প্রতিটি শেয়ার দেখুন" })}</summary>
                  <div className="scroll-box" role="region" tabIndex={0} aria-label={t({ en: "Shares in this group", bn: "এই দলের শেয়ার" })}>{bulkGroup.map(grantRow)}</div></details>
              </>}
            </>
          : consentsFailed ? <p className="sm mu" style={{ padding: "10px 0" }}>{t({ en: "Sharing information could not be loaded, so this may not be complete. ", bn: "শেয়ারের তথ্য আনা যায়নি, তাই এটি সম্পূর্ণ নাও হতে পারে। " })}<button type="button" className="link plain sm" onClick={() => void load()}>{t({ en: "Try again", bn: "আবার চেষ্টা করুন" })}</button></p>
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
          </span><button type="button" className="btn" onClick={() => { const start = icsFile(icsTime, icsFrequency, language); setIcsDone({ startIso: start.toISOString(), frequency: icsFrequency }); }}>{t({ en: "Get file", bn: "ফাইল নিন" })}</button></div>
        <div className="sw"><span><b>{t({ en: "Reminders in this browser", bn: "এই ব্রাউজারে রিমাইন্ডার" })}</b><br /><span className="sm mu">{t({ en: "Only while this tab is open", bn: "শুধু এই ট্যাব খোলা থাকলে" })}</span>
          <span className="opts" role="group" aria-label={t({ en: "How often", bn: "কতবার" })} style={{ marginTop: 4 }}>
            {([1, 3, 6] as const).map(hours => (
              <button key={hours} type="button" className="opt" aria-pressed={browserEvery === hours} onClick={() => chooseBrowserEvery(hours)}>{t({ en: `Every ${hours} ${hours === 1 ? "hour" : "hours"}`, bn: `প্রতি ${hours.toLocaleString("bn-BD-u-nu-beng")} ঘণ্টায়` })}</button>
            ))}
          </span>
          {(browserNote || browserSupported === false) && <span className="xs" role="status" id={`${id}-browser-reminder-note`} style={{ display: "block" }}>{browserSupported === false || browserNote === "unsupported"
            ? t({ en: "This browser does not support notifications, so this switch is off. The phone calendar file above still works.", bn: "এই ব্রাউজার নোটিফিকেশন সমর্থন করে না, তাই এই সুইচ বন্ধ আছে। ওপরের ফোনের ক্যালেন্ডার ফাইল ঠিকই চলবে।" })
            : browserNote === "busy"
            ? t({ en: "Asking the browser for permission…", bn: "ব্রাউজারের কাছে অনুমতি চাওয়া হচ্ছে…" })
            : browserNote === "off"
            ? t({ en: "Off. No reminders from this browser.", bn: "বন্ধ। এই ব্রাউজার থেকে কোনো রিমাইন্ডার আসবে না।" })
            : browserNote === "on"
            ? t({ en: `On. A quiet reminder about every ${browserEvery} ${browserEvery === 1 ? "hour" : "hours"} while this tab is open, starting from now.`, bn: `চালু। এই ট্যাব খোলা থাকলে এখন থেকে প্রায় প্রতি ${browserEvery.toLocaleString("bn-BD-u-nu-beng")} ঘণ্টায় একটি শান্ত রিমাইন্ডার।` })
            : browserNote === "timeout"
              ? t({ en: "The browser did not answer the permission request, so reminders stay off. Check the browser's site settings for notifications, then try the switch again.", bn: "ব্রাউজার অনুমতির অনুরোধের উত্তর দেয়নি, তাই রিমাইন্ডার বন্ধ থাকছে। ব্রাউজারের সাইট সেটিংসে নোটিফিকেশন দেখে আবার সুইচটি চেষ্টা করুন।" })
            : browserNote === "denied"
              ? t({ en: "The browser did not give permission, so reminders stay off.", bn: "ব্রাউজার অনুমতি দেয়নি, তাই রিমাইন্ডার বন্ধ থাকছে।" })
              : t({ en: "This browser does not support notifications.", bn: "এই ব্রাউজার নোটিফিকেশন সমর্থন করে না।" })}</span>}
          </span><Toggle on={browserOn} disabled={browserSupported === false || browserNote === "busy"} describedBy={`${id}-browser-reminder-note`} label={t({ en: "Browser reminders", bn: "ব্রাউজারে রিমাইন্ডার" })} onChange={next => void setBrowserReminders(next)} /></div>
        <p className="sm" style={{ paddingTop: 10 }}><Link href="/app/account#notifications">{t({ en: "Phone and text alerts about Bondhon are in your account settings", bn: "বন্ধনের ফোন ও এসএমএস বিজ্ঞপ্তি আপনার অ্যাকাউন্ট সেটিংসে" })}</Link></p>
      </div>
      {open && createPortal(
        <div className="sv6 share-dialog-wrap" lang={language}>
          <div className="scrim" onClick={close} aria-hidden="true" />
          <div className="drawer sheet share-dialog" ref={dialog} role="dialog" aria-modal="true" aria-labelledby={`${id}-sh`} tabIndex={-1}>
            <div className="row" style={{ justifyContent: "space-between" }}><h2 id={`${id}-sh`}>{t({ en: "Share a check-in", bn: "একটি খোঁজখবর শেয়ার করুন" })}</h2><button type="button" className="btn" disabled={busy} onClick={close}>{t({ en: "Close", bn: "বন্ধ করুন" })}</button></div>
            {justShared && <div className="note" role="status">
                <p><b>{t({ en: "Sharing permission created.", bn: "শেয়ারের অনুমতি তৈরি হয়েছে।" })}</b></p>
                <p className="sm">{justShared.who} · {grantWhat(justShared)} · {t({ en: "until", bn: "পর্যন্ত" })} {stamp(justShared.expiresAt)}. {t({ en: justShared.standalone === true ? "It has not been sent to anyone yet — no Bondhon request carries it, so they cannot open it. Send it through a Bondhon request to share. Your diary was not included." : "This does not mean they have seen it yet. Your diary was not included.", bn: justShared.standalone === true ? "এটি এখনও কাউকে পাঠানো হয়নি — বন্ধনের কোনো অনুরোধে এটি নেই, তাই তাঁরা খুলতে পারবেন না। শেয়ার করতে বন্ধনের অনুরোধে পাঠান। আপনার ডায়েরি অন্তর্ভুক্ত হয়নি।" : "এর মানে এই নয় যে তাঁরা ইতিমধ্যে দেখেছেন। আপনার ডায়েরি অন্তর্ভুক্ত হয়নি।" })}</p>
                {error && <p className="sm" role="alert" style={{ color: "var(--warn)" }}>{t(error)}</p>}
                <div className="row" style={{ gap: 10, flexWrap: "wrap" }}>
                  <button type="button" className="btn" disabled={stopping === justShared.id} onClick={() => { void stop(justShared).then(stopped => { if (stopped) close(); }); }}>{stopping === justShared.id ? t({ en: "Stopping…", bn: "বন্ধ হচ্ছে…" }) : t({ en: "Stop this sharing", bn: "এই শেয়ার বন্ধ করুন" })}</button>
                  <button type="button" className="btn p" onClick={() => { setJustShared(null); close(); }}>{t({ en: "Done", bn: "হয়ে গেছে" })}</button>
                </div>
              </div>}
            {!justShared && (loading ? <p className="note" role="status">{t({ en: "Loading your check-ins and providers…", bn: "আপনার খোঁজখবর ও সেবাদাতার তথ্য আনা হচ্ছে…" })}</p>
            : wellnessFailed && records.length === 0 ? <p className="note" role="alert">{t({ en: "Your check-ins could not be loaded, so there is nothing to choose from yet. Your existing shares below are unchanged. ", bn: "আপনার খোঁজখবর আনা যায়নি, তাই এখন বেছে নেওয়ার কিছু নেই। নিচে আপনার আগের শেয়ারগুলো অপরিবর্তিত আছে। " })}<button type="button" className="link plain sm" onClick={() => void load()}>{t({ en: "Try again", bn: "আবার চেষ্টা করুন" })}</button></p>
            : careFailed && providers.length === 0 ? <p className="note" role="alert">{t({ en: "Your connected doctor or midwife could not be loaded, so a new share cannot be set up right now. This does not mean nobody is connected. ", bn: "আপনার সংযুক্ত ডাক্তার বা মিডওয়াইফের তথ্য আনা যায়নি, তাই এখন নতুন শেয়ার সেট করা যাচ্ছে না। এর মানে এই নয় যে কেউ সংযুক্ত নেই। " })}<button type="button" className="link plain sm" onClick={() => void load()}>{t({ en: "Try again", bn: "আবার চেষ্টা করুন" })}</button></p>
            : records.length === 0 ? <div className="note"><p>{t({ en: "No check-ins saved yet. Save one first, then you can share it here.", bn: "এখনও কোনো খোঁজখবর সংরক্ষিত নেই। আগে একটি সংরক্ষণ করুন, তারপর এখানেই শেয়ার করতে পারবেন।" })}</p><a className="link" href="#checkin" onClick={close}>{t({ en: "Go to today's check-in", bn: "আজকের খোঁজখবরে যান" })}</a></div>
            : providers.length === 0 ? <div className="note">
                <p><b>{pendingProviders > 0 ? t({ en: "Your provider connection is still waiting for approval.", bn: "আপনার সেবাদাতার সংযোগ এখনও অনুমোদনের অপেক্ষায়।" }) : t({ en: "No doctor or midwife is connected yet, so there is no one to share with.", bn: "এখনও কোনো ডাক্তার বা মিডওয়াইফ সংযুক্ত নেই, তাই শেয়ার করার মতো কেউ নেই।" })}</b></p>
                <p className="sm">{visibleGrants.length > 0
                  ? t({ en: `You already have ${visibleGrants.length.toLocaleString("en-BD")} share${visibleGrants.length === 1 ? "" : "s"} or saved permission${visibleGrants.length === 1 ? "" : "s"} listed under “Sharing now” below — those stay as they are and you can stop any of them there. A new check-in share needs a connected doctor or midwife: open Bondhon, add or approve yours there, then come back and open this again.`, bn: `নিচে “এখন শেয়ার হচ্ছে”-তে আপনার ${visibleGrants.length.toLocaleString("bn-BD-u-nu-beng")} টি শেয়ার বা রাখা অনুমতি আছে — সেগুলো যেমন আছে থাকবে, চাইলে সেখান থেকে বন্ধ করতে পারবেন। নতুন খোঁজখবর শেয়ার করতে সংযুক্ত ডাক্তার বা মিডওয়াইফ লাগবে: বন্ধন খুলে সেখানে যোগ বা অনুমোদন দিয়ে ফিরে এসে আবার এটি খুলুন।` })
                  : consentsFailed
                  ? t({ en: "Your current shares could not be loaded, so this cannot say whether anything is shared. To share a check-in: open Bondhon, add or approve your doctor or midwife there, then come back and open this again.", bn: "আপনার বর্তমান শেয়ার আনা যায়নি, তাই কিছু শেয়ার হচ্ছে কি না বলা যাচ্ছে না। খোঁজখবর শেয়ার করতে: বন্ধন খুলুন, সেখানে ডাক্তার বা মিডওয়াইফ যোগ বা অনুমোদন দিয়ে ফিরে এসে আবার এটি খুলুন।" })
                  : t({ en: "Nothing has been shared. To share a check-in: open Bondhon, add or approve your doctor or midwife there, then come back to this page and open this again — you will choose exactly what they see and agree before anything is sent.", bn: "কিছুই শেয়ার হয়নি। খোঁজখবর শেয়ার করতে: বন্ধন খুলুন, সেখানে আপনার ডাক্তার বা মিডওয়াইফকে যোগ করুন বা অনুমোদন দিন, তারপর এই পাতায় ফিরে এসে আবার এটি খুলুন — কিছু পাঠানোর আগেই আপনি ঠিক বেছে নেবেন তাঁরা কী দেখবেন এবং সম্মতি দেবেন।" })}</p>
                <div className="row" style={{ gap: 10, flexWrap: "wrap" }}>
                  <Link className="btn p" href="/app/bondhon#bondhon-circle">{t({ en: "Add a provider in Bondhon", bn: "বন্ধনে সেবাদাতা যোগ করুন" })}</Link>
                  <button type="button" className="btn" onClick={() => void load()}>{t({ en: "I added one — check again", bn: "যোগ করেছি — আবার দেখুন" })}</button>
                </div>
              </div> : (
              <>
                <label className="f">{t({ en: "Which check-in", bn: "কোন খোঁজখবর" })}
                  <select value={recordId} disabled={busy} onChange={event => { setRecordId(event.target.value); resetAgreement(); }}>{records.map(item => <option key={item.id} value={item.id}>{stamp(item.occurred_at)}{item.mood && moodLabels[item.mood] ? ` · ${t(fieldLabels.mood)}: ${t(moodLabels[item.mood])}` : ""}{item.energy && energyLabels[item.energy] ? ` · ${t(fieldLabels.energy)}: ${t(energyLabels[item.energy])}` : ""}{item.activity_note ? ` · ${t(fieldLabels.activityNote)}` : ""}{item.rest_note ? ` · ${t(fieldLabels.restNote)}` : ""}</option>)}</select></label>
                <div><h3>{t({ en: "What they can see", bn: "তাঁরা কী দেখতে পাবেন" })}</h3>
                  {(Object.keys(fieldLabels) as Field[]).map(field => {
                    const present = field === "occurredAt" || Boolean(record && (field === "mood" ? record.mood : field === "energy" ? record.energy : field === "activityNote" ? record.activity_note : record.rest_note));
                    return <label className="fieldck" key={field}><input type="checkbox" checked={present && fields.includes(field)} disabled={busy || !present || field === "occurredAt"} aria-describedby={!present ? `${id}-absent-${field}` : undefined} onChange={() => { setFields(list => (list.includes(field) ? list.filter(item => item !== field) : [...list, field])); resetAgreement(); }} /> {t(fieldLabels[field])}{field === "occurredAt" ? <span className="xs mu">({t({ en: "always included", bn: "সবসময় থাকে" })})</span> : !present ? <span className="xs mu" id={`${id}-absent-${field}`}>({t({ en: "not in this check-in, so it cannot be shared", bn: "এই খোঁজখবরে নেই, তাই শেয়ার করা যাবে না" })})</span> : null}</label>;
                  })}
                  <p className="xs mu">{t({ en: "Your diary, water and habits are never included. The time is always included.", bn: "আপনার ডায়েরি, পানি ও অভ্যাস কখনো অন্তর্ভুক্ত হয় না। সময় সবসময় থাকে।" })}</p></div>
                <label className="f">{t({ en: "With", bn: "কার সাথে" })}
                  <select value={providerId} disabled={busy} onChange={event => { setProviderId(event.target.value); resetAgreement(); }}>{providers.map(item => <option key={item.id} value={item.id}>{item.displayName} · {t({ en: "connected in Bondhon", bn: "বন্ধনে সংযুক্ত" })}</option>)}</select></label>
                <div className="preview"><b>{provider?.displayName}</b> {t({ en: "will see: ", bn: "দেখবেন: " })}{shown.map(field => t(fieldLabels[field])).join(", ") || t({ en: "nothing yet", bn: "এখনও কিছু নয়" })}.
                  {record && <ul className="facts" style={{ marginTop: 6 }}>{shown.map(field => <li key={field}><b>{t(fieldLabels[field])}</b> {field === "occurredAt" ? stamp(record.occurred_at) : field === "mood" ? (record.mood && moodLabels[record.mood] ? t(moodLabels[record.mood]) : t({ en: "Recorded", bn: "লেখা আছে" })) : field === "energy" ? (record.energy && energyLabels[record.energy] ? t(energyLabels[record.energy]) : t({ en: "Recorded", bn: "লেখা আছে" })) : field === "activityNote" ? scrubFixture(record.activity_note, t({ en: "Sample record", bn: "নমুনা রেকর্ড" })) : <span style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{scrubFixture(record.rest_note, t({ en: "Sample record", bn: "নমুনা রেকর্ড" }))}</span>}</li>)}</ul>}</div>
                <label className="fieldck"><input type="checkbox" checked={agreed} disabled={busy} onChange={event => setAgreed(event.target.checked)} /> <span className="sm">{t({ en: "I allow this provider to see only what is shown above, for 14 days. I can stop it any time.", bn: "আমি এই সেবাদাতাকে ১৪ দিনের জন্য শুধু ওপরে দেখানো তথ্য দেখার অনুমতি দিচ্ছি। যেকোনো সময় বন্ধ করতে পারব।" })}</span></label>
                {error && <p className="sm" role="alert" style={{ color: "var(--warn)" }}>{t(error)}</p>}
                <button type="button" className="btn p" disabled={!agreed || busy || shown.length === 0} aria-describedby={!agreed || shown.length === 0 ? `${id}-share-why` : undefined} onClick={() => void share()}>{busy ? t({ en: "Sharing…", bn: "শেয়ার হচ্ছে…" }) : t({ en: "Share now", bn: "এখনই শেয়ার করুন" })}</button>
                {(!agreed || shown.length === 0) && <span className="xs mu" id={`${id}-share-why`}>{shown.length === 0 ? t({ en: "Choose at least one thing to share first.", bn: "আগে শেয়ার করার অন্তত একটি বিষয় বেছে নিন।" }) : t({ en: "Tick the agreement above to enable sharing.", bn: "শেয়ার চালু করতে ওপরের সম্মতিতে টিক দিন।" })}</span>}
              </>
            )) }
          </div>
        </div>,
        document.body,
      )}
    </section>
  );
}
