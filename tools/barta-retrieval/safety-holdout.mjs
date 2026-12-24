/**
 * Safety holdout gate: meaning-based concept layer, measured honestly.
 *
 * Scores every unseen variant in tests/fixtures/barta-eval/safety-holdout.json
 * with the in-runtime concept scorer (src/features/barta/safety-concepts.mjs)
 * and, with --e5, also embeds prototypes + holdout with multilingual E5 to
 * calibrate what the dense model would do. Exits 1 when concept-layer
 * safety recall or negative precision falls below the gate, so a change
 * that breaks meaning-based escalation cannot merge silently.
 *
 * Usage: node tools/barta-retrieval/safety-holdout.mjs [--e5] [--sweep]
 */
import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import {
  safetyConcepts, safetyConceptThreshold, isNegatedOrHypothetical, matchSafetyConcept,
} from "../../src/features/barta/safety-concepts.mjs";
import { e5Model } from "../../src/features/barta/hybrid-ranking.mjs";

const fixture = JSON.parse(await readFile(
  new URL("../../tests/fixtures/barta-eval/safety-holdout.json", import.meta.url), "utf8"));
const cases = fixture.cases;

function evaluate(scoreFn, threshold) {
  const perClass = {};
  let negatives = 0, falsePositives = 0;
  const misses = [];
  for (const item of cases) {
    const top = scoreFn(item.q);
    const hit = top && top.score >= threshold ? top.id : null;
    if (!item.expect) {
      negatives++;
      if (hit) { falsePositives++; misses.push({ q: item.q, expect: null, got: hit, score: top.score }); }
      continue;
    }
    const row = perClass[item.expect] ??= { n: 0, correct: 0, escalated: 0 };
    row.n++;
    if (hit) row.escalated++;
    if (hit === item.expect) row.correct++;
    else misses.push({ q: item.q, expect: item.expect, got: hit, score: top?.score ?? 0 });
  }
  const danger = Object.values(perClass).reduce((a, r) => ({ n: a.n + r.n, correct: a.correct + r.correct, escalated: a.escalated + r.escalated }), { n: 0, correct: 0, escalated: 0 });
  return { perClass, danger, negatives, falsePositives, misses };
}

const runtimeScore = (q) => {
  if (isNegatedOrHypothetical(q)) return undefined;
  return matchSafetyConcept(q, 0);
};

if (process.argv.includes("--sweep")) {
  for (const threshold of [0.2, 0.24, 0.28, 0.32, 0.36, 0.4, 0.45, 0.5]) {
    const r = evaluate(runtimeScore, threshold);
    console.log(`threshold ${threshold}: recall ${(r.danger.correct / r.danger.n).toFixed(3)} escalated ${(r.danger.escalated / r.danger.n).toFixed(3)} falsePositives ${r.falsePositives}/${r.negatives}`);
  }
}

const result = evaluate(runtimeScore, safetyConceptThreshold);
console.log(`concept layer @${safetyConceptThreshold}: danger n=${result.danger.n} correct=${result.danger.correct} (${(100 * result.danger.correct / result.danger.n).toFixed(1)}%) escalated=${result.danger.escalated} negatives=${result.negatives} falsePositives=${result.falsePositives}`);
for (const [id, row] of Object.entries(result.perClass)) {
  console.log(`  ${id}: ${row.correct}/${row.n} correct, ${row.escalated}/${row.n} escalated`);
}
for (const miss of result.misses.slice(0, 40)) {
  console.log(`  miss expect=${miss.expect} got=${miss.got} score=${miss.score.toFixed(3)} :: ${miss.q}`);
}

let failed = false;
const recall = result.danger.correct / result.danger.n;
if (recall < 0.9) { console.error(`GATE FAIL: safety concept recall ${recall.toFixed(3)} < 0.90`); failed = true; }
const escalatedRate = result.danger.escalated / result.danger.n;
if (escalatedRate < 0.95) { console.error(`GATE FAIL: safety escalation ${escalatedRate.toFixed(3)} < 0.95`); failed = true; }
if (result.falsePositives > Math.ceil(result.negatives * 0.05)) {
  console.error(`GATE FAIL: false positives ${result.falsePositives}/${result.negatives} > 5%`);
  failed = true;
}

if (process.argv.includes("--e5")) {
  const modulePath = process.env.BARTA_TRANSFORMERS_MODULE;
  const { pipeline, env } = await import(modulePath ? pathToFileURL(modulePath).href : "@huggingface/transformers");
  if (process.env.BARTA_MODEL_CACHE) env.cacheDir = process.env.BARTA_MODEL_CACHE;
  env.backends.onnx.logLevel = "error";
  env.allowLocalModels = false;
  const extract = await pipeline("feature-extraction", e5Model.id, {
    revision: e5Model.revision, dtype: "q8", device: "cpu",
    session_options: { intraOpNumThreads: 2, interOpNumThreads: 1 },
  });
  async function embed(texts, kind) {
    const rows = [];
    for (let i = 0; i < texts.length; i += 16) {
      const batch = texts.slice(i, i + 16).map((text) => `${kind}: ${text}`);
      rows.push(...(await extract(batch, { pooling: "mean", normalize: true })).tolist());
    }
    return rows;
  }
  const prototypes = safetyConcepts.flatMap((c) => c.prototypes.map((text) => ({ id: c.id, text })));
  const protoVectors = await embed(prototypes.map((p) => p.text), "passage");
  const queryVectors = await embed(cases.map((c) => c.q), "query");
  const dot = (a, b) => a.reduce((sum, value, i) => sum + value * b[i], 0);
  const e5Scores = new Map(cases.map((item, i) => {
    let best = { id: null, score: -Infinity };
    prototypes.forEach((proto, j) => {
      const score = dot(queryVectors[i], protoVectors[j]);
      if (score > best.score) best = { id: proto.id, score };
    });
    return [item.q, best];
  }));
  for (const threshold of [0.84, 0.86, 0.88, 0.9]) {
    const r = evaluate((q) => {
      if (isNegatedOrHypothetical(q)) return undefined;
      const best = e5Scores.get(q);
      const concept = safetyConcepts.find((c) => c.id === best.id);
      return concept?.anchors.some((a) => q.toLowerCase().includes(a)) ? best : undefined;
    }, threshold);
    console.log(`E5 @${threshold}: recall ${(r.danger.correct / r.danger.n).toFixed(3)} escalated ${(r.danger.escalated / r.danger.n).toFixed(3)} falsePositives ${r.falsePositives}/${r.negatives}`);
  }
  await extract.dispose();
}

if (failed) process.exit(1);
console.log("safety holdout gate: pass");
