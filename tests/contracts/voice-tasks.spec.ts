import { expect, test } from "@playwright/test";
import { answerTask, isNo, isYes, startTask, statusWords, type TaskContext } from "../../src/features/voice/voice-tasks";
import type { VoiceAction } from "../../src/features/voice/voice-commands";
import { createSupportRequestRequestSchema } from "../../src/lib/contracts/bondhon";
import { createObservationRequestSchema } from "../../src/lib/contracts/health";

const NOW = Date.parse("2026-12-10T04:00:00Z");
const P1 = "11111111-1111-4111-8111-111111111111", P2 = "22222222-2222-4222-8222-222222222222";
const D1 = "33333333-3333-4333-8333-333333333333", D2 = "44444444-4444-4444-8444-444444444444";
const HB = "55555555-5555-4555-8555-555555555555", R1 = "66666666-6666-4666-8666-666666666666";
let n = 0;
const key = () => `00000000-0000-4000-8000-${String(++n).padStart(12, "0")}`;
const mother: TaskContext = {
  role: "mother", pregnancies: [{ id: P1, label: "Pregnancy" }], providers: [{ userId: D1, name: "Demo Provider" }],
  hemoglobin: { id: HB }, requests: [],
};
const hemoglobin: VoiceAction = { type: "save_measurement", measurement: { kind: "hemoglobin", values: ["11.2"], unit: "g/dL" } };

test("book_visit with one provider asks the day, then confirms a 7-day Bondhon request", () => {
  const ask = startTask({ type: "book_visit", when: null }, mother, "bn", NOW, key);
  expect(ask.kind).toBe("ask");
  if (ask.kind !== "ask") return;
  const c = answerTask(ask.state, "আগামী মঙ্গলবার সকালে", mother, "bn", NOW, key);
  expect(c.kind).toBe("confirm");
  if (c.kind !== "confirm") return;
  expect(c.say.bn).toContain("Demo Provider"); expect(c.say.bn).toContain("মঙ্গলবার");
  expect(c.requests[0]).toMatchObject({ method: "POST", url: "/api/care-requests" });
  const body = createSupportRequestRequestSchema.parse(c.requests[0].body);
  expect(body.recipientUserId).toBe(D1);
  expect(Date.parse(body.coordination.expiresAt)).toBe(NOW + 7 * 86_400_000);
  expect(body.coordination.allowReplies).toBe(true); expect(body.method).toBe("text");
  expect(body.coordination.records).toEqual([]);
  expect(c.requests[0].idempotencyKey).toMatch(/^[0-9a-f-]{36}$/u);
  expect(answerTask(c.state, "হ্যাঁ", mother, "bn", NOW, key).kind).toBe("run");
});

test("unclear reply while confirming cancels", () => {
  const c = startTask(hemoglobin, mother, "bn", NOW, key);
  expect(c.kind).toBe("confirm");
  if (c.kind !== "confirm") return;
  for (const reply of ["হুম টিভি চলছে", "আচ্ছা", "maybe"]) expect(answerTask(c.state, reply, mother, "bn", NOW, key).kind).toBe("cancelled");
  expect(answerTask(c.state, "না", mother, "bn", NOW, key).kind).toBe("cancelled");
});

test("blood pressure saves two self-reported observations after one yes", () => {
  const c = startTask({ type: "save_measurement", measurement: { kind: "blood_pressure", values: ["120", "80"], unit: "mm[Hg]" } }, mother, "bn", NOW, key);
  expect(c.kind).toBe("confirm");
  if (c.kind !== "confirm") return;
  expect(c.say.bn).toContain("১২০"); expect(c.say.bn).toContain("৮০");
  expect(c.requests).toHaveLength(2);
  const records = c.requests.map(r => (r.body as { type: string; record: unknown }));
  expect(records.every(r => r.type === "observation")).toBe(true);
  const parsed = records.map(r => createObservationRequestSchema.parse(r.record));
  expect(parsed.map(p => [p.measurement.kind, p.measurement.value, p.measurement.unit])).toEqual([
    ["systolic_blood_pressure", "120", "mm[Hg]"], ["diastolic_blood_pressure", "80", "mm[Hg]"]]);
  expect(parsed.every(p => p.destination.subject === "mother" && "pregnancyId" in p.destination && p.destination.pregnancyId === P1)).toBe(true);
  expect(new Set(c.requests.map(r => r.idempotencyKey)).size).toBe(2);
  expect(c.requests.every(r => r.url === "/api/jibonrekha")).toBe(true);
});

test("hemoglobin with two pregnancies asks which; with none opens the Jibonrekha form", () => {
  const two = { ...mother, pregnancies: [{ id: P1, label: "First" }, { id: P2, label: "Second" }] };
  const ask = startTask(hemoglobin, two, "en", NOW, key);
  expect(ask.kind).toBe("ask");
  if (ask.kind !== "ask") return;
  expect(ask.choices.map(c => c.en)).toEqual(["1. First", "2. Second"]);
  const c = answerTask(ask.state, "দুই", two, "bn", NOW, key);
  expect(c.kind).toBe("confirm");
  if (c.kind === "confirm") expect((c.requests[0].body as { record: { destination: { pregnancyId: string } } }).record.destination.pregnancyId).toBe(P2);
  expect(startTask(hemoglobin, { ...mother, pregnancies: [] }, "bn", NOW, key)).toMatchObject({ kind: "form", href: "/app/jibonrekha" });
});

