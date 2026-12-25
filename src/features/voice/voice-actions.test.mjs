// Run: node --test src/features/voice/voice-actions.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { loadTs } from "./load-ts.mjs";

const parser = await loadTs(new URL("./voice-commands.ts", import.meta.url));
const actions = await loadTs(new URL("./voice-actions.ts", import.meta.url));
const plan = (text, pathname = "/") => actions.planVoiceAction(parser.parseVoiceCommand(text), { pathname });

test("urgent goes to Shonket and names 999; it never produces a tel: link or dials", () => {
  for (const [text, path, href] of [["call 911", "/", "/safety"], ["জরুরি", "/app/jibonrekha", "/app/safety"], ["ambulance", "/supporter", "/safety"]]) {
    const result = plan(text, path);
    assert.equal(result.kind, "urgent");
    assert.equal(result.href, href);
    assert.match(result.say.en, /999/);
    assert.doesNotMatch(JSON.stringify(result), /tel:/);
  }
});

test("a signed-in mother opens her own routes; others get public pages only", () => {
  assert.equal(plan("open barta", "/app").href, "/app/ask");
  assert.equal(plan("open barta", "/").href, "/ask");
  assert.equal(plan("open jibonrekha", "/provider/bondhon").href, "/jibonrekha");
  assert.equal(plan("open shusthota", "/").href, "/#module-shusthota");
});

test("every route a plan can produce is on the allowlist", () => {
  const modules = ["adapt", "barta", "shonket", "jibonrekha", "bujhi", "shusthota", "poth", "bondhon"];
  for (const path of ["/", "/app", "/supporter", "/provider"]) {
    for (const id of modules) {
      const result = actions.planVoiceAction({ type: "open", module: id }, { pathname: path });
      assert.ok(actions.ALLOWED_VOICE_ROUTES.includes(result.href), result.href);
    }
  }
});

test("Barta drafts and Poth filters run directly (reversible, never sent); setting changes wait for her confirmation", () => {
  const draft = plan("write I feel tired on barta");
  assert.equal(draft.kind, "handoff");
  assert.deepEqual(draft.step, { type: "write", text: "I feel tired", module: "barta" });
  assert.equal(draft.say.en, "Draft ready in Barta. Check it and send it yourself.");
  assert.equal(plan("find care in Chattogram").kind, "handoff");
  assert.equal(plan("bigger text").kind, "confirm");
  assert.equal(plan("turn on quiet mode").kind, "confirm");
});

test("a draft for a module that cannot take one goes to Barta, never anywhere that sends", () => {
  const result = plan("write call my husband on bondhon");
  assert.equal(result.kind, "handoff");
  assert.equal(result.step.module, "barta");
});

test("confirmed handoffs carry the words in memory, never in the URL", () => {
  const nav = actions.confirmedNavigation({ type: "write", text: "আমি ক্লান্ত", module: "barta" }, { pathname: "/app" });
  assert.equal(nav.href, "/app/ask");
  assert.doesNotMatch(nav.href, /\?|ক্লান্ত/);
  assert.deepEqual(nav.handoff, { type: "draft", module: "barta", text: "আমি ক্লান্ত" });
  const search = actions.confirmedNavigation({ type: "search_poth", text: "gazipur" }, { pathname: "/" });
  assert.equal(search.href, "/poth");
});

test("a diary draft is refused outside her signed-in space", () => {
  assert.equal(actions.confirmedNavigation({ type: "write", text: "x", module: "shusthota" }, { pathname: "/" }), null);
});

test("unknown words ask her to choose rather than guess", () => {
  assert.equal(plan("banana purple").kind, "clarify");
});

test("diary commands carry her words into her own diary draft, never through sign-in", () => {
  // 2026-12-26 owner direction: a personal assistant notes it for her; the draft stays on her device
  // (in-memory handoff) and she saves it herself. Signed out, nothing is carried.
  const result = plan("write in my diary I feel low", "/");
  assert.equal(result.kind, "clarify");
  assert.doesNotMatch(JSON.stringify(result), /I feel low/);
  const mine = plan("write in my diary I feel low", "/app");
  assert.equal(mine.kind, "handoff");
  assert.equal(mine.step.module, "shusthota");
  assert.match(JSON.stringify(mine), /I feel low/);
});
