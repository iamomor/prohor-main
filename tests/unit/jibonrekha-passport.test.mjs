import test from "node:test";
import assert from "node:assert/strict";
import { register } from "node:module";

// Source files use extension-less relative imports (bundler resolution); let Node resolve them in this test.
register("data:text/javascript," + encodeURIComponent(`export async function resolve(s, c, next) {
  try { return await next(s, c); } catch (e) { if (s.startsWith(".") && !/\\.[a-z]+$/.test(s)) return next(s + ".ts", c); throw e; } }`));
const { buildPassport, emptyPassportChoice, isEmptyPassport, passportShareDraft } = await import("../../src/features/jibonrekha/care-plan/passport.ts");
const { emptyPlan } = await import("../../src/features/jibonrekha/care-plan/birth-plan.ts");

const o = (id, source, verification, kind = "weight", value = "61", unit = "kg") => ({ id, subject: "mother", kind, value, unit, observed_at: "2026-12-05T08:00:00+06:00", source, verification });
const records = {
  pregnancies: [{ id: "p1", label: "Synthetic pregnancy", estimated_due_date: "2027-03-20", last_menstrual_period_date: "2026-06-13" }],
  observations: [o("a", "self_reported", "self_reported"), o("b", "document_extracted", "pending", "glucose", "5.1", "mmol/L"), o("g", "google", "device", "steps", "4620", "steps")],
  visits: [{ id: "v1", subject: "mother", occurred_at: "2026-11-20T10:00:00+06:00", place_note: "Synthetic clinic", note: "private note" }, { id: "v2", subject: "baby", occurred_at: "2026-11-21T10:00:00+06:00", place_note: "x", note: null }],
};
const plan = emptyPlan();
plan.items.companion = { status: "completed", text: "Synthetic sister", updatedAt: null, amount: null };
plan.items.contacts = { status: "planned", text: "Synthetic neighbour 01700000000", updatedAt: null, amount: null };
const ctx = { now: new Date("2026-12-11T09:00:00Z"), pregnancyId: "p1", stage: "24 weeks", plan, facility: "Synthetic hospital", transport: "Synthetic driver" };

test("empty choice gives an empty passport with only the generated date", () => {
  const d = buildPassport(records, emptyPassportChoice(), ctx);
  assert.equal(isEmptyPassport(d), true);
  assert.equal(d.generatedAt, "2026-12-11T09:00:00.000Z");
});

test("ticked rows without their section switched on stay out (field-level and section-level both required)", () => {
  const d = buildPassport(records, { ...emptyPassportChoice(), observations: ["a", "b"], visits: ["v1"], name: "Synthetic Mother", questions: ["Q?"] }, ctx);
  assert.equal(isEmptyPassport(d), true);
});

test("selected sections appear verbatim; device, baby and unticked rows never do", () => {
  const sections = { profile: true, pregnancy: true, measurements: true, reports: true, visits: true, birthPlan: true, contacts: true, questions: true, medicines: true };
  const d = buildPassport(records, { ...emptyPassportChoice(), sections, observations: ["a", "b", "g"], visits: ["v1", "v2"], name: " Synthetic Mother ", medicines: "Iron", allergies: "None known", questions: [" Q1 ", ""] }, ctx);
  assert.equal(d.name, "Synthetic Mother");
  assert.deepEqual(d.pregnancy, { label: "Synthetic pregnancy", dueDate: "2027-03-20", lmp: "2026-06-13", stage: "24 weeks" });
  assert.deepEqual(d.measurements.map(l => [l.value, l.unit, l.provenance]), [["61", "kg", "self_reported"]]);
  assert.deepEqual(d.reports.map(l => l.provenance), ["extracted_unverified"]);
  assert.equal(d.excludedDevice, 1);
  assert.deepEqual(d.visits, [{ id: "v1", at: "2026-11-20T10:00:00+06:00", place: "Synthetic clinic", pregnancyLabel: null }]);
  assert.ok(!JSON.stringify(d).includes("private note"), "visit notes are never copied");
  assert.equal(d.medicines, null, "medicines need confirmation");
  assert.equal(d.birthPlan.facility, "Synthetic hospital");
  assert.deepEqual(d.birthPlan.items.map(i => i.id), ["companion"]);
  assert.equal(d.contacts, "Synthetic neighbour 01700000000");
  assert.deepEqual(d.questions, ["Q1"]);
});

test("confirmed medicines and allergies appear; share draft always requires consent", () => {
  const d = buildPassport(records, { ...emptyPassportChoice(), sections: { medicines: true }, medicines: "Iron", allergies: "Penicillin (synthetic)", medicinesConfirmed: true }, ctx);
  assert.deepEqual([d.medicines, d.allergies], ["Iron", "Penicillin (synthetic)"]);
  assert.equal(passportShareDraft(d).requiresConsent, true);
});

test("missing pregnancy id gives no pregnancy section", () => {
  assert.equal(buildPassport(records, { ...emptyPassportChoice(), sections: { pregnancy: true } }, { ...ctx, pregnancyId: "gone" }).pregnancy, null);
});
