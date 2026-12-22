export const e5Model = {
  id: "Xenova/multilingual-e5-small",
  revision: "761b726dd34fb83930e26aab4e9ac3899aa1fa78",
  prefixes: true,
};

/** @param {string[]} sparse @param {string[]} dense */
export function fuseBartaRanks(sparse, dense) {
  /** @type {Map<string, number>} */
  const scores = new Map();
  for (const ranking of [sparse.slice(0, 5), dense.slice(0, 5)]) {
    ranking.forEach((id, rank) => scores.set(id, (scores.get(id) ?? 0) + 1 / (10 + rank)));
  }
  return [...scores].sort((a, b) => b[1] - a[1]).map(([id]) => id);
}
