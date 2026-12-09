// Run: node --test src/features/voice/voice-email.test.mjs
// An email said aloud, often heard in Bangla script ("মর্জিনা এক জিমেই ডট কম"). PROHOR reads it, then spells it
// back for her yes, so a wrong guess is caught before an account is made.
import { test } from "node:test";
import assert from "node:assert/strict";
import { loadTs } from "./load-ts.mjs";

const { spokenEmail, spelled } = await loadTs(new URL("./voice-email.ts", import.meta.url));

test("English transcripts and typed addresses", () => {
  assert.equal(spokenEmail("morjina at gmail dot com"), "morjina@gmail.com");
  assert.equal(spokenEmail("Morjina at gmail.com"), "morjina@gmail.com");
  assert.equal(spokenEmail("rina.das@gmail.com"), "rina.das@gmail.com");
  assert.equal(spokenEmail("Rina dot Das at জিমেইল ডট কম"), "rina.das@gmail.com");
  assert.equal(spokenEmail("rina underscore 22 at yahoo dot com"), "rina_22@yahoo.com");
});

test("a Bangla-script transcript becomes a best guess in English letters", () => {
  assert.equal(spokenEmail("মর্জিনা এক জিমেই ডট কম"), "morjina@gmail.com");
  assert.equal(spokenEmail("মর্জিনা এট জিমেইল ডট কম"), "morjina@gmail.com");
  assert.equal(spokenEmail("রিনা অ্যাট জি মেইল ডট কম"), "rina@gmail.com");
  assert.equal(spokenEmail("ফাতেমা ১২ এট ইয়াহু ডট কম"), "fatema12@yahoo.com");
});

test("spelled letters, in Bangla letter names or English letters", () => {
  assert.equal(spokenEmail("এম ও আর জে আই এন এ এট জিমেইল ডট কম"), "morjina@gmail.com");
  assert.equal(spokenEmail("m o r j i n a at gmail dot com"), "morjina@gmail.com");
});

test("no address, no guess: null asks her again", () => {
  assert.equal(spokenEmail("আমি জানি না"), null);
  assert.equal(spokenEmail("মর্জিনা"), null, "no domain");
  assert.equal(spokenEmail("gmail dot com"), null, "no name");
  assert.equal(spokenEmail(""), null);
});

test("spelled() reads the name letter by letter so she can check it", () => {
  assert.equal(spelled("morjina@gmail.com"), "m o r j i n a, at gmail dot com");
  assert.equal(spelled("rina.das@yahoo.com"), "r i n a dot d a s, at yahoo dot com");
});
