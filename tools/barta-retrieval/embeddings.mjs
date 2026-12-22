import { mkdir, readFile, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import path from "node:path";
import { pathToFileURL } from "node:url";

const models = {
  e5: { id: "Xenova/multilingual-e5-small", revision: "761b726dd34fb83930e26aab4e9ac3899aa1fa78", prefixes: true },
  minilm: { id: "Xenova/paraphrase-multilingual-MiniLM-L12-v2", revision: "2c4055b12046f11709e9df2c122e59ffbdc2f900" },
};

function dot(left, right) {
  let total = 0;
  for (let i = 0; i < left.length; i++) total += left[i] * right[i];
  return total;
}

function fuse(sparse, dense) {
  const scores = new Map();
  for (const ranking of [sparse, dense.slice(0, 5)]) {
    ranking.forEach((id, rank) => scores.set(id, (scores.get(id) ?? 0) + 1 / (10 + rank)));
  }
  return [...scores].sort((a, b) => b[1] - a[1]).map(([id]) => id);
}

function measure(probes, rankings, topics) {
  const groups = {};
  probes.forEach((probe, i) => {
    const rank = rankings[i].slice(0, 5).findIndex(id => topics.get(id) === probe.topic);
    for (const key of ["all", probe.group]) {
      const row = groups[key] ??= { n: 0, top1: 0, top5: 0, rr: 0 };
      row.n++;
      row.top1 += Number(rank === 0);
      row.top5 += Number(rank >= 0);
      row.rr += rank >= 0 ? 1 / (rank + 1) : 0;
    }
  });
  return Object.fromEntries(Object.entries(groups).map(([key, row]) => [key, {
    n: row.n, top1: row.top1, top5: row.top5, mrr5: Number((row.rr / row.n).toFixed(4)),
  }]));
}

const [inputPath, outputPath, ...names] = process.argv.slice(2);
if (!inputPath || !outputPath || !names.length || names.some(name => !Object.hasOwn(models, name))) {
  throw new Error("Usage: node tools/barta-retrieval/embeddings.mjs input.json output-dir e5 [minilm]");
}
const { revision, documents, probes } = JSON.parse(await readFile(inputPath, "utf8"));
const aliases = documents.flatMap(p => p.aliases.map(text => ({ id: p.id, language: p.language, text })));
const topics = new Map(documents.map(p => [p.id, p.topic]));
const report = {
  revision, passages: documents.length, aliases: aliases.length, exactOverlap: probes.filter(p => p.exactOverlap).length,
  platform: `${process.platform}-${process.arch}`,
  probeRevision: createHash("sha256").update(JSON.stringify(probes.map(p => [p.question, p.language, p.topic, p.group]))).digest("hex"),
  sparse: measure(probes, probes.map(p => p.sparse), topics), models: {},
};
const modulePath = process.env.BARTA_TRANSFORMERS_MODULE;
const { pipeline, env } = await import(modulePath ? pathToFileURL(modulePath).href : "@huggingface/transformers");
if (process.env.BARTA_MODEL_CACHE) env.cacheDir = process.env.BARTA_MODEL_CACHE;
env.backends.onnx.logLevel = "error";
env.allowLocalModels = false;
await mkdir(outputPath, { recursive: true });
for (const name of names) {
  const model = models[name];
  const start = performance.now();
  const extract = await pipeline("feature-extraction", model.id, {
    revision: model.revision, dtype: "q8", device: "cpu",
    session_options: { intraOpNumThreads: 2, interOpNumThreads: 1 },
  });
  async function embed(texts, kind) {
    const rows = [];
    for (let i = 0; i < texts.length; i += 8) {
      const batch = texts.slice(i, i + 8).map(text => model.prefixes ? `${kind}: ${text}` : text);
      const result = await extract(batch, { pooling: "mean", normalize: true });
      const chunk = result.tolist();
      if (chunk.length !== batch.length || chunk.some(row => !row.length || row.some(value => !Number.isFinite(value)))) {
        throw new Error(`Invalid embedding batch for ${model.id}`);
      }
      rows.push(...chunk);
    }
    return rows;
  }
  const vectors = await embed(aliases.map(a => a.text), "passage");
  const queryStart = performance.now();
  const queries = await embed(probes.map(p => p.question), "query");
  const ranked = queries.map((query, i) => {
    const byPassage = new Map();
    aliases.forEach((alias, j) => {
      if (alias.language !== probes[i].language) return;
      byPassage.set(alias.id, Math.max(byPassage.get(alias.id) ?? -Infinity, dot(query, vectors[j])));
    });
    return [...byPassage].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([id]) => id);
  });
  report.models[name] = {
    id: model.id, revision: model.revision, dtype: "q8",
    totalMs: Math.round(performance.now() - start),
    queryBatchMs: Math.round(performance.now() - queryStart),
    dense: measure(probes, ranked, topics),
    hybrid: measure(probes, ranked.map((ids, i) => fuse(probes[i].sparse, ids)), topics),
  };
  const width = vectors[0].length;
  const packed = Buffer.alloc(aliases.length * width * 4);
  vectors.forEach((row, i) => {
    if (row.length !== width) throw new Error("Inconsistent embedding widths");
    row.forEach((value, j) => packed.writeFloatLE(value, (i * width + j) * 4));
  });
  await writeFile(path.join(outputPath, `${name}.f32`), packed);
  await writeFile(path.join(outputPath, `${name}.index.json`), JSON.stringify({
    revision, model, width, documents, rows: aliases.map(row => row.id),
  }));
  await extract.dispose();
  await writeFile(path.join(outputPath, "report.json"), JSON.stringify(report, null, 2) + "\n");
  console.log(JSON.stringify({ name, ...report.models[name] }));
}
