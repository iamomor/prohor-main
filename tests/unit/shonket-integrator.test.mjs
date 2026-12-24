// Integrator round: status vocabulary, account scoping, race guards,
// draft durability, structural compare. Source-assertions + pure logic.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { loadTs } from "../../src/features/voice/load-ts.mjs";

const read = (path) => readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");
const f = await loadTs(new URL("../../src/features/shonket/first-24h.ts", import.meta.url));
const contact = await loadTs(new URL("../../src/features/shonket/emergency-contact.ts", import.meta.url));

test("status copy: delivered never means opened, one vocabulary everywhere", () => {
  for (const file of ["src/features/shonket/CareHub.tsx", "src/features/shonket/FirstDayWatch.tsx",
    "src/features/shonket/care/CareRequests.tsx", "src/features/shonket/care/ProviderInbox.tsx"]) {
    const src = read(file);
    assert.doesNotMatch(src, /provider opened|opened your message/, file);
  }
  assert.match(read("src/features/shonket/CareHub.tsx"), /Delivered to the provider queue/);
  assert.match(read("src/features/shonket/care/ProviderInbox.tsx"), /status === "closed" \? "closed"/);
});

test("account scoping: watch/drafts/welcome/requests keyed by account", () => {
  assert.equal(f.watchKey("acc-1"), "prohor-first-24h-v1:acc-1");
  assert.equal(f.watchKey(null), "prohor-first-24h-v1:public");
  assert.notEqual(f.planDraftKey("a"), f.planDraftKey("b"));
  assert.notEqual(f.watchDraftKey("a"), f.watchDraftKey("b"));
  assert.equal(f.readWatch(f.PENDING_SCOPE), f.EMPTY_WATCH);
  assert.match(read("src/features/shonket/CareHub.tsx"), /welcome-dismissed:\$\{account\}/);
  assert.match(read("src/features/shonket/care/care-data.ts"), /stateAccount !== account/);
  assert.match(read("src/features/shonket/care/care-data.ts"), /gen === generation/);
  assert.match(read("src/features/shonket/care-request-draft.ts"), /seedCareRequestDraftFromFlow/);
  assert.match(read("src/features/shonket/RequestReview.tsx"), /useCareRequestDraft\(account\)/);
});

test("provider races: sequence guards, purge, stable idempotency, ack parse", () => {
  const src = read("src/features/shonket/care/ProviderInbox.tsx");
  assert.match(src, /seq !== detailSeq\.current/);
  assert.match(src, /seq !== loadSeq\.current/);
  assert.match(src, /setOpenedBodies\(\{\}\)/);
  assert.match(src, /ackKey\.current/);
  assert.match(src, /openKey\.current/);
  assert.match(src, /Unparseable success is not success/);
  assert.match(src, /commits\.forEach/);
});

test("mother detail race + reply draft + timeline loading", () => {
  const src = read("src/features/shonket/care/CareRequests.tsx");
  assert.match(src, /seq !== detailSeq\.current/);
  assert.match(src, /prohor-shonket-reply-draft:/);
  assert.match(src, /Loading the step-by-step times/);
  assert.match(src, /Showing your most recent request/);
});

test("draft durability: save returns bool, expiry, quarantine, retry guard", () => {
  const src = read("src/features/shonket/care/care-flow-draft.ts");
  assert.match(src, /FLOW_DRAFT_MAX_AGE_MS/);
  assert.match(src, /quarantine/);
  assert.match(src, /existing\?\.retry/);
  assert.match(read("src/features/shonket/care/CareFlow.tsx"), /draftProblem === "unsaved"/);
  assert.match(read("src/features/shonket/care/CareFlow.tsx"), /tombstone/);
  assert.match(read("src/features/shonket/care/CareFlow.tsx"), /droppedConcerns/);
});

test("plan carry rules: renamed donor drops phone, renamed facility drops id", () => {
  const saved = { birthAt: null, facilityName: "Old Clinic", facilityId: "fac-1",
    donors: [{ name: "Rahim", phone: "01700000000", group: "O+" }, { name: "Extra" }], checkins: false };
  const renamed = f.buildWatchPlan(saved, { facility: "New Clinic", driver: "", driverPhone: "", donor: "Karim", group: "A+" });
  assert.equal(renamed.donors[0].phone, undefined);
  assert.equal(renamed.facilityId, undefined);
  assert.equal(renamed.donors[1].name, "Extra", "extra donors preserved");
  const same = f.buildWatchPlan(saved, { facility: "Old Clinic", driver: "", driverPhone: "", donor: "Rahim", group: "O+" });
  assert.equal(same.donors[0].phone, "01700000000");
  assert.equal(same.facilityId, "fac-1");
  assert.equal(f.clearWatchPlan(saved).facilityId, undefined);
});

test("structural plan compare ignores key order; safety route binds account", () => {
  assert.equal(f.samePlan({ a: 1, b: { c: [1, 2] } }, { b: { c: [1, 2] }, a: 1 }), true);
  assert.equal(f.samePlan({ a: 1 }, { a: 2 }), false);
  const route = read("src/app/api/shonket/safety-cards/route.ts");
  assert.match(route, /X-Prohor-Account/);
  assert.match(route, /samePlan\(stored\.plan/);
  assert.doesNotMatch(route, /JSON\.stringify\(stored\.plan\)/);
  assert.match(read("src/features/shonket/SupporterSafetyCards.tsx"), /personLabel/);
});

test("emergency contact: invalid is not none, signed-out is not offline", () => {
  const body = (phone) => ({ account: { details: { emergencyPhone: phone, emergencyName: "A" } } });
  assert.equal(contact.contactState(401, null).kind, "signed-out");
  assert.equal(contact.contactState(500, null).kind, "failed");
  assert.equal(contact.contactState(200, body("")).kind, "none");
  assert.equal(contact.contactState(200, body("12")).kind, "invalid");
  assert.equal(contact.contactState(200, body("01700000000")).kind, "ready");
});

test("draft envelopes expire; print lines carry birth/next check-in", () => {
  const old = JSON.stringify({ savedAt: Date.now() - 31 * 24 * 3600000, fields: { facility: "X", driver: "", driverPhone: "", donor: "", group: "" } });
  assert.equal(f.parsePlanDraft(old), null);
  assert.equal(f.parsePlanDraft(f.serializePlanDraft({ facility: "X", driver: "", driverPhone: "", donor: "", group: "" })).facility, "X");
  const lines = f.planPrintLines({ birthAt: null, donors: [], checkins: false }, null, { birth: "1 Jan", nextCheckin: "4pm" });
  assert.deepEqual(lines.map(l => l.label), ["birth", "nextCheckin"]);
});
