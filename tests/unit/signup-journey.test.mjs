import assert from "node:assert/strict";
import { test } from "node:test";
import {
  signupJourneyIsValid,
  signupJourneyRecord,
} from "../../src/lib/contracts/signup-journey.ts";

const today = "2026-12-25";

test("empty or date-less journey is always valid (optional, never blocks sign-up)", () => {
  assert.equal(signupJourneyIsValid(undefined, "pregnant", today), true);
  assert.equal(signupJourneyIsValid({ kind: "", date: "" }, "pregnant", today), true);
  assert.equal(signupJourneyIsValid({ kind: "edd", date: "" }, "pregnant", today), true);
  assert.equal(signupJourneyIsValid({ kind: "baby_birth", date: "" }, "postpartum", today), true);
  assert.equal(signupJourneyRecord({ kind: "edd", date: "" }), null);
});

test("pregnant: EDD today..+294d, LMP last 300d, other kinds rejected", () => {
  assert.equal(signupJourneyIsValid({ kind: "edd", date: "2026-12-25" }, "pregnant", today), true);
  assert.equal(signupJourneyIsValid({ kind: "edd", date: "2027-10-15" }, "pregnant", today), true);
  assert.equal(signupJourneyIsValid({ kind: "edd", date: "2026-12-24" }, "pregnant", today), false);
  assert.equal(signupJourneyIsValid({ kind: "edd", date: "2028-06-01" }, "pregnant", today), false);
  assert.equal(signupJourneyIsValid({ kind: "lmp", date: "2026-12-25" }, "pregnant", today), true);
  assert.equal(signupJourneyIsValid({ kind: "lmp", date: "2026-12-26" }, "pregnant", today), false);
  assert.equal(signupJourneyIsValid({ kind: "lmp", date: "2025-01-01" }, "pregnant", today), false);
  assert.equal(signupJourneyIsValid({ kind: "baby_birth", date: "2026-12-01" }, "pregnant", today), false);
});

test("postpartum: baby birth date not future; planning/prefer-not-to-say take no date", () => {
  assert.equal(signupJourneyIsValid({ kind: "baby_birth", date: "2026-12-25" }, "postpartum", today), true);
  assert.equal(signupJourneyIsValid({ kind: "baby_birth", date: "2026-12-26" }, "postpartum", today), false);
  assert.equal(signupJourneyIsValid({ kind: "edd", date: "2027-06-01" }, "postpartum", today), false);
  assert.equal(signupJourneyIsValid({ kind: "edd", date: "2027-06-01" }, "planning", today), false);
  assert.equal(signupJourneyIsValid({ kind: "edd", date: "2027-06-01" }, "", today), false);
});

test("not a real calendar date is rejected", () => {
  assert.equal(signupJourneyIsValid({ kind: "edd", date: "2027-02-31" }, "pregnant", today), false);
  assert.equal(signupJourneyIsValid({ kind: "edd", date: "25-12-2026" }, "pregnant", today), false);
  assert.equal(signupJourneyIsValid({ kind: "", date: "2027-06-01" }, "pregnant", today), false);
});

test("record payloads match the existing jr_save shapes and default labels", () => {
  assert.deepEqual(signupJourneyRecord({ kind: "edd", date: "2027-06-01" }), {
    action: "pregnancy",
    data: { label: "আমার গর্ভকাল", due: "2027-06-01", period: null },
  });
  assert.deepEqual(signupJourneyRecord({ kind: "lmp", date: "2026-09-01" }), {
    action: "pregnancy",
    data: { label: "আমার গর্ভকাল", due: null, period: "2026-09-01" },
  });
  assert.deepEqual(signupJourneyRecord({ kind: "baby_birth", date: "2026-11-01" }), {
    action: "baby",
    data: { label: "আমার শিশু", pregnancyId: null, birthDate: "2026-11-01" },
  });
  assert.equal(signupJourneyRecord(undefined), null);
});
