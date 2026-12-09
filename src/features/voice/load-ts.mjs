// Test helper: load a dependency-free TypeScript module in Node without a build step.
// A relative value import ("./voice-numbers", "../product/feature-catalog") is loaded too and pointed at its .mjs copy.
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
  for (const [, path] of source.matchAll(/from "(\.\.?\/[\w./-]+)"/gu)) {
    const dep = new URL(`${path}.ts`, url);
    if (!existsSync(dep)) continue;
    if (!written.has(dep.href)) { written.add(dep.href); await writeTs(dep); }
    // shortcut: copies share one flat folder by file name; fine while names are unique.
    source = source.replaceAll(`from "${path}"`, `from "./${basename(path)}.mjs"`);
  }
  const out = join(dir, basename(fileURLToPath(url)).replace(/\.ts$/u, ".mjs"));
  writeFileSync(out, source);
  return out;
}

export async function loadTs(url, replacements = {}) {
  written.add(url.href);
  return import(pathToFileURL(await writeTs(url, replacements)).href);
}
