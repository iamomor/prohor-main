"use client";

/**
 * The one accessibility panel used on every module ("সহজে ব্যবহার /
 * Accessibility"). Bangla-first plain labels, switch system, segmented
 * controls and theme swatches; every control is wired to the real
 * preference store / account sync. Nothing here is demo data.
 */
import { useId, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ArrowRight, Check, ChevronDown, X } from "lucide-react";
import type {
  ProhorAccessPreferences,
  ProhorTheme,
} from "../../lib/access-preferences";
import { useAdaptPreferences } from "@/features/adapt/hooks/useAdaptPreferences";
import { CloudSyncSection } from "@/features/adapt/components/CloudSyncSection";
import { DeviceAccessControls, PreferenceConfirmation } from "@/features/adapt/components/DeviceAccessControls";
import { AssistiveDeviceHelp } from "@/features/adapt/components/AssistiveDeviceHelp";
import { useSystemContrastPreference } from "./ContrastPreferenceControl";
import { hasApprovedEasyRead } from "@/features/adapt/lib/easy-read";
import { useLanguage } from "@/i18n/use-language";
import type { ReadingPreferences } from "@/features/adapt/types/adapt.types";
import "./access-panel.css";

type Text = { bn: string; en: string };

const THEMES: { id: ProhorTheme; bn: string; en: string; swatch: string }[] = [
  { id: "quiet-garden", bn: "শান্ত বাগান", en: "Quiet Garden", swatch: "var(--pro-swatch-garden)" },
  { id: "original-rose", bn: "গোলাপি", en: "Original Rose", swatch: "var(--pro-swatch-rose)" },
  { id: "morning-mist", bn: "সকালের কুয়াশা", en: "Morning Mist", swatch: "var(--pro-swatch-mist)" },
];


/** Preview stacks mirror html[data-font] in prohor-tokens.css exactly. */
const FONTS: {
  id: ReadingPreferences["font"];
  name: Text;
  note: Text;
  stack: string;
}[] = [
  {
    id: "default",
    name: { bn: "মূল ধরন", en: "Default" },
    note: { bn: "হিন্দ শিলিগুড়ি", en: "Hind Siliguri + Manrope" },
    stack: '"Manrope", "Hind Siliguri", "Noto Sans Bengali", sans-serif',
  },
  {
    id: "rubik",
    name: { bn: "Rubik", en: "Rubik" },
    note: { bn: "নোটো সান্স বাংলা", en: "Noto Sans Bengali" },
    stack: '"Rubik", "Noto Sans Bengali", sans-serif',
  },
  {
    id: "noto-serif",
    name: { bn: "Noto Serif", en: "Noto Serif" },
    note: { bn: "বইয়ের মতো লেখা", en: "Book-like serif" },
    stack: '"Noto Serif Bengali", "Noto Serif", Georgia, serif',
  },
  {
    id: "roboto-slab",
    name: { bn: "Roboto Slab", en: "Roboto Slab" },
    note: { bn: "মোটা ধারের লেখা", en: "Slab headings" },
    stack: '"Roboto Slab", "Noto Serif Bengali", Georgia, serif',
  },
];

