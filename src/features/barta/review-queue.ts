import { AsyncLocalStorage } from "node:async_hooks";
import { appendFile } from "node:fs/promises";
import path from "node:path";
import type { EducationTopic } from "./education-topics";

export type BartaReviewGap = { category: "near_match" | "missing_concept" | "no_match" | "intent_mismatch"; topic?: EducationTopic };
const gaps = new AsyncLocalStorage<Map<string, BartaReviewGap>>();

export function collectBartaReviewGap(gap: BartaReviewGap) {
  const bucket = gaps.getStore();
  bucket?.set(JSON.stringify(gap), gap);
}

export async function captureBartaReviewGaps<T>(run: () => Promise<T>) {
  const bucket = new Map<string, BartaReviewGap>();
  const result = await gaps.run(bucket, run);
  return { result, gaps: [...bucket.values()] };
}

/** Only categorical coverage gaps reach the queue, never chat text or identity. */
export async function persistBartaReviewGaps(
  file: string, items: BartaReviewGap[], corpusRevision: string,
) {
  if (!path.isAbsolute(file) || !/^[a-f0-9]{64}$/u.test(corpusRevision)) throw new Error("Invalid review queue configuration");
  if (!items.length) return;
  const rows = items.slice(0, 10).map(({ category, topic }) => ({
    category, ...(topic && { topic }), corpusRevision, reviewStatus: "pending",
  }));
  await appendFile(file, rows.map(row => JSON.stringify(row)).join("\n") + "\n", { mode: 0o600 });
}
