import { createHash, randomUUID } from "node:crypto";
import { copyFile, mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";

const files = ["report.json", "e5.index.json", "e5.f32"];
const hash = value => createHash("sha256").update(value).digest("hex");
const readJson = async file => JSON.parse(await readFile(file, "utf8"));

export function checkRegression(report, baseline) {
  const observed = [report.sparse, report.models?.e5?.hybrid];
  const platformFloor = baseline.platformFloors?.[report.platform];
  const floors = [baseline.sparse, platformFloor ?? baseline.models.e5.hybrid];
  if (report.models?.e5?.revision !== baseline.models.e5.revision) throw new Error("E5 revision has not been benchmarked");
  if (report.probeRevision !== baseline.probeRevision) throw new Error("Retrieval probes have not been benchmarked");
  if (report.exactOverlap > (baseline.exactOverlap ?? 0)) {
    throw new Error("A retrieval probe became an exact dataset alias. Replace and re-baseline it in review.");
  }
  const misses = floors.flatMap((groups, index) => Object.entries(groups).flatMap(([group, floor]) => {
    const actual = observed[index]?.[group];
    return !actual || actual.n !== floor.n || actual.top1 < floor.top1 || actual.top5 < floor.top5
      ? [`${index ? "E5 hybrid" : "sparse"} /${group}: ${JSON.stringify(actual)} below ${JSON.stringify(floor)}`]
      : [];
  }));
  if (misses.length) throw new Error(`Retrieval regression:\n${misses.join("\n")}`);
}

export async function publishSnapshot(candidate, state, baseline, previousState) {
  const report = await readJson(path.join(candidate, "report.json"));
  checkRegression(report, baseline);
  if (previousState) {
    const { snapshot: previous } = await readJson(path.join(previousState, "current.json"));
    if (!/^[a-f0-9]{64}$/u.test(previous)) throw new Error("Invalid last good snapshot reference");
    const previousReport = await readJson(path.join(previousState, "snapshots", previous, "report.json"));
    if (previousReport.probeRevision === report.probeRevision && previousReport.platform === report.platform) {
      checkRegression(report, previousReport);
    }
  }
  const index = await readJson(path.join(candidate, "e5.index.json"));
  const vectors = await readFile(path.join(candidate, "e5.f32"));
  if (!/^[a-f0-9]{64}$/u.test(report.revision) || index.revision !== report.revision
    || index.model.id !== report.models.e5.id || index.model.revision !== report.models.e5.revision
    || index.width !== 384 || index.documents.length !== report.passages
    || index.rows.length !== report.aliases || vectors.length !== index.rows.length * index.width * 4
    || index.rows.join("\n") !== index.documents.flatMap(doc => doc.aliases.map(() => doc.id)).join("\n")) {
    throw new Error("Index, vectors and report do not describe the same approved snapshot");
  }
  const checksums = Object.fromEntries(await Promise.all(files.map(async file =>
    [file, hash(await readFile(path.join(candidate, file)))])));
  const snapshot = hash(JSON.stringify([report.revision, index.model, checksums["e5.index.json"], checksums["e5.f32"]]));
  const releases = path.join(state, "snapshots");
  const target = path.join(releases, snapshot);
  const staging = path.join(releases, `.candidate-${randomUUID()}`);
  await mkdir(staging, { recursive: true });
  await Promise.all(files.map(file => copyFile(path.join(candidate, file), path.join(staging, file))));
  const manifest = { snapshot, corpusRevision: report.revision, model: index.model, checksums };
  await writeFile(path.join(staging, "manifest.json"), JSON.stringify(manifest, null, 2));
  // Each run starts with an empty release dir. An identical local snapshot
  // can be reused without replacing the published directory.
  try {
    await rename(staging, target);
  } catch (error) {
    if (!["EEXIST", "ENOTEMPTY", "EPERM"].includes(error.code)) throw error;
    const previous = await readJson(path.join(target, "manifest.json"));
    for (const file of files) {
      if (hash(await readFile(path.join(target, file))) !== previous.checksums[file]) throw error;
    }
  }
  // Rename commits the new pointer only after all checks and copies. On a
  // rejected or interrupted build the last good pointer remains in place.
  const pointer = path.join(state, `.current-${randomUUID()}.json`);
  await writeFile(pointer, JSON.stringify({ snapshot }, null, 2) + "\n");
  await rename(pointer, path.join(state, "current.json"));
  return snapshot;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [candidate, state, baseline, previousState] = process.argv.slice(2);
  if (!candidate || !state || !baseline) throw new Error("Pass the candidate directory, release directory and regression baseline");
  try {
    console.log(`Published retrieval snapshot ${await publishSnapshot(candidate, state, await readJson(baseline), previousState)}`);
  } catch (error) {
    const current = await readJson(path.join(state, "current.json")).catch(() => null);
    console.error(`${error.message}\nRetaining ${current?.snapshot ?? "no local snapshot"}.`);
    process.exitCode = 1;
  }
}
