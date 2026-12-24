/** Maternal Care Passport: a read model assembled at print time from records she already has.
 * It stores nothing, fetches nothing and has no URL of its own; every section is opt-in. */
import { buildSummary, emptyChoice, pregnancyLabelOf, type SummaryLine } from "./visit-prep";
import { planItems, type BirthPlan, type PlanItemId } from "./birth-plan";

type Rec = {
  pregnancies: { id: string; label: string; estimated_due_date: string | null; last_menstrual_period_date: string | null }[];
  observations: { id: string; subject: "mother" | "baby"; pregnancy_id?: string | null; kind: string; value: string; unit: string | null; observed_at: string; source: string; verification: string }[];
  visits: { id: string; subject: "mother" | "baby"; pregnancy_id?: string | null; occurred_at: string; place_note: string | null; note: string | null }[];
  corrections?: { old_observation_id: string }[];
};
export const passportSections = ["profile", "pregnancy", "measurements", "reports", "visits", "medicines", "birthPlan", "contacts", "questions"] as const;
export type PassportSection = (typeof passportSections)[number];

export type PassportChoice = {
  sections: Partial<Record<PassportSection, boolean>>;
  observations: string[];
  visits: string[];
  name: string; // typed by her; not read from the account
  medicines: string; allergies: string; medicinesConfirmed: boolean;
  questions: string[];
};
export const emptyPassportChoice = (): PassportChoice => ({ sections: {}, observations: [], visits: [], name: "", medicines: "", allergies: "", medicinesConfirmed: false, questions: [] });

export type PassportDocument = {
  generatedAt: string;
  name: string | null;
  pregnancy: { label: string; dueDate: string | null; lmp: string | null; stage: string | null } | null;
  measurements: SummaryLine[];
  reports: SummaryLine[];
  visits: { id: string; at: string; place: string | null; pregnancyLabel: string | null }[];
  medicines: string | null; allergies: string | null;
  birthPlan: { facility: string | null; transport: string | null; items: { id: PlanItemId; status: string; text: string; amount: number | null }[] } | null;
  contacts: string | null;
  questions: string[];
  excludedDevice: number;
};

const on = (c: PassportChoice, s: PassportSection) => c.sections[s] === true;
const clip = (v: string, n: number) => v.trim().slice(0, n) || null;

export function buildPassport(records: Rec, choice: PassportChoice, ctx: {
  now: Date; pregnancyId: string | null; stage: string | null; plan: BirthPlan; facility?: string; transport?: string;
}): PassportDocument {
  const obs = buildSummary(records, { ...emptyChoice(), observations: choice.observations, includeStage: false }, { visitDate: null, stage: null });
  const pregnancy = on(choice, "pregnancy") ? records.pregnancies.find(p => p.id === ctx.pregnancyId) ?? null : null;
  const visitIds = new Set(choice.visits);
  const planned = planItems.filter(id => id !== "contacts" && id !== "questions")
    .map(id => ({ id, status: ctx.plan.items[id].status, text: ctx.plan.items[id].text.trim(), amount: ctx.plan.items[id].amount }))
    .filter(item => item.text || item.amount !== null || item.status !== "not_prepared");
  return {
    generatedAt: ctx.now.toISOString(),
    name: on(choice, "profile") ? clip(choice.name, 120) : null,
    pregnancy: pregnancy ? { label: pregnancy.label, dueDate: pregnancy.estimated_due_date, lmp: pregnancy.last_menstrual_period_date, stage: ctx.stage } : null,
    measurements: on(choice, "measurements") ? obs.measurements : [],
    reports: on(choice, "reports") ? obs.reports : [],
    visits: on(choice, "visits") ? records.visits.filter(v => v.subject === "mother" && visitIds.has(v.id))
      .sort((a, b) => b.occurred_at.localeCompare(a.occurred_at)).map(v => ({ id: v.id, at: v.occurred_at, place: v.place_note, pregnancyLabel: pregnancyLabelOf(records, v.pregnancy_id) })) : [],
    medicines: on(choice, "medicines") && choice.medicinesConfirmed ? clip(choice.medicines, 1500) : null,
    allergies: on(choice, "medicines") && choice.medicinesConfirmed ? clip(choice.allergies, 600) : null,
    birthPlan: on(choice, "birthPlan") ? { facility: ctx.facility ?? null, transport: ctx.transport ?? null, items: planned } : null,
    contacts: on(choice, "contacts") ? clip(ctx.plan.items.contacts.text, 600) : null,
    questions: on(choice, "questions") ? choice.questions.map(q => q.trim().slice(0, 300)).filter(Boolean).slice(0, 15) : [],
    excludedDevice: obs.excludedDevice,
  };
}

export const isEmptyPassport = (d: PassportDocument) => !d.name && !d.pregnancy && !d.measurements.length && !d.reports.length && !d.visits.length
  && !d.medicines && !d.allergies && !d.birthPlan && !d.contacts && !d.questions.length;

/** Future Bondhon sharing hook: the exact payload that could be shared, built from the reviewed document.
 * Not sent anywhere today; sharing must go through Bondhon consent with a named recipient and expiry. */
export type PassportShareDraft = { kind: "care-passport"; version: 1; document: PassportDocument; requiresConsent: true };
export const passportShareDraft = (document: PassportDocument): PassportShareDraft => ({ kind: "care-passport", version: 1, document, requiresConsent: true });
