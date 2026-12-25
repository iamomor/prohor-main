import assert from "node:assert/strict";
import { test } from "node:test";
import { deriveStage, deriveStageOn, motherhoodStageLabels } from "./motherhood-stage.ts";

const pregnant = (week) => ({
  stage: "pregnancy", pregnancyId: "p1", week, weeksSinceBirth: null, dueDatePassedWithoutBirthRecord: false,
});
const afterBirth = (weeksSinceBirth) => ({
  stage: "after_birth", pregnancyId: "p1", week: null, weeksSinceBirth, dueDatePassedWithoutBirthRecord: false,
});

test("pregnancy boundaries: week 13 is S1, 14 is S2, 35 is S2, 36 is S3", () => {
  assert.equal(deriveStage(pregnant(0)).stage, "early_pregnancy");
  assert.equal(deriveStage(pregnant(13)).stage, "early_pregnancy");
  assert.equal(deriveStage(pregnant(14)).stage, "pregnancy_continuity");
  assert.equal(deriveStage(pregnant(35)).stage, "pregnancy_continuity");
  assert.equal(deriveStage(pregnant(36)).stage, "birth_preparation");
  assert.equal(deriveStage(pregnant(40)).stage, "birth_preparation");
  assert.equal(deriveStage(pregnant(13)).week, 13);
  assert.equal(deriveStage(pregnant(13)).weeksSinceBirth, null);
});

test("after-birth boundaries: birth day and 5 completed weeks are S4, 6 is S5", () => {
  assert.equal(deriveStage(afterBirth(0)).stage, "postpartum_recovery");
  assert.equal(deriveStage(afterBirth(5)).stage, "postpartum_recovery");
  assert.equal(deriveStage(afterBirth(6)).stage, "early_motherhood");
  assert.equal(deriveStage(afterBirth(52)).stage, "early_motherhood");
  assert.equal(deriveStage(afterBirth(6)).weeksSinceBirth, 6);
  assert.equal(deriveStage(afterBirth(6)).week, null);
});

test("labels are the agreed EN/BN stage names", () => {
  assert.deepEqual(motherhoodStageLabels, {
    early_pregnancy: { en: "Early pregnancy", bn: "প্রাথমিক গর্ভাবস্থা" },
    pregnancy_continuity: { en: "Pregnancy continuity", bn: "গর্ভাবস্থার ধারাবাহিকতা" },
    birth_preparation: { en: "Birth preparation", bn: "জন্মের প্রস্তুতি" },
    postpartum_recovery: { en: "Postpartum recovery", bn: "প্রসব-পরবর্তী সুস্থতা" },
    early_motherhood: { en: "Early motherhood", bn: "প্রাথমিক মাতৃত্ব" },
  });
  assert.deepEqual(deriveStage(afterBirth(2)).label, motherhoodStageLabels.postpartum_recovery);
});

test("before pregnancy and planning with no record derive no stage", () => {
  const before = { stage: "before_pregnancy", pregnancyId: null, week: null, weeksSinceBirth: null, dueDatePassedWithoutBirthRecord: false };
  assert.equal(deriveStage(before).stage, null);
  assert.equal(deriveStage(before).label, null);
  assert.equal(deriveStageOn("2026-12-25", { pregnancies: [], babies: [] }).stage, null); // declared careStage is not a derivation input
  // A dated record outranks a stale self-reported "planning".
  const records = { pregnancies: [{ id: "p1", estimated_due_date: "2027-03-01", last_menstrual_period_date: null }], babies: [] };
  assert.equal(deriveStageOn("2026-12-25", records).stage, "pregnancy_continuity");
});

test("due date passed without a baby record stays S3 with the flag, never an assumed birth", () => {
  const records = { pregnancies: [{ id: "p1", estimated_due_date: "2026-12-01", last_menstrual_period_date: null }], babies: [] };
  const result = deriveStageOn("2026-12-25", records);
  assert.equal(result.stage, "birth_preparation");
  assert.equal(result.dueDatePassedWithoutBirthRecord, true);
  assert.equal(result.weeksSinceBirth, null);
});

test("records: birth day is S4, 5w6d is still S4, 6w0d becomes S5", () => {
  const records = {
    pregnancies: [{ id: "p1", estimated_due_date: "2026-01-10", last_menstrual_period_date: null }],
    babies: [{ id: "b1", pregnancy_id: "p1", birth_date: "2026-01-01" }],
  };
  assert.equal(deriveStageOn("2026-01-01", records).stage, "postpartum_recovery");
  assert.equal(deriveStageOn("2026-01-01", records).weeksSinceBirth, 0);
  // 2026-02-11 is 41 days after 2026-01-01 (5 weeks 6 days).
  assert.equal(deriveStageOn("2026-02-11", records).stage, "postpartum_recovery");
  assert.equal(deriveStageOn("2026-02-11", records).weeksSinceBirth, 5);
  // 2026-02-12 is exactly 42 days (6 weeks 0 days).
  assert.equal(deriveStageOn("2026-02-12", records).stage, "early_motherhood");
  assert.equal(deriveStageOn("2026-02-12", records).weeksSinceBirth, 6);
});

test("early birth before the due date stops pregnancy counting, linked or not", () => {
  const pregnancy = { id: "p1", estimated_due_date: "2026-03-01", last_menstrual_period_date: null };
  const linked = { pregnancies: [pregnancy], babies: [{ id: "b1", pregnancy_id: "p1", birth_date: "2026-01-15" }] };
  assert.equal(deriveStageOn("2026-01-20", linked).stage, "postpartum_recovery");
  const unlinked = { pregnancies: [pregnancy], babies: [{ id: "b1", pregnancy_id: null, birth_date: "2026-01-15" }] };
  const result = deriveStageOn("2026-01-20", unlinked);
  assert.equal(result.stage, "postpartum_recovery");
  assert.equal(result.week, null);
});

