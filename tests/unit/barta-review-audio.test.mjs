import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

// Barta direct send (2026-12-25): no review-before-send step. পাঠান / Send
// (or Enter, a chip, or a confirmed voice question) sends straight to
// Barta like a normal chatbot. Audio still never starts by itself, and
// urgent help stays reachable outside the composer.
const chat = readFileSync("src/features/barta/BartaEducationChat.tsx", "utf8");
const starter = readFileSync("src/features/barta/BartaChatStarter.tsx", "utf8");
const copy = readFileSync("src/features/barta/barta-education-copy.ts", "utf8");

test("F4: audio starts only from an explicit speaker press", () => {
  // No effect watches replies/errors to start playback, and submitting a
  // question never plays it aloud.
  assert.doesNotMatch(chat, /delivered\.current/);
  assert.doesNotMatch(chat, /speakerEnabled && !busy && question\.trim\(\)/);
  assert.doesNotMatch(copy, /automatically|স্বয়ংক্রিয়ভাবে শুন/);
  // The draft listen-aloud went with the removed review dialog; the
  // speaker switch for the latest answer stays.
  assert.doesNotMatch(chat, /playAudio\("barta-question"/);
  assert.match(chat, /function toggleSpeaker/);
});

test("direct send: পাঠান / Send submits straight to Barta, no review dialog", () => {
  assert.doesNotMatch(chat, /Review your message to Barta|বার্তায় পাঠানোর আগে দেখে নিন/);
  assert.doesNotMatch(chat, /cancelReview|confirmedSend|setReview\(/);
  // The composer button is the send button, in both languages.
  assert.match(chat, /aria-label=\{formLanguage === "bn" \? "বার্তায় পাঠান" : "Send to Barta"\}/);
  assert.match(chat, /<span>\{formLanguage === "bn" \? "পাঠান" : "Send"\}<\/span>/);
  // The composer form hands straight to the existing submit pipeline.
  assert.match(chat, /onSubmit\(event\);/);
  // Chips and confirmed voice questions land in the draft and submit the
  // same composer form, so they send directly too.
  assert.match(starter, /if \(spoken\) \{\s+setQuestion\(text\);/);
  assert.match(starter, /requestAnimationFrame\(\(\) => questionInput\.current\?\.form\?\.requestSubmit\(\)\)/);
  // Empty, busy and duplicate sends are guarded in the submit handler.
  assert.match(starter, /if \(busy \|\| pendingRequest\.current \|\| !text\)/);
});

test("F6: urgent help stays reachable outside the composer", () => {
  // Phone header keeps its direct 999 call; the safety page (header
  // জরুরি সাহায্য link) carries the full urgent actions.
  assert.match(chat, /mobileUrgent\} href="tel:999"/);
  // No camera or gaze permission is requested anywhere in the chat.
  assert.doesNotMatch(chat, /getUserMedia|gaze/i);
});

test("status text follows the interface language", () => {
  assert.doesNotMatch(chat, /educationCopy\[audio\.notice\.language\]/);
  assert.doesNotMatch(chat, /educationCopy\[blocked\]/);
  assert.doesNotMatch(chat, /educationCopy\[reply\.language\]\.replyReady/);
});
