import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";
import {
  canTransitionAppointment,
  defaultAppointmentPurpose,
  isMissingAppointmentsTable,
  isReminderDue,
  reminderClaimAction,
  selectDueReminders,
} from "../../src/lib/appointments/appointments-core.ts";
import {
  isRecordBirthUnavailable,
  saveBabyWithBirthFallback,
} from "../../src/features/jibonrekha/record-birth.ts";

// account.ts imports zod + ./signup-journey; load it the way
// poth-directory.test.mjs loads poth-plan.ts (data-URL chain).
const dataUrl = source =>
  "data:text/javascript;base64," + Buffer.from(source).toString("base64");
const journeySource = stripTypeScriptTypes(readFileSync(
  new URL("../../src/lib/contracts/signup-journey.ts", import.meta.url), "utf8"));
const accountSource = stripTypeScriptTypes(readFileSync(
  new URL("../../src/lib/contracts/account.ts", import.meta.url), "utf8"))
  .replace('"zod"', JSON.stringify(import.meta.resolve("zod")))
  .replace('"./signup-journey"', JSON.stringify(dataUrl(journeySource)));
const { roleDetailsSchema, profileDetailsSchema, accountAccessSchema } =
  await import(dataUrl(accountSource));

test("careStage: old values still parse, new five-stage values parse too", () => {
  for (const careStage of ["", "planning", "pregnant", "postpartum", "prefer_not_to_say",
    "birth_preparation", "early_motherhood"]) {
    assert.equal(roleDetailsSchema.parse({ careStage }).careStage, careStage);
    assert.equal(profileDetailsSchema.parse({ careStage }).careStage, careStage);
  }
  assert.equal(roleDetailsSchema.safeParse({ careStage: "early_pregnancy" }).success, false);
  // A stored new value must never break the account read.
  const access = accountAccessSchema.parse({
    userId: "a6000000-0000-4000-8000-000000000011",
    displayName: "Synthetic", activeRole: "mother", onboarded: true,
    details: { careStage: "early_motherhood" }, roles: [], provider: null,
  });
  assert.equal(access.details.careStage, "early_motherhood");
});

test("record birth: only not-applied errors fall back to jr_save, same key", async () => {
  const data = { label: "Baby", pregnancyId: null, birthDate: "2026-12-20" };
  for (const code of ["PGRST202", "42883", "42P01", "42703"]) {
    assert.equal(isRecordBirthUnavailable(code), true, code);
    const calls = [];
    const result = await saveBabyWithBirthFallback(async (fn, args) => {
      calls.push([fn, args]);
      return fn === "jr_record_birth"
        ? { data: null, error: { code } }
        : { data: "baby-id", error: null };
    }, data, "key-1");
    assert.equal(result.via, "jr_save");
    assert.equal(result.data, "baby-id");
    assert.deepEqual(calls, [
      ["jr_record_birth", { p_data: data, p_key: "key-1" }],
      ["jr_save", { p_action: "baby", p_data: data, p_key: "key-1" }],
    ]);
  }
});

test("record birth: real refusals surface, never fall back", async () => {
  const data = { label: "Baby", pregnancyId: null, birthDate: "2026-12-20" };
  for (const code of ["42501", "PT409", "22023", "40001", "23505", null, undefined]) {
    assert.equal(isRecordBirthUnavailable(code), false, String(code));
    let calls = 0;
    const result = await saveBabyWithBirthFallback(async () => {
      calls += 1;
      return { data: null, error: { code } };
    }, data, "key-2");
    assert.equal(calls, 1, `no fallback for ${code}`);
    assert.equal(result.error.code, code);
  }
  const ok = await saveBabyWithBirthFallback(
    async () => ({ data: "baby-id", error: null }), data, "key-3");
  assert.deepEqual({ via: ok.via, data: ok.data }, { via: "jr_record_birth", data: "baby-id" });
});

const now = new Date("2026-12-25T02:00:00.000Z");
const row = overrides => ({
  id: "a", owner_user_id: "u", status: "planned",
  remind_at: "2026-12-25T01:00:00.000Z", reminder_sent_at: null,
  scheduled_at: "2026-12-26T04:00:00.000Z", ...overrides,
});

test("reminder due selection: planned, unclaimed, remind passed, not long past", () => {
  assert.equal(isReminderDue(row({}), now), true);
  assert.equal(isReminderDue(row({ status: "done" }), now), false);
  assert.equal(isReminderDue(row({ status: "cancelled" }), now), false);
  assert.equal(isReminderDue(row({ reminder_sent_at: "2026-12-25T01:30:00.000Z" }), now), false);
  assert.equal(isReminderDue(row({ remind_at: null }), now), false);
  assert.equal(isReminderDue(row({ remind_at: "2026-12-25T03:00:00.000Z" }), now), false);
  // Appointment more than a day ago: no stale reminder.
  assert.equal(isReminderDue(row({ scheduled_at: "2026-12-23T04:00:00.000Z" }), now), false);
  // Earlier today still reminds.
  assert.equal(isReminderDue(row({ scheduled_at: "2026-12-25T00:30:00.000Z" }), now), true);
  assert.equal(isReminderDue(row({ remind_at: "not-a-date" }), now), false);

  const due = selectDueReminders([
    row({ id: "later", remind_at: "2026-12-25T01:30:00.000Z" }),
    row({ id: "earlier", remind_at: "2026-12-24T01:00:00.000Z" }),
    row({ id: "done", status: "done" }),
  ], now, 1);
  assert.deepEqual(due.map(item => item.id), ["earlier"], "oldest first, limit applied");
});

