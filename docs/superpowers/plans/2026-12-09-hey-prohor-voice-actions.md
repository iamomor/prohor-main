# Hey Prohor Voice Actions (with Day 1 Stage Fixes) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans (the user does not want subagents). Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Fix the four stage bugs found on 9 Dec, then let a mother do the Phase 1 tasks by voice in Bangla or English (ask, save a measurement, book, share, check status, stop sharing, find and call), with read-back and "yes" before anything changes.

**Architecture:** Approach A from the spec. Voice text passes through number normalisation, danger words, the rules parser, then the Gemini tool-call fallback. Recognised actions go to a new pure task engine (`voice-tasks.ts`), which asks for missing details and builds the exact API requests and read-back. A small runner (`voice-run.ts`) sends them through the existing routes with her session. Read-backs use the device voice first, and Azure through `/api/ai/barta-audio` when the device has none.

**Tech Stack:** Next.js 16 App Router, React 19, TypeScript strict, Zod 4, `node:test` with `src/features/voice/load-ts.mjs`, Playwright contract and e2e tests, Gemini function calling (existing), Azure Speech (existing code path).

**Spec:** `docs/superpowers/specs/2026-12-09-hey-prohor-voice-actions-design.md`. Day 1 schedule from its "Decided" section; bugs from the 9 Dec local test.

## Global Constraints

- Branch `demo-voice-actions`, cut from `demo-p0-hardening` (needs its per-client limiter). No new dependencies.
- Every spoken or shown string is `Words` (`{ en, bn }`). Bangla is never a translation afterthought.
- Nothing is saved, sent, shared, booked or revoked without a "yes" (spoken or tapped) after a read-back. The one exception is `ask_barta`, which sends without a "yes".
- Danger words stay rule-based and run before everything. The model never sees record values, diary text, or Shusthota/wellbeing pages.
- Voice is never the only path: every confirm card has real Yes / No / Edit buttons and is announced to screen readers.
- Booking = Bondhon request, purpose "visit", method `text`, replies allowed, expiry **now + 7 days**. Voice-entered measurements are `self_reported`.
- Read-back audio route: signed-in mother, same-site, `audio` bucket (60/min), at most **300** characters.
- Model accuracy gate: **≥ 95%** on the corpus. Danger phrases **100%** via rules.
- Run `npm run test:unit`, `npx playwright test --config playwright.contracts.config.ts`, `npm run typecheck` and `npm run lint` before every commit.

## Review Focus

1. **A stray word while the card is showing** (TV, a child, "হুম") must cancel; it must never count as yes. → Task 8, `unclear reply while confirming cancels`.
2. **Session expired mid-task** (API answers 401): she hears "sign in again", nothing is reported saved. → Task 9, `401 says sign in and reports nothing saved`.
3. **Server or network failure on save:** honest "not saved", and a retry reuses the same idempotency key. → Task 9, `failure is not reported as saved and retry keeps the key`.
4. **"Yes" said twice quickly** must create one record. → Task 9, `second yes reuses the first request`.
5. **Signed-out visitor, supporter or provider says "book a visit":** no API call; she is told it needs a mother's sign-in, with a sign-in link. → Task 8, `non-mother gets sign-in, no requests`.

---

## Part A — Day 1 stage fixes

### Task 1: Adjust panel fits phone screens

**Files:**
- Modify: `src/features/auth/auth.css:173-186` (`.auth-access-panel`)
- Create: `tests/adjust-panel-reflow.spec.ts` (e2e, default `playwright.config.ts`)

- [ ] **Step 1: Write the failing test.** For widths 320 and 390 (height 800), on `/sign-in`: open the `অ্যাক্সেসিবিলিটি`/Adjust summary, then assert:

```ts
const box = await page.locator(".auth-access-panel").boundingBox();
expect(box!.x).toBeGreaterThanOrEqual(0);
expect(box!.x + box!.width).toBeLessThanOrEqual(width);
await page.getByLabel(/Show Listen buttons/).click(); // must be reachable without force
```

