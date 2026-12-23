// Barta final edition: Care Graph expansion (V1/V4) and warm openers (B9). No model, fixed rules.
import test from "node:test";
import assert from "node:assert/strict";
import { loadTs } from "../../src/features/voice/load-ts.mjs";

const { expandCareGraph, careGraphEdges } = await loadTs(new URL("../../src/features/barta/care-graph.ts", import.meta.url));
const { pickWarmOpener } = await loadTs(new URL("../../src/features/barta/warm-opener.ts", import.meta.url));

test("Banglish swelling reaches Shonket's sign card and two visit questions, one hop", () => {
  const links = expandCareGraph("amar 7 mash cholche, pa fule geche", "bn");
  assert.equal(links.action.href, "/safety/information/pregnancy");
  assert.equal(links.questions.length, 2);
  assert.equal(links.links, 3);
  assert.equal(links.reviewed, false, "draft edges are reported as unreviewed");
  assert.equal(expandCareGraph("৩২ সপ্তাহে পা ফোলা", "bn").action.href, "/safety/information/pregnancy");
});

test("caesarean returns questions only, never an action or advice", () => {
  const links = expandCareGraph("Why would I need a C-section?", "en");
  assert.equal(links.action, undefined);
  assert.ok(links.caesareanQuestions.length >= 4 && links.caesareanQuestions.length <= 6);
  assert.ok(links.caesareanQuestions.every((q) => q.trim().endsWith("?")));
  assert.equal(expandCareGraph("সিজার কেন করা হয়?", "bn").caesareanQuestions.length, links.caesareanQuestions.length);
  assert.equal(expandCareGraph("সিজারের ১০ দিন হলো, দুধ কম আসছে", "bn"), undefined);
  assert.equal(expandCareGraph("low milk after my c-section", "en"), undefined);
});

test("limits hold: at most 1 action and 2 questions; unrelated questions get nothing", () => {
  for (const q of ["pa fule geche", "iron food", "mon kharap", "c-section", "আয়রন"]) {
    const links = expandCareGraph(q, "en");
    assert.ok(links, q);
    assert.ok(links.questions.length <= 2);
  }
  assert.equal(expandCareGraph("What does ANC mean?", "en"), undefined);
  assert.equal(expandCareGraph("swallow", "en"), undefined);
  for (const edge of careGraphEdges) assert.ok("reviewed_by" in edge && "reviewed_on" in edge);
});

test("warm opener fires only on worry or sadness, in her language", () => {
  assert.match(pickWarmOpener("আমার খুব চিন্তা হচ্ছে, আয়রন কোন খাবারে পাওয়া যায়?", "bn"), /চিন্তা/);
  assert.match(pickWarmOpener("I'm scared about labour", "en"), /scared/);
  assert.ok(pickWarmOpener("mon kharap lagche", "en"));
  assert.equal(pickWarmOpener("What does ANC mean?", "en"), undefined);
  assert.equal(pickWarmOpener("taskbar", "en"), undefined);
});

test("report questions link to Bujhi (Barta B7 hand-off), not to an answer about her result", () => {
  const links = expandCareGraph("আমার হিমোগ্লোবিন ৯.৫, এর মানে কী?", "bn");
  assert.equal(links.action.href, "/bujhi");
  assert.equal(links.questions.length, 1);
  assert.equal(expandCareGraph("What does my CBC report mean?", "en").action.href, "/bujhi");
});
