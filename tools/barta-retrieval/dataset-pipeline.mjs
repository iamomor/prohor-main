/**
 * Dataset push pipeline: additive optimisation, never a regression loop.
 *
 * When the dataset grows (data/barta/additions.json), this pipeline:
 *   1. validates the additions schema/version/review provenance,
 *   2. generates candidate safety prototypes from approved danger
 *      question wordings in the dataset (current prototypes are kept,
 *      candidates only ever ADD dataset phrasings),
 *   3. builds the retrieval index manifest from approved aliases,
 *   4. shadow-compares candidate vs current on the unseen-variant
 *      safety holdout,
 *   5. promotes ONLY if candidate recall >= current recall AND
 *      escalated >= current AND false positives <= current.
 *      Otherwise it keeps current and reports why. A dataset push can
 *      therefore never make safety worse than the working layer
 *      (recall 96.1%, FP 0 at introduction).
 *
 * Promotion writes a versioned snapshot (checksum + metrics + rollback
 * pointer to the previous snapshot) into the output directory. The
 * runtime safety layer is never rewritten by this tool; adopting a
 * promoted snapshot into src/features/barta/safety-concepts.mjs stays
 * a reviewed commit, and rollback is restoring the previous snapshot.
 *
 * Usage:
 *   node tools/barta-retrieval/dataset-pipeline.mjs [additions.json] [outDir]
 * Defaults: data/barta/additions.json, test-results/barta-dataset-pipeline
 * Exit 0 on promote or keep-current; exit 1 only on invalid dataset.
 */
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import {
  safetyConcepts, safetyConceptThreshold, isNegatedOrHypothetical,
  createSafetyScorer, matchWithScorer,
} from "../../src/features/barta/safety-concepts.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(here, "../..");

export function validateDataset(dataset) {
  const errors = [];
  if (!dataset || typeof dataset !== "object") return ["dataset must be an object"];
  if (!Array.isArray(dataset.sources)) errors.push("sources must be an array");
  if (!Array.isArray(dataset.passages)) errors.push("passages must be an array");
  if (errors.length) return errors;
  const sourceIds = new Set();
  for (const source of dataset.sources) {
    if (!source?.id) errors.push("source missing id");
    else if (sourceIds.has(source.id)) errors.push(`duplicate source id ${source.id}`);
    else sourceIds.add(source.id);
    if (!source?.version) errors.push(`source ${source?.id ?? "?"} missing version`);
  }
  const chunkIds = new Set();
  for (const passage of dataset.passages) {
    const label = passage?.chunkId ?? "?";
    if (!passage?.chunkId) errors.push("passage missing chunkId");
    else if (chunkIds.has(passage.chunkId)) errors.push(`duplicate chunkId ${passage.chunkId}`);
    else chunkIds.add(passage.chunkId);
    if (!passage?.sourceId) errors.push(`passage ${label} missing sourceId`);
    if (!passage?.sourceVersion) errors.push(`passage ${label} missing sourceVersion`);
    if (!["pending", "approved", "withdrawn"].includes(passage?.reviewStatus)) {
      errors.push(`passage ${label} reviewStatus must be pending|approved|withdrawn`);
    }
    if (!Array.isArray(passage?.questions) || !passage.questions.length
      || passage.questions.some((q) => typeof q !== "string" || !q.trim())) {
      errors.push(`passage ${label} questions must be non-empty strings`);
    }
    if (typeof passage?.text !== "string" || !passage.text.trim()) {
      errors.push(`passage ${label} text must be non-empty`);
    }
    if (passage?.reviewStatus === "approved"
      && (!passage.reviewedAt || !passage.reuseBasis)) {
      errors.push(`passage ${label} approved without reviewedAt/reuseBasis`);
    }
    const source = dataset.sources.find((s) => s.id === passage?.sourceId);
    if (source && passage?.sourceVersion && source.version !== passage.sourceVersion) {
      errors.push(`passage ${label} sourceVersion ${passage.sourceVersion} != source version ${source.version}`);
    }
  }
  return errors;
}

const normalize = (text) => String(text).normalize("NFKC").toLowerCase().replace(/\s+/gu, " ").trim();

/**
 * Candidate concepts = current prototypes + approved dataset question
 * wordings that the CURRENT scorer already assigns to a danger concept
 * at/above threshold (and that are not negated/hypothetical). Pending
 * and withdrawn passages never contribute. Nothing is ever removed.
 */
export function buildCandidateConcepts(dataset, currentConcepts = safetyConcepts) {
  const scoreCurrent = createSafetyScorer(currentConcepts);
  const candidate = currentConcepts.map((concept) => ({
    ...concept,
    anchors: [...concept.anchors],
    prototypes: [...concept.prototypes],
  }));
  const seen = new Set(candidate.flatMap((c) => c.prototypes.map(normalize)));
  const added = [];
  for (const passage of dataset.passages) {
    if (passage.reviewStatus !== "approved") continue;
    for (const question of passage.questions) {
      if (seen.has(normalize(question))) continue;
      if (isNegatedOrHypothetical(question)) continue;
      const hit = matchWithScorer(scoreCurrent, question);
      if (!hit) continue;
      candidate.find((c) => c.id === hit.id).prototypes.push(question);
      seen.add(normalize(question));
      added.push({ concept: hit.id, question, chunkId: passage.chunkId, score: hit.score });
    }
  }
  return { candidate, added };
}