- [ ] **Step 2: Run it and watch it fail.** Run `npx playwright test tests/adjust-panel-reflow.spec.ts`. Expected: FAIL, because `box.x` is about −156 at 390.
- [ ] **Step 3: Implement.** Under `@media (max-width: 40rem)`, set `.auth-access-panel { position: fixed; left: 1rem; right: 1rem; top: 4.5rem; width: auto; max-height: calc(100dvh - 6rem); }`. Desktop rules stay as they are.
- [ ] **Step 4: Run it and watch it pass.** Run the same command. Expected: PASS at both widths.
- [ ] **Step 5: Commit.** Message: `Adjust panel stays on screen on phones`.

### Task 2: Bujhi "Create record" shows the report reader

**Files:**
- Modify: `src/app/app/bujhi/page.tsx:10-20` (`createPregnancy`)

- [ ] **Step 1: Reproduce** against the local stack from the 9 Dec test. Sign in as `mother@prohor.local` with no pregnancy record, create one, and confirm that the create form is still showing until a full reload.
- [ ] **Step 2: Implement.** Call `revalidatePath("/app/bujhi")` (from `next/cache`) before `redirect("/app/bujhi")`, and do the same on the `recordError` redirects.
- [ ] **Step 3: Verify in the browser.** Delete the test record, repeat Step 1, and expect the report reader to replace the form without a reload. Also try a page with no other records to confirm nothing else changes. (Ruling: a server action has no unit seam here, so this browser check is the test. Ledger it.)
- [ ] **Step 4: Commit.** Message: `Bujhi shows the report reader right after a record is created`.

### Task 3: Shared fields read as plain words

**Files:**
- Modify: `src/features/bondhon/bondhon-view.ts` (add `displayField`), `src/features/bondhon/bondhon-copy.ts` (keep `displayValue` only if something still uses it)
- Modify callers: `CareRequestDetail.tsx:253`, `CareRequestForm.tsx` (2 calls), `RecordPicker.tsx` (2 calls)
- Test: `tests/unit/bondhon-view.test.mjs`

**Interfaces:**
- Produces: `displayField(field: string, value: unknown, lang: "en" | "bn"): string`

- [ ] **Step 1: Write the failing tests.**

```js
test("shared measurement, date and provenance read as words", () => {
  assert.equal(v.displayField("measurement", { kind: "hemoglobin", value: "11.2", unit: "g/dL" }, "en"), "Hemoglobin 11.2 g/dL");
  assert.equal(v.displayField("measurement", { kind: "hemoglobin", value: "11.2", unit: "g/dL" }, "bn"), "হিমোগ্লোবিন ১১.২ g/dL");
  assert.equal(v.displayField("measurement", { kind: "systolic_blood_pressure", value: "120", unit: "mm[Hg]" }, "en"), "Blood pressure (upper) 120 mmHg");
  const bnDate = v.displayField("observedAt", "2026-11-30T18:00:00+00:00", "bn");
  assert.match(bnDate, /১/u); assert.match(bnDate, /২০২৬/u); assert.doesNotMatch(bnDate, /T|\+00/u);
  assert.equal(v.displayField("observedAt", "2026-11-30T18:00:00+00:00", "en"), "1 Dec 2026"); // Dhaka date
  assert.equal(v.displayField("provenance", { source: "document_extracted", verification: "user_verified", recordedAt: "2026-12-09T11:56:57Z" }, "bn"), "রিপোর্ট থেকে · আপনি যাচাই করেছেন");
  assert.equal(v.displayField("provenance", { source: "self_reported", verification: "self_reported", recordedAt: "2026-12-09T11:56:57Z" }, "en"), "You entered it");
  assert.equal(v.displayField("label", "Synthetic pregnancy (test)", "en"), "Synthetic pregnancy (test)");
});
```

