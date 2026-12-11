import test from "node:test";
import assert from "node:assert/strict";
import { emptyPlan, progress, sanitizePlan } from "../../src/features/jibonrekha/care-plan/birth-plan.ts";

test("unknown keys, statuses and oversized text are dropped", () => {
  const plan = sanitizePlan({ items: { companion: { status: "completed", text: "x".repeat(900), updatedAt: "2026-12-11T10:00:00Z" }, money: { status: "hacked" }, evil: { status: "completed" } }, bag: { id_card: true, bomb: true, money: "yes" } });
  assert.equal(plan.items.companion.status, "completed");
  assert.equal(plan.items.companion.text.length, 600);
  assert.equal(plan.items.money.status, "not_prepared");
  assert.equal("evil" in plan.items, false);
  assert.deepEqual(plan.bag, { id_card: true });
});

test("broken storage gives an empty plan", () => {
  assert.deepEqual(sanitizePlan(null), emptyPlan());
  assert.deepEqual(sanitizePlan("nonsense"), emptyPlan());
});

test("progress counts completed and not-applicable only", () => {
  const plan = emptyPlan();
  plan.items.companion.status = "completed";
  plan.items.money.status = "not_applicable";
  plan.items.notes.status = "planned";
  plan.items.questions.status = "needs_review";
  assert.deepEqual(progress(plan, 1, 2), { settled: 3, total: 10 });
});
