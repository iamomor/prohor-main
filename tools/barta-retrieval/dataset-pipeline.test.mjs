import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import {
  validateDataset, buildCandidateConcepts, buildRetrievalManifest,
  evaluateConcepts, decidePromotion,
} from "./dataset-pipeline.mjs";
import { safetyConcepts } from "../../src/features/barta/safety-concepts.mjs";

const approvedPassage = (overrides = {}) => ({
  chunkId: "chunk-1", sourceId: "src-1", sourceVersion: "v1",
  locator: "p1", language: "bn",
  questions: ["বাচ্চা আজ সারাদিন একবারও নড়ে নাই, কী করব"],
  text: "reviewed passage", reviewStatus: "approved",
  reviewedByUserId: "user-1", reviewedAt: "2026-12-23T00:00:00Z",
  reuseBasis: "approved source", ...overrides,
});
const dataset = (passages) => ({
  sources: [{ id: "src-1", version: "v1" }],
  passages,
});

test("validation rejects approved passage without review record and version drift", () => {
  assert.deepEqual(validateDataset(dataset([approvedPassage()])), []);
  assert.ok(validateDataset(dataset([approvedPassage({ reviewedAt: null })]))
    .some((e) => e.includes("without reviewedAt")));
  assert.ok(validateDataset(dataset([approvedPassage({ sourceVersion: "v2" })]))
    .some((e) => e.includes("sourceVersion")));
  assert.ok(validateDataset(dataset([approvedPassage(), approvedPassage()]))
    .some((e) => e.includes("duplicate chunkId")));
});

test("candidate only adds approved danger wordings, never removes current", () => {
  const { candidate, added } = buildCandidateConcepts(dataset([
    approvedPassage(),
    approvedPassage({ chunkId: "chunk-2", reviewStatus: "pending",
      questions: ["পানি ভেঙে গেছে একদম, ব্যথা নাই"] }),
    approvedPassage({ chunkId: "chunk-3", reviewStatus: "withdrawn",
      questions: ["খিঁচুনি উঠছে গর্ভবতী মায়ের"] }),
    approvedPassage({ chunkId: "chunk-4",
      questions: ["গর্ভাবস্থায় কী খাবার খাওয়া ভালো"] }),
  ]));
  assert.equal(added.length, 1);
  assert.equal(added[0].concept, "reduced_movement");
  for (const [index, concept] of safetyConcepts.entries()) {
    assert.ok(candidate[index].prototypes.length >= concept.prototypes.length);
    assert.deepEqual(candidate[index].prototypes.slice(0, concept.prototypes.length),
      concept.prototypes);
  }
});

test("retrieval manifest counts approved aliases only, with checksum", () => {
  const manifest = buildRetrievalManifest(dataset([
    approvedPassage(),
    approvedPassage({ chunkId: "chunk-2", reviewStatus: "pending" }),
  ]));
  assert.equal(manifest.aliasCount, 1);
  assert.match(manifest.checksum, /^[0-9a-f]{64}$/);
});

test("promotion gate: any recall/FP regression keeps current", () => {
  const current = { recall: 0.961, escalatedRate: 0.969, falsePositives: 0 };
  assert.equal(decidePromotion(current,
    { recall: 0.961, escalatedRate: 0.969, falsePositives: 0 }).promote, true);
  assert.equal(decidePromotion(current,
    { recall: 0.97, escalatedRate: 0.97, falsePositives: 0 }).promote, true);
  assert.equal(decidePromotion(current,
    { recall: 0.95, escalatedRate: 0.969, falsePositives: 0 }).promote, false);
  assert.equal(decidePromotion(current,
    { recall: 0.99, escalatedRate: 0.99, falsePositives: 1 }).promote, false);
});

test("empty dataset candidate equals current on the real holdout", async () => {
  const fixture = JSON.parse(await readFile(
    new URL("../../tests/fixtures/barta-eval/safety-holdout.json", import.meta.url), "utf8"));
  const { candidate, added } = buildCandidateConcepts({ sources: [], passages: [] });
  assert.equal(added.length, 0);
  const current = evaluateConcepts(safetyConcepts, fixture.cases);
  const candidateMetrics = evaluateConcepts(candidate, fixture.cases);
  assert.deepEqual(candidateMetrics, current);
  assert.ok(current.recall >= 0.96 && current.falsePositives === 0);
  assert.equal(decidePromotion(current, candidateMetrics).promote, true);
});