export function AccessPreferencesPanel({
  titleId = "access-title",
  onClose,
}: {
  titleId?: string;
  onClose?: () => void;
}) {
  const { prefs, reading, updatePref, updateReading, resetAll } =
    useAdaptPreferences();
  const { language, setLanguage, t } = useLanguage();
  const pathname = usePathname();
  const systemMore = useSystemContrastPreference();
  const uid = useId();
  const [announcement, setAnnouncement] = useState<{ text: string } | null>(null);
  const [confirmRestore, setConfirmRestore] = useState(false);

  const say = (text: Text) => setAnnouncement({ text: t(text) });

  function update<K extends keyof ProhorAccessPreferences>(
    key: K,
    value: ProhorAccessPreferences[K],
    message: Text,
  ) {
    updatePref(key, value);
    say(message);
  }

  const onOff = (on: boolean, label: Text): Text => ({
    bn: `${label.bn} ${on ? "চালু" : "বন্ধ"} করা হয়েছে।`,
    en: `${label.en} turned ${on ? "on" : "off"}.`,
  });

  return (
    <div className="pro-access-panel" lang={language}>
      <div className="pro-access-head" style={{ paddingTop: "max(1.15rem, env(safe-area-inset-top))", overflow: "visible" }}>
        <div>
          <h2 id={titleId} style={{ lineHeight: 1.45, overflowWrap: "anywhere" }}>
            {t({ bn: "সহজে ব্যবহার", en: "Accessibility" })}{" "}
            {language === "bn" && <span className="pro-access-en" lang="en">Accessibility</span>}
          </h2>
          <p>
            {t({
              bn: "আপনার সুবিধামতো সাজিয়ে নিন। যা বদলাবেন, সঙ্গে সঙ্গে কাজ করবে। আপনার লেখা বা কাজ হারাবে না।",
              en: "Set it up the way that helps you. Changes work right away, and your writing or work stays.",
            })}
          </p>
        </div>
        {onClose && (
          <button
            type="button"
            className="pro-access-close"
            onClick={onClose}
            aria-label={t({ bn: "বন্ধ করুন", en: "Close" })}
          >
            <X size={20} aria-hidden="true" />
          </button>
        )}
      </div>

      <div className="pro-access-body">
        <section className="pro-access-section" aria-labelledby={`${uid}-quick`}>
          <h3 id={`${uid}-quick`}>
            {t({ bn: "সবচেয়ে দরকারি", en: "Most needed" })}
          </h3>
          <p className="pro-access-hint">
            {t({
              bn: "প্রথমে এগুলো দেখুন — বেশিরভাগ মায়ের এগুলোই লাগে।",
              en: "Start here — these are what most mothers need.",
            })}
          </p>

          <Segmented
            legend={{ bn: "লেখার আকার", en: "Text size" }}
            name={`${uid}-text-size`}
            value={prefs.textScale}
            onChange={(value) =>
              update("textScale", value, {
                bn: "লেখার আকার বদলানো হয়েছে।",
                en: "Text size changed.",
              })
            }
            options={[
              { value: "default", label: { bn: "সাধারণ", en: "Standard" }, small: "100%" },
              { value: "large", label: { bn: "বড়", en: "Large" }, small: "112%" },
              { value: "extra-large", label: { bn: "আরো বড়", en: "Extra large" }, small: "125%" },
              { value: "huge", label: { bn: "সবচেয়ে বড়", en: "Largest" }, small: "200%" },
            ]}
            t={t}
          />
          <div className="pro-access-preview" aria-hidden="true">
            <small>{t({ bn: "এমন দেখাবে", en: "It will look like this" })}</small>
            {t({
              bn: "আপনার বাচ্চা ভালো আছে। পরের চেকআপ মঙ্গলবার।",
              en: "Your baby is doing well. Next checkup is on Tuesday.",
            })}
          </div>

          <Switch
            label={{ bn: "শুনুন বোতাম দেখান", en: "Show Listen buttons" }}
            helper={{
              bn: "চাপ দিলেই শুধু বাজবে, নিজে থেকে কখনো বাজবে না।",
              en: "Audio plays only when you press Listen, never on its own.",
            }}
            checked={prefs.readAloud !== false}
            onChange={(on) =>
              update("readAloud", on, {
                bn: on ? "শুনুন বোতাম দেখানো হবে।" : "শুনুন বোতাম লুকানো হবে। লেখা আগের মতোই থাকবে।",
                en: on ? "Listen buttons will be shown." : "Listen buttons are hidden. All text stays.",
              })
            }
            t={t}
          />
          <Switch
            label={{ bn: "কম নড়াচড়া", en: "Reduce animation" }}
            helper={{
              bn: "পেজের নড়াচড়া আর অ্যানিমেশন বন্ধ থাকবে।",
              en: "Page movement and animation stay off.",
            }}
            checked={prefs.reducedMotion}
            onChange={(on) =>
              update("reducedMotion", on, {
                bn: on ? "নড়াচড়া কমানো হয়েছে।" : "স্বাভাবিক নড়াচড়া ফিরেছে।",
                en: on ? "Animation reduced." : "Normal animation restored.",
              })
            }
            t={t}
          />
        </section>

        <section className="pro-access-section" aria-labelledby={`${uid}-look`}>
          <h3 id={`${uid}-look`}>
            {t({ bn: "দেখতে কেমন হবে", en: "How it looks" })}
          </h3>
          <p className="pro-access-hint">
            {t({
              bn: "রং আর লেখা কতটা স্পষ্ট দেখাবে, বেছে নিন।",
              en: "Choose the colours and how clear the text looks.",
            })}
          </p>

          <fieldset className="pro-access-fieldset">
            <legend className="pro-access-legend">
              {t({ bn: "রং", en: "Colour" })}{" "}
              <span className="pro-access-en">{language === "bn" ? "Theme" : "রং"}</span>
            </legend>
            <div className="pro-access-themes">
              {THEMES.map((theme) => (
                <label key={theme.id} className="pro-access-theme">
                  <input
                    type="radio"
                    name={`${uid}-theme`}
                    value={theme.id}
                    checked={prefs.theme === theme.id}
                    onChange={() =>
                      update("theme", theme.id, {
                        bn: "রং বদলানো হয়েছে।",
                        en: "Colour theme changed.",
                      })
                    }
                  />
                  <span className="pro-access-theme-preview" aria-hidden="true">
                    <i style={{ background: theme.swatch }} />
                    <i style={{ background: "var(--pro-surface)" }} />
                    <i style={{ background: "var(--pro-elevated)" }} />
                  </span>
                  <span className="pro-access-theme-name">
                    {t(theme)}
                    <small lang={language === "bn" ? "en" : "bn"}>
                      {language === "bn" ? theme.en : theme.bn}
                    </small>
                  </span>
                  <Check className="pro-access-theme-check" size={18} aria-hidden="true" />
                </label>
              ))}
            </div>
          </fieldset>

          <Segmented
            legend={{ bn: "লেখা কতটা স্পষ্ট", en: "Contrast" }}
            name={`${uid}-contrast`}
            value={
              prefs.highContrast === null
                ? "system"
                : prefs.highContrast
                  ? "more"
                  : "standard"
            }
            onChange={(value) =>
              update(
                "highContrast",
                value === "system" ? null : value === "more",
                { bn: "স্পষ্টতা বদলানো হয়েছে।", en: "Contrast changed." },
              )
            }
            options={[
              { value: "system", label: { bn: "ডিভাইস অনুযায়ী", en: "Follow device" } },
              { value: "standard", label: { bn: "সাধারণ", en: "Standard" } },
              { value: "more", label: { bn: "বেশি স্পষ্ট", en: "Higher" } },
            ]}
            t={t}
          />
          {prefs.highContrast === null && (
            <p className="pro-access-hint" role="status" style={{ marginTop: "0.5rem" }}>
              {systemMore
                ? t({
                    bn: "আপনার ডিভাইস এখন বেশি স্পষ্ট লেখা পছন্দ করে।",
                    en: "Your device currently prefers higher contrast.",
                  })
                : t({
                    bn: "আপনার ডিভাইস এখন সাধারণ স্পষ্টতা পছন্দ করে।",
                    en: "Your device currently prefers standard contrast.",
                  })}
            </p>
          )}

          <fieldset className="pro-access-fieldset">
            <legend className="pro-access-legend">
              {t({ bn: "অক্ষরের ধরন", en: "Typeface" })}{" "}
              <span className="pro-access-en">{language === "bn" ? "Typeface" : "অক্ষরের ধরন"}</span>
            </legend>
            <div className="pro-access-fonts">
              {FONTS.map((font) => (
                <label key={font.id} className="pro-access-font">
                  <input
                    type="radio"
                    name={`${uid}-font`}
                    value={font.id}
                    checked={reading.font === font.id}
                    onChange={() => {
                      updateReading("font", font.id);
                      say({ bn: "অক্ষরের ধরন বদলানো হয়েছে। সব জায়গায় এই ধরন দেখাবে।", en: "Typeface changed. It now shows everywhere." });
                    }}
                  />
                  <span className="pro-access-font-preview" style={{ fontFamily: font.stack }} aria-hidden="true">
                    অ আ ক <span lang="en">Aa</span>
                  </span>
                  <span className="pro-access-font-name">
                    {t(font.name)}
                    <small>{t(font.note)}</small>
                  </span>
                  <Check className="pro-access-theme-check" size={18} aria-hidden="true" />
                </label>
              ))}
            </div>
            <p className="pro-access-hint" style={{ marginTop: "0.5rem" }}>
              {t({
                bn: "অক্ষরের ধরন শুধু এই ডিভাইসে থাকে, অ্যাকাউন্টে যায় না।",
                en: "Typeface stays on this device; it is not kept in your account.",
              })}
            </p>
          </fieldset>
        </section>

        <section className="pro-access-section" aria-labelledby={`${uid}-touch`}>
          <h3 id={`${uid}-touch`}>
            {t({ bn: "ছোঁয়া ও জায়গা", en: "Touch and space" })}
          </h3>
          <Switch
            label={{ bn: "বেশি ফাঁক", en: "More space" }}
            helper={{
              bn: "বোতামগুলোর মাঝে বেশি জায়গা থাকবে, ভুল করে অন্য বোতামে চাপ পড়বে না।",
              en: "More room between buttons, so the wrong one is harder to press.",
            }}
            checked={reading.density === "spacious"}
            onChange={(on) => {
              updateReading("density", on ? "spacious" : "comfortable");
              say({
                bn: on ? "বেশি ফাঁক দেওয়া হয়েছে।" : "স্বাভাবিক ফাঁক ফিরেছে।",
                en: on ? "More space added." : "Normal spacing restored.",
              });
            }}
            t={t}
          />
          <Switch
            label={{ bn: "বড় ছোঁয়ার জায়গা", en: "Larger touch targets" }}
            helper={{
              bn: "বোতামগুলো আরো বড় হবে, চাপ দিতে সুবিধা হবে।",
              en: "Buttons become bigger and easier to press.",
            }}
            checked={prefs.largeControls === true}
            onChange={(on) => update("largeControls", on, onOff(on, { bn: "বড় ছোঁয়ার জায়গা", en: "Larger touch targets" }))}
            t={t}
          />
          <Switch
            label={{ bn: "শব্দ বন্ধ রাখুন", en: "Keep sounds off" }}
            helper={{
              bn: "প্রহর নিজে থেকে কোনো শব্দ বাজাবে না।",
              en: "PROHOR will not play sounds on its own.",
            }}
            checked={prefs.quietMode}
            onChange={(on) => update("quietMode", on, onOff(on, { bn: "শব্দ বন্ধ রাখুন", en: "Keep sounds off" }))}
            t={t}
          />
          <Switch
            label={{ bn: "বাড়তি সাজসজ্জা কমান", en: "Reduce distractions" }}
            helper={{
              bn: "দরকারি জিনিসগুলোই বেশি চোখে পড়বে।",
              en: "The important things stand out more.",
            }}
            checked={prefs.focusedView}
            onChange={(on) => update("focusedView", on, onOff(on, { bn: "মনোযোগী দৃশ্য", en: "Focused view" }))}
            t={t}
          />
          <DeviceAccessControls />
          <AssistiveDeviceHelp />
        </section>

        <section className="pro-access-section" aria-labelledby={`${uid}-talk`}>
          <h3 id={`${uid}-talk`}>
            {t({ bn: "কথা বলা ও শোনা", en: "Talking and listening" })}
          </h3>
          <Segmented
            legend={{ bn: "কীভাবে কথা বলবেন", en: "How you communicate" }}
            name={`${uid}-communication`}
            value={prefs.communication}
            onChange={(value) =>
              update("communication", value, {
                bn: "কথা বলার ধরন বদলানো হয়েছে।",
                en: "Communication choice changed.",
              })
            }
            options={[
              { value: "text", label: { bn: "লিখে কথা", en: "Write" } },
              { value: "aac", label: { bn: "কথা বলার বোর্ড", en: "Talking board" }, small: { bn: "ছবি ও বাক্য দিয়ে", en: "Pictures & sentences" } },
            ]}
            t={t}
          />
          <p className="pro-access-hint" style={{ marginTop: "0.5rem" }}>
            {t({
              bn: "কথা বলার বোর্ড বাছলে সহজে ব্যবহার পাতার যোগাযোগ টুলে ছবি ও বাক্যের বোর্ড সামনে আসবে। লেখা সব জায়গায় কাজ করে।",
              en: "Choose the talking board and the picture and sentence board comes forward in the communication tools on the Accessibility page. Writing works everywhere.",
            })}
          </p>

          <ToolRow
            title={{ bn: "কথা বলার বোর্ড", en: "Talking board" }}
            body={{
              bn: "ছবি ও বাক্য দিয়ে কথা বলুন — ছবি বেছে বেছে নিজের কথা সাজানো যায়। সহজে ব্যবহার পাতার নিচে ‘কথা বলার বোর্ড’ বোতামে এই সুবিধা পাবেন।",
              en: "Picture and sentence board — build what you want to say by choosing pictures. You will find it on the “Talking board” button at the bottom of the Accessibility page.",
            }}
            t={t}
            href="/accessibility#talking-board"
            linkLabel={{ bn: "কথা বলার বোর্ড খুলুন", en: "Open the talking board" }}
          />
          <ToolRow
            title={{ bn: "ব্রেইল", en: "Braille" }}
            body={{
              bn: "ব্রেইলে লেখা ও পড়ার সুবিধা সহজে ব্যবহার পাতার নিচের যোগাযোগের সারিতে আছে।",
              en: "Braille writing and reading are in the communication strip at the bottom of the Accessibility page.",
            }}
            t={t}
          />
          <ToolRow
            title={{ bn: "ইশারা ও লেখা", en: "Sign and written support" }}
            body={{
              bn: "ইশারা ভাষার লিখিত সহায়তা সহজে ব্যবহার পাতার নিচের যোগাযোগের সারিতে আছে। ভিডিও এখনো নেই, সেটা আমরা লুকাই না।",
              en: "Written sign-language support is in the communication strip at the bottom of the Accessibility page. There is no video yet, and we do not hide that.",
            }}
            t={t}
          />
        </section>

        <section className="pro-access-section">
          <details className="pro-access-expand">
            <summary>
              {t({ bn: "আরো সাজানো", en: "More ways to adjust" })}
              <ChevronDown className="pro-access-chevron" size={20} aria-hidden="true" />
            </summary>
            <div className="pro-access-expand-body">
              <Segmented
                legend={{ bn: "পেজের বিন্যাস", en: "Layout density" }}
                name={`${uid}-density`}
                value={reading.density}
                onChange={(value: ReadingPreferences["density"]) => {
                  updateReading("density", value);
                  say({ bn: "বিন্যাস বদলানো হয়েছে।", en: "Layout changed." });
                }}
                options={[
                  { value: "compact", label: { bn: "সংক্ষিপ্ত", en: "Compact" } },
                  { value: "comfortable", label: { bn: "স্বচ্ছন্দ", en: "Comfortable" } },
                  { value: "spacious", label: { bn: "খোলামেলা", en: "Spacious" } },
                ]}
                t={t}
              />
              <Switch
                label={{ bn: "লেখার মাঝে বেশি ফাঁক", en: "Relaxed text spacing" }}
                helper={{
                  bn: "লাইনগুলোর মাঝে বেশি জায়গা থাকবে, পড়তে সুবিধা হবে।",
                  en: "More room between lines, easier to read.",
                }}
                checked={reading.textSpacing === "relaxed"}
                onChange={(on) => {
                  updateReading("textSpacing", on ? "relaxed" : "standard");
                  say({
                    bn: on ? "লেখার ফাঁক বাড়ানো হয়েছে।" : "লেখার স্বাভাবিক ফাঁক ফিরেছে।",
                    en: on ? "Relaxed text spacing on." : "Standard text spacing restored.",
                  });
                }}
                t={t}
              />
              {hasApprovedEasyRead() && (
                <Switch
                  label={{ bn: "সহজ পাঠ দেখান", en: "Show Easy Read" }}
                  helper={{
                    bn: "মানুষের যাচাই করা সহজ লেখা যেখানে আছে, শুধু সেখানে দেখাবে। মূল লেখা সবসময় থাকবে।",
                    en: "Shows reviewed Easy Read only where it exists. The original is always available.",
                  }}
                  checked={prefs.simplifiedContent}
                  onChange={(on) => update("simplifiedContent", on, onOff(on, { bn: "সহজ পাঠ", en: "Easy Read" }))}
                  t={t}
                />
              )}
            </div>
          </details>
        </section>

        <section className="pro-access-section">
          <details className="pro-access-expand">
            <summary>
              {t({ bn: "আমার দরকার", en: "What I need" })}
              <ChevronDown className="pro-access-chevron" size={20} aria-hidden="true" />
            </summary>
            <div className="pro-access-expand-body">
              <p className="pro-access-hint">
                {t({
                  bn: "ইচ্ছা হলে জানান, যাতে ঠিক সাহায্যটা সহজে পাওয়া যায়। শুধু আপনিই দেখতে পাবেন, যেকোনো সময় বদলাতে পারবেন।",
                  en: "Optional. Tell PROHOR what helps, so the right tools are easy to find. Only you can see it, and you can change it anytime.",
                })}
              </p>
              <Switch
                label={{ bn: "স্ক্রিন রিডার ব্যবহার করি", en: "I use a screen reader" }}
                helper={{
                  bn: "প্রতিটি অংশের শুরুতে ছোট সারাংশ, ছবির বর্ণনা আর চার্টের টেবিল।",
                  en: "Short summaries, image descriptions and chart tables.",
                }}
                checked={prefs.screenReaderSummaries === true}
                onChange={(on) => update("screenReaderSummaries", on, onOff(on, { bn: "স্ক্রিন রিডার সারাংশ", en: "Screen reader summaries" }))}
                t={t}
              />
              <Switch
                label={{ bn: "শুনতে কষ্ট হয়", en: "Hearing is hard for me" }}
                helper={{
                  bn: "শব্দের বদলে চোখে দেখার সংকেত, পড়ে শোনানোর পাশে লেখা।",
                  en: "Visual notices and written alternatives to sound.",
                }}
                checked={prefs.visualAlerts === true}
                onChange={(on) => update("visualAlerts", on, onOff(on, { bn: "চোখে দেখার সংকেত", en: "Visual alerts" }))}
                t={t}
              />
              <p className="pro-access-hint">
                {t({
                  bn: "হাত নাড়াতে কষ্ট হলে উপরের “ছোঁয়া ও জায়গা” অংশে “বড় ছোঁয়ার জায়গা” চালু করুন।",
                  en: "If moving your hands is hard, turn on “Larger touch targets” in Touch and space above.",
                })}
              </p>
              <Switch
                label={{ bn: "সহজ করে দেখান", en: "Show a simpler view" }}
                helper={{
                  bn: "শুধু মূল কাজগুলো সামনে, বাড়তি অংশ লুকানো।",
                  en: "Main tasks first, extra sections hidden.",
                }}
                checked={prefs.simplifiedLayout === true}
                onChange={(on) => update("simplifiedLayout", on, onOff(on, { bn: "সহজ করে দেখান", en: "Simpler view" }))}
                t={t}
              />
            </div>
          </details>
        </section>

        <section className="pro-access-section" aria-labelledby={`${uid}-language`}>
          <h3 id={`${uid}-language`}>{t({ bn: "ভাষা", en: "Language" })}</h3>
          <Segmented
            legend={{ bn: "কোন ভাষায় দেখবেন", en: "Choose your language" }}
            name={`${uid}-language-choice`}
            value={language}
            onChange={(value) => {
              setLanguage(value);
              setAnnouncement(
                { text: value === "bn" ? "ভাষা বাংলা করা হয়েছে।" : "Language set to English." },
              );
            }}
            options={[
              { value: "bn", label: { bn: "বাংলা", en: "বাংলা" } },
              { value: "en", label: { bn: "English", en: "English" } },
            ]}
            t={t}
          />
        </section>

        <section className="pro-access-section">
          <details className="pro-access-expand">
            <summary>
              {t({ bn: "অ্যাকাউন্টে রাখা", en: "Keep in my account" })}
              <ChevronDown className="pro-access-chevron" size={20} aria-hidden="true" />
            </summary>
            <div className="pro-access-expand-body">
              <CloudSyncSection />
            </div>
          </details>
        </section>

        <section className="pro-access-section">
          {!confirmRestore ? (
            <button
              type="button"
              className="pro-access-btn"
              onClick={() => setConfirmRestore(true)}
            >
              {t({ bn: "আগের মতো করে দিন", en: "Restore defaults" })}
            </button>
          ) : (
            <div
              className="pro-access-confirm"
              role="group"
              aria-label={t({ bn: "নিশ্চিত করুন", en: "Please confirm" })}
            >
              <p style={{ margin: 0 }}>
                {t({
                  bn: "সব পছন্দ আগের মতো হয়ে যাবে এই ডিভাইসে। আপনার ভাষা বদলাবে না, অ্যাকাউন্টে রাখা পছন্দও বদলাবে না — সেভ করতে চাইলে পার্থক্য দেখিয়ে জিজ্ঞেস করা হবে।",
                  en: "All choices on this device go back to how they started. Your language stays, and your account choices stay too — saving afterwards will show the differences first.",
                })}
              </p>
              <div className="pro-access-actions">
                <button
                  type="button"
                  className="pro-access-btn pro-access-btn-primary"
                  onClick={() => {
                    const keep = language;
                    resetAll();
                    setLanguage(keep);
                    setConfirmRestore(false);
                    say({
                      bn: "আগের মতো করে দেওয়া হয়েছে।",
                      en: "Defaults restored.",
                    });
                  }}
                >
                  {t({ bn: "হ্যাঁ, আগের মতো করুন", en: "Yes, restore" })}
                </button>
                <button
                  type="button"
                  className="pro-access-btn"
                  onClick={() => setConfirmRestore(false)}
                >
                  {t({ bn: "না, থাক", en: "No, keep mine" })}
                </button>
              </div>
            </div>
          )}
          <div>
            <Link href={pathname?.startsWith("/app") ? "/app/accessibility" : "/accessibility"} className="pro-access-link">
              {t({
                bn: "সব সাজানো এক জায়গায় দেখুন",
                en: "See every setting in one place",
              })}
              <ArrowRight size={17} aria-hidden="true" />
            </Link>
          </div>
          <PreferenceConfirmation className="pro-access-status" message={announcement} />
        </section>
      </div>
    </div>
  );
}

