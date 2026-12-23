import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { e5Model } from "../../src/features/barta/hybrid-ranking.mjs";

const [state, portText] = process.argv.slice(2);
const port = Number(portText);
if (!state || !Number.isInteger(port) || port < 1024 || port > 65535) {
  throw new Error("Usage: node tools/barta-retrieval/shadow-server.mjs snapshot-directory port");
}
const json = async file => JSON.parse(await readFile(file, "utf8"));
const { snapshot } = await json(path.join(state, "current.json"));
if (!/^[a-f0-9]{64}$/u.test(snapshot)) throw new Error("Invalid snapshot pointer");
const directory = path.join(state, "snapshots", snapshot);
const manifest = await json(path.join(directory, "manifest.json"));
const [indexBytes, vectors] = await Promise.all(["e5.index.json", "e5.f32"].map(async file => {
  const bytes = await readFile(path.join(directory, file));
  if (createHash("sha256").update(bytes).digest("hex") !== manifest.checksums[file]) {
    throw new Error("Snapshot checksum mismatch");
  }
  return bytes;
}));
const index = JSON.parse(indexBytes.toString("utf8"));
if (manifest.snapshot !== snapshot || index.revision !== manifest.corpusRevision
  || index.model.id !== e5Model.id || index.model.revision !== e5Model.revision
  || index.width !== 384 || vectors.length !== index.rows.length * index.width * 4) {
  throw new Error("Snapshot and pinned E5 model do not match");
}
const documents = new Map(index.documents.map(document => [document.id, document]));
const modulePath = process.env.BARTA_TRANSFORMERS_MODULE;
const { pipeline, env } = await import(modulePath ? pathToFileURL(modulePath).href : "@huggingface/transformers");
if (process.env.BARTA_MODEL_CACHE) env.cacheDir = process.env.BARTA_MODEL_CACHE;
const extract = await pipeline("feature-extraction", e5Model.id, {
  revision: e5Model.revision, dtype: "q8", device: "cpu",
  session_options: { intraOpNumThreads: 2, interOpNumThreads: 1 },
});
let busy = false;
createServer({ requestTimeout: 5000, headersTimeout: 3000 }, async (request, response) => {
  if (request.method !== "POST" || request.url !== "/rank"
    || request.headers.origin || request.headers["content-type"] !== "application/json") {
    response.writeHead(404).end();
    return;
  }
  if (busy) {
    response.writeHead(429).end();
    return;
  }
  busy = true;
  try {
    let size = 0;
    const chunks = [];
    for await (const chunk of request) {
      size += chunk.length;
      if (size > 8192) throw new Error("Invalid input size");
      chunks.push(chunk);
    }
    const { question, language, stage, corpusRevision } = JSON.parse(Buffer.concat(chunks).toString("utf8"));
    if (corpusRevision !== index.revision || typeof question !== "string" || !question.trim()
      || question.length > 1200 || !["bn", "en"].includes(language)
      || (stage !== undefined && !["pregnancy", "baby"].includes(stage))) {
      response.writeHead(400).end();
      return;
    }
    const output = await extract(`query: ${question}`, { pooling: "mean", normalize: true });
    const query = output.tolist()[0];
    if (query.length !== index.width || query.some(value => !Number.isFinite(value))) throw new Error("Invalid vector");
    const best = new Map();
    index.rows.forEach((id, row) => {
      const document = documents.get(id);
      if (!document?.topic || document.language !== language || (stage === "baby" && document.stage === "pregnancy")
        || (stage === "pregnancy" && document.audience === "newborn")) return;
      let score = 0;
      for (let column = 0; column < index.width; column++) {
        score += query[column] * vectors.readFloatLE((row * index.width + column) * 4);
      }
      best.set(id, Math.max(best.get(id) ?? -Infinity, score));
    });
    const ranked = [...best].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([id]) => id);
    response.writeHead(200, { "content-type": "application/json", "cache-control": "no-store" }).end(JSON.stringify(ranked));
  } catch {
    response.writeHead(503).end();
  } finally {
    busy = false;
  }
}).listen(port, "127.0.0.1", () => console.info(`Barta shadow ranker ready on loopback port ${port}`));
