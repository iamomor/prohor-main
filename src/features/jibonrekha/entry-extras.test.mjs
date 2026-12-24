// Run: node --test src/features/jibonrekha/entry-extras.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { loadTs } from "../voice/load-ts.mjs";

const m = await loadTs(new URL("./entry-extras.ts", import.meta.url));

test("kick note keeps count and duration, with no target or reassurance wording", () => {
  const bn = m.kickNoteText({ count: 10, durationSeconds: 754 }, true);
  assert.equal(bn, "শিশুর নড়াচড়া গোনা: ১০ বার · ১২ মিনিট ৩৪ সেকেন্ড (নিজে গোনা)");
  assert.equal(m.kickNoteText({ count: 3, durationSeconds: 45 }, false),
    "Baby movement count: 3 movements · 45 sec (counted by you)");
  assert.doesNotMatch(bn, /স্বাভাবিক|ভালো আছে|ঠিক আছে|normal|healthy/iu);
  assert.equal(m.isKickNote(bn), true);
  assert.equal(m.isKickNote("মনের অবস্থা: ভালো"), false);
  assert.throws(() => m.kickNoteText({ count: -1, durationSeconds: 10 }, true), RangeError);
  assert.throws(() => m.kickNoteText({ count: 1, durationSeconds: 999999 }, true), RangeError);
});

test("symptom options reuse Shonket's WHO danger-sign vocabulary verbatim", () => {
  const options = m.symptomOptions();
  const bleeding = options.find(option => option.label.en === "Vaginal bleeding");
  assert.equal(bleeding.label.bn, "যোনিপথে রক্তপাত");
  assert.equal(bleeding.urgency, "now");
  assert.match(bleeding.groupTitle.bn, /এখনই হাসপাতাল/);
  assert.match(bleeding.cite, /WHO PCPNC/);
  // De-duplicated across pregnancy/postpartum, most urgent grouping kept.
  assert.equal(options.filter(option => option.label.en === "Convulsions (fits)").length, 1);
  assert.ok(options.every(option => option.urgency === "now" || option.urgency === "soon"));
  assert.equal(m.symptomNoteText(bleeding, "সকাল থেকে", true), "লক্ষণ: যোনিপথে রক্তপাত — সকাল থেকে");
  assert.equal(m.symptomNoteText(bleeding, "  ", false), "Symptom: Vaginal bleeding");
});

test("document checks accept report files and reject the rest honestly", () => {
  assert.deepEqual(m.checkDocument({ size: 1024, type: "application/pdf" }), { ok: true, extension: "pdf" });
  assert.deepEqual(m.checkDocument({ size: 1024, type: "image/jpeg" }), { ok: true, extension: "jpg" });
  assert.equal(m.checkDocument({ size: 0, type: "application/pdf" }).reason, "empty");
  assert.equal(m.checkDocument({ size: m.DOCUMENT_MAX_BYTES + 1, type: "application/pdf" }).reason, "too-large");
  assert.equal(m.checkDocument({ size: 1024, type: "application/zip" }).reason, "type");
});

test("document paths stay inside the owner folder and round-trip the name", () => {
  const path = m.documentPath("user-1", "abc", "../আল্ট্রাসাউন্ড রিপোর্ট.pdf", "pdf");
  assert.ok(path.startsWith("user-1/abc--"));
  assert.ok(!path.includes(".."));
  assert.equal(m.documentDisplayName(path), "আল্ট্রাসাউন্ড রিপোর্ট.pdf");
  assert.equal(m.documentStorageMissing("Bucket not found"), true);
  assert.equal(m.documentStorageMissing("permission denied"), false);
});

test("weekly letter card exposes bn and en lines", () => {
  const card = m.weeklyLetterCard({ week: 28, nextVisit: null, savedQuestion: "প্রশ্ন?", asOf: "2026-12-04", hideSize: false });
  assert.equal(card.week, 28);
  assert.match(card.lines.bn[0], /২৮ সপ্তাহ/);
  assert.ok(Array.isArray(card.lines.en) && card.lines.en.length === card.lines.bn.length);
  assert.match(card.lines.en[0], /28 weeks/);
  assert.equal(card.savedQuestion, "প্রশ্ন?");
  assert.equal(m.weeklyLetterCard({ week: 2, nextVisit: null, savedQuestion: null, asOf: "2026-12-04", hideSize: false }), null);
});
