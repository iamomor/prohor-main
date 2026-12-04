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
const CALM_KEY = "prohor-calm-sessions-v1";
export function noteCalmSession(now = new Date()) {
  try {
    const list: unknown = JSON.parse(localStorage.getItem(CALM_KEY) ?? "[]");
    const recent = (Array.isArray(list) ? list : []).filter((d): d is string => typeof d === "string" && Date.parse(d) > now.getTime() - 7 * 86_400_000);
    localStorage.setItem(CALM_KEY, JSON.stringify([...recent, now.toISOString()].slice(-50)));
  } catch { /* counting is optional */ }
}
export function calmSessionsThisWeek(now = new Date()) {
  try {
    const list: unknown = JSON.parse(localStorage.getItem(CALM_KEY) ?? "[]");
    return (Array.isArray(list) ? list : []).filter((d) => typeof d === "string" && Date.parse(d) > now.getTime() - 7 * 86_400_000).length;
  } catch { return 0; }
}
