import { expect, test } from "@playwright/test";
import { answerTask, isNo, isYes, startTask, statusWords, type TaskContext } from "../../src/features/voice/voice-tasks";
import type { VoiceAction } from "../../src/features/voice/voice-commands";
import { createSupportRequestRequestSchema } from "../../src/lib/contracts/bondhon";
import { hydrationRequestSchema } from "../../src/lib/contracts/shusthota-p1";
import { createObservationRequestSchema, createPregnancyRequestSchema } from "../../src/lib/contracts/health";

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
  // After signing in she lands where that task's own form is.
  expect(startTask(hemoglobin, other, "bn", NOW, key)).toMatchObject({ kind: "form", href: "/sign-in?next=%2Fapp%2Fjibonrekha" });
  for (const action of [{ type: "book_visit", when: null }, { type: "stop_sharing" }] satisfies VoiceAction[])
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

// Voice sign-up: name, email (said in English), password said or typed twice, read-back without the password, yes.
import { signUpSchema } from "../../src/lib/auth/validation";
const visitor: TaskContext = { role: "other", signedIn: false, pregnancies: [], providers: [], hemoglobin: null, requests: [] };
const account: VoiceAction = { type: "create_account" };

test("create_account: a signed-in person is told they already have an account", () => {
  const step = startTask(account, { ...mother, signedIn: true }, "bn", NOW, key);
  expect(step.kind).toBe("say");
  if (step.kind === "say") expect(step.say.bn).toContain("আগেই");
});

test("create_account walks name, email, password twice, then reads back everything but the password", () => {
  let step = startTask(account, visitor, "bn", NOW, key);
  expect(step.kind).toBe("ask");
  if (step.kind !== "ask") return;
  step = answerTask(step.state, "রিনা দাস", visitor, "bn", NOW, key);
  expect(step).toMatchObject({ kind: "ask", listen: "en" });
  if (step.kind !== "ask") return;
  expect(step.secret).toBeFalsy();
  step = answerTask(step.state, "Rina dot Das at জিমেইল ডট কম", visitor, "bn", NOW, key);
  expect(step).toMatchObject({ kind: "ask" }); // spelled back first
  if (step.kind !== "ask") return;
  expect(step.say.en).toContain("r i n a dot d a s, at gmail dot com");
  step = answerTask(step.state, "হ্যাঁ", visitor, "bn", NOW, key);
  expect(step).toMatchObject({ kind: "ask", listen: "en", secret: true });
  if (step.kind !== "ask") return;
  expect(step.say.bn).toMatch(/শুনতে পারে/u); // warned before she says it
  step = answerTask(step.state, "too short", visitor, "bn", NOW, key);
  expect(step).toMatchObject({ kind: "ask", secret: true });
  if (step.kind !== "ask") return;
  expect(step.say.en).toMatch(/12/);
  step = answerTask(step.state, "my garden blooms in june", visitor, "bn", NOW, key);
  expect(step).toMatchObject({ kind: "ask", secret: true });
  if (step.kind !== "ask") return;
  const again = answerTask(step.state, "my garden blooms in july", visitor, "bn", NOW, key);
  expect(again).toMatchObject({ kind: "ask", secret: true });
  if (again.kind !== "ask") return;
  expect(again.say.en).toMatch(/did not match/i);
  step = answerTask(again.state, "my garden blooms in june", visitor, "bn", NOW, key);
  expect(step).toMatchObject({ kind: "ask", secret: true });
  if (step.kind !== "ask") return;
  const c = answerTask(step.state, "my garden blooms in june", visitor, "bn", NOW, key);
  expect(c.kind).toBe("confirm");
  if (c.kind !== "confirm") return;
  expect(c.say.bn).toContain("রিনা দাস"); expect(c.say.bn).toContain("rina.das@gmail.com");
  expect(c.say.bn).not.toContain("garden"); expect(c.say.en).not.toContain("garden");
  expect(c.requests[0]).toMatchObject({ method: "POST", url: "/auth/sign-up" });
  const body = signUpSchema.parse(c.requests[0].body);
  expect(body).toMatchObject({ email: "rina.das@gmail.com", password: "my garden blooms in june", next: "/app" });
  expect(body.profile).toMatchObject({ displayName: "রিনা দাস", purposes: ["mother"] });
  expect(answerTask(c.state, "হ্যাঁ", visitor, "bn", NOW, key).kind).toBe("run");
});

