import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

// Adapt Accessibility audit F4-F6 for Barta: no automatic audio, review
// before every send in every mode, urgent help inside the review dialog.
const chat = readFileSync("src/features/barta/BartaEducationChat.tsx", "utf8");
const starter = readFileSync("src/features/barta/BartaChatStarter.tsx", "utf8");
const copy = readFileSync("src/features/barta/barta-education-copy.ts", "utf8");

test("F4: audio starts only from an explicit Speak/speaker press", () => {
  // No effect watches replies/errors to start playback, and submitting a
  // question never plays it aloud.
  assert.doesNotMatch(chat, /delivered\.current/);
  assert.doesNotMatch(chat, /speakerEnabled && !busy && question\.trim\(\)/);
  assert.doesNotMatch(copy, /automatically|স্বয়ংক্রিয়ভাবে শুন/);
  // The explicit paths stay: Speak in review and the speaker switch.
  assert.match(chat, /playAudio\("barta-question", review\.text\.trim\(\)/);
  assert.match(chat, /function toggleSpeaker/);
});

test("F5: every send is reviewed first, editable, with a named recipient", () => {
  // Review is not gated on focused/large/AAC preferences any more.
  assert.doesNotMatch(chat, /reviewBeforeSend/);
  assert.doesNotMatch(starter, /prefs\.focusedView \|\| prefs\.largeControls/);
  // Chips and voice questions land in the draft and open the same review.
  assert.match(starter, /if \(spoken\) \{\s+setQuestion\(text\);/);
  // Recipient and content are shown, and the text is editable in place.
  assert.match(chat, /Recipient: Barta, the education assistant/);
  assert.match(chat, /প্রাপক: বার্তা/);
  assert.match(chat, /defaultValue=\{review\.text\}/);
  // Cancel sends nothing and returns edits to the draft.
  assert.match(chat, /function cancelReview\(\)/);
  assert.match(chat, /onClose=\{cancelReview\}/);
  // Double activation can send at most once.
  assert.match(chat, /sendGuard\.current/);
  assert.match(chat, /confirmedSend\.current === question\.trim\(\)/);
});

test("F6: urgent help is reachable directly from the review dialog", () => {
  const dialog = chat.slice(chat.indexOf("onClose={cancelReview}"));
  assert.match(dialog, /href="tel:999"/);
  assert.match(dialog, /"\/app\/safety" : "\/safety"/);
  // No camera or gaze permission is requested anywhere in the chat.
  assert.doesNotMatch(chat, /getUserMedia|gaze/i);
});

test("status text follows the interface language", () => {
  assert.doesNotMatch(chat, /educationCopy\[audio\.notice\.language\]/);
  assert.doesNotMatch(chat, /educationCopy\[blocked\]/);
  assert.doesNotMatch(chat, /educationCopy\[reply\.language\]\.replyReady/);
});
