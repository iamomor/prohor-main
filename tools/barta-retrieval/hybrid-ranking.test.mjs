import assert from "node:assert/strict";
import test from "node:test";
import { fuseBartaRanks } from "../../src/features/barta/hybrid-ranking.mjs";

// Sparse prefers backache, dense prefers sleep: the measured Bangla-script
// probe shape where equal-weight fusion flipped the correct dense top hit.
const sparse = ["backache", "access", "sleep"];
const dense = ["sleep", "backache", "babySleep"];

test("Bangla-script questions trust the stronger dense ranking", () => {
  assert.equal(fuseBartaRanks(sparse, dense, "ঘুমাতে কী ভঙ্গি নেব")[0], "sleep");
});

test("English questions keep equal-weight fusion", () => {
  assert.equal(fuseBartaRanks(sparse, dense, "how should I sleep while pregnant")[0], "backache");
  assert.equal(fuseBartaRanks(sparse, dense)[0], "backache");
});

test("Banglish questions trust the stronger sparse ranking", () => {
  assert.equal(fuseBartaRanks(sparse, dense, "ghumate ki bhongi nebo")[0], "backache");
});

// The regression shape: the correct passage is sparse rank 5, dense does
// not list it at all, and four dense-only passages plus one shared passage
// crowd it out of the fused Top-5 under equal weights. Sparse is the
// measured-stronger ranker for Banglish, so its Top-5 hits must survive
// fusion there, while English fusion stays exactly as before.
const crowdSparse = ["a", "b", "c", "d", "correct"];
const crowdDense = ["f", "g", "h", "i", "c"];

test("a sparse Top-5 hit survives dense crowding for Banglish", () => {
  const fused = fuseBartaRanks(crowdSparse, crowdDense, "baccha rate ghumay na");
  assert.ok(fused.slice(0, 5).includes("correct"), fused.join(","));
});

test("the same crowding still applies to English questions", () => {
  const fused = fuseBartaRanks(crowdSparse, crowdDense, "baby keeps crying at night");
  assert.ok(!fused.slice(0, 5).includes("correct"), fused.join(","));
});
