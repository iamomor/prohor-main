// Bondhon regression Area B: preview honesty, share-again records/title,
// record picker dedupe/BP/search, focus trap, idempotency, Barta CTA.
import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";

const load = async path => import("data:text/javascript," +
  encodeURIComponent(stripTypeScriptTypes(readFileSync(new URL(path, import.meta.url), "utf8"))));
const d = await load("../../src/features/bondhon/bondhon-draft.ts");
const read = path => readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");
const form = read("src/features/bondhon/CareRequestForm.tsx");
const picker = read("src/features/bondhon/RecordPicker.tsx");
const starter = read("src/features/bondhon/CareRequestStarter.tsx");

const rec = (id, kind, value, recordedAt, extra = {}) => ({
  recordedAt,
  record: { type: "maternal_observation", id, fields: {
    measurement: { kind, value, unit: kind === "hemoglobin" ? "g/dL" : "mm[Hg]" },
    observedAt: recordedAt, provenance: { source: "self_reported" }, ...extra } },
});
const at = "2026-12-20T10:00:00.000Z";

test("picker: identical haemoglobin copies merge once, honest copy count", () => {
  const units = d.buildRecordUnits([rec("a", "hemoglobin", "11.4", at), rec("b", "hemoglobin", "11.4", at)]);
  assert.equal(units.length, 1);
  assert.equal(units[0].copies, 2);
  assert.equal(units[0].items.length, 2);
});

test("picker: haemoglobin differing in value, time or source never merges", () => {
  assert.equal(d.buildRecordUnits([rec("a", "hemoglobin", "11.4", at), rec("b", "hemoglobin", "11.2", at)]).length, 2);
  assert.equal(d.buildRecordUnits([rec("a", "hemoglobin", "11.4", at),
    rec("b", "hemoglobin", "11.4", "2026-12-21T10:00:00.000Z")]).length, 2);
  assert.equal(d.buildRecordUnits([rec("a", "hemoglobin", "11.4", at),
    rec("b", "hemoglobin", "11.4", at, { provenance: { source: "document_extracted" } })]).length, 2);
});

test("picker: systolic+diastolic seconds apart is one selectable BP unit", () => {
  const units = d.buildRecordUnits([
    rec("s", "systolic_blood_pressure", "120", at),
    rec("d", "diastolic_blood_pressure", "80", "2026-12-20T10:00:45.000Z"),
    rec("h", "hemoglobin", "11.4", at),
  ]);
  assert.equal(units.length, 2);
  const bp = units.find(unit => unit.bloodPressure);
  assert.deepEqual(bp.items.map(item => item.record.id).sort(), ["d", "s"]);
});

test("picker: duplicated BP pair stays one unit; distant halves do not pair", () => {
  const dup = d.buildRecordUnits([
    rec("s1", "systolic_blood_pressure", "120", at), rec("s2", "systolic_blood_pressure", "120", at),
    rec("d1", "diastolic_blood_pressure", "80", at), rec("d2", "diastolic_blood_pressure", "80", at),
  ]);
  assert.equal(dup.length, 1);
  assert.equal(dup[0].items.length, 4);
  const distant = d.buildRecordUnits([
    rec("s", "systolic_blood_pressure", "120", at),
    rec("d", "diastolic_blood_pressure", "80", "2026-12-20T12:00:00.000Z"),
  ]);
  assert.equal(distant.length, 2);
  assert.ok(distant.every(unit => !unit.bloodPressure));
});

test("picker search: BN/EN terms, Bangla digits and kind names all match", () => {
  const hb = ["Mother's observation Haemoglobin হিমোগ্লোবিন hemoglobin haemoglobin hb hgb 11.4 g/dL"];
  assert.ok(d.recordSearchMatches(hb, "haemoglobin"));
  assert.ok(d.recordSearchMatches(hb, "hemoglobin"));
  assert.ok(d.recordSearchMatches(hb, "হিমোগ্লোবিন"));
  assert.ok(d.recordSearchMatches(hb, "hb"));
  assert.ok(d.recordSearchMatches(["Blood pressure রক্তচাপ bp 120 mmHg"], "রক্তচাপ ১২০"));
  assert.ok(d.recordSearchMatches(["Blood pressure রক্তচাপ bp ১২০"], "bp 120"));
  assert.ok(d.recordSearchMatches(["systolic_blood_pressure"], "systolic blood"));
  assert.equal(d.recordSearchMatches(hb, "glucose"), false);
  assert.equal(d.normalizeRecordSearchText("১২০"), "120");
  // Picker haystack really carries both spellings + the hb alias.
  assert.match(picker, /hemoglobin haemoglobin hb hgb হিমোগ্লোবিন/);
  assert.match(picker, /recordSearchMatches\(unit\.items\.map\(haystack\), query\)/);
});

