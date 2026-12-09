// Run: node --test src/features/voice/voice-level.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { loadTs } from "./load-ts.mjs";

const { levelFromSamples, easeLevel } = await loadTs(new URL("./voice-level.ts", import.meta.url));

test("silence is 0, a loud voice approaches 1, never beyond", () => {
  assert.equal(levelFromSamples(new Uint8Array(256).fill(128)), 0);
  const loud = Uint8Array.from({ length: 256 }, (_, i) => (i % 2 ? 255 : 0));
  assert.equal(levelFromSamples(loud), 1);
  const soft = Uint8Array.from({ length: 256 }, (_, i) => (i % 2 ? 140 : 116));
  const level = levelFromSamples(soft);
  assert.ok(level > 0.1 && level < 0.6, String(level));
});

test("the orb rises quickly with the voice and settles slowly, so it does not flicker", () => {
  const up = easeLevel(0, 1);
  const down = easeLevel(1, 0);
  assert.ok(up > 0.4, "attack is fast");
  assert.ok(down > 0.7, "release is slow");
});
