// Run: node --test src/features/voice/voice-machine.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { loadTs } from "./load-ts.mjs";

const { voiceReducer: r, idleVoice, micMayBeOpen } = await loadTs(new URL("./voice-machine.ts", import.meta.url));
const run = (events, start = idleVoice) => events.reduce(r, start);

test("happy path: press, granted, end of speech, transcript, speak, done", () => {
  let st = run([{ e: "press", id: 1 }, { e: "granted", id: 1 }, { e: "end_speech", id: 1 }]);
  assert.deepEqual(st, { s: "finalizing", id: 1 });
  st = run([{ e: "transcript", id: 1, text: "open barta" }], st);
  assert.deepEqual(st, { s: "review", id: 1, transcript: "open barta" });
  st = run([{ e: "act", id: 1 }], st);
  assert.deepEqual(st, { s: "acting", id: 1 });
  st = run([{ e: "speak", id: 1 }, { e: "done", id: 1 }], st);
  assert.deepEqual(st, idleVoice);
});

test("stop always wins, from every state", () => {
  for (const start of [{ s: "permission", id: 1 }, { s: "listening", id: 1 }, { s: "finalizing", id: 1 }, { s: "review", id: 1, transcript: "x" }, { s: "speaking", id: 1 }]) {
    assert.deepEqual(r(start, { e: "stop" }), idleVoice);
  }
});

test("pressing again while listening stops", () => {
  assert.deepEqual(run([{ e: "press", id: 1 }, { e: "granted", id: 1 }, { e: "press", id: 2 }]), idleVoice);
});

test("a stale transcript from an older session is dropped", () => {
  const st = run([{ e: "press", id: 1 }, { e: "stop" }, { e: "press", id: 2 }, { e: "granted", id: 2 }]);
  assert.deepEqual(r(st, { e: "transcript", id: 1, text: "write something" }), { s: "listening", id: 2 });
});

test("permission denied returns to idle", () => {
  assert.deepEqual(run([{ e: "press", id: 3 }, { e: "denied", id: 3 }]), idleVoice);
});

test("speaking only starts from review, so the microphone is already off", () => {
  assert.deepEqual(run([{ e: "press", id: 4 }, { e: "granted", id: 4 }, { e: "speak", id: 4 }]), { s: "listening", id: 4 });
  assert.equal(micMayBeOpen({ s: "speaking", id: 4 }), false);
  assert.equal(micMayBeOpen({ s: "listening", id: 4 }), true);
});

test("a typed command goes straight to review and is capped at 300 characters", () => {
  const st = r(idleVoice, { e: "typed", id: 5, text: "x".repeat(400) });
  assert.equal(st.s, "review");
  assert.equal(st.transcript.length, 300);
});

test("an error in the current session is recoverable; an old error is ignored", () => {
  const st = run([{ e: "press", id: 6 }, { e: "granted", id: 6 }, { e: "error", id: 6 }]);
  assert.deepEqual(st, { s: "error", id: 6 });
  assert.deepEqual(r(st, { e: "press", id: 8 }), { s: "permission", id: 8 }); // Try again
  assert.deepEqual(run([{ e: "press", id: 7 }, { e: "error", id: 6 }]), { s: "permission", id: 7 });
});