test("preview reflects actual state on back-to-edit and share-again step 1", () => {
  assert.match(form, /furthestStep/);
  assert.match(form, /initial\?\.shareAgain \? 3 : resumeDraft\?\.step/);
  assert.match(form, /reachedSharing = shownStep >= 3 \|\| furthestStep >= 3/);
  assert.match(form, /reachedAccess = shownStep >= 2 \|\| furthestStep >= 2/);
  assert.doesNotMatch(form, /shownStep < 2 \? notYet/);
  assert.doesNotMatch(form, /!reachedSharing \? notYet : shown\.fields/);
  // Chosen recipient whose name has not loaded is not "Not chosen yet".
  assert.match(form, /Chosen — name loading/);
  // Selected records list shows whenever records are actually selected.
  assert.match(form, /\{selected\.length > 0 && <div>/);
});

test("share-again: title on every step, banner claims only what is filled", () => {
  assert.match(form, /Share again · step \$\{shownStep \+ 1\} of 5/);
  assert.match(form, /shareAgainBanner/);
  assert.match(form, /records \(\$\{chosenSelection\.fields\}/);
  assert.match(form, /This recipient can receive messages only, so the records from the earlier request will not be sent/);
  assert.match(form, /No records are filled in/);
  assert.match(form, /records from the earlier request could not be kept/);
  // Carried selection is the form's initial selection (doctor can receive).
  assert.match(form, /useState<Record<string, string\[\]>>\(resumeDraft\?\.selection \?\? initial\?\.selection \?\? \{\}\)/);
});

test("wizard duration controls: chosen gate, supported durations, expiry shown", () => {
  assert.match(form, /DURATIONS\.map\(option =>/);
  assert.match(form, /checked=\{hoursChosen && hours === String\(option\.hours\)\}/);
  assert.match(form, /step === 3 && !hoursChosen/);
  assert.match(form, /expiryAt\(Number\(hours\), clock\)/);
});

test("focus trap: full cycle in dialog/close-confirm, return focus, free standalone", () => {
  assert.match(form, /function trapTab/);
  assert.match(form, /closeAsk && closeAskRef\.current \? closeAskRef\.current : wizardRef\.current/);
  assert.match(form, /if \(!ownDialog && !closeAsk\) return/);
  assert.match(form, /opener\.focus\(\{ preventScroll: true \}\)/);
  assert.match(form, /onKeyDown=\{trapTab\}/);
});

test("idempotency: double-submit guards on advance and send, same retry key", () => {
  assert.match(form, /if \(advancing\.current \|\| submitting\.current\) return/);
  assert.match(form, /submitting\.current \|\| sentKey\.current === review\.key/);
  assert.match(form, /key: review\.key, body: review\.body/);
  assert.match(form, /sentKey\.current = review\.key/);
});

test("Barta CTA exact question reaches the form message; starter route is real", () => {
  assert.match(form, /useState\(resumeDraft\?\.message \?\? initial\?\.message \?\? initialMessage\)/);
  assert.match(form, /consult \? t\(words\("Question for a doctor"/);
  assert.match(starter, /href="\/app\/bondhon"/);
});

test("no duplicate dialog heading inside the wizard sheet", () => {
  assert.match(form, /<p id=\{`\$\{id\}-compose`\} ref=\{node => \{ composeHeading\.current = node; \}\}/);
  assert.match(form, /<legend className="sr-only">\{t\(words\("Purpose"/);
  assert.match(form, /aria-labelledby=\{`\$\{id\}-preview-title`\}/);
  assert.doesNotMatch(form, /<legend className="sr-only">\{t\(QUESTIONS\[/);
});
