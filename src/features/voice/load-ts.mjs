// Test helper: load a dependency-free TypeScript module in Node without a build step.
// A value import of a sibling ("./voice-numbers") is loaded too and pointed at its .mjs copy.
import { existsSync, readFileSync, writeFileSync, mkdtempSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";
import { tmpdir } from "node:os";
import { join, basename } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const dir = mkdtempSync(join(tmpdir(), "prohor-ts-"));
const written = new Set();

async function writeTs(url, replacements = {}) {
  let source = stripTypeScriptTypes(readFileSync(url, "utf8"), { mode: "transform" });
  for (const [from, to] of Object.entries(replacements)) source = source.replaceAll(from, to);
  for (const [, name] of source.matchAll(/from "\.\/([\w-]+)"/gu)) {
    const sibling = new URL(`./${name}.ts`, url);
    if (!existsSync(sibling)) continue;
    if (!written.has(sibling.href)) { written.add(sibling.href); await writeTs(sibling); }
    source = source.replaceAll(`from "./${name}"`, `from "./${name}.mjs"`);
  }
  const out = join(dir, basename(fileURLToPath(url)).replace(/\.ts$/u, ".mjs"));
  writeFileSync(out, source);
  return out;
}

export async function loadTs(url, replacements = {}) {
  written.add(url.href);
  return import(pathToFileURL(await writeTs(url, replacements)).href);
}
