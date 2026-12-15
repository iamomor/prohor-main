import test from "node:test";
import assert from "node:assert/strict";
import { cleanAmount, emptyPlan, progress, sanitizePlan } from "../../src/features/jibonrekha/care-plan/birth-plan.ts";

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
  plan.items.alt_transport.status = "partly_prepared";
  assert.deepEqual(progress(plan, 1, 2), { settled: 3, total: 10 });
});

test("partial preparation and existing review states survive storage validation", () => {
  const plan = sanitizePlan({ items: { companion: { status: "partly_prepared", text: "Chosen, awaiting confirmation" }, contacts: { status: "needs_review", text: "Existing note" } } });
  assert.equal(plan.items.companion.status, "partly_prepared");
  assert.equal(plan.items.contacts.status, "needs_review");
  assert.equal(plan.items.contacts.text, "Existing note");
  assert.deepEqual(progress(plan, 0, 2), { settled: 0, total: 10 });
});

test("money amount is whole taka or not entered, never zero by default", () => {
  assert.equal(emptyPlan().items.money.amount, null);
  assert.equal(cleanAmount("5000"), 5000);
  assert.equal(cleanAmount(""), null);
  assert.equal(cleanAmount(-1), null);
  assert.equal(cleanAmount(12.5), null);
  assert.equal(cleanAmount("abc"), null);
  assert.equal(sanitizePlan({ items: { money: { status: "planned", amount: 8000 }, notes: { amount: 99 } } }).items.money.amount, 8000);
  assert.equal(sanitizePlan({ items: { notes: { amount: 99 } } }).items.notes.amount, null);
});