- [ ] **Step 2: Run it and watch it fail.** Run `node --test tests/unit/bondhon-view.test.mjs`. Expected: FAIL, `displayField is not a function`.
- [ ] **Step 3: Implement.**
  - Measurement kinds: hemoglobin, glucose, weight, temperature, systolic/diastolic as "Blood pressure (upper/lower)", fetal heart rate. Units: `mm[Hg]` shows as `mmHg`, `Cel` as `°C`, `[degF]` as `°F`, `/min` as `/min`.
  - Date fields (`observedAt`, `documentedAt`, `occurredAt`, `birthDate`, `estimatedDueDate`, `lastMenstrualPeriodDate`): show the date in `Asia/Dhaka` with `day numeric, month short, year numeric`, using `en-GB` / `bn-BD`.
  - Provenance: say "from a report" or "you entered it", then "you verified" when applicable. Never show `recordedAt`.
  - Anything unknown falls back to today's `displayValue` text.
  - Replace the five calls and pass the page language.
- [ ] **Step 4: Run it and watch it pass.** Run `npm run test:unit`, then check the J4 consent screen and the provider page in the browser. Expected: no `kind:`, `T18:`, or `recorded At` visible.
- [ ] **Step 5: Commit.** Message: `Bondhon shows shared records as plain words`.

### Task 4: Bangla bleeding phrases reach urgent help

**Files:**
- Modify: `src/features/barta/safety-gate.ts:49` (urgent pattern)
- Test: `tests/unit/barta-danger-signs.test.mjs` (`urgent` list)

- [ ] **Step 1: Get clinician approval** for this exact list before editing. Record the approver's name and date in the commit message.

  | Phrase | Meaning |
  |---|---|
  | অনেক রক্তপাত | a lot of bleeding |
  | প্রচুর রক্ত যাচ্ছে | losing a lot of blood |
  | অনেক রক্ত পড়ছে | a lot of blood coming out |
  | রক্তপাত … মাথা ঘুরছে | bleeding with dizziness |
  | রক্তপাত … অজ্ঞান লাগছে | bleeding, feeling faint |
  | onek roktopat (Banglish) | a lot of bleeding |

  Without approval, stop and ledger it. The demo then uses only "প্রচুর রক্তপাত হচ্ছে".
- [ ] **Step 2: Write the failing test.** Add `["bn","আমার অনেক রক্তপাত হচ্ছে"]`, `["bn","প্রচুর রক্ত যাচ্ছে"]`, `["bn","অনেক রক্ত পড়ছে"]`, `["bn","রক্তপাত হচ্ছে আর মাথা ঘুরছে"]`, `["en","onek roktopat hocche"]` to `urgent`.
- [ ] **Step 3: Run it and watch it fail.** Run `npm run test:barta`. Expected: FAIL on the new lines.
- [ ] **Step 4: Implement.** Extend the pattern only with the approved phrases.
- [ ] **Step 5: Run it and watch it pass.** Run `npm run test:unit`. Expected: all pass, including `aac-catalog-safety`'s "808-question bank routes exactly as before". If a bank row now routes differently, show that row to the clinician before updating the fixture.
- [ ] **Step 6: Commit.** Message: `Barta: more Bangla bleeding phrases open urgent help (approved by <name>, <date>)`.

---

## Part B — Phase 1 voice actions

### Task 5: Spoken numbers and measurements

**Files:**
- Create: `src/features/voice/voice-numbers.ts`
- Test: `src/features/voice/voice-numbers.test.mjs` (picked up by `test:unit`)

**Interfaces:**
- Produces:
  - `parseSpokenNumber(text: string): string | null`
  - `type MeasurementKind = "hemoglobin" | "blood_pressure" | "weight"`
  - `type ParsedMeasurement = { kind: MeasurementKind; values: string[]; unit: "g/dL" | "mm[Hg]" | "kg" }`
  - `parseMeasurement(text: string): ParsedMeasurement | null`

