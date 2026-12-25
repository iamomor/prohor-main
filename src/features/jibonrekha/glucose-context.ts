/** Glucose measurement context (fasting / after meal / random).
 *
 * Persisted through the existing provenance path: the observation's
 * `source_note` column, which jr_save already stores and the account GET
 * already returns — no schema change, so saving works before any new
 * migration. The stored value is a machine marker, never shown raw; every
 * display goes through glucoseContextLabel. A correction keeps the marker
 * once migration 20261225100000 is applied (until then the corrected row
 * falls back to "Corrected by record owner" and the original row in the
 * version history still carries the context). */

export const glucoseContexts = ["fasting", "after_meal", "random"] as const;
export type GlucoseContext = (typeof glucoseContexts)[number];

const markerPrefix = "glucose-context:";

/** source_note value for a chosen context, or null when none was chosen. */
export function glucoseContextNote(context: string | null | undefined): string | null {
  return glucoseContexts.includes(context as GlucoseContext) ? `${markerPrefix}${context}` : null;
}

/** Context stored on an observation row, or null when not recorded. Only
 * glucose rows carry it; other kinds' source notes are provenance text. */
export function glucoseContextOf(item: { kind: string; source_note?: string | null }): GlucoseContext | null {
  if (item.kind !== "glucose" || !item.source_note?.startsWith(markerPrefix)) return null;
  const context = item.source_note.slice(markerPrefix.length);
  return glucoseContexts.includes(context as GlucoseContext) ? (context as GlucoseContext) : null;
}

const labels: Record<GlucoseContext, [string, string]> = {
  fasting: ["Fasting (empty stomach)", "খালি পেটে"],
  after_meal: ["After a meal", "খাবারের পর"],
  random: ["Any time (random)", "যেকোনো সময়"],
};

export function glucoseContextLabel(context: GlucoseContext, bangla = true): string {
  return labels[context][bangla ? 1 : 0];
}

/** " · খালি পেটে" suffix for an existing label line, or "" when unrecorded. */
export function glucoseContextSuffix(item: { kind: string; source_note?: string | null }, bangla = true): string {
  const context = glucoseContextOf(item);
  return context ? ` · ${glucoseContextLabel(context, bangla)}` : "";
}