function Switch({
  label,
  helper,
  checked,
  onChange,
  t,
}: {
  label: Text;
  helper: Text;
  checked: boolean;
  onChange: (on: boolean) => void;
  t: (text: Text) => string;
}) {
  const shown = t(label);
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      className="pro-access-switch"
      onClick={() => onChange(!checked)}
    >
      <span className="pro-access-switch-text">
        <span className="pro-access-switch-label">
          {shown}{" "}
          <span className="pro-access-en">
            {shown === label.bn ? label.en : label.bn}
          </span>
        </span>
        <span className="pro-access-switch-helper">{t(helper)}</span>
      </span>
      <span className="pro-access-switch-side" aria-hidden="true">
        <span className="pro-access-switch-word">
          {checked ? t({ bn: "চালু", en: "On" }) : t({ bn: "বন্ধ", en: "Off" })}
        </span>
        <span className="pro-access-knob-track" />
      </span>
    </button>
  );
}

function Segmented<T extends string>({
  legend,
  name,
  value,
  options,
  onChange,
  t,
}: {
  legend: Text;
  name: string;
  value: T;
  options: { value: T; label: Text; small?: string | Text }[];
  onChange: (value: T) => void;
  t: (text: Text) => string;
}) {
  const index = Math.max(
    0,
    options.findIndex((option) => option.value === value),
  );
  return (
    <fieldset className="pro-access-fieldset">
      <legend className="pro-access-legend">{t(legend)}</legend>
      <div className="pro-access-segmented">
        <span
          className="pro-access-segmented-indicator"
          aria-hidden="true"
          style={{
            width: `calc((100% - 0.5rem) / ${options.length})`,
            transform: `translateX(${index * 100}%)`,
          }}
        />
        {options.map((option) => (
          <label key={option.value}>
            <input
              type="radio"
              name={name}
              value={option.value}
              checked={value === option.value}
              onChange={() => onChange(option.value)}
            />
            <span>{t(option.label)}</span>
            {option.small && <small>{typeof option.small === "string" ? option.small : t(option.small)}</small>}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

function ToolRow({
  title,
  body,
  t,
  href,
  linkLabel,
}: {
  title: Text;
  body: Text;
  t: (text: Text) => string;
  href?: string;
  linkLabel?: Text;
}) {
  return (
    <details className="pro-access-tool">
      <summary>
        {t(title)}
        <ChevronDown className="pro-access-chevron" size={19} aria-hidden="true" />
      </summary>
      <p>{t(body)}</p>
      {href && linkLabel && (
        <p><a className="pro-btn pro-btn-secondary" href={href}>{t(linkLabel)}</a></p>
      )}
    </details>
  );
}
