// Shonket First 24 Hours watch: time arithmetic and stored-data cleaning. No model.
import test from "node:test";
import assert from "node:assert/strict";
import { loadTs } from "../../src/features/voice/load-ts.mjs";

const f = await loadTs(new URL("../../src/features/shonket/first-24h.ts", import.meta.url));
const birth = "2026-12-04T10:00:00.000Z";
const at = (h) => new Date(Date.parse(birth) + h * 3_600_000);

test("states follow the clock: not started, first day, second day, ended", () => {
  const w = { birthAt: birth, donors: [], checkins: false };
  assert.equal(f.watchState({ ...w, birthAt: null }, at(1)).state, "not_started");
  assert.equal(f.watchState(w, at(-1)).state, "not_started");
  assert.deepEqual(f.watchState(w, at(0.5)), { state: "first_day", hoursLeft: 24, nextCheckin: null });
  assert.equal(f.watchState(w, at(23.9)).hoursLeft, 1);
  assert.equal(f.watchState(w, at(30)).state, "second_day");
  assert.equal(f.watchState(w, at(49)).state, "ended");
});

test("check-ins land on the next 4-hour mark, only when switched on", () => {
  const w = { birthAt: birth, donors: [], checkins: true };
  assert.equal(f.watchState(w, at(1)).nextCheckin.toISOString(), at(4).toISOString());
  assert.equal(f.watchState(w, at(5)).nextCheckin.toISOString(), at(8).toISOString());
  assert.equal(f.watchState(w, at(30)).nextCheckin, undefined, "no check-ins on day two");
});

test("stored data is cleaned: bad phones, unknown groups, nameless people and extras are dropped", () => {
  const w = f.sanitizeWatch({ birthAt: "nope", facilityName: "  Synthetic Clinic  ", transport: { name: "Rahim", phone: "01700-000000" },
    donors: [{ name: "A", group: "O+", phone: "abc" }, { name: "", phone: "0170000000" }, { name: "B", group: "Z" }, { name: "C" }, { name: "D" }], checkins: "yes", diary: "secret" });
  assert.deepEqual(w, { birthAt: null, facilityName: "Synthetic Clinic", transport: { name: "Rahim", phone: "01700000000" }, donors: [{ name: "A", group: "O+" }, { name: "B" }, { name: "C" }], checkins: false });
});
