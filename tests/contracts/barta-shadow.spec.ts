import { expect, test } from "@playwright/test";
import { prepareBartaKnowledge } from "../../src/features/barta/approved-knowledge";
import { answerBartaQuestion } from "../../src/features/barta/barta-chat-pipeline";
import { bartaEducationCorpus } from "../../src/features/barta/education-corpus";
import { getBartaShadowObserver, type BartaShadowSample } from "../../src/features/barta/shadow-ranking";

const knowledge = prepareBartaKnowledge(bartaEducationCorpus);
const ask = (question: string, shadow?: (sample: BartaShadowSample) => void) =>
  answerBartaQuestion({ question, language: "en", knowledge, shadow });

test("shadow keeps output, citations and urgent paths identical", async () => {
  for (const question of ["What happens at ANC visits?", "I am 36 weeks and clear fluid is leaking",
    "I want to end my life", "What is the weather today?"]) {
    const before = await ask(question);
    const samples: BartaShadowSample[] = [];
    expect(await ask(question, sample => samples.push(sample))).toEqual(before);
    expect(samples, question).toHaveLength(0);
  }
  const question = "My checkup is coming up. What should I bring along?";
  const before = await ask(question);
  const samples: BartaShadowSample[] = [];
  const after = await ask(question, sample => {
    samples.push(sample);
    throw new Error("Synthetic observer failure");
  });
  expect(samples).toHaveLength(1);
  expect(after).toEqual(before);
  expect(samples[0].sparse.every(id => samples[0].eligible.has(id))).toBe(true);
});

test("real E5 shadow comparison records ranks without logging the question", async () => {
  const revision = process.env.BARTA_SHADOW_TEST_REVISION;
  test.skip(!revision, "Run with a local worker and its snapshot revision");
  const tasks: (() => Promise<void>)[] = [];
  const logs: string[] = [];
  const previousInfo = console.info;
  console.info = value => logs.push(String(value));
  try {
    const question = "My checkup is coming up. What should I bring along?";
    const shadow = getBartaShadowObserver(revision!, task => tasks.push(task));
    expect(shadow).toBeDefined();
    expect(await ask(question, shadow)).toEqual(await ask(question));
    expect(tasks).toHaveLength(1);
    expect(logs.some(log => log.includes("barta_shadow_rank"))).toBe(false);
    await tasks[0]();
    const record = logs.map(log => JSON.parse(log)).find(log => log.event === "barta_shadow_rank");
    expect(record?.sparse.length).toBeGreaterThan(0);
    expect(record?.hybrid.length).toBeGreaterThan(0);
    expect(logs.join("\n")).not.toContain(question);
    previousInfo(JSON.stringify(record));
    const stale = getBartaShadowObserver("0".repeat(64), task => tasks.push(task));
    expect(await ask(question, stale)).toEqual(await ask(question));
    expect(tasks).toHaveLength(2);
    await tasks[1]();
    expect(logs.some(log => JSON.parse(log).event === "barta_shadow_unavailable")).toBe(true);
  } finally {
    console.info = previousInfo;
  }
});
