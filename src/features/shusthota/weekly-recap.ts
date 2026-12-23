import { deviceKey, ensureDeviceOwner } from "./device-prefs";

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
const unverifiedSessions: string[] = [];
const recentOnly = (list: unknown, now: Date) =>
  (Array.isArray(list) ? list : []).filter((d): d is string => typeof d === "string" && Date.parse(d) > now.getTime() - 7 * 86_400_000);
export function noteCalmSession(now = new Date()) {
  void ensureDeviceOwner();
  const key = deviceKey(CALM_KEY);
  if (!key) {
    unverifiedSessions.push(now.toISOString());
    return;
  }
  try {
    const recent = recentOnly(JSON.parse(localStorage.getItem(key) ?? "[]"), now);
    localStorage.setItem(key, JSON.stringify([...recent, now.toISOString()].slice(-50)));
  } catch { /* counting is optional */ }
}
export function calmSessionsThisWeek(now = new Date()) {
  void ensureDeviceOwner();
  const key = deviceKey(CALM_KEY);
  let stored = 0;
  if (key) {
    try {
      stored = recentOnly(JSON.parse(localStorage.getItem(key) ?? "[]"), now).length;
    } catch { stored = 0; }
  }
  return stored + recentOnly(unverifiedSessions, now).length;
}