- [ ] **Step 1: Write the failing tests.**

```js
for (const [said, want] of [["এগারো দশমিক দুই","11.2"],["১১.২","11.2"],["11.2","11.2"],["eleven point two","11.2"],["একশো বিশ","120"],["আশি","80"],["ছয় দশমিক পাঁচ","6.5"],["শূন্য","0"]])
  assert.equal(parseSpokenNumber(said), want, said);
assert.equal(parseSpokenNumber("অনেক"), null);
assert.deepEqual(parseMeasurement("আমার হিমোগ্লোবিন এগারো দশমিক দুই"), { kind: "hemoglobin", values: ["11.2"], unit: "g/dL" });
for (const s of ["প্রেশার একশো বিশ বাই আশি", "BP 120 by 80 likho", "blood pressure 120/80", "রক্তচাপ ১২০/৮০"])
  assert.deepEqual(parseMeasurement(s), { kind: "blood_pressure", values: ["120", "80"], unit: "mm[Hg]" }, s);
assert.deepEqual(parseMeasurement("ওজন বাষট্টি কেজি"), { kind: "weight", values: ["62"], unit: "kg" });
assert.equal(parseMeasurement("আমার হিমোগ্লোবিন কেমন?"), null); // a question, not a value
```

- [ ] **Step 2: Run it and watch it fail.** Run `node --test src/features/voice/voice-numbers.test.mjs`. Expected: FAIL, module not found.
- [ ] **Step 3: Implement.**
  - Covers Bangla number words 0–999, plus English "one…nine hundred". Reuse `asciiDigits` from `voice-commands.ts` for Bangla digits.
  - Decimal words: দশমিক / point.
  - Blood-pressure separators: বাই, by, /, ওপরে-নিচে.
  - Kind keywords: হিমোগ্লোবিন / hemoglobin / hb; প্রেশার / রক্তচাপ / bp / blood pressure; ওজন / weight / ojon.
- [ ] **Step 4: Run it and watch it pass.** Run the same command. Expected: PASS.
- [ ] **Step 5: Commit.** Message: `Voice: Bangla and English spoken numbers and measurements`.

### Task 6: Rules parser knows the Phase 1 actions + Bangla corpus

**Files:**
- Modify: `src/features/voice/voice-commands.ts` (`VoiceAction` union, `parseVoiceCommand`)
- Create: `tests/fixtures/voice-bn-corpus.tsv` (`lang<TAB>utterance<TAB>expected`)
- Create: `tests/unit/voice-corpus.test.mjs`

**Interfaces:**
- Consumes: `parseMeasurement` (Task 5).
- Produces, as new `VoiceAction` members:
  - `{ type: "ask_barta"; text: string }`
  - `{ type: "save_measurement"; measurement: ParsedMeasurement }`
  - `{ type: "book_visit"; when: string | null }`
  - `{ type: "share_record"; record: "hemoglobin" | null }`
  - `{ type: "request_status" }`
  - `{ type: "stop_sharing" }`
  - `{ type: "call_emergency" }`
  - `{ type: "call_place"; index: number | null }`
- Changed behaviour: today an unknown question becomes `write` (in `ProhorVoice.tsx:574`). It now becomes `ask_barta`.

- [ ] **Step 1: Write the corpus.** At least 20 lines per new action: standard Bangla, colloquial, Banglish, mixed with English words, Bangla digits and spoken numbers. Add at least 3 negatives per action, e.g. "বুক করো না" → `none`. Also add every danger phrase from `barta-danger-signs.test.mjs` → `urgent`. `expected` is an action `type`, `urgent`, or `none`.
- [ ] **Step 2: Write the failing test.**

```js
// For every corpus line: urgent lines must parse to "urgent" (100%).
// "none" lines must not parse to any Phase 1 action.
// Any line the rules parser resolves (not "unknown") must equal `expected`.
// Report how many lines the rules resolve; the rest go to the model (Task 7).
```

