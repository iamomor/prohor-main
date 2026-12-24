import { educationTopics } from "../barta/education-topics";
import { localDateIn } from "./day-status";

/**
 * The baby's own records. Every function takes one baby id and reads only rows with subject "baby" and that id,
 * so a mother's measurement (including any Google Health value) or another child's row can never appear here.
 * Nothing here holds a clinical range, a score or a vaccination schedule.
 */
export type BabyRow = { id: string; subject: "mother" | "baby"; baby_id?: string | null; kind: string; value: string; unit: string | null; observed_at: string; source_note?: string | null };

export function rowsFor<T extends BabyRow>(rows: readonly T[], babyId: string) {
  return rows.filter(row => row.subject === "baby" && row.baby_id === babyId);
}

/**
 * One day's logs for one baby. A measure she did not log is null ("not logged"), never zero.
 */
export function babyDay(rows: readonly BabyRow[], babyId: string, date: string, timeZone?: string) {
  const day = rowsFor(rows, babyId).filter(row => localDateIn(Date.parse(row.observed_at), timeZone) === date);
  const sum = (kind: string, unit?: string) => {
    const items = day.filter(row => row.kind === kind && (!unit || row.unit === unit))
      .map(row => ({ row, value: Number(row.value) })).filter(item => Number.isFinite(item.value) && item.value >= 0);
    return items.length ? { entries: items.length, total: items.reduce((total, item) => total + item.value, 0) } : null;
  };
  const sleep = (() => {
    const items = day.filter(row => row.kind === "sleep" && (row.unit === "min" || row.unit === "h"))
      .map(row => ({ value: Number(row.value) * (row.unit === "h" ? 60 : 1) })).filter(item => Number.isFinite(item.value) && item.value >= 0);
    return items.length ? items.reduce((total, item) => total + item.value, 0) : null;
  })();
  const feedMin = sum("feeding", "min"), feedMl = sum("feeding", "mL");
  return {
    feedings: feedMin || feedMl ? { entries: (feedMin?.entries ?? 0) + (feedMl?.entries ?? 0), minutes: feedMin?.total ?? null, mL: feedMl?.total ?? null } : null,
    sleepMinutes: sleep,
    wet: sum("diaper_wet")?.total ?? null,
    dirty: sum("diaper_dirty")?.total ?? null,
  };
}

const newestFirst = (a: BabyRow, b: BabyRow) => b.observed_at.localeCompare(a.observed_at);

/** Clinic growth measurements she entered, newest first, with their units and dates unchanged. */
export function growthRows(rows: readonly BabyRow[], babyId: string) {
  return rowsFor(rows, babyId).filter(row => ["weight", "length", "head_circumference"].includes(row.kind)).sort(newestFirst);
}

export function milestoneRows(rows: readonly BabyRow[], babyId: string) {
  return rowsFor(rows, babyId).filter(row => row.kind === "milestone").sort(newestFirst);
}

/**
 * Official schedule status. The Bangladesh EPI schedule could not be confirmed from an official DGHS/EPI source
 * (2026-12-12), so no due dates are calculated and nothing is ever "scheduled" by PROHOR.
 */
export const EPI_SCHEDULE = { status: "pending_verification", source: null, reviewedBy: null } as const;

export type VaccineState = "recorded" | "missed" | "unknown";

/**
 * Vaccines by name as she wrote them from the card.
 * "recorded" = she entered a dose; "missed" = she noted it was missed and no later dose is recorded;
 * an unknown entry records uncertainty without discarding any previously recorded doses.
 */
export function vaccineRecords(rows: readonly BabyRow[], babyId: string) {
  const byName = new Map<string, { name: string; state: VaccineState; doses: string[]; latestOn: string }>();
  for (const row of rowsFor(rows, babyId).filter(item => item.kind === "vaccine_dose" || item.kind === "vaccine_missed" || item.kind === "vaccine_unknown").sort((a, b) => a.observed_at.localeCompare(b.observed_at))) {
    const name = row.value.trim();
    const key = name.replace(/\s+/gu, " ").toLocaleLowerCase();
    const entry = byName.get(key) ?? { name, state: "unknown" as VaccineState, doses: [], latestOn: row.observed_at };
    entry.latestOn = row.observed_at;
    entry.state = row.kind === "vaccine_dose" ? "recorded" : row.kind === "vaccine_missed" ? "missed" : "unknown";
    if (row.kind === "vaccine_dose") entry.doses.push(row.observed_at);
    byName.set(key, entry);
  }
  return [...byName.values()];
}

/** Reviewed newborn questions that already exist in Barta. Links send no record. */
export const newbornQuestions = ["newborn", "breastfeeding", "milkSupply", "babySleep", "babyCrying", "babyHygiene"] as const satisfies readonly (keyof typeof educationTopics)[];
export function newbornQuestionHref(key: (typeof newbornQuestions)[number], bn: boolean) {
  const question = educationTopics[key];
  return { text: bn ? question.bn : question.en, href: `/app/ask?q=${encodeURIComponent(bn ? question.bn : question.en)}` };
}
