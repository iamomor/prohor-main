// Synthetic records only (no real people or health data).
import test from "node:test";
import assert from "node:assert/strict";
import { register } from "node:module";
import { readFileSync } from "node:fs";

register("data:text/javascript," + encodeURIComponent(`export async function resolve(s, c, next) {
  try { return await next(s, c); } catch (e) { if (s.startsWith(".") && !/\\.[a-z]+$/.test(s)) return next(s + ".ts", c); throw e; } }`));
const { recoveryTopics, recoveryNoteStart, recentRecoveryNotes, bartaHref } = await import("../../src/features/jibonrekha/postpartum.ts");
const { stageOn } = await import("../../src/features/jibonrekha/life-stage.ts");
const { fortyDays } = await import("../../src/features/jibonrekha/weekly-letter.ts");
const { educationTopics } = await import("../../src/features/barta/education-topics.ts");

const preg = { id: "p1", estimated_due_date: "2027-03-01", last_menstrual_period_date: null };
const baby = { id: "b1", pregnancy_id: "p1", birth_date: "2027-02-20" };

test("after birth starts only from a recorded birth date, never from the due date passing", () => {
  assert.equal(stageOn("2027-04-15", { pregnancies: [preg], babies: [] }).stage, "pregnancy");
  assert.equal(stageOn("2027-04-15", { pregnancies: [preg], babies: [{ ...baby, birth_date: null }] }).stage, "pregnancy");
  assert.equal(stageOn("2027-02-21", { pregnancies: [preg], babies: [baby] }).stage, "after_birth");
});

test("earlier days keep their pregnancy stage after the birth is recorded", () => {
  const records = { pregnancies: [preg], babies: [baby] };
  const before = stageOn("2027-02-10", records);
  assert.equal(before.stage, "pregnancy");
  assert.equal(before.pregnancyId, "p1");
  assert.equal(stageOn("2027-03-10", records).stage, "after_birth");
});

test("topics open only existing reviewed places: Barta questions and Shonket pages that exist", () => {
  const shonket = readFileSync("src/features/shonket/topic-content.ts", "utf8");
  for (const topic of recoveryTopics) {
    if (topic.barta) assert.ok(educationTopics[topic.barta], topic.id);
    if (topic.shonket) assert.ok(shonket.includes(`"${topic.shonket}":`) || shonket.includes(`${topic.shonket}:`), topic.id);
  }
  assert.deepEqual(recoveryTopics.map(t => t.id), ["recovery", "pain", "bleeding", "feelings", "sleep", "feeding"]);
  const href = bartaHref(recoveryTopics.find(t => t.id === "pain"), false);
  assert.equal(href, `/app/ask?q=${encodeURIComponent(educationTopics.postnatalVisits.en)}`);
});

test("recovery notes: counted by her own prefix in 7 days; an unwritten topic is absent, never 'fine'", () => {
  const now = Date.parse("2027-02-27T12:00:00+06:00");
  const notes = [
    { note: `${recoveryNoteStart("pain", false)}lower back`, occurred_at: "2027-02-26T00:00:00+06:00" },
    { note: `${recoveryNoteStart("pain", true)}পিঠে`, occurred_at: "2027-02-25T00:00:00+06:00" },
    { note: "Bleeding: noted", occurred_at: "2027-02-10T00:00:00+06:00" },
    { note: "Feeling tired", occurred_at: "2027-02-26T00:00:00+06:00" },
    { note: "Sleep and rest: future", occurred_at: "2027-03-05T00:00:00+06:00" },
  ];
  const counts = recentRecoveryNotes(notes, now);
  assert.equal(counts.get("pain"), 2);
  assert.equal(counts.has("bleeding"), false);
  assert.equal(counts.has("feelings"), false);
  assert.equal(counts.has("sleep"), false);
  assert.equal(recentRecoveryNotes([], now).size, 0);
});

test("postnatal contacts are WHO time windows only; nothing is marked as a completed visit", () => {
  const view = fortyDays("2027-02-20T00:00:00+06:00", new Date("2027-03-10T12:00:00+06:00"));
  assert.ok(view.contacts.every(c => ["past", "now", "later"].includes(c.state)));
  assert.ok(view.contacts.every(c => c.labelEn && c.label));
  assert.equal(fortyDays("2027-02-20T00:00:00+06:00", new Date("2027-05-01T12:00:00+06:00")), null);
  const hero = readFileSync("src/features/jibonrekha/studio/StageHeroes.tsx", "utf8");
  assert.ok(!hero.includes("✓"));
});

test("source holds no thresholds, scores or reassurance", () => {
  const src = readFileSync("src/features/jibonrekha/postpartum.ts", "utf8") + readFileSync("src/features/jibonrekha/RecoveryPanel.tsx", "utf8");
  for (const bad of [/\bnormal\b/i, /\bscore\s*[:=]/i, /all is well/i, /you are fine/i, /pads? soaked/i, /\brisk\b/i]) assert.equal(bad.test(src.replace(/no scores, thresholds or "all is well"/, "")), false, String(bad));
});
