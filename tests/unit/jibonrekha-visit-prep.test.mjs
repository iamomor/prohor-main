import test from "node:test";
import assert from "node:assert/strict";
import { buildSummary, emptyChoice, provenanceOf, selectable } from "../../src/features/jibonrekha/care-plan/visit-prep.ts";

const obs = (id, source, verification, extra = {}) => ({ id, subject: "mother", kind: "bp_systolic", value: "118", unit: "mmHg", observed_at: `2026-12-0${id.length}T08:00:00+06:00`, source, verification, ...extra });
const records = { observations: [
  obs("a", "self_reported", "self_reported"),
  obs("bb", "document_extracted", "user_verified", { kind: "hemoglobin", value: "10.9", unit: "g/dL" }),
  obs("ccc", "document_extracted", "pending", { kind: "glucose", value: "5.1", unit: "mmol/L" }),
  obs("dddd", "google", "device", { kind: "steps", value: "4620", unit: "steps" }),
  obs("eeeee", "self_reported", "self_reported", { subject: "baby", kind: "weight" }),
  obs("ffffff", "clinician_confirmed", "clinician_confirmed", { kind: "weight", value: "61.2", unit: "kg" }),
] };

test("provenance keeps the four kinds apart and unverified OCR is never verified", () => {
  assert.equal(provenanceOf({ source: "self_reported", verification: "x" }), "self_reported");
  assert.equal(provenanceOf({ source: "document_extracted", verification: "pending" }), "extracted_unverified");
  assert.equal(provenanceOf({ source: "document_extracted", verification: "user_verified" }), "extracted_verified");
  assert.equal(provenanceOf({ source: "clinician_confirmed", verification: "clinician_confirmed" }), "clinician_confirmed");
  assert.equal(provenanceOf({ source: "clinician_confirmed", verification: "pending" }), "unknown");
  assert.equal(provenanceOf({ source: "google", verification: "device" }), "device");
});

test("nothing ticked gives an empty summary (deselection, partial info)", () => {
  const s = buildSummary(records, emptyChoice(), { visitDate: null, stage: "24 weeks" });
  assert.deepEqual([s.measurements, s.reports, s.questions], [[], [], []]);
  assert.equal(s.symptoms, null);
  assert.equal(s.medicines, null);
  assert.equal(s.stage, "24 weeks");
});

test("only ticked mother rows appear, verbatim, split by provenance; device and baby rows excluded", () => {
  const s = buildSummary(records, { ...emptyChoice(), observations: ["a", "bb", "ccc", "dddd", "eeeee", "ffffff", "missing-id"] }, { visitDate: "2026-12-20", stage: null });
  assert.deepEqual(s.measurements.map(l => l.id), ["ffffff", "a"]);
  assert.deepEqual(s.reports.map(l => [l.id, l.value, l.unit, l.provenance]), [["ccc", "5.1", "mmol/L", "extracted_unverified"], ["bb", "10.9", "g/dL", "extracted_verified"]]);
  assert.equal(s.excludedDevice, 1);
  assert.ok(!JSON.stringify(s).includes("4620"));
});

test("medicines appear only when confirmed; blank questions dropped; stage can be left out", () => {
  const s = buildSummary(records, { ...emptyChoice(), medicines: "Iron tablet (synthetic)", questions: [" Is this normal? ", "  "], includeStage: false }, { visitDate: null, stage: "24 weeks" });
  assert.equal(s.medicines, null);
  assert.deepEqual(s.questions, ["Is this normal?"]);
  assert.equal(s.stage, null);
  assert.equal(buildSummary(records, { ...emptyChoice(), medicines: "Iron", medicinesConfirmed: true }, { visitDate: null, stage: null }).medicines, "Iron");
});

test("selectable list hides device and baby rows", () => {
  assert.deepEqual(selectable(records).map(o => o.id), ["ffffff", "ccc", "bb", "a"]);
});
