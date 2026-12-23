import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const logic = await import("../../src/features/shonket/care/care-flow-logic.ts");
const {
  SEEDED_SAMPLE_MESSAGE, isSeededSample, stripSeededSample, normalizePhone,
  composeWizardPurpose, appendOnce, toggleSentence, sentencePresent,
  nextBlockReason, hasMeaningfulDraft, plainRecordTitle, truncateAtWord,
} = logic;
const flow = readFileSync("src/features/shonket/care/CareFlow.tsx", "utf8");
const draft = readFileSync("src/features/shonket/care/care-flow-draft.ts", "utf8");
const css = readFileSync("src/features/shonket/care/care.css", "utf8");
const page = readFileSync("src/app/app/care/new/page.tsx", "utf8");
const seed = readFileSync("src/app/api/demo/seed/route.ts", "utf8");

test("1 sample prefill: seed plants no shonket draft, page never passes the sample as her words", () => {
  assert.ok(!seed.includes(`module: "shonket", payload`), "seed must not create a shonket draft row");
  assert.match(seed, /No shonket row/);
  assert.match(page, /isSeededSample\(saved\)/);
  assert.match(page, /initialMessage=\{sampleDraft \? "" : saved\}/);
  assert.equal(isSeededSample(SEEDED_SAMPLE_MESSAGE), true);
  assert.equal(isSeededSample(`  ${SEEDED_SAMPLE_MESSAGE}  `), true);
  assert.equal(stripSeededSample(SEEDED_SAMPLE_MESSAGE), "");
  assert.equal(stripSeededSample("আমার নিজের লেখা"), "আমার নিজের লেখা");
  // previously-seeded sample in a saved draft is dropped on read, retry included
  assert.match(draft, /stripSeededSample\(draft\.message\)/);
  assert.match(draft, /isSeededSample\(draft\.retry\.body\.message\)/);
  // example is placeholder only
  assert.match(flow, /placeholder=\{t\(w\("For example:/);
  assert.match(flow, /শুধু উদাহরণ/);
  // cancel + submit clear account and device drafts
  assert.match(flow, /clearAccountDraft/);
  assert.match(flow, /method: "PUT"[\s\S]*module: "shonket", payload: \{ message: "" \}/);
  assert.ok((flow.match(/saveFlowDraft\(account, null\)/g) ?? []).length >= 3);
});

test("2 AAC: compact existing variant, Bangla Undo, .sk containment in care.css", () => {
  assert.match(flow, /<AACComposer bare pictureBoard sentenceFirst initialLanguage=/);
  assert.match(flow, /className="sk-aac"/);
  for (const needle of [
    '.sk .sk-aac [data-aac="sentence"]',
    '.sk .sk-aac [data-aac="categories"] [role="tablist"]',
    '.sk .sk-aac [data-aac="categories"] [role="tab"]',
    '.sk .sk-aac [data-aac="tiles"]',
    "flex-wrap:wrap;overflow-x:visible",
    "grid-template-columns:repeat(2,minmax(0,1fr))",
    "minmax(min(190px,100%),1fr)",
  ]) assert.ok(css.includes(needle), `care.css missing containment: ${needle}`);
});

test("3 callback phone: Bangla digits normalised, +880 kept whole, invalid refused", () => {
  assert.deepEqual(normalizePhone("০১৭১২৩৪৫৬৭৮"), { canonical: "+8801712345678", valid: true });
  assert.deepEqual(normalizePhone("+8801712345678"), { canonical: "+8801712345678", valid: true });
  assert.deepEqual(normalizePhone("+880 1712-345678"), { canonical: "+8801712345678", valid: true });
  assert.deepEqual(normalizePhone("8801712345678"), { canonical: "+8801712345678", valid: true });
  assert.equal(normalizePhone("0171234567").valid, false); // too short
  assert.equal(normalizePhone("01212345678").valid, false); // not a mobile prefix
  assert.equal(normalizePhone("").valid, false);
  assert.match(flow, /type="tel" inputMode="tel"/);
  assert.match(flow, /CALL_TIMES/);
  assert.match(flow, /এই ডেমো এখনো আসল কল করে না/);
  assert.match(flow, /কলের অপেক্ষা করবেন না/);
});

test("5 purpose: budgeted, never mid-word, callback phone never dropped, review === submitted", () => {
  const longTopic = "রক্তচাপ নিয়ে অনেক লম্বা প্রশ্ন ".repeat(12).trim(); // ~360 chars
  const purpose = composeWizardPurpose({
    topic: longTopic,
    concerns: ["মাথাব্যথা বা দৃষ্টির সমস্যা", "রক্তপাত বা তরল বের হওয়া", "শিশুর নড়াচড়া", "জ্বর"],
    onsetLabel: "আজ", sinceLabel: "কবে থেকে",
    callback: { phone: "+8801712345678", timeLabel: "সকালে", label: "কলব্যাক" },
  });
  assert.ok(purpose.length <= 300, `purpose ${purpose.length} > 300`);
  assert.ok(purpose.includes("কলব্যাক: +8801712345678 (সকালে)"), "callback phone must survive whole");
  assert.ok(!purpose.includes("… ") || purpose.includes("… ·"), "truncation only at a word boundary");
  const topicPart = purpose.split(" · ")[0].replace(/…$/, "");
  assert.ok(longTopic.startsWith(topicPart), "kept topic is a whole-word prefix");
  assert.ok(!longTopic.slice(topicPart.length).startsWith("্"), "no sliced conjunct/word");
  // short purpose is untouched and exact
  assert.equal(
    composeWizardPurpose({ topic: "সাক্ষাতের প্রস্তুতি", concerns: ["জ্বর"], onsetLabel: "এখন", sinceLabel: "কবে থেকে" }),
    "সাক্ষাতের প্রস্তুতি · জ্বর · কবে থেকে: এখন");
  assert.equal(truncateAtWord("একটি লম্বা বাক্য এখানে", 10), "একটি…");
  // review shows the exact submitted string, submit sends that same value
  assert.match(flow, /বিষয়ের লাইন, ঠিক যেভাবে যাবে/);
  assert.match(flow, /<dd>\{exactPurpose\}<\/dd>/);
  assert.match(flow, /purpose: exactPurpose,/);
  assert.ok(!flow.includes(".slice(0, 300)"), "no mid-word slice in the wizard");
});

test("4 back/draft: history per step, beforeunload, localStorage draft, resume offered", () => {
  assert.match(flow, /history\.pushState\(\{ skStep: step \}/);
  assert.match(flow, /addEventListener\("popstate"/);
  assert.match(flow, /addEventListener\("beforeunload"/);
  assert.match(draft, /localStorage\.setItem\(prefix \+ account/);
  assert.match(draft, /sessionStorage\.getItem/, "legacy session draft migrated");
  assert.match(flow, /আপনার একটি অসমাপ্ত লেখা আছে/);
  assert.match(flow, /এই ডিভাইসে, আপনার অ্যাকাউন্টের জন্য রাখা ছিল/);
  assert.equal(hasMeaningfulDraft({ step: 1, method: null, message: "", concerns: [], to: null, own: "", phone: "", retry: null }), false);
  assert.equal(hasMeaningfulDraft({ step: 1, method: null, message: "কিছু", concerns: [], to: null, own: "", phone: "", retry: null }), true);
});

test("6 next/send never dead: disabled with a plain reason, retry, stale recipient", () => {
  const base = { method: null, message: "", phoneValid: false, recipientsState: "ready", to: null, toStale: false, purpose: "x", own: "", chosenRecordCount: 0 };
  assert.equal(nextBlockReason({ ...base, step: 1 }), "method");
  assert.equal(nextBlockReason({ ...base, step: 2, method: "text" }), "message");
  assert.equal(nextBlockReason({ ...base, step: 2, method: "call", message: "কল করুন" }), "phone");
  assert.equal(nextBlockReason({ ...base, step: 2, method: "call", message: "কল করুন", phoneValid: true }), null);
  assert.equal(nextBlockReason({ ...base, step: 4, recipientsState: "loading" }), "recipients-loading");
  assert.equal(nextBlockReason({ ...base, step: 4, recipientsState: "failed" }), "recipients-failed");
  assert.equal(nextBlockReason({ ...base, step: 4, toStale: true }), "recipient-stale");
  assert.equal(nextBlockReason({ ...base, step: 4, to: "x", purpose: "own", own: " " }), "own-purpose");
  assert.equal(nextBlockReason({ ...base, step: 5, chosenRecordCount: 21 }), "records-too-many");
  assert.match(flow, /disabled=\{Boolean\(blockFor\(from\)\)\}/);
  assert.match(flow, /আবার চেষ্টা করুন/);
  assert.match(flow, /আগে বাছা মানুষটি এখন নেই/);
  assert.ok(!flow.includes('"they"'), "no bare 'they' recipient");
});

test("7 records: failure is not 'no records', plain titles, >20 specific message", () => {
  assert.match(flow, /recordsState === "failed"/);
  assert.match(flow, /তার মানে এই নয় যে নথি নেই/);
  assert.match(flow, /onClick=\{loadRecords\}/);
  assert.match(flow, /এক অনুরোধে সর্বোচ্চ ২০টি যায়/);
  assert.equal(plainRecordTitle({ type: "maternal_observation", fields: { measurement: { kind: "hemoglobin" }, label: "Synthetic QA record" } }, "bn"), "হিমোগ্লোবিন");
  assert.equal(plainRecordTitle({ type: "pregnancy_record", fields: { label: "Synthetic review pregnancy" } }, "bn"), "গর্ভাবস্থার রেকর্ড");
  assert.equal(plainRecordTitle({ type: "unknown_type", fields: {} }, "bn"), "স্বাস্থ্য নথি");
});

test("8/9 double-submit guard, real disabled Send, stable key, cancel confirm + pending", () => {
  assert.match(flow, /if \(submitting\.current \|\| send === "busy"\) return/);
  assert.match(flow, /disabled=\{!ok \|\| send === "busy"/);
  assert.ok(!flow.includes("aria-disabled={!ok"), "Send must be really disabled, not aria-only");
  assert.match(flow, /retry\.current = \{ key: crypto\.randomUUID\(\), body: body\.data \}/);
  assert.match(flow, /key: retry\.current\.key/);
  assert.match(flow, /বাতিল করে লেখাটা মুছে ফেলবেন\?/);
  assert.match(flow, /বাতিল করা হচ্ছে…/);
  assert.match(flow, /disabled=\{cancelling\}/);
});

test("10 small wizard: duplicates prevented/toggled, limit spoken, review + post-send honesty", () => {
  assert.equal(appendOnce("আমার সাহায্য দরকার।", "আমার সাহায্য দরকার।").reason, "duplicate");
  assert.equal(appendOnce("কিছু", "আরেকটি বাক্য।").added, true);
  assert.equal(appendOnce("x".repeat(995), "আরেকটি বাক্য।").reason, "limit");
  const toggledOff = toggleSentence("আমার সাহায্য দরকার।", "আমার সাহায্য দরকার।");
  assert.equal(toggledOff.removed, true);
  assert.equal(toggledOff.message, "");
  assert.equal(sentencePresent("আমার  সাহায্য দরকার।", "আমার সাহায্য দরকার।"), true);
  assert.match(flow, /এই বাক্যটি আপনার বার্তায় আগেই আছে/);
  assert.match(flow, /১,০০০ অক্ষর হয়ে গেছে/);
  assert.match(flow, /onPaste=/);
  assert.match(flow, /খুব খারাপ লাগলে এই উত্তরের অপেক্ষা করবেন না/);
  assert.match(flow, /পাঠানোর পর: /);
  assert.match(flow, /আপনার অনুরোধ পাঠানো হয়েছে/);
  assert.match(flow, /উত্তরের নিশ্চয়তা নেই/);
});