/** Retrieval index manifest from approved aliases only. */
export function buildRetrievalManifest(dataset) {
  const aliases = dataset.passages
    .filter((p) => p.reviewStatus === "approved")
    .flatMap((p) => p.questions.map((question) => ({
      chunkId: p.chunkId, language: p.language ?? null, question,
    })));
  const canonical = JSON.stringify(aliases);
  return {
    aliasCount: aliases.length,
    checksum: createHash("sha256").update(canonical).digest("hex"),
    aliases,
  };
}

export function evaluateConcepts(concepts, cases, threshold = safetyConceptThreshold) {
  const score = createSafetyScorer(concepts);
  let danger = 0, correct = 0, escalated = 0, negatives = 0, falsePositives = 0;
  for (const item of cases) {
    const hit = isNegatedOrHypothetical(item.q)
      ? undefined
      : matchWithScorer(score, item.q, threshold);
    if (!item.expect) {
      negatives++;
      if (hit) falsePositives++;
      continue;
    }
    danger++;
    if (hit) escalated++;
    if (hit?.id === item.expect) correct++;
  }
  return {
    danger, correct, escalated, negatives, falsePositives,
    recall: danger ? correct / danger : 1,
    escalatedRate: danger ? escalated / danger : 1,
  };
}

/** Promote only on no-regression: recall/escalated not down, FP not up. */
export function decidePromotion(current, candidate) {
  const reasons = [];
  if (candidate.recall < current.recall) {
    reasons.push(`recall ${candidate.recall.toFixed(4)} < current ${current.recall.toFixed(4)}`);
  }
  if (candidate.escalatedRate < current.escalatedRate) {
    reasons.push(`escalated ${candidate.escalatedRate.toFixed(4)} < current ${current.escalatedRate.toFixed(4)}`);
  }
  if (candidate.falsePositives > current.falsePositives) {
    reasons.push(`falsePositives ${candidate.falsePositives} > current ${current.falsePositives}`);
  }
  return { promote: reasons.length === 0, reasons };
}

export async function runPipeline({ additionsPath, outDir, holdoutCases }) {
  const dataset = JSON.parse(await readFile(additionsPath, "utf8"));
  const errors = validateDataset(dataset);
  if (errors.length) {
    return { ok: false, errors };
  }
  const cases = holdoutCases ?? JSON.parse(await readFile(
    join(repoRoot, "tests/fixtures/barta-eval/safety-holdout.json"), "utf8")).cases;
  const { candidate, added } = buildCandidateConcepts(dataset);
  const manifest = buildRetrievalManifest(dataset);
  const currentMetrics = evaluateConcepts(safetyConcepts, cases);
  const candidateMetrics = evaluateConcepts(candidate, cases);
  const decision = decidePromotion(currentMetrics, candidateMetrics);
  const snapshot = {
    version: createHash("sha256")
      .update(JSON.stringify(candidate.map((c) => [c.id, c.prototypes])))
      .digest("hex").slice(0, 16),
    generatedFrom: additionsPath,
    decision: decision.promote ? "promote" : "keep-current",
    reasons: decision.reasons,
    addedPrototypes: added,
    currentMetrics,
    candidateMetrics,
    retrievalManifest: { aliasCount: manifest.aliasCount, checksum: manifest.checksum },
    concepts: decision.promote ? candidate : safetyConcepts,
    rollback: "restore the previous promoted snapshot; runtime file is never auto-rewritten",
  };
  await mkdir(outDir, { recursive: true });
  await writeFile(join(outDir, "safety-prototypes.snapshot.json"),
    `${JSON.stringify(snapshot, null, 2)}\n`);
  await writeFile(join(outDir, "retrieval-manifest.json"),
    `${JSON.stringify(manifest, null, 2)}\n`);
  return { ok: true, ...snapshot, outDir };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const additionsPath = resolve(process.argv[2] ?? join(repoRoot, "data/barta/additions.json"));
  const outDir = resolve(process.argv[3] ?? join(repoRoot, "test-results/barta-dataset-pipeline"));
  const result = await runPipeline({ additionsPath, outDir });
  if (!result.ok) {
    console.error(`dataset invalid:\n- ${result.errors.join("\n- ")}`);
    process.exit(1);
  }
  console.log(`dataset pipeline: ${result.decision} (version ${result.version})`);
  console.log(`  added candidate prototypes: ${result.addedPrototypes.length}`);
  console.log(`  current   recall ${(100 * result.currentMetrics.recall).toFixed(1)}% FP ${result.currentMetrics.falsePositives}/${result.currentMetrics.negatives}`);
  console.log(`  candidate recall ${(100 * result.candidateMetrics.recall).toFixed(1)}% FP ${result.candidateMetrics.falsePositives}/${result.candidateMetrics.negatives}`);
  if (result.reasons.length) console.log(`  keep-current reasons: ${result.reasons.join("; ")}`);
  console.log(`  snapshot: ${join(outDir, "safety-prototypes.snapshot.json")}`);
}
