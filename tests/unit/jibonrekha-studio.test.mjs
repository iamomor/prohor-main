import test from "node:test";
import assert from "node:assert/strict";
import { assetFor, chooseViewer, clampWeek, explore, illustrationForm, modelFor, shownWeek } from "../../src/features/jibonrekha/studio/studio-model.ts";

const svg = (id, a, b) => ({ id, weeks: [a, b], format: "inline-svg", clinicalReview: "not-reviewed" });
const assets = [svg("early", 1, 4), svg("embryo", 5, 9), svg("fetus", 10, 41)];
const good = { webgl: true, saveData: false, lowMemory: false, online: true };

test("previous and next stay within 1–41", () => {
  assert.equal(clampWeek(0), 1);
  assert.equal(clampWeek(42), 41);
  assert.equal(explore(20, 19), 19);
  assert.equal(explore(20, 21), 21);
  assert.equal(explore(null, 99), 41);
});

test("returning to the current week clears exploring, so the record's week is shown", () => {
  assert.equal(explore(20, 20), null);
  assert.equal(shownWeek(20, null), 20);
  assert.equal(shownWeek(20, 33), 33);
  assert.equal(shownWeek(null, null), 12);
});

test("early weeks never use a baby shape", () => {
  assert.equal(illustrationForm(3), "early");
  assert.equal(illustrationForm(7), "embryo");
  assert.equal(illustrationForm(38), "fetus");
  assert.equal(assetFor(assets, 2).id, "early");
});

test("without a reviewed model the explorer stays 2D and says why", () => {
  assert.deepEqual(chooseViewer(assets, 20, good), { mode: "2d", reason: "no-reviewed-model" });
  const draft = [...assets, { id: "m", weeks: [18, 22], format: "glb", clinicalReview: "not-reviewed" }];
  assert.equal(modelFor(draft, 20), null);
});

test("a reviewed model falls back on no WebGL, offline, save-data and low memory", () => {
  const withModel = [...assets, { id: "m", weeks: [18, 22], format: "glb", clinicalReview: "reviewed" }];
  assert.deepEqual(chooseViewer(withModel, 20, good), { mode: "3d" });
  assert.deepEqual(chooseViewer(withModel, 20, { ...good, webgl: false }), { mode: "2d", reason: "no-webgl" });
  assert.deepEqual(chooseViewer(withModel, 20, { ...good, online: false }), { mode: "2d", reason: "offline" });
  assert.deepEqual(chooseViewer(withModel, 20, { ...good, saveData: true }), { mode: "2d", reason: "save-data" });
  assert.deepEqual(chooseViewer(withModel, 20, { ...good, lowMemory: true }), { mode: "2d", reason: "low-memory" });
  assert.deepEqual(chooseViewer(withModel, 30, good), { mode: "2d", reason: "no-reviewed-model" });
});

test("a missing picture falls back to text", () => {
  assert.deepEqual(chooseViewer([svg("fetus", 10, 41)], 3, good), { mode: "text", reason: "missing-asset" });
});
