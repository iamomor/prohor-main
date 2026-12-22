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

test("Latin-script questions keep equal-weight fusion", () => {
  assert.equal(fuseBartaRanks(sparse, dense, "ghumate ki bhongi nebo")[0], "backache");
  assert.equal(fuseBartaRanks(sparse, dense)[0], "backache");
});
