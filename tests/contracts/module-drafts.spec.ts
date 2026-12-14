import { test, expect } from "@playwright/test";
import { moduleDraftSchema } from "../../src/lib/contracts/module-drafts";
import { emptyPlan } from "../../src/features/poth/poth-plan";

test("module drafts reject account injection, oversized questions and invalid report dates", () => {
  expect(moduleDraftSchema.safeParse({ module: "barta", payload: { question: "Visit questions" } }).success).toBe(true);
  expect(moduleDraftSchema.safeParse({ module: "barta", user_id: crypto.randomUUID(), payload: { question: "Visit questions" } }).success).toBe(false);
  expect(moduleDraftSchema.safeParse({ module: "barta", payload: { question: "x".repeat(1201) } }).success).toBe(false);
  expect(moduleDraftSchema.safeParse({ module: "bujhi", payload: { label: "Fictional", value: "11.4", unit: "g/dL", observedOn: "2025-02-31" } }).success).toBe(false);
});

test("account visit plans validate selected facility identities and independently round-trip", () => {
  const draft = { module: "poth", payload: { ...emptyPlan, purpose: "checkup", questions: ["What should I bring?"] } };
  const stored = moduleDraftSchema.parse(JSON.parse(JSON.stringify(draft)));
  expect(stored).toEqual(draft);
  expect(emptyPlan.questions).toEqual([]);
  expect(moduleDraftSchema.safeParse({ ...draft, payload: { ...draft.payload, roles: { ...emptyPlan.roles, visit: "invented-facility" } } }).success).toBe(false);
});

test("all eight account checklist values survive serialization and older plans get safe defaults", () => {
  const checked = [true, false, true, false, true, false, true, false];
  const saved = moduleDraftSchema.parse(JSON.parse(JSON.stringify({ module: "poth", payload: { ...emptyPlan, checklist: checked } })));
  expect(saved.module === "poth" && saved.payload.checklist).toEqual(checked);
  const { checklist: omitted, ...legacy } = emptyPlan;
  void omitted;
  const old = moduleDraftSchema.parse({ module: "poth", payload: legacy });
  expect(old.module === "poth" && old.payload.checklist).toEqual(Array(8).fill(false));
  expect(moduleDraftSchema.safeParse({ module: "poth", payload: { ...emptyPlan, checklist: [true] } }).success).toBe(false);
  expect(moduleDraftSchema.safeParse({ module: "poth", payload: { ...emptyPlan, checklist: Array(8).fill("yes") } }).success).toBe(false);
});
