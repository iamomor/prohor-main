// Run: node --test src/features/poth/poth-intent.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { loadTs } from "../voice/load-ts.mjs";

await loadTs(new URL("./bdDistricts.ts", import.meta.url));
const { parsePothIntent: p } = await loadTs(new URL("./poth-intent.ts", import.meta.url), { 'from "./bdDistricts"': 'from "./bdDistricts.mjs"' });

test("English place and type become removable filters", () => {
  assert.deepEqual(p("find a hospital in Gazipur").filters, { q: "", division: "Dhaka", district: "Gazipur", kind: "hospital", access: "" });
});
test("Bangla place with a case ending", () => {
  const r = p("গাজীপুরে রাতে ডেলিভারি হয় এমন হাসপাতাল");
  assert.equal(r.filters.district, "Gazipur");
  assert.equal(r.filters.kind, "hospital");
  assert.deepEqual(r.needs.sort(), ["delivery", "night"]);
});
test("need-words never become filters", () => {
  const r = p("caesarean and blood bank at night in Sylhet");
  assert.deepEqual(r.filters, { q: "", division: "Sylhet", district: "Sylhet", kind: "", access: "" });
  assert.deepEqual(r.needs.sort(), ["blood", "caesarean", "night"]);
});
test("old spellings", () => {
  assert.equal(p("clinic in Chittagong").filters.district, "Chattogram");
  assert.equal(p("comilla maternity").filters.kind, "maternity");
  assert.equal(p("Cox's Bazar hospital").filters.district, "Cox's Bazar");
});
test("access words", () => {
  assert.equal(p("hospital with a ramp in Dhaka").filters.access, "wheelchair");
});
test("a facility name is searched by name only", () => {
  assert.deepEqual(p("Square").filters, { q: "square", division: "", district: "", kind: "", access: "" });
});
test("single-input typed search keeps the distinctive part of a hospital name", () => {
  assert.equal(p("Sir Salimullah Medical College Hospital", true).filters.q, "sir salimullah medical college");
  assert.equal(p("find a hospital in Gazipur", true).filters.q, "");
});
test("nothing recognised gives no filters", () => {
  assert.deepEqual(p("find care").filters, { q: "", division: "", district: "", kind: "", access: "" });
});

test("negated needs are not added", () => {
  assert.deepEqual(p("গাজীপুরে হাসপাতাল, সিজার চাই না").needs, []);
  assert.deepEqual(p("রক্ত লাগবে না, ঢাকায় ক্লিনিক").needs, []);
  assert.deepEqual(p("hospital in Dhaka, no caesarean").needs, []);
  assert.deepEqual(p("I don't want a caesarean, find a hospital in Gazipur").needs, []);
  assert.deepEqual(p("blood not needed, clinic in Sylhet").needs, []);
  // A negated need does not cancel a wanted one.
  assert.deepEqual(p("সিজার চাই না কিন্তু রক্ত চাই, ঢাকায় হাসপাতাল").needs, ["blood"]);
});
test("Bangla digits and all-night words are night needs", () => {
  assert.deepEqual(p("২৪ ঘণ্টা খোলা হাসপাতাল গাজীপুরে").needs, ["night"]);
  assert.deepEqual(p("সারারাত খোলা ক্লিনিক ঢাকায়").needs, ["night"]);
  assert.deepEqual(p("24/7 hospital in Dhaka").needs, ["night"]);
});
test("multiple districts: last non-negated wins, ruled-out district is dropped", () => {
  assert.equal(p("ঢাকা না, গাজীপুরে হাসপাতাল").filters.district, "Gazipur");
  assert.equal(p("not Dhaka, a hospital in Gazipur").filters.district, "Gazipur");
  assert.equal(p("Dhaka/Gazipur hospital").filters.district, "Gazipur");
  assert.equal(p("hospital in Gazipur, Dhaka division").filters.district, "Gazipur");
});
test("parenthesised type and facility name survive", () => {
  const r = p("Square (hospital) Dhaka");
  assert.equal(r.filters.kind, "hospital");
  assert.equal(r.filters.district, "Dhaka");
  assert.equal(r.filters.q, "square");
  assert.equal(p("আমার গাজীপুরে হাসপাতাল চাই").filters.q, "");
  assert.equal(p("আমার বাসার কাছে ভালো হাসপাতাল কোথায়").filters.q, "");
});
test("second type is reported, multiple access needs are kept", () => {
  const r = p("hospital and clinic in Dhaka with wheelchair and hearing loop");
  assert.equal(r.filters.kind, "hospital");
  assert.ok(r.matched.includes("also:kind:clinic"));
  assert.equal(r.filters.access, "wheelchair,hearingLoop");
});
test("negated type does not become the filter", () => {
  const r = p("hospital, not clinic, in Dhaka");
  assert.equal(r.filters.kind, "hospital");
  assert.ok(r.matched.includes("not:kind:clinic"));
});

test("repeated words do not leak into the name search", () => {
  assert.deepEqual(p("hospital hospital in Dhaka Dhaka").filters, { q: "", division: "Dhaka", district: "Dhaka", kind: "hospital", access: "" });
  const r = p("delivery প্রসব hospital with ramp ramp");
  assert.deepEqual(r.needs, ["delivery"]);
  assert.equal(r.filters.q, "");
  assert.equal(r.filters.access, "wheelchair");
  assert.ok(!r.matched.includes("also:kind:hospital"));
});
test("facility names with generic words are not distorted", () => {
  assert.equal(p("Mother and Child Hospital").filters.q, "mother child");
  assert.equal(p("Mother and Child Hospital").filters.kind, "hospital");
  assert.equal(p("Government Hospital Gazipur").filters.q, "government");
  assert.equal(p("সরকারি হাসপাতাল গাজীপুরে").filters.q, "সরকারি");
  assert.equal(p("মা ও শিশু হাসপাতাল").filters.q, "মা শিশু");
  // Generic use still drops: no name is being searched.
  assert.equal(p("find a good hospital near me").filters.q, "");
  assert.equal(p("আমার বাসার কাছে ভালো হাসপাতাল কোথায়").filters.q, "");
});

test("a district word starting a facility name stays in the search words", () => {
  const en = p("Dhaka Medical College Hospital", true);
  assert.equal(en.filters.q, "dhaka medical college");
  assert.equal(en.filters.district, "Dhaka");
  assert.equal(en.filters.kind, "hospital");
  const bn = p("ঢাকা মেডিকেল", true);
  assert.equal(bn.filters.q, "ঢাকা মেডিকেল");
  assert.equal(bn.filters.district, "Dhaka");
  // Area-only mentions still leave the name search alone.
  assert.equal(p("hospital in Dhaka", true).filters.q, "");
  assert.equal(p("Square Hospital Dhaka", true).filters.q, "square");
  assert.equal(p("Dhaka hospital", true).filters.q, "");
});
