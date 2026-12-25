// Run: node --test src/features/poth/poth-plan.test.mjs
// Batch 5: BirthReady call-notes folded into the Poth draft as the optional
// callNotes field — old drafts parse, sanitize/merge/planIsEmpty know it.
import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";

const base = new URL("./", import.meta.url);
const dataUrl = source =>
  "data:text/javascript;base64," + Buffer.from(source).toString("base64");
const textSource = stripTypeScriptTypes(readFileSync(new URL("poth-text.ts", base), "utf8"));
const coreSource = stripTypeScriptTypes(readFileSync(new URL("nearbyCore.ts", base), "utf8"))
  .replace('"./poth-text"', JSON.stringify(dataUrl(textSource)));
const discoverySource = stripTypeScriptTypes(readFileSync(
  new URL("../../lib/contracts/poth-discovery.ts", base), "utf8"))
  .replace('"zod"', JSON.stringify(import.meta.resolve("zod")));
const planSource = stripTypeScriptTypes(readFileSync(new URL("poth-plan.ts", base), "utf8"))
  .replace('"zod"', JSON.stringify(import.meta.resolve("zod")))
  .replace('"@/lib/contracts/poth-discovery"', JSON.stringify(dataUrl(discoverySource)))
  .replace('"./nearbyCore"', JSON.stringify(dataUrl(coreSource)))
  .replace('"./poth-text"', JSON.stringify(dataUrl(textSource)));
const {
  emptyPlan, hasCallNotes, mergeCallNotes, mergePlans, parsePlan,
  planCallNotesForPlace, planIsEmpty, removeDemoSampleFromPlan,
  sanitizePlanWithReport, strictPlanSchema,
} = await import(dataUrl(planSource));

const notes = {
  "node/1": { night: { answer: "খোলা থাকে", on: "2026-12-20" } },
  "node/2": { blood: { answer: "ব্লাড ব্যাংক আছে", on: "2026-12-21" } },
};

test("old drafts without callNotes parse unchanged; new drafts round-trip", () => {
  assert.deepEqual(parsePlan(JSON.stringify(emptyPlan)), emptyPlan);
  const withNotes = { ...emptyPlan, callNotes: notes };
  assert.equal(strictPlanSchema.safeParse(withNotes).success, true);
  assert.deepEqual(parsePlan(JSON.stringify(withNotes)).callNotes, notes);
});

test("strict schema bounds callNotes: needs, answer length, date, place cap", () => {
  const bad = callNotes => strictPlanSchema.safeParse({ ...emptyPlan, callNotes }).success;
  assert.equal(bad({ "node/1": { delivery: { answer: "x", on: "2026-12-20" } } }), false);
  assert.equal(bad({ "node/1": { night: { answer: "x".repeat(201), on: "2026-12-20" } } }), false);
  assert.equal(bad({ "node/1": { night: { answer: "x", on: "20-12-2026" } } }), false);
  assert.equal(bad({ "node/1": { night: { answer: "", on: "2026-12-20" } } }), false);
  const seven = Object.fromEntries(Array.from({ length: 7 }, (_, i) =>
    [`node/${i}`, { night: { answer: "x", on: "2026-12-20" } }]));
  assert.equal(bad(seven), false, "more than 6 places refused");
});

test("sanitize salvages callNotes and reports drops/shortening", () => {
  const { plan, notices } = sanitizePlanWithReport({
    ...emptyPlan,
    callNotes: {
      "node/1": {
        night: { answer: "খোলা থাকে", on: "2026-12-20" },
        blood: { answer: "x".repeat(250), on: "2026-12-20" },
        caesarean: { answer: "yes", on: "not-a-date" },
        delivery: { answer: "ignored need", on: "2026-12-20" },
      },
      "node/2": "junk",
    },
  });
  assert.equal(plan.callNotes["node/1"].night.answer, "খোলা থাকে");
  assert.equal(plan.callNotes["node/1"].blood.answer.length, 200);
  assert.equal(plan.callNotes["node/1"].caesarean, undefined);
  assert.equal(plan.callNotes["node/2"], undefined);
  assert.ok(notices.includes("call-note-dropped"));
  assert.ok(notices.includes("call-note-shortened"));
  // Absent field: no notices, no callNotes key invented.
  const clean = sanitizePlanWithReport(emptyPlan);
  assert.equal(clean.plan.callNotes, undefined);
  assert.deepEqual(clean.notices, []);
});

test("merge: account wins per place+need, device fills gaps, capped", () => {
  const merged = mergeCallNotes(
    { "node/1": { night: { answer: "account", on: "2026-12-22" } } },
    { "node/1": { night: { answer: "device", on: "2026-12-20" },
                  blood: { answer: "device blood", on: "2026-12-20" } },
      "node/2": { newborn: { answer: "device newborn", on: "2026-12-20" } } },
  );
  assert.equal(merged["node/1"].night.answer, "account");
  assert.equal(merged["node/1"].blood.answer, "device blood");
  assert.equal(merged["node/2"].newborn.answer, "device newborn");
  assert.equal(mergeCallNotes(undefined, undefined), undefined);
  assert.equal(hasCallNotes({}), false);
  assert.equal(hasCallNotes(notes), true);

  const account = { ...emptyPlan, callNotes: { "node/1": notes["node/1"] } };
  const device = { ...emptyPlan, callNotes: notes };
  assert.deepEqual(mergePlans(account, device).callNotes, notes);
});

test("planIsEmpty and demo-sample removal treat callNotes as her own work", () => {
  assert.equal(planIsEmpty(emptyPlan), true);
  assert.equal(planIsEmpty({ ...emptyPlan, callNotes: notes }), false);
  const cleaned = removeDemoSampleFromPlan({
    ...emptyPlan, demoSample: true, transport: "demo car", callNotes: notes,
  });
  assert.deepEqual(cleaned.callNotes, notes);
  assert.equal(cleaned.transport, "");
});

test("planCallNotesForPlace returns question order for summary/print", () => {
  assert.deepEqual(
    planCallNotesForPlace({ "node/1": {
      newborn: { answer: "n", on: "2026-12-20" },
      night: { answer: "a", on: "2026-12-19" },
    } }, "node/1").map(entry => entry.need),
    ["night", "newborn"]);
  assert.deepEqual(planCallNotesForPlace(undefined, "node/1"), []);
  assert.deepEqual(planCallNotesForPlace(notes, "node/99"), []);
});
