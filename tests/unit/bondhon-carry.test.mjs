import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";
const load = async path => import("data:text/javascript," +
  encodeURIComponent(stripTypeScriptTypes(readFileSync(new URL(path, import.meta.url), "utf8"))));
const c = await load("../../src/features/bondhon/bondhon-carry.ts");
const rec = (id, kind, at) => ({ recordedAt: at, record: { type: "maternal_observation", id,
  fields: { measurement: { kind, value: "11.4", unit: "g/dL" }, observedAt: at, provenance: { source: "document_extracted" } } } });

test("latest Hb is carried with provenance fields", () => {
  const carry = c.latestHbCarry([rec("a", "hemoglobin", "2026-12-01T00:00:00Z"),
    rec("b", "hemoglobin", "2026-12-20T00:00:00Z"), rec("c", "weight", "2026-12-21T00:00:00Z")]);
  assert.equal(carry.key, "maternal_observation/b");
  assert.deepEqual(carry.fields, ["measurement", "observedAt", "provenance"]);
  assert.equal(c.latestHbCarry([rec("c", "weight", "2026-12-21T00:00:00Z")]), null);
});

test("saved question toggles into message with provenance, removable", () => {
  const added = c.toggleCarriedQuestion("Hello", "How often ANC?", "en");
  assert.equal(added.added, true);
  assert.match(added.text, /Barta → Poth → Bondhon/);
  const removed = c.toggleCarriedQuestion(added.text, "How often ANC?", "bn");
  assert.equal(removed.text, "Hello");
  assert.equal(c.toggleCarriedQuestion("x".repeat(990), "How often ANC?", "en").tooLong, true);
});
