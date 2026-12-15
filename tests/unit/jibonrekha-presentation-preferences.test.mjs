import test from "node:test";
import assert from "node:assert/strict";
import { applyPreferences, sanitizePreferences } from "../../src/lib/access-preferences.ts";

const modes = ["screenReaderSummaries", "visualAlerts", "largeControls", "simplifiedLayout"];

test("presentation modes default off for existing preferences and reject nonboolean input", () => {
  const previous = sanitizePreferences({ theme: "morning-mist", language: "bn" });
  const invalid = sanitizePreferences(Object.fromEntries(modes.map(key => [key, "true"])));
  for (const key of modes) {
    assert.equal(previous[key], false);
    assert.equal(invalid[key], false);
  }
});

test("presentation modes combine and are removed independently", t => {
  const oldDocument = globalThis.document;
  const oldWindow = globalThis.window;
  const dataset = {};
  globalThis.document = { documentElement: { dataset } };
  globalThis.window = { matchMedia: () => ({ matches: false }) };
  t.after(() => {
    if (oldDocument === undefined) delete globalThis.document;
    else globalThis.document = oldDocument;
    if (oldWindow === undefined) delete globalThis.window;
    else globalThis.window = oldWindow;
  });
  const prefs = sanitizePreferences(Object.fromEntries(modes.map(key => [key, true])));
  applyPreferences(prefs);
  for (const key of modes) assert.equal(dataset[key], "true");
  applyPreferences({ ...prefs, visualAlerts: false });
  assert.equal(dataset.visualAlerts, undefined);
  for (const key of modes.filter(key => key !== "visualAlerts")) assert.equal(dataset[key], "true");
  applyPreferences(sanitizePreferences({}));
  for (const key of modes) assert.equal(dataset[key], undefined);
});
