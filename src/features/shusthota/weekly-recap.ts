import { deviceKey, deviceOwnerId, ensureDeviceOwner } from "./device-prefs";

// Shusthota V3: a gentle weekly recap from counts only. No model, no judgement, no comparison.
const toBnDigits = (n: number) => String(n).replace(/\d/gu, (d) => "০১২৩৪৫৬৭৮৯"[Number(d)]);

export function weeklyRecap(c: { days: number; rest: number; calm: number }, lang: "bn" | "en") {
  if (c.days === 0) return null; // nothing written = nothing said
  if (lang === "bn") {
    return [`এই সপ্তাহে আপনি ${toBnDigits(c.days)} দিন লিখেছেন।`,
      c.rest ? `${toBnDigits(c.rest)} বার বিশ্রামের কথা লিখেছেন।` : "",
      c.calm ? `${toBnDigits(c.calm)} বার নিজের জন্য সময় নিয়েছেন।` : ""].filter(Boolean).join(" ");
  }
  return [`This week you wrote on ${c.days} ${c.days === 1 ? "day" : "days"}.`,
    c.rest ? `You wrote about rest ${c.rest === 1 ? "once" : `${c.rest} times`}.` : "",
    c.calm ? `You took time for yourself ${c.calm === 1 ? "once" : `${c.calm} times`}.` : ""].filter(Boolean).join(" ");
}

// "Five minutes for me" sessions, counted on this device only (dates, never content).
// Stored under a key namespaced to the signed-in user (see device-prefs), so a
// different user of this browser neither sees nor adds to the count. Sessions
// taken before identity is verified (e.g. the public calm page) are counted in
// memory for this visit only and are never persisted or attributed to whoever
// signs in afterwards.
const CALM_KEY = "prohor-calm-sessions-v1";
/** Fired after a session is counted, so every count on the page updates at once. */
export const CALM_COUNT_CHANGED = "prohor-shusthota-calm-count-changed";
const unverifiedSessions: string[] = [];
// Sessions counted this visit, tagged with the owner they belong to and
// included (deduped against storage) only for that same owner, so the
// visible count updates at once but never leaks across an account switch
// on a shared device. Unverified sessions (owner null) count only while
// still unverified, never for whoever signs in afterwards.
const visitSessions: { stamp: string; owner: string | null }[] = [];
const recentOnly = (list: unknown, now: Date) =>
  (Array.isArray(list) ? list : []).filter((d): d is string => typeof d === "string" && Date.parse(d) > now.getTime() - 7 * 86_400_000);
/**
 * Count one finished session and return the new weekly count, so the
 * confirmation and the count she sees always agree. The write is read
 * back: if storage silently refuses it (quota, private mode), the session
 * is kept in memory for this visit instead of vanishing from the count.
 */
export function noteCalmSession(now = new Date()): number {
  void ensureDeviceOwner();
  const stamp = now.toISOString();
  const key = deviceKey(CALM_KEY);
  let persisted = false;
  if (key) {
    try {
      const recent = recentOnly(JSON.parse(localStorage.getItem(key) ?? "[]"), now);
      const next = [...recent, stamp].slice(-50);
      localStorage.setItem(key, JSON.stringify(next));
      const readBack: unknown = JSON.parse(localStorage.getItem(key) ?? "[]");
      persisted = Array.isArray(readBack) && readBack.includes(stamp);
    } catch { persisted = false; }
  }
  visitSessions.push({ stamp, owner: deviceOwnerId() });
  if (!persisted) unverifiedSessions.push(stamp);
  const count = calmSessionsThisWeek(now);
  try { window.dispatchEvent(new CustomEvent(CALM_COUNT_CHANGED, { detail: { count } })); } catch { /* no window */ }
  return count;
}
export function calmSessionsThisWeek(now = new Date()) {
  void ensureDeviceOwner();
  const key = deviceKey(CALM_KEY);
  let stored: string[] = [];
  if (key) {
    try {
      stored = recentOnly(JSON.parse(localStorage.getItem(key) ?? "[]"), now);
    } catch { stored = []; }
  }
  const mine = visitSessions.filter(session => session.owner === deviceOwnerId()).map(session => session.stamp);
  return new Set([...stored, ...recentOnly(mine, now)]).size;
}
