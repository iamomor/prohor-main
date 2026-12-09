// Run: node --test src/features/voice/voice-wake.test.mjs   (fake clock, no browser)
import { test } from "node:test";
import assert from "node:assert/strict";
import { loadTs } from "./load-ts.mjs";

const { findWake, createWakeTurn, WAKE_TIMING: T, handsFreeStep, handsFreeHearing } = await loadTs(new URL("./voice-wake.ts", import.meta.url));

function fakeClock() {
  let now = 0; let next = 1; const timers = new Map();
  return {
    now: () => now,
    set(fn, ms) { const id = next++; timers.set(id, { at: now + ms, fn }); return id; },
    clear(id) { timers.delete(id); },
    advance(ms) {
      const until = now + ms;
      for (;;) {
        const due = [...timers.entries()].filter(([, t]) => t.at <= until).sort((a, b) => a[1].at - b[1].at)[0];
        if (!due) break;
        timers.delete(due[0]); now = due[1].at; due[1].fn();
      }
      now = until;
    },
  };
}
function turn(extra = {}) {
  const clock = fakeClock();
  const results = []; const log = { stops: 0, wakes: 0 };
  const t = createWakeTurn({ clock, isClear: (c) => /^open\b|খোলো/iu.test(c), requestStop: () => { log.stops += 1; }, onWake: () => { log.wakes += 1; }, onResult: (r) => results.push(r), ...extra });
  return { t, clock, results, log };
}

test("wake phrases need a greeting and the name, in English, Banglish and Bangla", () => {
  assert.equal(findWake("Hey Prohor, open Barta").command, "open Barta");
  assert.equal(findWake("Hello Prohor, open Barta").command, "open Barta");
  assert.equal(findWake("hey prahor open poth").command, "open poth");
  assert.equal(findWake("হেই প্রহর, বার্তা খোলো").command, "বার্তা খোলো");
  assert.equal(findWake("হ্যালো প্রহর").command, "");
  assert.equal(findWake("I told prohor about it"), null);
  assert.equal(findWake("they prohor"), null); // "hey" inside a word is not a greeting
  assert.equal(findWake("ok so the thing is"), null);
});

test("a repeated wake phrase in the opening is one turn; one inside the content is kept", () => {
  assert.equal(findWake("Hey Prohor, sorry, hey Prohor, open Barta").command, "open Barta");
  assert.equal(findWake("hey prohor hey prohor open barta").command, "open barta");
  assert.equal(findWake("Hey Prohor, write tell hey Prohor thanks in Barta").command, "write tell hey Prohor thanks in Barta");
});

test("the command keeps original script, digits and punctuation", () => {
  assert.equal(findWake("Hey Prohor, write আমাকে pregnant in Barta").command, "write আমাকে pregnant in Barta");
  assert.equal(findWake("হেই প্রহর, বার্তায় লেখো ওজন ৬০ কেজি!").command, "বার্তায় লেখো ওজন ৬০ কেজি!");
});

test("one breath: wake plus a clear command finalizes after the short silence, not after 8 s", () => {
  const { t, clock, results, log } = turn();
  t.heard("hey prohor open", "");
  t.heard("hey prohor open barta", "");
  clock.advance(T.clearSilenceMs - 1);
  assert.equal(log.stops, 0);
  clock.advance(1);
  assert.equal(log.stops, 1);
  t.heard("hey prohor open barta", "hey prohor open barta"); // the recogniser's final after stop
  assert.deepEqual(results, [{ kind: "command", text: "open barta", settled: true, partial: false }]);
});

test("wake only: eight seconds of silence resolves once with nothing to run", () => {
  const { t, clock, results } = turn();
  t.heard("hey prohor", "hey prohor");
  clock.advance(T.wakeGraceMs - 1);
  assert.equal(results.length, 0);
  clock.advance(1);
  assert.deepEqual(results, [{ kind: "wake_only" }]);
  t.heard("hey prohor open barta", "hey prohor open barta"); // late words after the turn: ignored
  clock.advance(60_000);
  assert.equal(results.length, 1);
});

for (const at of [1_000, 5_000, 7_500, 7_999]) {
  test(`wake, then the command starts at ${at} ms: capture keeps the first word`, () => {
    const { t, clock, results } = turn();
    t.heard("hey prohor", "");
    clock.advance(at);
    t.activity(); // speech onset before any words
    clock.advance(300);
    t.heard("hey prohor open barta", "");
    clock.advance(T.clearSilenceMs);
    t.end();
    assert.deepEqual(results, [{ kind: "command", text: "open barta", settled: false, partial: false }]);
  });
}

