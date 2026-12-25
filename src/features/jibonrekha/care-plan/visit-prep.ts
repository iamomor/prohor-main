import { isDemoPregnancy, pregnancyDisplayLabel, pregnancyEndedByBirth } from "../demo-identity.ts";

/** Smart visit preparation: a deterministic read model over the mother's own records.
 * Nothing here stores records again or sends anything anywhere; the summary is built only
 * from rows she ticked, with values, units, dates and provenance copied as they are. */
import { glucoseContextOf, type GlucoseContext } from "../glucose-context.ts";

export type Provenance = "self_reported" | "extracted_unverified" | "extracted_verified" | "clinician_confirmed" | "clinician_entered" | "device" | "unknown";

type RecordObservation = { id: string; subject: "mother" | "baby"; pregnancy_id?: string | null; kind: string; value: string; unit: string | null; observed_at: string; source: string; verification: string; source_note?: string | null };
/** Corrections and pregnancies ride along when the caller has them (AccountRecordsData does):
 * superseded rows must never be picked or printed, and each row keeps its pregnancy label. */
export type PrepRecords = { observations: RecordObservation[]; corrections?: { old_observation_id: string }[]; pregnancies?: { id: string; label: string; source_note?: string | null; estimated_due_date?: string | null; last_menstrual_period_date?: string | null }[]; babies?: { pregnancy_id: string | null; birth_date: string | null }[] };
const supersededIds = (records: PrepRecords) => new Set((records.corrections ?? []).map(c => c.old_observation_id));
export const pregnancyLabelOf = (records: PrepRecords, pregnancyId: string | null | undefined): string | null => {
  const pregnancy = pregnancyId ? records.pregnancies?.find(p => p.id === pregnancyId) : undefined;
  if (!pregnancy) return null;
  // A seeded pregnancy keeps its label in summaries/print, marked as demo;
  // after a recorded birth it no longer calls itself "current".
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dhaka" }).format(new Date());
  return pregnancyDisplayLabel(pregnancy.label, true, {
    demo: isDemoPregnancy(pregnancy),
    ended: pregnancyEndedByBirth(pregnancy, records.babies ?? [], today),
  });
};

export function provenanceOf(item: { source: string; verification: string }): Provenance {
  if (item.source === "self_reported") return "self_reported";
  if (item.source === "document_extracted" || item.source === "extracted") return item.verification === "user_verified" ? "extracted_verified" : "extracted_unverified";
  if (item.source === "clinician_confirmed" && item.verification === "clinician_confirmed") return "clinician_confirmed";
  if (item.source === "clinician_entered") return "clinician_entered";
  if (item.source === "google" || item.source.startsWith("device")) return "device";
  return "unknown";
}

/** Device (Google Health) data never goes into a printable or shareable summary by default. */
export const exportable = (p: Provenance) => p !== "device";

export type VisitChoice = {
  observations: string[]; // observation ids she ticked
  symptoms: string;
  medicines: string;
  medicinesConfirmed: boolean;
  questions: string[];
  includeStage: boolean;
};
export const emptyChoice = (): VisitChoice => ({ observations: [], symptoms: "", medicines: "", medicinesConfirmed: false, questions: [], includeStage: true });

export type SummaryLine = { id: string; kind: string; value: string; unit: string; observedAt: string; provenance: Provenance; pregnancyLabel: string | null; glucoseContext: GlucoseContext | null };
export type VisitSummary = {
  visitDate: string | null;
  stage: string | null;
  measurements: SummaryLine[]; // self-reported and clinician values
  reports: SummaryLine[]; // values from Bujhi reports, verified or marked unverified
  symptoms: string | null;
  medicines: string | null; // only when she confirmed them
  questions: string[];
  excludedDevice: number; // ticked device rows that were left out
};

/** Builds the summary from ticked rows only; values and units are copied verbatim, never recalculated. */
export function buildSummary(records: PrepRecords, choice: VisitChoice, ctx: { visitDate: string | null; stage: string | null }): VisitSummary {
  const ticked = new Set(choice.observations);
  const superseded = supersededIds(records);
  const lines = records.observations.filter(o => o.subject === "mother" && ticked.has(o.id) && !superseded.has(o.id))
    .map(o => ({ id: o.id, kind: o.kind, value: o.value, unit: o.unit ?? "", observedAt: o.observed_at, provenance: provenanceOf(o), pregnancyLabel: pregnancyLabelOf(records, o.pregnancy_id), glucoseContext: glucoseContextOf(o) }))
    .sort((a, b) => b.observedAt.localeCompare(a.observedAt));
  const kept = lines.filter(line => exportable(line.provenance));
  const fromReport = (p: Provenance) => p === "extracted_verified" || p === "extracted_unverified";
  const text = (v: string) => v.trim().slice(0, 1500) || null;
  return {
    visitDate: ctx.visitDate,
    stage: choice.includeStage ? ctx.stage : null,
    measurements: kept.filter(line => !fromReport(line.provenance)),
    reports: kept.filter(line => fromReport(line.provenance)),
    symptoms: text(choice.symptoms),
    medicines: choice.medicinesConfirmed ? text(choice.medicines) : null,
    questions: choice.questions.map(q => q.trim().slice(0, 300)).filter(Boolean).slice(0, 15),
    excludedDevice: lines.length - kept.length,
  };
}

/** Observations she may pick: her own (mother) rows, newest first, device rows left out of the list. */
export function selectable(records: PrepRecords) {
  const superseded = supersededIds(records);
  return records.observations.filter(o => o.subject === "mother" && !superseded.has(o.id) && exportable(provenanceOf(o))).sort((a, b) => b.observed_at.localeCompare(a.observed_at));
}
