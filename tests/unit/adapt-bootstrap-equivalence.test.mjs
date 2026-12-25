// Bootstrap sanitizer (pre-paint, string-interpolated) must never drift
// from the runtime sanitizePreferences: same input, same output.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { loadTs } from "../../src/features/voice/load-ts.mjs";

const prefs = await loadTs(new URL("../../src/lib/access-preferences.ts", import.meta.url));
const src = readFileSync("src/components/marketing/preference-bootstrap.ts", "utf8");
const match = src.match(/const validatorSource = `([\s\S]*?)`;/);
assert.ok(match, "validatorSource template found");
const body = match[1]
  .replace("${JSON.stringify(themeIds)}", JSON.stringify(prefs.themeIds))
  .replace("${JSON.stringify(DEFAULT_PROHOR_PREFERENCES)}", JSON.stringify(prefs.DEFAULT_PROHOR_PREFERENCES));
const bootstrapSanitize = new Function(`${body}; return sanitizePreferences;`)();

const cases = [
  null, undefined, {}, "junk", 42,
  { _schemaVersion: 5, language: "en", surfaces: "solid", largeControls: true, feedbackSeconds: 30, highlightControl: true },
  { _schemaVersion: 4, language: "en", surfaces: "solid", largeControls: true },
  { highContrast: true }, { _schemaVersion: 2, highContrast: false },
  { spaciousLayout: true }, { layoutDensity: "compact" }, { layoutDensity: "bogus" },
  { theme: "morning-mist", textScale: "huge", communication: "aac", reducedMotion: true, focusedView: true },
  { theme: "nope", textScale: "giant", feedbackSeconds: 15, surfaces: "glass", language: "fr" },
  { readAloud: true, quietMode: true, screenReaderSummaries: true, visualAlerts: true, simplifiedContent: true, simplifiedLayout: true },
];
test("bootstrap sanitizer equals runtime sanitizePreferences on old/invalid/current records", () => {
  for (const input of cases) {
    assert.deepEqual(bootstrapSanitize(input), prefs.sanitizePreferences(input), JSON.stringify(input));
  }
});
