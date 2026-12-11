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
