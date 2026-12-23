import { fuseBartaRanks } from "./hybrid-ranking.mjs";

export type BartaShadowSample = {
  question: string;
  language: "bn" | "en";
  stage?: "pregnancy" | "baby";
  sparse: string[];
  eligible: ReadonlySet<string>;
};

let busy = false;

export function getBartaShadowObserver(
  corpusRevision: string,
  schedule: (task: () => Promise<void>) => void,
): ((sample: BartaShadowSample) => void) | undefined {
  const port = process.env.BARTA_E5_SHADOW_PORT;
  if (!port || !/^\d{1,5}$/u.test(port) || Number(port) < 1024 || Number(port) > 65535) return undefined;
  return ({ question, language, stage, sparse, eligible }) => {
    if (busy) return;
    busy = true;
    const task = async () => {
      const start = performance.now();
      try {
        const response = await fetch(`http://127.0.0.1:${port}/rank`, {
          method: "POST", redirect: "error", cache: "no-store",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ question, language, stage, corpusRevision }),
          signal: AbortSignal.timeout(1500),
        });
        if (!response.ok) throw new Error("Shadow ranker unavailable");
        const ids: unknown = await response.json();
        if (!Array.isArray(ids) || ids.length > 5 || ids.some(id => typeof id !== "string")) {
          throw new Error("Invalid shadow ranking");
        }
        const dense = [...new Set(ids.filter(id => eligible.has(id)))];
        const hybrid = fuseBartaRanks(sparse, dense, question).slice(0, 5);
        console.info(JSON.stringify({
          event: "barta_shadow_rank", language, stage, ms: Math.round(performance.now() - start),
          sparse, hybrid, top1Changed: sparse[0] !== hybrid[0], corpusRevision,
        }));
      } catch {
        console.info(JSON.stringify({ event: "barta_shadow_unavailable" }));
      } finally {
        busy = false;
      }
    };
    try {
      schedule(task);
    } catch {
      busy = false;
    }
  };
}