test("a new pregnancy after a birth wins; a previous child does not hide it", () => {
  const records = {
    pregnancies: [{ id: "p2", estimated_due_date: "2026-12-01", last_menstrual_period_date: null }],
    babies: [{ id: "b1", pregnancy_id: null, birth_date: "2025-06-01" }],
  };
  // Pregnancy window starts 2026-02-24 (due date minus 280 days), after the birth.
  assert.equal(deriveStageOn("2026-06-01", records).stage, "early_pregnancy");
});

test("after-loss and baby-in-hospital overlays suppress stage display", () => {
  for (const sensitivity of ["after_loss", "baby_in_hospital"]) {
    const result = deriveStage(afterBirth(2), { sensitivity });
    assert.equal(result.stage, null);
    assert.equal(result.label, null);
    assert.equal(result.suppressed, true);
    assert.equal(result.suppressionReason, sensitivity);
  }
  const records = { pregnancies: [], babies: [{ id: "b1", pregnancy_id: null, birth_date: "2026-12-01" }] };
  assert.equal(deriveStageOn("2026-12-25", records, { sensitivity: "after_loss" }).suppressed, true);
  // No overlay known: the stage derives normally.
  assert.equal(deriveStageOn("2026-12-25", records).stage, "postpartum_recovery");
  assert.equal(deriveStageOn("2026-12-25", records).suppressed, false);
});

test("a pregnancy recorded as ended in loss stops week counting and suppresses framing (M2)", () => {
  const pregnancy = { id: "p1", estimated_due_date: "2027-03-01", last_menstrual_period_date: null,
    status: "ended", outcome: "loss", ended_on: "2026-12-20" };
  const result = deriveStageOn("2026-12-25", { pregnancies: [pregnancy], babies: [] });
  assert.equal(result.stage, null);
  assert.equal(result.week, null);
  assert.equal(result.label, null);
  assert.equal(result.suppressed, true);
  assert.equal(result.suppressionReason, "pregnancy_ended");
  assert.equal(result.dueDatePassedWithoutBirthRecord, false);
  // Past the due date there is still no baby-born framing to offer.
  assert.equal(deriveStageOn("2027-03-10", { pregnancies: [pregnancy], babies: [] }).stage, null);
  // Before the recorded end, the historical week still derives.
  assert.equal(deriveStageOn("2026-12-19", { pregnancies: [pregnancy], babies: [] }).stage, "pregnancy_continuity");
  // No ended_on recorded: the ended status alone still stops counting.
  const noDate = { ...pregnancy, ended_on: null };
  assert.equal(deriveStageOn("2026-12-25", { pregnancies: [noDate], babies: [] }).suppressed, true);
  // Termination / other / unknown outcomes suppress the same way.
  for (const outcome of ["termination", "other", "unknown"]) {
    assert.equal(deriveStageOn("2026-12-25", { pregnancies: [{ ...pregnancy, outcome }], babies: [] }).suppressed, true);
  }
});

test("loss after an older birth does not fall back to that child's stage; a later birth or new pregnancy wins (M2)", () => {
  const olderBaby = { id: "b1", pregnancy_id: null, birth_date: "2025-06-01" };
  const loss = { id: "p2", estimated_due_date: "2027-03-01", last_menstrual_period_date: null,
    status: "ended", outcome: "loss", ended_on: "2026-12-20" };
  const afterLoss = deriveStageOn("2026-12-25", { pregnancies: [loss], babies: [olderBaby] });
  assert.equal(afterLoss.stage, null);
  assert.equal(afterLoss.suppressed, true);
  // A birth recorded after the loss is the current truth again.
  const laterBaby = { id: "b2", pregnancy_id: null, birth_date: "2026-12-24" };
  assert.equal(deriveStageOn("2026-12-25", { pregnancies: [loss], babies: [olderBaby, laterBaby] }).stage, "postpartum_recovery");
  // A new covering pregnancy after the loss derives normally.
  const newPregnancy = { id: "p3", estimated_due_date: "2027-09-01", last_menstrual_period_date: null, status: "ongoing", outcome: null, ended_on: null };
  assert.equal(deriveStageOn("2027-01-15", { pregnancies: [loss, newPregnancy], babies: [olderBaby] }).stage, "early_pregnancy");
});

test("a pregnancy ended in birth counts from ended_on even without a baby record (M2)", () => {
  const pregnancy = { id: "p1", estimated_due_date: "2026-12-01", last_menstrual_period_date: null,
    status: "ended", outcome: "birth", ended_on: "2026-11-20" };
  const result = deriveStageOn("2026-12-25", { pregnancies: [pregnancy], babies: [] });
  assert.equal(result.stage, "postpartum_recovery");
  assert.equal(result.weeksSinceBirth, 5);
  assert.equal(result.week, null);
});

test("a new pregnancy starting exactly on the previous birth day is not invisible (minor 1)", () => {
  // Due date 2026-10-08 derives a start of 2026-01-01, the birth day itself.
  const records = {
    pregnancies: [{ id: "p2", estimated_due_date: "2026-10-08", last_menstrual_period_date: null }],
    babies: [{ id: "b1", pregnancy_id: null, birth_date: "2026-01-01" }],
  };
  const result = deriveStageOn("2026-03-01", records);
  assert.equal(result.stage, "early_pregnancy");
  assert.equal(result.week, 8);
});
