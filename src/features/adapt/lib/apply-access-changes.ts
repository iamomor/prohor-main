// Preview, save or undo a proposed settings patch through the normal preference store.
// Preview changes only the page; nothing is saved until she accepts.
import { readLocalPreferences, saveLocalPreferences, type ProhorAccessPreferences } from "@/lib/access-preferences";
import { applyAllPreferences, dispatchPreferenceChange, dispatchReadingChange, readReadingPreferences, saveReadingPreferences } from "./preference-helpers";
import type { AccessChange } from "./access-proposal";

function merged(changes: readonly AccessChange[]) {
  const prefs: ProhorAccessPreferences = { ...readLocalPreferences() };
  for (const change of changes) (prefs as Record<string, unknown>)[change.key] = change.value;
  prefs.spaciousLayout = prefs.layoutDensity === "spacious";
  const reading = { ...readReadingPreferences(), density: prefs.layoutDensity };
  return { prefs, reading };
}

export function previewAccessChanges(changes: readonly AccessChange[]) {
  const { prefs, reading } = merged(changes);
  applyAllPreferences(prefs, reading);
}

/** Back to what is saved: used by Cancel and when she edits the request. */
export function restoreSavedAccess() {
  applyAllPreferences(readLocalPreferences(), readReadingPreferences());
}

export function saveAccessChanges(changes: readonly AccessChange[]) {
  if (!changes.length) { restoreSavedAccess(); return; }
  const { prefs, reading } = merged(changes);
  saveLocalPreferences(prefs);
  saveReadingPreferences(reading);
  applyAllPreferences(prefs, reading);
  if (typeof document !== "undefined") document.documentElement.lang = prefs.language;
  dispatchPreferenceChange(prefs);
  dispatchReadingChange(reading);
}
