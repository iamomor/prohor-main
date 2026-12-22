import assert from "node:assert/strict";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { publishSnapshot } from "./publish.mjs";

test("only a passing, complete snapshot can replace the last good index", async t => {
  const root = await mkdtemp(path.join(os.tmpdir(), "barta-snapshot-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const candidate = path.join(root, "candidate");
  const state = path.join(root, "published");
  await mkdir(candidate);
  const groups = { all: { n: 1, top1: 1, top5: 1 } };
  const revision = "1".repeat(64);
  const model = { id: "synthetic", revision: "rev" };
  const report = { revision, passages: 1, aliases: 1, exactOverlap: 0, sparse: groups,
    models: { e5: { ...model, hybrid: groups } } };
  const write = (name, data) => writeFile(path.join(candidate, name), JSON.stringify(data));
  await write("report.json", report);
  await write("e5.index.json", {
    revision, model, width: 384, documents: [{ id: "test-id", aliases: ["synthetic alias"] }], rows: ["test-id"],
  });
  await writeFile(path.join(candidate, "e5.f32"), Buffer.alloc(384 * 4));
  const lastGood = await publishSnapshot(candidate, state, report);
  const lower = { ...report, sparse: { all: { n: 1, top1: 0, top5: 1 } } };
  await write("report.json", lower);
  await assert.rejects(publishSnapshot(candidate, state, lower, state), /Retrieval regression/);
  await write("report.json", { ...report, sparse: { all: { n: 1, top1: 0, top5: 0 } } });
  await assert.rejects(publishSnapshot(candidate, state, report), /Retrieval regression/);
  await write("report.json", report);
  await writeFile(path.join(candidate, "e5.f32"), Buffer.alloc(1));
  await assert.rejects(publishSnapshot(candidate, state, report), /same approved snapshot/);
  assert.deepEqual(JSON.parse(await readFile(path.join(state, "current.json"), "utf8")), { snapshot: lastGood });
});