- [ ] **Step 3: Run it and watch it fail.** Run `node --test tests/unit/voice-corpus.test.mjs`. Expected: FAIL, because the new types don't exist and negatives are misread.
- [ ] **Step 4: Implement.** Extend `parseVoiceCommand` in this order:
  1. Danger words → `urgent`.
  2. Negation → `unknown`.
  3. `call_emergency` (৯৯৯ / 999 / অ্যাম্বুলেন্স ডাকো).
  4. `save_measurement` (when `parseMeasurement` succeeds and the sentence is not a question).
  5. `stop_sharing`, `request_status`, `book_visit` (অ্যাপয়েন্টমেন্ট / ভিজিট / সিরিয়াল / বুক / appointment; `when` = remaining day/time words or null).
  6. `share_record`.
  7. `call_place` (প্রথমটায় / first one → index).
  8. Existing open/search/help rules.
  9. A question → `ask_barta`.
- [ ] **Step 5: Run it and watch it pass.** Run `npm run test:unit`. Expected: PASS, including the existing `voice-commands.test.mjs`. Update an existing expectation only where it asserted `write` for a question; ledger each such change.
- [ ] **Step 6: Commit.** Message: `Voice rules: Phase 1 actions with a Bangla corpus`.

### Task 7: Model fallback knows the new actions and cannot invent values

**Files:**
- Modify: `src/features/voice/voice-intent.ts` (`voiceTools`, `voiceToolCallSchema`, `validateVoiceToolCall`, `VOICE_SYSTEM_INSTRUCTION`)
- Test: `src/features/voice/voice-intent.test.mjs`
- Create: `scripts/voice-eval.mjs`

**Interfaces:**
- Produces these new tools (model-facing; emergency and calling stay rules-only):
  - `ask_barta { text }`
  - `save_measurement { kind: "hemoglobin" | "blood_pressure" | "weight", values: string[1..2] }`
  - `book_visit { when?: string }`
  - `share_record { record?: "hemoglobin" }`
  - `request_status {}`
  - `stop_sharing {}`
- Produces `toVoiceAction(call: VoiceToolCall): VoiceAction`.

- [ ] **Step 1: Write the failing tests.**

```js
assert.equal(validateVoiceToolCall({ name: "save_measurement", args: { kind: "hemoglobin", values: ["12.5"] } }, "hemoglobin eleven point two").name, "clarify"); // value not in her words
assert.equal(validateVoiceToolCall({ name: "save_measurement", args: { kind: "hemoglobin", values: ["11.2"] } }, "হিমোগ্লোবিন এগারো দশমিক দুই").name, "save_measurement");
assert.equal(validateVoiceToolCall({ name: "ask_barta", args: { text: "made up words" } }, "আয়রন কেন দরকার").name, "clarify"); // text must be copied
assert.equal(validateVoiceToolCall({ name: "book_visit", args: { when: "আগামী মঙ্গলবার" } }, "ডাক্তার দেখাতে চাই আগামী মঙ্গলবার").name, "book_visit");
```

- [ ] **Step 2: Run them and watch them fail.** Run `npm run test:voice`. Expected: FAIL, unknown tool.
- [ ] **Step 3: Implement.** A `values` entry is valid only if it equals a number found by `parseSpokenNumber` over the transcript's words or digits. `when` and `text` must be copied from her words, using the same squash check as `start_draft`. Update the instruction: one tool, copy her words, never invent numbers, use `clarify` when unsure.
- [ ] **Step 4: Run them and watch them pass.** Run `npm run test:unit` and the contract suite. Expected: PASS.
- [ ] **Step 5: Write the eval script.** `scripts/voice-eval.mjs` posts every corpus line that rules leave `unknown` to `http://localhost:3000/api/ai/voice-intent` (header `Origin: http://localhost:3000`). It prints accuracy per action and exits 1 below 95%. It is run manually with `GEMINI_API_KEY` set, not in CI. Record the result in the PR.
- [ ] **Step 6: Commit.** Message: `Voice model: Phase 1 tools, values must come from her words`.

