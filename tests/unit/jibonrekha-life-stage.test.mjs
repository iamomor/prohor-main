// Synthetic records only (no real people or health data).
import { test } from "node:test";
import assert from "node:assert/strict";
import { fieldState, fieldsFor, stageFields, stageOn } from "../../src/features/jibonrekha/life-stage.ts";

const preg = { id: "p1", estimated_due_date: "2027-03-01", last_menstrual_period_date: null }; // starts 2026-05-25
const baby = { id: "b1", pregnancy_id: "p1", birth_date: "2027-02-20" };
const ids = result => fieldsFor(result).map(field => field.id);

test("before pregnancy: no records gives general fields with optional cycle notes", () => {
    const result = stageOn("2026-04-01", { pregnancies: [preg], babies: [] });
    assert.equal(result.stage, "before_pregnancy");
    assert.ok(ids(result).includes("cycle"));
    assert.ok(ids(result).includes("history"));
    assert.ok(!ids(result).includes("blood_pressure"));
    assert.ok(!ids(result).includes("newborn"));
    assert.equal(stageOn("2026-12-11", { pregnancies: [], babies: [] }).stage, "before_pregnancy");
});

test("pregnancy: week comes from the mother's dates; antenatal and blood-pressure fields appear", () => {
    const result = stageOn("2026-12-11", { pregnancies: [preg], babies: [] });
    assert.deepEqual([result.stage, result.week, result.pregnancyId], ["pregnancy", 28, "p1"]);
    for (const id of ["blood_pressure", "antenatal_visits", "clinician_measurements", "symptoms", "sleep"]) assert.ok(ids(result).includes(id), id);
    assert.ok(!ids(result).includes("cycle"));
    assert.ok(!ids(result).includes("recovery"));
});

test("fetal movement stays inactive until its clinical rule is approved, even at week 28+", () => {
    const result = stageOn("2027-01-20", { pregnancies: [preg], babies: [] });
    assert.ok(result.week >= 28);
    assert.ok(!ids(result).includes("fetal_movement"));
    assert.equal(stageFields.find(field => field.id === "fetal_movement").approval, "pending");
});

test("after birth: only from an entered baby record; recovery, feeding and the separate baby record appear", () => {
    const result = stageOn("2027-03-06", { pregnancies: [preg], babies: [baby] });
    assert.deepEqual([result.stage, result.weeksSinceBirth], ["after_birth", 2]);
    for (const id of ["recovery", "feeding_experience", "blood_pressure", "follow_up", "newborn", "mood"]) assert.ok(ids(result).includes(id), id);
    assert.ok(!ids(result).includes("antenatal_visits"));
    // The newborn field points at the baby's own record, never at the mother's daily metrics.
    assert.equal(stageFields.find(field => field.id === "newborn").place.type, "baby");
});

test("a passed due date with no baby record is not read as a birth or a loss", () => {
    const result = stageOn("2027-03-10", { pregnancies: [preg], babies: [] });
    assert.equal(result.stage, "pregnancy");
    assert.equal(result.dueDatePassedWithoutBirthRecord, true);
    assert.equal(result.week, null);
});

test("older days keep their original stage after the situation changes", () => {
    const records = { pregnancies: [preg], babies: [baby] };
    assert.equal(stageOn("2026-04-01", records).stage, "before_pregnancy");
    assert.equal(stageOn("2026-12-11", records).stage, "pregnancy");
    assert.equal(stageOn("2027-02-19", records).stage, "pregnancy");
    assert.equal(stageOn("2027-02-20", records).stage, "after_birth");
    // A later pregnancy starts a new pregnancy stage; the earlier after-birth days stay after-birth.
    const second = { ...records, pregnancies: [...records.pregnancies, { id: "p2", estimated_due_date: null, last_menstrual_period_date: "2028-01-01" }] };
    assert.equal(stageOn("2027-06-01", second).stage, "after_birth");
    assert.equal(stageOn("2028-02-01", second).pregnancyId, "p2");
});

test("not applicable, skipped and not recorded stay distinct", () => {
    const pregnancy = stageOn("2026-12-11", { pregnancies: [preg], babies: [] });
    const recovery = stageFields.find(field => field.id === "recovery");
    const bp = stageFields.find(field => field.id === "blood_pressure");
    assert.equal(fieldState(recovery, pregnancy, false, true), "not_applicable");
    assert.equal(fieldState(bp, pregnancy, false, true), "skipped");
    assert.equal(fieldState(bp, pregnancy, false, false), "not_recorded");
    assert.equal(fieldState(bp, pregnancy, true, true), "recorded");
});

test("nothing is compulsory: no daily cadence for measurements meant to be taken when measured or as directed", () => {
    for (const field of stageFields) assert.ok(["any_day", "when_measured", "as_directed", "when_it_happens"].includes(field.cadence));
    assert.equal(stageFields.find(field => field.id === "blood_pressure").cadence, "when_measured");
    assert.equal(stageFields.find(field => field.id === "clinician_measurements").cadence, "as_directed");
    assert.ok(stageFields.every(field => field.label[0] && field.label[1]), "every field has English and Bangla");
});

test("when pregnancies overlap, the one the mother selected decides the stage", () => {
    const other = { id: "p9", estimated_due_date: null, last_menstrual_period_date: "2026-09-01" };
    const records = { pregnancies: [preg, other], babies: [] };
    assert.equal(stageOn("2026-12-11", records).pregnancyId, "p9");
    assert.deepEqual([stageOn("2026-12-11", records, "p1").pregnancyId, stageOn("2026-12-11", records, "p1").week], ["p1", 28]);
});

test("the entered due date wins over a conflicting last-period date, matching the page header", () => {
    const both = { id: "p3", estimated_due_date: "2027-01-20", last_menstrual_period_date: "2026-08-27" };
    assert.equal(stageOn("2026-12-11", { pregnancies: [both], babies: [] }).week, 34);
});
