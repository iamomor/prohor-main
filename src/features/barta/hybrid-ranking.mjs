export const e5Model = {
  id: "Xenova/multilingual-e5-small",
  revision: "761b726dd34fb83930e26aab4e9ac3899aa1fa78",
  prefixes: true,
};

/**
 * Romanized-Bangla (Banglish) function and everyday words. A Latin-script
 * question carrying one of these is Bangla written in Latin letters, not
 * English: "baccha rate ghumay na", "doctor dekhabo kobe". Loanwords both
 * languages share (doctor, train, sugar, checkup) are deliberately absent,
 * so English questions are not misread as Banglish.
 */
const banglishWords = new Set([
  "ami", "amar", "amr", "apni", "tumi", "tomar", "ki", "kina", "kobe",
  "kokhon", "kivabe", "keno", "koto", "kotota", "koybar", "korbo", "kori",
  "kora", "korte", "khawa", "khabar", "khabo", "jabe", "hocche", "hochhe",
  "hoy", "hobe", "ache", "na", "er", "baccha", "bachcha", "bacchake",
  "baccar", "ghum", "ghumay", "ghumabo", "betha", "byatha", "bomi",
  "shokal", "pith", "pete", "pet", "mayer", "kom", "beshi", "dekhi",
  "dekhabo", "chokhe", "nore", "byayam", "jete", "pari", "parbo", "maser",
  "mash", "pani", "dibo", "debo", "dudh", "buker",
]);

function isBanglish(question) {
  return question.normalize("NFKC").toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .some((token) => banglishWords.has(token) || /^gor(?:bh|vo)/u.test(token));
}

/**
 * Reciprocal-rank fusion of the sparse (TF-IDF) and dense (E5) rankings.
 *
 * Which ranker is stronger depends on the script the mother wrote in, as
 * measured on the retrieval probes. Dense is stronger for Bangla script
 * (Top-1 4/7 vs sparse 3/7), so dense votes count double there. Sparse is
 * far stronger for Banglish (Top-1 16/20 and Top-5 19/20 vs dense 6/20 and
 * 14/20 on the committed baseline), because the meaning bridges in
 * semantic-matching.ts map romanized Bangla onto corpus wording while E5
 * sees mostly unfamiliar Latin tokens; equal weights let dense-only
 * passages crowd a correct sparse hit out of the fused Top-5, so sparse
 * votes count 1.5x for Banglish. That weight is the smallest round value
 * that keeps every sparse Top-5 hit in the fused Top-5 (a sparse rank-5
 * hit scores 1.5/14, above any dense-only passage at 1/10, with at most
 * the four higher sparse hits ahead of it). English keeps equal weights,
 * where the two rankers are comparable.
 *
 * @param {string[]} sparse @param {string[]} dense @param {string} [question]
 */
export function fuseBartaRanks(sparse, dense, question = "") {
  const banglaScript = /[\u0980-\u09ff]/u.test(question);
  const denseWeight = banglaScript ? 2 : 1;
  const sparseWeight = !banglaScript && isBanglish(question) ? 1.5 : 1;
  /** @type {Map<string, number>} */
  const scores = new Map();
  sparse.slice(0, 5).forEach((id, rank) => scores.set(id, (scores.get(id) ?? 0) + sparseWeight / (10 + rank)));
  dense.slice(0, 5).forEach((id, rank) => scores.set(id, (scores.get(id) ?? 0) + denseWeight / (10 + rank)));
  return [...scores].sort((a, b) => b[1] - a[1]).map(([id]) => id);
}
