"use client";
import { useState } from "react";
import { InlineLiveRegion } from "@/components/accessibility/LiveRegion";
import { useLanguage } from "@/i18n/use-language";
import { useAdaptPreferences } from "../hooks/useAdaptPreferences";
import { ACCESS_PRESETS, activeAccessPresets, applyAccessPreset, presetChanges, type AccessPresetId } from "../lib/access-presets";
import type { ProhorAccessPreferences } from "../types/adapt.types";

type Copy = { en: string; bn: string };
const SETTING_NAMES: Partial<Record<keyof ProhorAccessPreferences, Copy>> = {
  textScale: { en: "Text size", bn: "লেখার আকার" },
  highContrast: { en: "Contrast", bn: "কনট্রাস্ট" },
  layoutDensity: { en: "Space", bn: "ফাঁক" },
  reducedMotion: { en: "Reduce motion", bn: "নড়াচড়া কমানো" },
  focusedView: { en: "Focused view", bn: "মনোযোগী দৃশ্য" },
  communication: { en: "How you talk", bn: "কীভাবে কথা বলবেন" },
  readAloud: { en: "Listen buttons", bn: "শোনার বোতাম" },
};
const VALUE_NAMES: Record<string, Copy> = {
  default: { en: "Default", bn: "সাধারণ" }, large: { en: "Large", bn: "বড়" }, "extra-large": { en: "Extra large", bn: "আরও বড়" }, huge: { en: "Largest", bn: "সবচেয়ে বড়" },
  comfortable: { en: "Comfortable", bn: "আরামদায়ক" }, compact: { en: "Compact", bn: "ঘন" }, spacious: { en: "Spacious", bn: "প্রশস্ত" },
  text: { en: "By typing", bn: "লিখে" }, aac: { en: "Talking board", bn: "কথা বলার বোর্ড" },
  true: { en: "On", bn: "চালু" }, false: { en: "Off", bn: "বন্ধ" }, null: { en: "Follow device", bn: "ডিভাইস অনুযায়ী" },
};
const ICONS: Record<AccessPresetId, string> = {
  "large-clear": "Aa",
  "calm-simple": "🍃",
  "pictures-text": "🖼",
};
const contrastValue: Record<string, Copy> = { true: { en: "Higher contrast", bn: "বেশি স্পষ্ট" }, false: { en: "Standard", bn: "সাধারণ" } };

/** Preview → Apply for setting bundles; undo lives in the right rail
 *  ("Setting changed") like the prototype. Saves through the same path
 *  as every other setting. */
export function AccessPresets() {
  const { prefs, setPrefs } = useAdaptPreferences();
  const { language } = useLanguage();
  const bn = language === "bn";
  const pick = (copy: Copy) => copy[language];
  const [previewing, setPreviewing] = useState<AccessPresetId | null>(null);
  const [message, setMessage] = useState("");
  const active = activeAccessPresets(prefs);
  const valueName = (key: keyof ProhorAccessPreferences, value: unknown) =>
    pick((key === "highContrast" && contrastValue[String(value)]) || VALUE_NAMES[key === "readAloud" ? String(value === true) : String(value)] || { en: String(value), bn: String(value) });
  const previewPreset = ACCESS_PRESETS.find((item) => item.id === previewing) ?? null;
  const previewChanges = previewPreset ? presetChanges(prefs, previewPreset.id) : [];

  function apply(id: AccessPresetId, name: string) {
    setPrefs(applyAccessPreset(prefs, id));
    setPreviewing(null);
    setMessage(bn ? `${name} চালু হয়েছে। চাইলে আগের অবস্থায় ফেরাতে পারেন।` : `${name} applied. You can undo it.`);
  }

  return (
    <>
      <h2 className="lead" id="access-presets-title" lang={language}>
        {bn ? "তৈরি সেট বেছে নিন" : "Pick a ready set"}
      </h2>
      <p lang={language}>
        {bn
          ? "আগে দেখুন কী বদলাবে। চালু না করা পর্যন্ত কিছু বদলায় না।"
          : "See what changes first. Nothing changes until you press Apply."}
      </p>
      <InlineLiveRegion message={message} />
      <div className="three">
        {ACCESS_PRESETS.map((preset) => {
          const copy = preset[language];
          const open = previewing === preset.id;
          return (
            <button
              key={preset.id}
              type="button"
              className="tile"
              aria-pressed={open}
              aria-expanded={open}
              aria-controls={`access-preset-${preset.id}`}
              aria-label={bn ? `${copy.name}: দেখুন কী বদলাবে` : `Preview ${copy.name}`}
              onClick={() => setPreviewing(open ? null : preset.id)}
            >
              <i aria-hidden="true">{ICONS[preset.id]}</i>
              <b lang={language}>
                {copy.name}{" "}
                {active.includes(preset.id) && (
                  <span className="inuse">{bn ? "✓ এখন চালু" : "✓ In use now"}</span>
                )}
              </b>
              <small lang={language}>{copy.hint}</small>
              <em lang={language}>{bn ? "দেখুন কী বদলাবে" : "See what changes"}</em>
            </button>
          );
        })}
      </div>
      {previewPreset && (
        <section className="blk" id={`access-preset-${previewPreset.id}`} aria-labelledby="access-preset-preview-title">
          <h2 id="access-preset-preview-title" lang={language}>
            {bn ? `${previewPreset.bn.name} চালু করলে বদলাবে` : `${previewPreset.en.name} will change`}
          </h2>
          {previewChanges.length ? (
            <ul>
              {previewChanges.map((key) => (
                <li key={key} lang={language}>
                  {pick(SETTING_NAMES[key] ?? { en: key, bn: key })}:{" "}
                  <b>{valueName(key, previewPreset.patch[key as keyof typeof previewPreset.patch])}</b>
                </li>
              ))}
            </ul>
          ) : (
            <p lang={language}>
              <b>{bn ? "এই সেটিংসগুলো আগেই চালু আছে।" : "These settings are already in use."}</b>
            </p>
          )}
          <div className="acts">
            {previewChanges.length > 0 && (
              <button
                type="button"
                className="btn"
                onClick={() => apply(previewPreset.id, previewPreset[language].name)}
                aria-label={bn ? `${previewPreset.bn.name} চালু করুন` : `Apply ${previewPreset.en.name}`}
              >
                <span lang={language}>{bn ? "চালু করুন" : "Apply"}</span>
              </button>
            )}
            <button type="button" className="btn ghost" onClick={() => setPreviewing(null)} lang={language}>
              {bn ? "বাতিল" : "Cancel"}
            </button>
          </div>
        </section>
      )}
    </>
  );
}