test("share_record shares only measurement, observedAt and provenance of the latest hemoglobin", () => {
  const c = startTask({ type: "share_record", record: "hemoglobin" }, mother, "bn", NOW, key);
  expect(c.kind).toBe("confirm");
  if (c.kind !== "confirm") return;
  const body = createSupportRequestRequestSchema.parse(c.requests[0].body);
  expect(body.coordination.records).toEqual([{ type: "maternal_observation", id: HB, fields: ["measurement", "observedAt", "provenance"] }]);
  expect(c.say.bn).toContain("হিমোগ্লোবিন");
  expect(startTask({ type: "share_record", record: null }, { ...mother, hemoglobin: null }, "bn", NOW, key)).toMatchObject({ kind: "form", href: "/app/bujhi" });
});

test("stop_sharing with one active request confirms a revoke; with none says nothing is shared", () => {
  const ctx = { ...mother, requests: [{ id: R1, status: "acknowledged", recipientName: "Demo Provider", active: true }] };
  const c = startTask({ type: "stop_sharing" }, ctx, "bn", NOW, key);
  expect(c.kind).toBe("confirm");
  if (c.kind === "confirm") expect(c.requests).toEqual([{ method: "POST", url: `/api/care-requests/${R1}/revoke` }]);
  expect(startTask({ type: "stop_sharing" }, mother, "bn", NOW, key).kind).toBe("say");
});

test("request_status speaks the latest request's real status without a yes", () => {
  const ctx = { ...mother, requests: [{ id: R1, status: "delivered", recipientName: "Demo Provider", active: true }] };
  const step = startTask({ type: "request_status" }, ctx, "bn", NOW, key);
  expect(step.kind).toBe("say");
  if (step.kind === "say") expect(step.say.bn).toContain(statusWords("delivered").bn);
  expect(statusWords("delivered").en).toMatch(/not confirmed yet/u);
  expect(statusWords("acknowledged").en).toMatch(/accepted/u);
  expect(startTask({ type: "request_status" }, mother, "en", NOW, key)).toMatchObject({ kind: "say" });
});

test("ask_barta runs without a yes and sends her question once", () => {
  const step = startTask({ type: "ask_barta", text: "আয়রন কেন দরকার?" }, mother, "bn", NOW, key);
  expect(step).toMatchObject({ kind: "run", requests: [{ method: "POST", url: "/api/ai/chat", body: { question: "আয়রন কেন দরকার?", language: "bn", retention: { mode: "ephemeral" } } }] });
});

test("non-mother gets sign-in, no requests", () => {
  const other: TaskContext = { role: "other", pregnancies: [], providers: [], hemoglobin: null, requests: [] };
  for (const action of [hemoglobin, { type: "book_visit", when: null }, { type: "stop_sharing" }] satisfies VoiceAction[])
    expect(startTask(action, other, "bn", NOW, key)).toMatchObject({ kind: "form", href: "/sign-in?next=%2Fapp%2Fbondhon" });
});

test("three unclear answers open the form with what is filled", () => {
  const two = { ...mother, providers: [{ userId: D1, name: "Demo Provider" }, { userId: D2, name: "Second Provider" }] };
  let step = startTask({ type: "book_visit", when: "কাল" }, two, "bn", NOW, key);
  for (let i = 0; i < 3 && step.kind === "ask"; i += 1) step = answerTask(step.state, "জানি না", two, "bn", NOW, key);
  expect(step).toMatchObject({ kind: "form", href: "/app/bondhon" });
});

test("yes and no words in Bangla and English", () => {
  for (const word of ["হ্যাঁ", "জি", "জ্বি", "ঠিক আছে", "পাঠাও", "রাখো", "yes", "ok", "sure"]) expect(isYes(word), word).toBe(true);
  for (const word of ["না", "থাক", "বাতিল", "no", "cancel", "stop"]) expect(isNo(word), word).toBe(true);
  expect(isYes("হুম")).toBe(false); expect(isYes("না")).toBe(false);
});

test("yes after a read-back carries the same requests and state, so a failed send can be retried with the same keys", () => {
  const c = startTask(hemoglobin, mother, "bn", NOW, key);
  expect(c.kind).toBe("confirm");
  if (c.kind !== "confirm") return;
  const run = answerTask(c.state, "হ্যাঁ", mother, "bn", NOW, key);
  expect(run.kind).toBe("run");
  if (run.kind !== "run") return;
  expect(run.retry?.requests).toEqual(c.requests);
  expect(answerTask(run.retry!, "হ্যাঁ", mother, "bn", NOW, key)).toMatchObject({ kind: "run", requests: c.requests });
});