test("speech onset with no words, then silence, is wake-only (no blank command)", () => {
  const { t, clock, results } = turn();
  t.heard("hey prohor", "");
  clock.advance(2_000);
  t.activity();
  clock.advance(T.dictationSilenceMs);
  t.end();
  assert.deepEqual(results, [{ kind: "wake_only" }]);
});

test("dictation: a short pause does not cut the sentence; continued speech resets the silence", () => {
  const { t, clock, results, log } = turn();
  t.heard("hey prohor write আমাকে", "");
  clock.advance(T.dictationSilenceMs - 200);
  t.heard("hey prohor write আমাকে pregnant", "");
  clock.advance(T.dictationSilenceMs - 200);
  t.heard("hey prohor write আমাকে pregnant in Barta", "");
  assert.equal(log.stops, 0);
  clock.advance(T.dictationSilenceMs);
  assert.equal(log.stops, 1);
  t.heard("hey prohor write আমাকে pregnant in Barta", "hey prohor write আমাকে pregnant in Barta");
  assert.deepEqual(results, [{ kind: "command", text: "write আমাকে pregnant in Barta", settled: true, partial: false }]);
});

test("a final segment mid-sentence does not end the turn", () => {
  const { t, clock, results } = turn();
  t.heard("hey prohor write I feel", "hey prohor write I feel");
  clock.advance(1_000);
  t.heard("hey prohor write I feel tired today", "hey prohor write I feel");
  clock.advance(1_000);
  assert.equal(results.length, 0);
});

test("prolonged speech or noise is capped at 15 s and marked partial for review", () => {
  const { t, clock, results } = turn();
  t.heard("hey prohor write a", "");
  for (let i = 0; i < 20; i += 1) { clock.advance(1_000); t.heard(`hey prohor write a ${"b ".repeat(i + 1)}`, ""); }
  t.end();
  assert.equal(results.length, 1);
  assert.equal(results[0].partial, true);
});

test("duplicate finals and a late end finalize once", () => {
  const { t, clock, results } = turn();
  t.heard("hey prohor open poth", "");
  clock.advance(T.clearSilenceMs);
  t.heard("hey prohor open poth", "hey prohor open poth");
  t.heard("hey prohor open poth", "hey prohor open poth");
  t.end();
  clock.advance(10_000);
  assert.equal(results.length, 1);
});

test("no final arrives: the deadline uses the best genuine words, flagged as not settled", () => {
  const { t, clock, results } = turn();
  t.heard("hey prohor open poth", "");
  clock.advance(T.clearSilenceMs + T.finalizeDeadlineMs);
  assert.deepEqual(results, [{ kind: "command", text: "open poth", settled: false, partial: false }]);
});

test("empty transcription after the wake: wake-only, never a blank query", () => {
  const { t, clock, results } = turn();
  t.heard("hey prohor", "hey prohor");
  t.activity();
  clock.advance(T.dictationSilenceMs);
  t.heard("hey prohor", "hey prohor");
  t.end();
  assert.deepEqual(results, [{ kind: "wake_only" }]);
});

test("cancel drops late callbacks and timers", () => {
  const { t, clock, results } = turn();
  t.heard("hey prohor open barta", "");
  t.cancel();
  clock.advance(60_000);
  t.heard("hey prohor open barta", "hey prohor open barta");
  t.end();
  assert.equal(results.length, 0);
});

test("the recogniser restarting inside a turn keeps the words already heard", () => {
  const { t, clock, results } = turn();
  t.heard("hey prohor write I feel", "hey prohor write I feel");
  t.end(); // provider ended by itself; caller restarts it
  t.heard("tired today", "");
  clock.advance(T.dictationSilenceMs);
  t.end();
  assert.equal(results[0].text, "write I feel tired today");
});

test("long-pause preference waits longer", () => {
  const { t, clock, log } = turn({ longPause: true });
  t.heard("hey prohor open barta", "");
  clock.advance(T.clearSilenceMs + 500);
  assert.equal(log.stops, 0);
  clock.advance(T.longPauseSilenceMs);
  assert.equal(log.stops, 1);
});

