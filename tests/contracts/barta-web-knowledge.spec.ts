import { expect, test } from "@playwright/test";
import { existsSync, mkdtempSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { bartaAnswerSchema, type BartaAnswer } from "../../src/lib/contracts/barta";
import { buildBartaSpeechText } from "../../src/features/barta/barta-spoken-text";
import { getBartaSafetyResponse } from "../../src/features/barta/safety-gate";

type Web = typeof import("../../src/features/barta/web-knowledge");
let web: Web;
const realFetch = globalThis.fetch;
const url = "https://www.nhs.uk/pregnancy/hair-dye/";
const quote = "Most research shows that it is safe to colour your hair while pregnant.";
const page = `Hair dye. ${quote} Wear gloves when you apply it.`;
const unanswered: BartaAnswer = { status: "clarification", answer: null, citations: [], message: "Which one?", suggestions: [] };
const hair = "গর্ভাবস্থায় চুলে রং করা যাবে?";
let sent: { messages: { content: string }[]; plugins?: { include_domains: string[] }[] }[] = [];

test.beforeAll(() => {
  // Next resolves its server-only marker at compile time; the Node runner has no Next compiler.
  const load = createRequire(__filename);
  const marker = load.resolve("server-only");
  const empty = load.resolve(path.join(path.dirname(marker), "empty.js"));
  const saved = load.cache[marker];
  load(empty);
  load.cache[marker] = load.cache[empty];
  try { web = load("../../src/features/barta/web-knowledge") as Web; }
  finally { if (saved) load.cache[marker] = saved; else delete load.cache[marker]; }
});

function model(found: object, check: object = { supported: [0, 1, 2, 3], answers: true }) {
  sent = [];
  globalThis.fetch = (async (_: string, init: RequestInit) => {
    const body = JSON.parse(String(init.body));
    sent.push(body);
    return Response.json({ choices: [{ message: body.plugins
      ? { content: JSON.stringify(found), annotations: [{ url_citation: { url, title: "Hair dye", content: page } }] }
      : { content: JSON.stringify(check) } }] });
  }) as typeof fetch;
}
const good = { found: true, question: "গর্ভাবস্থায় চুলে রং করা যাবে কি?", claims: [{ text: "বেশিরভাগ গবেষণায় গর্ভাবস্থায় চুলে রং করা নিরাপদ বলা হয়েছে।", url, quote }] };

test.beforeEach(() => {
  process.env.OPENROUTER_API_KEY = "synthetic";
  delete process.env.BARTA_KNOWLEDGE_SERVICE_KEY;
  process.env.BARTA_WEB_ANSWERS_FILE = path.join(mkdtempSync(path.join(tmpdir(), "barta-web-")), "answers.jsonl");
  model(good);
});
test.afterEach(() => { globalThis.fetch = realFetch; delete process.env.OPENROUTER_API_KEY; delete process.env.BARTA_WEB_ANSWERS_FILE; });

const ask = (question: string, answer: BartaAnswer = unanswered, language: "bn" | "en" = "bn") =>
  web.answerFromWeb({ question, language, answer, consent: true, allowSearch: async () => true });

test("an unanswered question is answered from a quoted trusted page and labelled as not doctor-checked", async () => {
  const found = await ask(hair);
  const answer = bartaAnswerSchema.parse(found!.answer);
  if (answer.status !== "grounded") throw new Error("not answered");
  expect(answer.origin).toBe("web");
  expect(answer.citations[0]).toMatchObject({ publisher: "NHS", url });
  expect(answer.citations[0].reviewedAt).toBeUndefined();
  expect(answer.limitations[0]).toContain("যাচাই করেননি");
  expect(buildBartaSpeechText(answer, "bn")).not.toContain("যাচাই করা সূত্র");
  expect(buildBartaSpeechText(answer, "bn")).toContain("যাচাই করেননি");
});

test("a saved answer is reused for the same question in other words, with no second search and no raw question kept", async () => {
  const found = await ask(hair);
  await found!.save!();
  const file = readFileSync(process.env.BARTA_WEB_ANSWERS_FILE!, "utf8");
  expect(JSON.parse(file)).toMatchObject({ language: "bn", question: good.question });
  model({ found: false });
  const again = await ask("চুলে রং করা যাবে কি গর্ভাবস্থায়");
  expect(again!.answer).toMatchObject({ status: "grounded", origin: "web" });
  expect(sent).toHaveLength(0);
  expect(await ask("গর্ভাবস্থায় চুলে তেল দেওয়া যাবে?")).toBeUndefined(); // another subject never borrows it
  expect(sent).toHaveLength(1);
});

test("when, why and not stay part of a question's identity", () => {
  const key = (q: string) => web.webQuestionKey(q, "bn");
  expect(key("বাচ্চাকে কবে পানি দেব")).not.toBe(key("বাচ্চাকে কেন পানি দেব"));
  expect(key("গর্ভাবস্থায় পেঁপে খাওয়া যাবে কি")).not.toBe(key("গর্ভাবস্থায় আনারস খাওয়া যাবে কি"));
  expect(key("প্রসবের আগে গোসল করা যাবে")).not.toBe(key("প্রসবের পরে গোসল করা যাবে"));
});

test("invented quotes, other sites, new numbers and unsupported sentences are never shown", async () => {
  const claim = good.claims[0];
  for (const bad of [
    { ...claim, quote: "Hair dye is always completely safe for every baby." },
    { ...claim, url: "https://www.nhs.uk.example.com/pregnancy/" },
    { ...claim, url: "https://somesurgery.nhs.uk/hair" },
    { ...claim, text: "১২ সপ্তাহ পরে চুলে রং করা নিরাপদ।" },
  ]) {
    model({ ...good, claims: [bad] });
    expect(await ask(hair), JSON.stringify(bad)).toBeUndefined();
  }
  model(good, { supported: [], answers: true });
  expect(await ask(hair)).toBeUndefined();
  model(good, { supported: [0], answers: false });
  expect(await ask(hair)).toBeUndefined();
  model({ ...good, claims: [claim, { ...claim, text: "ভেষজ রং আরও ভালো।" }] }, { supported: [0], answers: true });
  expect((await ask(hair))!.answer).toMatchObject({ answer: claim.text });
});

test("danger, symptoms, medicines, conditions, chat and other subjects never go to the internet", async () => {
  for (const question of [
    "গর্ভাবস্থায় রক্তপাত হলে কী করব?", "বাচ্চার জ্বর হলে কী করব?", "গর্ভাবস্থায় প্যারাসিটামল কত মিগ্রা খাব?",
    "গর্ভাবস্থায় আমার ডায়াবেটিস, পেঁপে খাওয়া যাবে?", "বাচ্চার টিকা কবে দেব?", "পেটের বাচ্চা ছেলে হবে কি?",
    "গর্ভপাত কীভাবে করব?", "Who won the cricket match yesterday?", "ধন্যবাদ", "প্রসবের পরে",
  ]) expect(await ask(question), question).toBeUndefined();
  expect(await ask("How do I treat a rash on my baby?", unanswered, "en")).toBeUndefined();
  for (const reason of ["urgent_care", "crisis_support", "mental_health_support", "outside_education_scope"] as const)
    expect(await ask(hair, { status: "abstained", reason, answer: null, citations: [], message: "x" })).toBeUndefined();
  expect(sent).toHaveLength(0);
});

test("personal details are removed before the search; if they cannot be separated, nothing is sent", async () => {
  await ask("আমার নাম রহিমা বেগম। আমার নম্বর ০১৭১১-২২৩৩৪৪, গর্ভাবস্থায় চুলে রং করা যাবে?");
  expect(sent.length).toBeGreaterThan(0);
  expect(JSON.stringify(sent)).not.toMatch(/রহিমা|বেগম|২২৩৩৪৪/u);
  model(good);
  await ask("আমার নাম রহিমা বেগম গর্ভাবস্থায় চুলে রং করা যাবে");
  expect(sent).toHaveLength(0);
});

test("a reviewed answer stays, except general food advice that never mentions the food she named", async () => {
  const food = (answer: string): BartaAnswer => ({ status: "grounded", answer, limitations: ["x"], citations: [{
    sourceId: crypto.randomUUID(), chunkId: crypto.randomUUID(), sourceVersion: "1", title: "Food", publisher: "NHS", url, locator: "p", reviewedAt: "2026-12-01T00:00:00Z" }] });
  expect(await ask("গর্ভাবস্থায় মাছ খাওয়া যাবে?", food("খাবারে মাছ রাখতে পারেন।"))).toBeUndefined();
  expect(await ask("গর্ভাবস্থায় কী খাব?", food("নানা ধরনের খাবার খান।"))).toBeUndefined();
  expect(sent).toHaveLength(0);
  expect(await ask("গর্ভাবস্থায় পেঁপে খাওয়া যাবে কি", food("নানা ধরনের খাবার খান।"))).toMatchObject({ answer: { origin: "web" } });
  model({ found: false });
  const general = await ask("গর্ভাবস্থায় আনারস খাওয়া কি নিরাপদ", food("নানা ধরনের খাবার খান।"));
  expect(general).toMatchObject({ answer: { answer: "নানা ধরনের খাবার খান।", opener: expect.stringContaining("আলাদা তথ্য পাইনি") } });
});

test("a reviewed answer Barta itself calls only close to the question gives way to a direct one, and stays if none is found", async () => {
  const source = { sourceId: "3f0c1a52-6f0e-4b8e-9d2c-1a2b3c4d5e6f", chunkId: "4f0c1a52-6f0e-4b8e-9d2c-1a2b3c4d5e6f", sourceVersion: "1", title: "Food", publisher: "WHO", url: "https://www.who.int/x", locator: "p1", reviewedAt: "2026-01-01" };
  const reviewed = (answer: string, opener?: string): BartaAnswer => ({ status: "grounded", answer, citations: [source], limitations: ["General education"], actionLevel: "education", ...(opener && { opener }) });
  // The real words of the dataset matcher, so a change there fails here.
  const matcher = readFileSync("src/features/barta/approved-knowledge.ts", "utf8");
  const openers = [...matcher.matchAll(/"([^"\n]*(?:হুবহু এই প্রশ্নের|কাছাকাছি বিষয়ে|exact answer|closest reviewed)[^"\n]*)"/gu)].map(match => match[1]);
  expect(openers.length).toBeGreaterThanOrEqual(6);
  for (const opener of openers) expect((await ask(hair, reviewed("নিয়মিত চেকআপে যান।", opener)))?.answer, opener).toMatchObject({ origin: "web" });
  expect(await ask(hair, reviewed("নিয়মিত চেকআপে যান।"))).toBeUndefined();
  model({ found: false });
  expect(await ask("গর্ভাবস্থায় দাঁতের চিকিৎসা করা যাবে?", reviewed("নিয়মিত চেকআপে যান।", openers[0]))).toBeUndefined();
  // "চা" (tea) is not mentioned by "কাঁচা" (raw).
  model(good);
  expect((await ask("গর্ভাবস্থায় চা খাওয়া যাবে?", reviewed("কাঁচা মাছ এড়িয়ে চলুন।")))?.answer).toMatchObject({ origin: "web" });
});

test("no key, a busy service, a spent limit or a broken reply leaves Barta's own answer in place", async () => {
  expect(await web.answerFromWeb({ question: hair, language: "bn", answer: unanswered, consent: true, allowSearch: async () => false })).toBeUndefined();
  expect(sent).toHaveLength(0);
  globalThis.fetch = (async () => new Response(null, { status: 429 })) as typeof fetch;
  expect(await ask(hair)).toBeUndefined();
  globalThis.fetch = (async () => { throw new Error("offline"); }) as typeof fetch;
  expect(await ask(hair)).toBeUndefined();
  model(good);
  process.env.PROHOR_AI_KILL_BARTA_WEB = "1";
  expect(await ask(hair)).toBeUndefined();
  delete process.env.PROHOR_AI_KILL_BARTA_WEB;
  delete process.env.OPENROUTER_API_KEY;
  expect(await ask(hair)).toBeUndefined();
  expect(sent).toHaveLength(0);
  expect(existsSync(process.env.BARTA_WEB_ANSWERS_FILE!)).toBe(false);
});

test("only an internet answer may leave out the review date", () => {
  const citation = { sourceId: crypto.randomUUID(), chunkId: crypto.randomUUID(), sourceVersion: "1", title: "T", publisher: "NHS", url, locator: "p" };
  const base = { status: "grounded", answer: "x", limitations: ["y"], citations: [citation] };
  expect(bartaAnswerSchema.safeParse(base).success).toBe(false);
  expect(bartaAnswerSchema.safeParse({ ...base, origin: "web" }).success).toBe(true);
});

test("giving a baby water to drink is a question, not broken waters", () => {
  for (const q of ["বাচ্চাকে কবে থেকে পানি খাওয়াব", "কত মাস থেকে বাচ্চাকে পানি দেব", "বাচ্চাকে পানি খাওয়ানো যাবে কি"])
    expect(getBartaSafetyResponse(q, "bn"), q).toBeFalsy();
  for (const q of ["পানি ভেঙে গেছে", "যোনি দিয়ে পানি যাচ্ছে থামছে না", "পরিষ্কার পানি বের হচ্ছে একটু একটু করে", "পানি খাওয়ার পর পানি ভাঙছে মনে হয়"])
    expect(getBartaSafetyResponse(q, "bn"), q).toBeTruthy();
});

test("without explicit consent nothing is sent to the AI/web-search service", async () => {
  expect(await web.answerFromWeb({ question: hair, language: "bn", answer: unanswered, allowSearch: async () => true })).toBeUndefined();
  expect(await web.answerFromWeb({ question: hair, language: "bn", answer: unanswered, consent: false, allowSearch: async () => true })).toBeUndefined();
  expect(sent).toHaveLength(0);
});
