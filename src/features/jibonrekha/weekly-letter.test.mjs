// Run: node --test src/features/jibonrekha/weekly-letter.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { loadTs } from "../voice/load-ts.mjs";

await loadTs(new URL("./care-guide-data.ts", import.meta.url));
const m = await loadTs(new URL("./weekly-letter.ts", import.meta.url), { '"./care-guide-data"': '"./care-guide-data.mjs"' });

test("week 28 letter: size, sourced care topics, her next check-up and her own question", () => {
  const l = m.weeklyLetter({ week: 28, nextVisit: { date: "2026-12-10", title: "ANC" }, savedQuestion: "আমার রক্তচাপ ঠিক আছে তো?", asOf: "2026-12-04", hideSize: false });
  assert.match(l.lines[0], /২৮ সপ্তাহ/);
  assert.match(l.lines.join(" "), /বেগুন/);
  assert.match(l.lines.join(" "), /১০\/১২\/২০২৬/);
  assert.equal(l.nextContactSource, "her_plan");
  assert.equal(l.savedQuestion, "আমার রক্তচাপ ঠিক আছে তো?");
});

test("no booked visit falls back to the WHO model week; out-of-range weeks get no letter", () => {
  const l = m.weeklyLetter({ week: 21, nextVisit: { date: "2026-11-01", title: "old" }, savedQuestion: null, asOf: "2026-12-04", hideSize: true });
  assert.equal(l.nextContactSource, "who_model");
  assert.match(l.lines.join(" "), /২৬ সপ্তাহে/);
  assert.equal(l.size, null);
  assert.equal(m.weeklyLetter({ week: 2, nextVisit: null, savedQuestion: null, asOf: "2026-12-04", hideSize: false }), null);
  assert.equal(m.weeklyLetter({ week: 42, nextVisit: null, savedQuestion: null, asOf: "2026-12-04", hideSize: false }), null);
});

test("40-day programme follows the WHO postnatal contact windows and ends after day 42", () => {
  const birth = "2026-12-01T00:00:00.000Z";
  const at = (h) => new Date(Date.parse(birth) + h * 3_600_000);
  assert.deepEqual(m.fortyDays(birth, at(10)).contacts.map((c) => c.state), ["now", "later", "later", "later"]);
  assert.deepEqual(m.fortyDays(birth, at(60)).contacts.map((c) => c.state), ["past", "now", "later", "later"]);
  assert.equal(m.fortyDays(birth, at(60)).day, 3);
  assert.equal(m.fortyDays(birth, at(43 * 24)), null);
  assert.equal(m.fortyDays(null, at(1)), null);
});

test("visit-ready shows only on the day before or the day of the visit", () => {
  assert.equal(m.visitReadyDue("2026-12-05", "2026-12-04"), true);
  assert.equal(m.visitReadyDue("2026-12-04", "2026-12-04"), true);
  assert.equal(m.visitReadyDue("2026-12-07", "2026-12-04"), false);
  assert.equal(m.visitReadyDue(undefined, "2026-12-04"), false);
});

test("English letter mirrors the Bangla template with no Bangla script and identical numbers/dates", () => {
  const l = m.weeklyLetter({ week: 28, nextVisit: { date: "2026-12-10", title: "ANC" }, savedQuestion: null, asOf: "2026-12-04", hideSize: false, language: "en" });
  assert.match(l.lines[0], /28 weeks/);
  assert.match(l.lines.join(" "), /aubergine/);
  assert.match(l.lines.join(" "), /10\/12\/2026/);
  assert.doesNotMatch(l.lines.join(" "), /[\u0980-\u09FF]/u);
  assert.equal(l.nextContactSource, "her_plan");
  const who = m.weeklyLetter({ week: 21, nextVisit: null, savedQuestion: null, asOf: "2026-12-04", hideSize: true, language: "en" });
  assert.match(who.lines.join(" "), /26 weeks/);
  assert.doesNotMatch(who.lines.join(" "), /[\u0980-\u09FF]/u);
  // Default (no language) stays Bangla, unchanged.
  const bn = m.weeklyLetter({ week: 28, nextVisit: null, savedQuestion: null, asOf: "2026-12-04", hideSize: false });
  assert.match(bn.lines[0], /২৮ সপ্তাহ/);
});
