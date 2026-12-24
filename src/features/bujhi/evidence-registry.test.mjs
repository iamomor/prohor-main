import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const registry = JSON.parse(readFileSync(new URL("./evidence-registry.v1.json", import.meta.url), "utf8"));

test("candidate evidence cannot be used as an active clinical rule", () => {
  assert.equal(registry.clinicalUseEnabled, false);
  assert.equal(registry.status, "candidate-only");
  assert.ok(registry.references.length > 0);
  assert.ok(registry.references.every((reference) => reference.active === false && reference.clinicalApproval === "pending" && reference.effectiveVersion === null));
});

test("all candidates have distinct IDs and verified source links", () => {
  const sourceIds = new Set(registry.sources.map((source) => source.id));
  assert.equal(sourceIds.size, registry.sources.length);
  assert.equal(new Set(registry.references.map((reference) => reference.id)).size, registry.references.length);
  for (const source of registry.sources) assert.match(source.url, /^https:\/\//);
  for (const reference of registry.references) {
    assert.ok(sourceIds.has(reference.sourceId));
    assert.ok(reference.locator && reference.observationCode && reference.method && reference.limitations);
    if (reference.limit) for (const value of Object.values(reference.limit)) {
      if (typeof value !== "boolean" && value !== "<" && value !== ">=") assert.match(value, /^\d+(?:\.\d+)?$/);
    }
  }
});

test("growth standards contain dataset identifiers but no invented curves", () => {
  const growth = registry.references.filter((reference) => reference.category === "fetal-growth-standard");
  assert.equal(growth.length, 4);
  assert.ok(growth.every((reference) => reference.limit === null && reference.datasetId && reference.active === false));
  assert.ok(registry.coverageGaps.some((gap) => gap.category === "laboratory-reference-interval" && gap.status === "unavailable"));
});