test("create_account: an email that cannot be understood is asked again, never guessed", () => {
  const name = startTask(account, visitor, "en", NOW, key);
  if (name.kind !== "ask") throw new Error("expected ask");
  const email = answerTask(name.state, "Rina", visitor, "en", NOW, key);
  if (email.kind !== "ask") throw new Error("expected ask");
  const retry = answerTask(email.state, "রিনা এট জিমেইল", visitor, "en", NOW, key);
  expect(retry).toMatchObject({ kind: "ask", listen: "en" });
  if (retry.kind === "ask") { expect(retry.secret).toBeFalsy(); expect(retry.say.en).toMatch(/didn't catch/i); }
});

test("create_account: a Bangla-heard email is spelled back; 'no' asks her to spell it, 'yes' moves on to the password", () => {
  const name = startTask(account, visitor, "bn", NOW, key);
  if (name.kind !== "ask") throw new Error("expected ask");
  const email = answerTask(name.state, "মর্জিনা", visitor, "bn", NOW, key);
  if (email.kind !== "ask") throw new Error("expected ask");
  const check = answerTask(email.state, "মর্জিনা এক জিমেই ডট কম", visitor, "bn", NOW, key);
  expect(check).toMatchObject({ kind: "ask" });
  if (check.kind !== "ask") return;
  expect(check.say.bn).toContain("m o r j i n a"); expect(check.listen).toBeUndefined(); // yes/no in her language
  const again = answerTask(check.state, "না", visitor, "bn", NOW, key);
  expect(again).toMatchObject({ kind: "ask", listen: "en" });
  if (again.kind !== "ask") return;
  expect(again.say.bn).toMatch(/বানান/u);
  const check2 = answerTask(again.state, "এম এ আর জে আই এন এ এট জিমেইল ডট কম", visitor, "bn", NOW, key);
  if (check2.kind !== "ask") throw new Error("expected ask");
  expect(check2.say.en).toContain("m a r j i n a");
  const password = answerTask(check2.state, "হ্যাঁ", visitor, "bn", NOW, key);
  expect(password).toMatchObject({ kind: "ask", secret: true });
});

test("read_record says her latest saved value from Jibonrekha, without a yes, and opens it", () => {
  const ctx = { ...mother, readings: [
    { kind: "weight", value: "61.5", unit: "kg", observedAt: "2026-12-09T04:00:00Z" },
    { kind: "systolic_blood_pressure", value: "118", unit: "mm[Hg]", observedAt: "2026-12-08T04:00:00Z" },
    { kind: "diastolic_blood_pressure", value: "76", unit: "mm[Hg]", observedAt: "2026-12-08T04:00:00Z" },
    { kind: "weight", value: "60", unit: "kg", observedAt: "2026-11-01T04:00:00Z" },
  ] };
  const weight = startTask({ type: "read_record", kind: "weight" }, ctx, "bn", NOW, key);
  expect(weight).toMatchObject({ kind: "form", href: "/app/jibonrekha" });
  if (weight.kind === "form") { expect(weight.say.bn).toContain("৬১.৫ কেজি"); expect(weight.say.en).toContain("61.5 kg"); }
  const bp = startTask({ type: "read_record", kind: "blood_pressure" }, ctx, "en", NOW, key);
  if (bp.kind === "form") expect(bp.say.en).toContain("118 by 76 mmHg");
  const none = startTask({ type: "read_record", kind: "hemoglobin" }, ctx, "en", NOW, key);
  if (none.kind === "form") expect(none.say.en).toMatch(/No hemoglobin is saved/u);
  expect(startTask({ type: "read_record", kind: "weight" }, { ...mother, role: "other" }, "en", NOW, key)).toMatchObject({ kind: "form", href: "/sign-in?next=%2Fapp%2Fjibonrekha" });
});

test("sign_in opens sign-in, or says she is already signed in; it never asks for a password", () => {
  expect(startTask({ type: "sign_in" }, { ...mother, role: "other", signedIn: false }, "en", NOW, key)).toMatchObject({ kind: "form", href: "/sign-in" });
  expect(startTask({ type: "sign_in" }, { ...mother, signedIn: true }, "en", NOW, key)).toMatchObject({ kind: "say" });
});

test("create_account: name and email said in one sentence are both used, never asked again", () => {
  for (const said of ["আমার নাম মর্জিনা, আমার mordina@gmail.com", "আমার নাম মর্জিনা আমার ইমেইল mordina at gmail dot com", "my name is Morjina and my email is mordina@gmail.com"]) {
    const nameAsk = startTask(account, visitor, "bn", NOW, key);
    if (nameAsk.kind !== "ask") throw new Error("expected ask");
    const step = answerTask(nameAsk.state, said, visitor, "bn", NOW, key);
    expect(step, said).toMatchObject({ kind: "ask", state: { awaiting: "emailOk", slots: { email: "mordina@gmail.com" } } });
    if (step.kind === "ask") expect(step.state.slots.name, said).toMatch(/^(?:মর্জিনা|Morjina)$/u);
  }
});

test("create_account: the sentence that asks for the account can already carry her name and email", () => {
  const step = startTask({ type: "create_account", name: "মর্জিনা", email: "mordina@gmail.com" }, visitor, "bn", NOW, key);
  expect(step).toMatchObject({ kind: "ask", state: { awaiting: "emailOk", slots: { name: "মর্জিনা", email: "mordina@gmail.com" } } });
});

test("create_account: 'আমার নাম রিনা' gives the name Rina, not the whole sentence", () => {
  const nameAsk = startTask(account, visitor, "bn", NOW, key);
  if (nameAsk.kind !== "ask") throw new Error("expected ask");
  const step = answerTask(nameAsk.state, "আমার নাম রিনা", visitor, "bn", NOW, key);
  expect(step).toMatchObject({ kind: "ask", state: { awaiting: "email", slots: { name: "রিনা" } } });
});

test("spoken yes and no in everyday wording; a mixed or longer sentence is neither", () => {
  for (const yes of ["জি হ্যাঁ", "হ্যাঁ ঠিক আছে", "হ্যাঁ করো", "yes please", "ওকে", "হ্যাঁ, করেন", "পাঠিয়ে দাও"]) expect(isYes(yes), yes).toBe(true);
  for (const no of ["না না", "না থাক", "লাগবে না", "দরকার নেই", "no thanks", "করো না", "না, পাঠিও না"]) expect(isNo(no), no).toBe(true);
  for (const other of ["হ্যাঁ না", "হ্যাঁ কিন্তু পরে", "yes but not my weight", "না হ্যাঁ", "", "আচ্ছা", "please"]) { expect(isYes(other), other).toBe(false); expect(isNo(other), other).toBe(false); }
});

test("water is read back, then saved once after her yes", () => {
  const c = startTask({ type: "log_water", ml: 500 }, mother, "bn", NOW, key);
  expect(c.kind).toBe("confirm");
  if (c.kind !== "confirm") return;
  expect(c.say.bn).toContain("৫০০");
  expect(c.requests).toHaveLength(1); expect(c.requests[0].url).toBe("/api/hydration");
  expect(hydrationRequestSchema.parse(c.requests[0].body)).toMatchObject({ amountMl: 500, occurredAt: new Date(NOW).toISOString() });
  expect(answerTask(c.state, "না", mother, "bn", NOW, key).kind).toBe("cancelled");
  expect(answerTask(c.state, "হ্যাঁ", mother, "bn", NOW, key).kind).toBe("run");
  expect(startTask({ type: "log_water", ml: 500 }, { ...mother, role: "other" }, "bn", NOW, key).kind).toBe("form");
});

const seven: VoiceAction = { type: "set_pregnancy", unit: "month", value: 7 };
test("seven months with no record yet: one new pregnancy with an estimated date, said to be an estimate", () => {
  const c = startTask(seven, { ...mother, pregnancies: [] }, "bn", NOW, key);
  expect(c.kind).toBe("confirm");
  if (c.kind !== "confirm") return;
  expect(c.say.en).toContain("estimate"); expect(c.say.bn).toContain("আনুমানিক");
  const body = c.requests[0].body as { type: string; record: unknown };
  expect(body.type).toBe("pregnancy");
  // Same sum as Jibonrekha's own "I only know how many months" form: 280 − round(7 × 30.4) = 67 days from today.
  expect(createPregnancyRequestSchema.parse(body.record)).toMatchObject({ estimatedDueDate: "2027-02-15", lastMenstrualPeriodDate: null });
});

test("an existing date is never replaced silently, and a matching one is left alone", () => {
  const dated = (due: string | null, period: string | null = null) => ({ ...mother, pregnancies: [{ id: P1, label: "Pregnancy", due, period }] });
  const c = startTask(seven, dated("2027-05-01"), "en", NOW, key);
  expect(c.kind).toBe("confirm");
  if (c.kind !== "confirm") return;
  expect(c.say.en).toContain("1 May 2027"); expect(c.say.en).toMatch(/replace/iu);
  expect(c.requests[0].body).toMatchObject({ type: "edit_pregnancy", record: { id: P1, label: "Pregnancy", estimatedDueDate: "2027-02-15" } });
  for (const same of [dated("2027-02-20"), dated(null, "2026-05-12")]) expect(startTask(seven, same, "en", NOW, key).kind).toBe("form"); // already about seven months
  const empty = startTask({ type: "set_pregnancy", unit: "week", value: 28 }, dated(null), "en", NOW, key);
  expect(empty.kind).toBe("confirm");
  if (empty.kind === "confirm") { expect(empty.say.en).not.toMatch(/replace/iu); expect(empty.requests[0].body).toMatchObject({ record: { estimatedDueDate: "2027-03-04" } }); }
});
