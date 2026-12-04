// Test helper: load a dependency-free TypeScript module in Node without a build step.
import { readFileSync, writeFileSync, mkdtempSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";
import { tmpdir } from "node:os";
import { join, basename } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const dir = mkdtempSync(join(tmpdir(), "prohor-ts-"));

export async function loadTs(url, replacements = {}) {
  let source = stripTypeScriptTypes(readFileSync(url, "utf8"), { mode: "transform" });
  for (const [from, to] of Object.entries(replacements)) source = source.replaceAll(from, to);
  const out = join(dir, basename(fileURLToPath(url)).replace(/\.ts$/u, ".mjs"));
  writeFileSync(out, source);
  return import(pathToFileURL(out).href);
}