test("follow-up window: an answer needs no wake phrase; a fresh wake phrase replaces it; silence expires", () => {
  const a = turn({ followUp: true });
  a.t.heard("barta", "barta"); a.clock.advance(T.dictationSilenceMs); a.t.end();
  assert.equal(a.results[0].text, "barta");
  const b = turn({ followUp: true });
  b.t.heard("hey prohor open poth", ""); b.clock.advance(T.clearSilenceMs); b.t.end();
  assert.equal(b.results[0].text, "open poth");
  const c = turn({ followUp: true });
  c.clock.advance(T.wakeGraceMs);
  assert.deepEqual(c.results, [{ kind: "wake_only" }]);
});

test("hands-free mode transitions", () => {
  let s = "disabled";
  for (const [event, expected] of [["enable", "arming"], ["armed", "ready"], ["wake", "waiting"], ["speech", "listening"], ["endpoint", "finalizing"], ["execute", "executing"], ["respond", "responding"], ["settle", "rearming"], ["armed", "ready"], ["pause", "paused"], ["wake", "paused"], ["enable", "arming"], ["blocked", "permission"], ["disable", "disabled"]]) {
    s = handsFreeStep(s, event);
    assert.equal(s, expected, event);
  }
  assert.equal(handsFreeHearing("ready"), true);
  assert.equal(handsFreeHearing("paused"), false);
  assert.equal(handsFreeHearing("rearming"), false);
});

// Tap-to-talk: she may pause to think; the mic waits for real silence, or for her "done" word.
const { TAP_TIMING, tapSilenceMs, saidDone } = await loadTs(new URL("./voice-wake.ts", import.meta.url));

test("tap-to-talk waits through a thinking pause, longer when she asked for more time", () => {
  assert.ok(tapSilenceMs(false) >= 2_500, "a short breath must not end her turn");
  assert.ok(tapSilenceMs(true) >= 5_000);
  assert.ok(TAP_TIMING.capMs >= 30_000, "a whole sentence with pauses fits");
});

test("a closing done-word ends the turn early and is not part of the command", () => {
  assert.deepEqual(saidDone("প্রেশার ১২০ বাই ৮০ লিখে রাখো, শেষ"), { text: "প্রেশার ১২০ বাই ৮০ লিখে রাখো", done: true });
  assert.deepEqual(saidDone("book a visit tomorrow. done"), { text: "book a visit tomorrow", done: true });
  assert.deepEqual(saidDone("that's all"), { text: "", done: true });
  assert.deepEqual(saidDone("বার্তা খোলো"), { text: "বার্তা খোলো", done: false });
  assert.deepEqual(saidDone("শেষ হয়ে গেছে ওষুধ"), { text: "শেষ হয়ে গেছে ওষুধ", done: false }, "only a closing word counts");
});

test("calling PROHOR by name with a call word wakes it too: প্রহর কথা বলো, Prohor listen", () => {
  assert.deepEqual(findWake("প্রহর কথা বলো"), { at: 0, commandStart: "প্রহর কথা বলো".length, command: "" });
  assert.equal(findWake("প্রহর শোনো, অ্যাকাউন্ট খোলো")?.command, "অ্যাকাউন্ট খোলো");
  assert.equal(findWake("prohor listen what can I get")?.command, "what can I get");
  assert.equal(findWake("Hello Prohor")?.command, "");
  assert.equal(findWake("আমি প্রহর অ্যাপে কথা বলি"), null, "the name in a sentence without a call word does not wake");
  assert.equal(findWake("প্রহরের কথা বলো"), null, "প্রহরের (of PROHOR) is not a call");
});

// Interrupting PROHOR while it speaks: her words stop it; its own voice picked up by the mic never does.
const { isEcho } = await loadTs(new URL("./voice-wake.ts", import.meta.url));

test("words PROHOR is saying right now are echo, not an interruption", () => {
  const reply = "প্রহরে ৮টি অংশ আছে। ১. বার্তা: যাচাই করা সূত্র থেকে গর্ভাবস্থা ও শিশুর যত্নের প্রশ্নের উত্তর";
  assert.equal(isEcho("প্রহরে আটটি অংশ আছে বার্তা যাচাই করা", reply), true);
  assert.equal(isEcho("যত্নের প্রশ্নের উত্তর", reply), true);
  assert.equal(isEcho("থামো", reply), false);
  assert.equal(isEcho("অ্যাকাউন্ট খুলব", reply), false);
  assert.equal(isEcho("আমি বার্তা চাই না অ্যাকাউন্ট খুলব", reply), false, "her own sentence with one shared word");
  assert.equal(isEcho("", reply), true, "nothing heard is not an interruption");
});
