import { expect, test } from "@playwright/test";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { captureBartaReviewGaps, collectBartaReviewGap, persistBartaReviewGaps } from "../../src/features/barta/review-queue";

test("review metadata is isolated per request and stored without health questions", async () => {
  const first = captureBartaReviewGaps(async () => {
    collectBartaReviewGap({ category: "missing_concept", topic: "postnatalVisits" });
    await Promise.resolve();
    collectBartaReviewGap({ category: "missing_concept", topic: "postnatalVisits" });
    return "synthetic private question never copied";
  });
  const second = captureBartaReviewGaps(async () => {
    collectBartaReviewGap({ category: "no_match" });
    return "another synthetic request";
  });
  const [a, b] = await Promise.all([first, second]);
  expect(a.gaps).toEqual([{ category: "missing_concept", topic: "postnatalVisits" }]);
  expect(b.gaps).toEqual([{ category: "no_match" }]);
  const directory = await mkdtemp(path.join(os.tmpdir(), "barta-review-"));
  try {
    const queue = path.join(directory, "queue.jsonl");
    await persistBartaReviewGaps(queue, a.gaps, "1".repeat(64));
    await persistBartaReviewGaps(queue, b.gaps, "1".repeat(64));
    const contents = await readFile(queue, "utf8");
    expect(contents).not.toContain("synthetic");
    expect(contents.trim().split("\n").map(line => JSON.parse(line).reviewStatus)).toEqual(["pending", "pending"]);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