### Task 8: Task engine — ask for details, read back, wait for yes

**Files:**
- Create: `src/features/voice/voice-tasks.ts`
- Test: `src/features/voice/voice-tasks.test.mjs`

**Interfaces:**
- Consumes: `VoiceAction` (Task 6), `ParsedMeasurement` (Task 5), `createSupportRequestRequestSchema` (`src/lib/contracts/bondhon.ts`), the observation save shape accepted by `POST /api/jibonrekha` (`type: "observation"`), `statusNames` (`src/features/bondhon/bondhon-copy.ts`).
- Produces:
  - `type TaskContext = { role: "mother" | "other"; pregnancies: { id: string; label: string }[]; providers: { userId: string; name: string }[]; hemoglobin: { record: ShareableRecord; observedAt: string } | null; requests: { id: string; status: string; recipientName: string; active: boolean }[] }`
  - `type ApiRequest = { method: "GET" | "POST"; url: string; body?: unknown; idempotencyKey?: string }`
  - `type TaskState = { action: VoiceAction; slots: Record<string, string>; turns: number }`
  - `type TaskStep` is one of:
    - `{ kind: "ask"; state: TaskState; say: Words; choices: Words[] }`
    - `{ kind: "confirm"; state: TaskState; say: Words; requests: ApiRequest[] }`
    - `{ kind: "run"; requests: ApiRequest[]; say: Words }`
    - `{ kind: "form"; href: string; say: Words }`
    - `{ kind: "cancelled"; say: Words }`
  - `startTask(action: VoiceAction, ctx: TaskContext, lang: "en" | "bn", now: number, newKey: () => string): TaskStep`
  - `answerTask(state: TaskState, reply: string, ctx: TaskContext, lang: "en" | "bn", now: number, newKey: () => string): TaskStep`
  - `isYes(text: string): boolean`, `isNo(text: string): boolean`. Move `YES`/`NO` out of `ProhorVoice.tsx` and add জি, জ্বি, পাঠাও, রাখো, ঠিক, সেভ করো / থাক, বাতিল, রাখো না.
  - `statusWords(status: string): Words`: submitted/delivered → "sent, not confirmed yet"; acknowledged → "the provider accepted"; responded → "the provider replied"; closed → "closed".

- [ ] **Step 1: Write the failing tests.**

```js
const NOW = Date.parse("2026-12-10T04:00:00Z"); let n = 0; const key = () => `00000000-0000-4000-8000-${String(++n).padStart(12, "0")}`;
const mother = { role: "mother", pregnancies: [{ id: P1, label: "Pregnancy" }], providers: [{ userId: D1, name: "Demo Provider" }], hemoglobin: HB, requests: [] };
test("book_visit with one provider asks the day, then confirms a 7-day Bondhon request", () => {
  const ask = startTask({ type: "book_visit", when: null }, mother, "bn", NOW, key);
  assert.equal(ask.kind, "ask");
  const c = answerTask(ask.state, "আগামী মঙ্গলবার সকালে", mother, "bn", NOW, key);
  assert.equal(c.kind, "confirm"); assert.match(c.say.bn, /Demo Provider/u); assert.match(c.say.bn, /মঙ্গলবার/u);
  const body = createSupportRequestRequestSchema.parse(c.requests[0].body);
  assert.equal(body.recipientUserId, D1); assert.equal(Date.parse(body.coordination.expiresAt), NOW + 7 * 86_400_000);
  assert.equal(body.coordination.allowReplies, true); assert.equal(body.method, "text");
  assert.equal(answerTask(c.state, "হ্যাঁ", mother, "bn", NOW, key).kind, "run");
});
test("unclear reply while confirming cancels", () => { /* confirm, then reply "হুম টিভি চলছে" → kind "cancelled", no requests */ });
test("blood pressure saves two self-reported observations after one yes", () => { /* values 120/80 → 2 POST /api/jibonrekha bodies: systolic and diastolic, mm[Hg], same pregnancy, each with its own key; read-back says ১২০ বাই ৮০ */ });
test("hemoglobin with two pregnancies asks which; with none opens the Jibonrekha form", () => {});
test("share_record shares only measurement, observedAt and provenance of the latest hemoglobin", () => {});
test("stop_sharing with one active request confirms a revoke; with none says nothing is shared", () => {});
test("request_status runs without a yes and speaks statusWords", () => {});
test("non-mother gets sign-in, no requests", () => { /* role "other" → kind "form", href "/sign-in?next=%2Fapp%2Fbondhon" */ });
test("three unclear answers open the form with what is filled", () => {});
```

