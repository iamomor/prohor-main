/** Demo/synthetic identity detection for Jibonrekha records.
 *
 * There is no per-record demo flag to prefer: `pregnancy_records.data_mode`
 * and `baby_records.data_mode` are constrained to 'synthetic' for every row
 * (20261118020000_private_records.sql), so that column cannot tell a seeded
 * record from a mother's own. Detection therefore uses, in order:
 *   1. `source_note` markers where the table has one (pregnancies and
 *      observations do; baby_records has no source_note column), and
 *   2. the label markers the seeders actually write — "(demo)" /
 *      "(synthetic)" / "SHOWCASE" from scripts/demo/showcase-fill.sql and
 *      src/features/shusthota/demo/shusthota-demo.json, plus a leading
 *      "ডেমো:" / standalone "নমুনা" for Bangla-labelled fixtures.
 * Markers are anchored (parenthesised, leading, or standalone) so an
 * ordinary name that merely contains these letters is not labelled demo. */

const labelMarkers = [
  /\((?:demo|synthetic|showcase)\)/i,
  /\bshowcase\b/i,
  /^\s*(?:demo|synthetic)\b/i,
  /^\s*ডেমো\s*[:：]/u,
  /(?:^|[\s(·/-])নমুনা(?:$|[\s)·/-])/u,
];

const sourceNoteMarkers = [
  /synthetic showcase fixture/i,
  /demo record for testing/i,
  /\bshowcase\b/i,
  /^\s*(?:demo|synthetic)\b/i,
];

export function isDemoIdentityLabel(label: string | null | undefined): boolean {
  return Boolean(label) && labelMarkers.some((marker) => marker.test(label as string));
}

export function isDemoSourceNote(note: string | null | undefined): boolean {
  return Boolean(note) && sourceNoteMarkers.some((marker) => marker.test(note as string));
}

export function isDemoPregnancy(pregnancy: { label: string; source_note?: string | null }): boolean {
  return isDemoSourceNote(pregnancy.source_note) || isDemoIdentityLabel(pregnancy.label);
}

/** baby_records has no source_note column, so the seeded label is the only marker. */
export function isDemoBaby(baby: { label: string }): boolean {
  return isDemoIdentityLabel(baby.label);
}

/** Chip text shown next to a demo pregnancy/baby, in the existing limited-tag style. */
export function demoTagText(bangla: boolean): string {
  return bangla ? "নমুনা তথ্য" : "Demo data";
}

/** Label with an explicit demo mark for places that can only show text
 * (<option>, print rows, summaries). Adds nothing when the label already
 * says it in the reader's language, and nothing for real records. */
export function withDemoMark(label: string, bangla: boolean, demo = isDemoIdentityLabel(label)): string {
  if (!demo) return label;
  if (bangla) return /নমুনা|ডেমো/u.test(label) ? label : `${label} · নমুনা`;
  return /demo|synthetic|showcase/i.test(label) ? label : `${label} · demo`;
}

const dayMs = 86_400_000;
const dayOf = (value: string | null | undefined): number | null => {
  if (!value || !/^\d{4}-\d{2}-\d{2}/u.test(value)) return null;
  const time = Date.parse(`${value.slice(0, 10)}T00:00:00Z`);
  return Number.isFinite(time) ? time : null;
};

/** True when a recorded birth ended this pregnancy: a baby linked to it, or
 * an unlinked baby born after this pregnancy began (same dating rule as
 * stageOn: entered due date first, then LMP + 280). A new pregnancy that
 * began after that birth is not ended by it. */
export function pregnancyEndedByBirth(
  pregnancy: { id: string; estimated_due_date?: string | null; last_menstrual_period_date?: string | null },
  babies: readonly { pregnancy_id: string | null; birth_date: string | null }[],
  today: string,
): boolean {
  const on = dayOf(today);
  if (on === null) return false;
  const due = dayOf(pregnancy.estimated_due_date);
  const lmp = dayOf(pregnancy.last_menstrual_period_date);
  const end = due ?? (lmp === null ? null : lmp + 280 * dayMs);
  const start = end === null ? null : end - 280 * dayMs;
  return babies.some((baby) => {
    const birth = dayOf(baby.birth_date);
    if (birth === null || birth > on) return false;
    if (baby.pregnancy_id === pregnancy.id) return true;
    return start !== null && start <= birth;
  });
}

/** Display label for a pregnancy record. A seeded "Current pregnancy
 * (demo)" must not keep calling itself current after the birth: once a
 * recorded birth ended it, it reads as the pregnancy before birth, with
 * the demo mark kept honest. Her own label wording is otherwise untouched. */
export function pregnancyDisplayLabel(
  label: string,
  bangla: boolean,
  options: { demo?: boolean; ended?: boolean; markDemo?: boolean } = {},
): string {
  const demo = options.demo ?? isDemoIdentityLabel(label);
  let shown = label;
  if (options.ended) {
    if (/^\s*current pregnancy\b/iu.test(label)) {
      shown = label.replace(/^\s*current pregnancy\b/iu, bangla ? "জন্মের আগের গর্ভকাল" : "Pregnancy before birth");
    } else if (/^\s*বর্তমান গর্ভকাল/u.test(label)) {
      shown = label.replace(/^\s*বর্তমান গর্ভকাল/u, "জন্মের আগের গর্ভকাল");
    }
  }
  return options.markDemo === false ? shown : withDemoMark(shown, bangla, demo);
}
