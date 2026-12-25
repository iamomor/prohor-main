// Type-only import: this file must run without runtime imports (see access-presets.test.mjs).
import type { ProhorAccessPreferences } from "@/lib/access-preferences";

/**
 * Presets are bundles of existing settings, named by what they change — never by who they are for.
 * They never touch language or theme, and every one can be undone by restoring the previous object.
 */
export const accessPresetIds = ["large-clear", "calm-simple", "pictures-text"] as const;
export type AccessPresetId = (typeof accessPresetIds)[number];
type PresetPatch = Partial<Omit<ProhorAccessPreferences, "language" | "theme" | "spaciousLayout">>;
export type AccessPreset = {
  id: AccessPresetId;
  patch: PresetPatch;
  en: { name: string; hint: string };
  bn: { name: string; hint: string };
};

export const ACCESS_PRESETS: AccessPreset[] = [
  {
    id: "large-clear",
    patch: { textScale: "extra-large", highContrast: true, layoutDensity: "spacious" },
    en: { name: "Large and clear", hint: "Extra large text, stronger contrast, more space" },
    bn: { name: "বড় ও স্পষ্ট", hint: "আরও বড় লেখা, বেশি কনট্রাস্ট, বেশি ফাঁক" },
  },
  {
    id: "calm-simple",
    patch: { reducedMotion: true, focusedView: true },
    en: { name: "Calm and simple", hint: "Less movement and decoration. Colour and language stay." },
    bn: { name: "শান্ত ও সহজ", hint: "কম নড়াচড়া ও সাজসজ্জা। রং ও ভাষা একই থাকবে।" },
  },
  {
    id: "pictures-text",
    patch: { communication: "aac", readAloud: true },
    en: { name: "Pictures and listening", hint: "Picture board to ask, Listen buttons. Nothing plays or sends by itself." },
    bn: { name: "ছবি ও শোনা", hint: "ছবির বোর্ডে প্রশ্ন, শোনার বোতাম। নিজে থেকে কিছু বাজে বা পাঠানো হয় না।" },
  },
];

function presetById(id: string): AccessPreset {
  const preset = ACCESS_PRESETS.find(item => item.id === id);
  if (!preset) throw new Error(`Unknown access preset: ${id}`);
  return preset;
}

/** Setting keys this preset would change, in the preset's order. Empty means it is already in use. */
export function presetChanges(prefs: ProhorAccessPreferences, id: string): (keyof ProhorAccessPreferences)[] {
  const { patch } = presetById(id);
  return (Object.keys(patch) as (keyof PresetPatch)[]).filter(key => prefs[key] !== patch[key]);
}

/** Returns a new object; the input is untouched so Undo can restore it. */
export function applyAccessPreset(prefs: ProhorAccessPreferences, id: string): ProhorAccessPreferences {
  const next = { ...prefs, ...presetById(id).patch };
  return { ...next, spaciousLayout: next.layoutDensity === "spacious" };
}

export function activeAccessPresets(prefs: ProhorAccessPreferences): AccessPresetId[] {
  return accessPresetIds.filter(id => presetChanges(prefs, id).length === 0);
}