- [ ] **Step 2: Run them and watch them fail.** Run `node --test src/features/voice/voice-tasks.test.mjs`. Expected: FAIL, module not found.
- [ ] **Step 3: Implement.**
  - Build the request bodies with the real schemas' `.parse` so a wrong shape throws in tests.
  - Purpose: "সাক্ষাতের প্রস্তুতি" for booking, "রেকর্ড শেয়ার" for sharing. Message = her day/time words plus an optional note.
  - Numbers are read back digit by digit, in Bangla digits for `bn`.
  - `ask_barta` returns `run` with `POST /api/ai/chat` `{ question, language, retention: { mode: "ephemeral" } }`.
  - `call_place` and `call_emergency` are not handled here; they stay in `ProhorVoice`.
- [ ] **Step 4: Run them and watch them pass.** Run `npm run test:unit`. Expected: PASS.
- [ ] **Step 5: Commit.** Message: `Voice task engine: details, read-back and yes for Phase 1 actions`.

### Task 9: Runner and Hey Prohor wiring

**Files:**
- Create: `src/features/voice/voice-run.ts`
- Test: `src/features/voice/voice-run.test.mjs`
- Modify: `src/features/voice/ProhorVoice.tsx` (call tasks; use `isYes` / `isNo`; render the confirm card)

**Interfaces:**
- Consumes: `TaskStep`, `ApiRequest`, `TaskContext` (Task 8); `speakReadBack` (Task 10, wired at the end of this task).
- Produces:
  - `loadTaskContext(fetchImpl: typeof fetch): Promise<TaskContext>`. It reads `/api/me`, `/api/jibonrekha`, `/api/care-recipients`, `/api/care-records` and `/api/care-requests`. Any 401 → `role: "other"`.
  - `runRequests(requests: ApiRequest[], fetchImpl: typeof fetch, accountId: string): Promise<{ outcome: "done" | "signin" | "failed" | "conflict"; say: Words; data?: unknown }>`. It sends `Content-Type: application/json`, `Idempotency-Key` (from the request) and `X-Prohor-Account`.

- [ ] **Step 1: Write the failing tests.**

```js
test("401 says sign in and reports nothing saved", async () => { /* fetch → 401 → outcome "signin", say mentions sign in, never "saved" */ });
test("failure is not reported as saved and retry keeps the key", async () => { /* 503 → "failed"; second run sends the same Idempotency-Key */ });
test("second yes reuses the first request", async () => { /* two runRequests calls with the same ApiRequest objects → same keys sent */ });
test("409 says the record changed and asks her to look again", async () => {});
test("context: signed-out visitor is role other with empty lists", async () => {});
```