test("reminder claim: keep on attempt, release when nothing could be sent", () => {
  assert.equal(reminderClaimAction({ push: "sent", sms: "not-configured" }), "keep");
  assert.equal(reminderClaimAction({ push: "partially-sent", sms: "failed" }), "keep");
  assert.equal(reminderClaimAction({ push: "not-opted-in", sms: "no-verified-phone" }), "keep");
  assert.equal(reminderClaimAction({ push: "not-configured", sms: "not-configured" }), "release");
  assert.equal(reminderClaimAction({ push: "failed", sms: "not-opted-in" }), "release");
  assert.equal(reminderClaimAction({ push: "failed", sms: "failed" }), "release");
});

test("appointment transitions and missing-table detection", () => {
  assert.equal(canTransitionAppointment("planned", "done"), true);
  assert.equal(canTransitionAppointment("planned", "missed"), true);
  assert.equal(canTransitionAppointment("planned", "cancelled"), true);
  assert.equal(canTransitionAppointment("done", "planned"), true, "undo");
  assert.equal(canTransitionAppointment("done", "cancelled"), false);
  assert.equal(canTransitionAppointment("planned", "planned"), true);
  assert.equal(canTransitionAppointment("planned", "bogus"), false);

  for (const code of ["42P01", "PGRST205", "42703", "PGRST204"])
    assert.equal(isMissingAppointmentsTable(code), true, code);
  for (const code of ["42501", "23514", null, undefined])
    assert.equal(isMissingAppointmentsTable(code), false, String(code));
});

test("residual: appointment form starts at her stage's visit type", () => {
  assert.equal(defaultAppointmentPurpose("postpartum_recovery"), "pnc");
  assert.equal(defaultAppointmentPurpose("early_motherhood"), "baby_checkup");
  assert.equal(defaultAppointmentPurpose("early_pregnancy"), "anc");
  assert.equal(defaultAppointmentPurpose("pregnancy_continuity"), "anc");
  assert.equal(defaultAppointmentPurpose("birth_preparation"), "anc");
  assert.equal(defaultAppointmentPurpose(null), "anc");
  assert.equal(defaultAppointmentPurpose(undefined), "anc");
});

test("residual: account mother label and Bondhon prompt use stage truth", () => {
  const profile = readFileSync(new URL("../../src/features/auth/account/ProfilePanel.tsx", import.meta.url), "utf8");
  assert.match(profile, /pregnancyDisplayLabel\(pregnancy\.label, bn/);
  assert.doesNotMatch(profile, /· \{pregnancy\.label\}/);
  const bondhon = readFileSync(new URL("../../src/features/bondhon/SupportTasksPanel.tsx", import.meta.url), "utf8");
  assert.doesNotMatch(bondhon, /baby is already here, but birth-preparation tasks are still open\. If your stage has changed/);
  assert.match(bondhon, /Your baby is here, and some birth-preparation tasks are still open below/);
  const records = readFileSync(new URL("../../src/features/jibonrekha/AccountRecords.tsx", import.meta.url), "utf8");
  assert.match(records, /afterBirth\s*\? \[visitTab, passTab, packTab, birthTab, bagTab\]/);
});

test("retest2: organizer sample flag, picker, demo questions, Barta sensitivity, Poth default", () => {
  const organizer = readFileSync(new URL("../../src/features/poth/PersonalOrganizer.tsx", import.meta.url), "utf8");
  // Opening a real visit clears the synthetic-sample banner/preview.
  assert.match(organizer, /function open\(row: OrganizerRow\) \{\s*\/\/ A real\/saved visit[\s\S]*?setSample\(false\);\s*setPreview\(false\);/);
  // Free mothers cannot be offered a save that must fail server-side.
  assert.match(organizer, /disabled=\{!dirty \|\| !premium\}/);
  // Picker dedupes by title and unchecking removes the section.
  assert.match(organizer, /new Map\(\[\.\.\.existingQuestions, \.\.\.checklistItems\]/);
  assert.match(organizer, /added \? removeExisting\(title\) : addExisting\(text\)/);
  const directory = readFileSync(new URL("../../src/features/poth/PothDirectoryMvp.tsx", import.meta.url), "utf8");
  assert.match(directory, /plan\.demoSampleConfirmed \? plan\.questions : plan\.questions\.filter\(text => !isSeededDemoQuestion\(text\)\)/);
  const barta = readFileSync(new URL("../../src/features/barta/BartaEducationChat.tsx", import.meta.url), "utf8");
  assert.match(barta, /lifeStage === "after_loss" \|\| lifeStage === "baby_in_hospital"\s*\n\s*\? shownStarters/);
  assert.match(barta, /lifeStage === "baby_in_hospital"\s*\n\s*\? \(stageStarters\.baby_in_hospital/);
  const find = readFileSync(new URL("../../src/features/poth/PothFind.tsx", import.meta.url), "utf8");
  assert.doesNotMatch(find, /intent: "after", kinds: "maternity"/);
  assert.match(find, /intent: "after", need: "newborn"/);
});
