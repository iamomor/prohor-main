// Run: node --test src/features/adapt/lib/access-proposal.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, writeFileSync, mkdtempSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const dir = mkdtempSync(join(tmpdir(), "proposal-"));
writeFileSync(join(dir, "p.mjs"), stripTypeScriptTypes(readFileSync(new URL("./access-proposal.ts", import.meta.url), "utf8"), { mode: "transform" }));
const { proposeAccessPatch } = await import(pathToFileURL(join(dir, "p.mjs")).href);
const base = { theme: "quiet-garden", highContrast: null, textScale: "default", layoutDensity: "comfortable", spaciousLayout: false, reducedMotion: false, simplifiedContent: false, communication: "text", language: "bn", focusedView: false, readAloud: null, quietMode: false };
const keys = (text, current = base) => proposeAccessPatch(text, current).map((c) => `${c.key}=${c.value}`).sort();

const fixtures = [
  ["আমি ছোট লেখা পড়তে পারি না, আর পড়ে শোনালে ভালো হয়", ["readAloud=true", "textScale=large"]],
  ["আমি পড়তে পারি না", ["communication=aac"]],
  ["লেখা বড় করো আর নড়াচড়া কমাও", ["reducedMotion=true", "textScale=large"]],
  ["হেই প্রহর, লেখা বড় করো আর নড়াচড়া কম করো", ["reducedMotion=true", "textScale=large"]],
  ["bigger text please", ["textScale=large"]],
  ["I can't read small letters and the screen is hard to see", ["highContrast=true", "textScale=large"]],
  ["read things aloud to me, no pictures", ["readAloud=true"]],
  ["bigger text and no read aloud", ["textScale=large"]],
  ["keep it quiet and use simple words", ["quietMode=true", "simplifiedContent=true"]],
  ["less animation, more space", ["layoutDensity=spacious", "reducedMotion=true"]],
  ["show me in English", ["language=en"]],
  ["বাংলায় দেখাও", []], // already Bangla: no change proposed
  ["সহজ ভাষায় লিখো আর ছবি দিয়ে দেখাও", ["communication=aac", "simplifiedContent=true"]],
  ["শব্দ ছাড়া চলুক", ["quietMode=true"]],
  ["আমি ছবি চাই না", []],
  ["what is the weather", []],
  ["fewer distractions please", ["focusedView=true"]],
];
for (const [text, expected] of fixtures) test(`propose: ${text}`, () => assert.deepEqual(keys(text), expected));

test("text size steps from where she is, and never past the largest", () => {
  assert.deepEqual(keys("bigger text", { ...base, textScale: "large" }), ["textScale=extra-large"]);
  assert.deepEqual(keys("bigger text", { ...base, textScale: "extra-large" }), ["textScale=huge"]);
  assert.deepEqual(keys("bigger text", { ...base, textScale: "huge" }), []);
});

test("every change carries a Bangla and English label", () => {
  for (const change of proposeAccessPatch("bigger text, read aloud, quiet, pictures, simple words, more contrast, less motion, more space", base)) {
    assert.ok(change.label.en && change.label.bn, change.key);
  }
});