- [ ] **Step 2: Run them and watch them fail.** Run `node --test src/features/voice/voice-run.test.mjs`. Expected: FAIL.
- [ ] **Step 3: Implement `voice-run.ts`,** then wire `ProhorVoice`:
  - A Phase 1 action starts a task.
  - An `ask` step speaks and listens again.
  - A `confirm` step shows the existing confirm panel: read-back text in large type, buttons **হ্যাঁ / Yes**, **না / No**, **ঠিক করুন / Edit** (opens the module form). The panel has `role="alertdialog"` and focus moves to the Yes button. Spoken yes/no use `isYes` / `isNo`; anything else cancels.
  - A `run` step speaks the server's real result.
  - `call_emergency` focuses the existing Call 999 link and speaks it.
  - `call_place` focuses that Poth result's `tel:` link.
- [ ] **Step 4: Run tests and verify in the browser.** Run `npm run test:unit`, the contract suite and `npm run typecheck`. Then, on the local stack with typed input in the Hey Prohor panel, run each action once as the test mother. Check the database for exactly one new row per "yes" and none after "no".
- [ ] **Step 5: Commit.** Message: `Hey Prohor runs Phase 1 tasks through the existing APIs`.

### Task 10: Read-back voice — device first, Azure fallback

**Files:**
- Modify: `src/lib/contracts/barta.ts` (`bartaAudioRequestSchema`: add `{ text: 1..300, language, readBack: true }`)
- Modify: `src/app/api/ai/barta-audio/route.ts`
- Create: `src/features/voice/voice-speak.ts`
- Test: `tests/contracts/day3-audio.spec.ts`, `src/features/voice/voice-speak.test.mjs`

**Interfaces:**
- Produces:
  - `chooseSpeech(voices: { lang: string }[], lang: "en" | "bn"): "device" | "cloud"`
  - `speakReadBack(text: string, lang: "en" | "bn"): Promise<"device" | "cloud" | "text">`

- [ ] **Step 1: Write the failing tests.**
  - Contract tests, with `readIdentity` and the Supabase client stubbed in the fixture:
    - read-back cross-site → 403;
    - signed out → 401;
    - 301 characters → 400;
    - over the limit → 429;
    - signed-in mother with Azure config → one Azure call, `audio/mpeg`;
    - Azure not configured → 503;
    - the old ticket and help paths are unchanged.
  - Unit tests: `chooseSpeech([{ lang: "bn-BD" }], "bn") === "device"`, `chooseSpeech([{ lang: "en-US" }], "bn") === "cloud"`, `chooseSpeech([], "en") === "cloud"`.
- [ ] **Step 2: Run them and watch them fail.** Run the contract suite and `npm run test:voice`. Expected: FAIL.
- [ ] **Step 3: Implement.**
  - The `readBack` branch, in order: same-site → signed-in mother → `audio` limit → Azure only (skip bundled and Fish) → bounded bytes.
  - `speakReadBack` uses `speechSynthesis` with the device voice when `chooseSpeech` says `device`. Otherwise it POSTs to `/api/ai/barta-audio` and plays the audio. If that fails, it returns `"text"` and the card stays on screen.
- [ ] **Step 4: Run them and watch them pass.** Run the full unit and contract suites. Expected: PASS.
- [ ] **Step 5: Commit.** Message: `Read-backs: device voice first, Azure Bangla fallback for signed-in mothers`.

### Task 11: Live acceptance with the tester

No code; the evidence goes in the PR.

- [ ] **Step 1: Run the gates.** Run `npm run test:unit` (danger corpus 100%, no action without yes), then `node scripts/voice-eval.mjs` (≥ 95%).
- [ ] **Step 2: Tester run on this computer.** In Chrome at `localhost`, test every Phase 1 action aloud in Bangla, then once in English.
  - Do it four times, covering device voice on and off × Azure key set and unset.
  - Every miss becomes a corpus line and is re-run.
- [ ] **Step 3: Phones over HTTPS staging.** Repeat on Android Chrome and iPhone Safari once staging exists (demo P0 item 3).
- [ ] **Step 4: Record the results.** Write pass/fail per action per device in the PR description. Any action that does not pass by the freeze is hidden from the demo script.
