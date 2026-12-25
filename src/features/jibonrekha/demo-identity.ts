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
