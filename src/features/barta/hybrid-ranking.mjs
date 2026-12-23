export const e5Model = {
  id: "Xenova/multilingual-e5-small",
  revision: "761b726dd34fb83930e26aab4e9ac3899aa1fa78",
  prefixes: true,
};

/**
 * Reciprocal-rank fusion of the sparse (TF-IDF) and dense (E5) rankings.
 *
 * The dense ranker is measurably stronger than the sparse ranker for
 * Bangla-script questions (dense Top-1 4/7 vs sparse 3/7 on the retrieval
 * probes), while the sparse ranker is stronger for Banglish (10/20 vs 6/20).
 * Equal weights let the weaker sparse ranking flip a correct dense top hit
 * for Bangla-script questions, so dense votes count double there and the
 * proven equal-weight fusion is kept for Latin-script questions.
 *
 * @param {string[]} sparse @param {string[]} dense @param {string} [question]
 */
export function fuseBartaRanks(sparse, dense, question = "") {
  const denseWeight = /[\u0980-\u09ff]/u.test(question) ? 2 : 1;
  /** @type {Map<string, number>} */
  const scores = new Map();
  sparse.slice(0, 5).forEach((id, rank) => scores.set(id, (scores.get(id) ?? 0) + 1 / (10 + rank)));
  dense.slice(0, 5).forEach((id, rank) => scores.set(id, (scores.get(id) ?? 0) + denseWeight / (10 + rank)));
  return [...scores].sort((a, b) => b[1] - a[1]).map(([id]) => id);
}
