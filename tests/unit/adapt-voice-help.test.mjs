// The spoken examples printed in Adapt's "Moving around by voice" must be ones the rules parser understands.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { loadTs } from "../../src/features/voice/load-ts.mjs";

const { parseVoiceCommand } = await loadTs(new URL("../../src/features/voice/voice-commands.ts", import.meta.url));

test("every example in the Adapt voice help parses to the action it promises", () => {
  const cases = [
    ["open Barta", { type: "open", module: "barta" }], ["open Poth", { type: "open", module: "poth" }],
    ["open Jibonrekha", { type: "open", module: "jibonrekha" }], ["read this section", { type: "read_aloud" }],
    ["stop listening", { type: "stop" }],
    ["বার্তা খোলো", { type: "open", module: "barta" }], ["পথ খোলো", { type: "open", module: "poth" }],
    ["জীবনরেখা খোলো", { type: "open", module: "jibonrekha" }], ["এই অংশ পড়ে শোনাও", { type: "read_aloud" }],
    ["শোনা বন্ধ করো", { type: "stop" }],
  ];
  for (const [said, want] of cases) assert.deepEqual(parseVoiceCommand(said), want, said);
});

test("the help text names only those examples and makes no phone-wide claim", () => {
  const src = readFileSync("src/features/adapt/components/AdaptSettingsPanel.tsx", "utf8");
  assert.match(src, /It is not a phone-wide assistant/);
  assert.match(src, /PROHOR does not connect to Braille devices directly/);
  assert.doesNotMatch(src, /Cartesia\)"/, "no vendor name as a section title");
});

test("the wake phrase in either language leaves the command after it", async () => {
  const { findWake } = await loadTs(new URL("../../src/features/voice/voice-wake.ts", import.meta.url));
  for (const said of ["Hey Prohor, open Barta", "হে প্রহর, বার্তা খোলো"]) {
    const wake = findWake(said);
    assert.ok(wake, said);
    assert.match(JSON.stringify(wake), /Barta|বার্তা/u, said);
  }
  assert.equal(findWake("open Barta"), null, "no wake phrase, no wake");
});
