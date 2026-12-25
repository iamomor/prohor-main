"use client";

/**
 * Adapt chapter sections — presentation ported exactly from the approved
 * Adapt prototype; every control wires to the same preference store and
 * semantics as before (instant apply, cross-tab, account sync unchanged).
 * Chapters: ২ দেখা ও পড়া · ৩ শোনা ও বলা (controls) · ৪ চলাফেরা ও নড়াচড়া ·
 * ৬ অ্যাকাউন্ট ও ফেরত (restore). Hero/preview/rail live in AdaptPage.
 */
import { useEffect, useState } from "react";
import { useAdaptPreferences } from "../hooks/useAdaptPreferences";
import { hasApprovedEasyRead } from "../lib/easy-read";
import { InlineLiveRegion } from "@/components/accessibility/LiveRegion";
import { useSystemContrastPreference } from "@/components/accessibility/ContrastPreferenceControl";
import { useLanguage } from "@/i18n/use-language";
import { translations } from "@/i18n/translations";
import { AdaptOpt, AdaptSeg, AdaptSwitch } from "./AdaptControls";
import { DeviceAccessControls, PreferenceConfirmation } from "./DeviceAccessControls";
import { AssistiveDeviceHelp } from "./AssistiveDeviceHelp";
import { openVoicePanel } from "@/features/voice/voice-handoff";
import type { ProhorTheme } from "../types/adapt.types";

function useAnnounce() {
  const [announcement, setAnnouncement] = useState<{ text: string } | null>(null);
  const announce = (text: string) => setAnnouncement({ text });
  return { announcement, announce };
}

const THEMES: { id: ProhorTheme; bn: string; en: string; dot: string }[] = [
  { id: "quiet-garden", bn: "শান্ত বাগান", en: "Quiet Garden", dot: "var(--pro-swatch-garden)" },
  { id: "original-rose", bn: "গোলাপি", en: "Original Rose", dot: "var(--pro-swatch-rose)" },
  { id: "morning-mist", bn: "সকালের কুয়াশা", en: "Morning Mist", dot: "var(--pro-swatch-mist)" },
];

const FONTS = [
  { id: "default", bn: "সাধারণ", en: "Default", stack: '"Manrope","Hind Siliguri",sans-serif' },
  { id: "rubik", bn: "রুবিক", en: "Rubik", stack: '"Rubik","Noto Sans Bengali",sans-serif' },
  { id: "noto-serif", bn: "নোটো সেরিফ", en: "Noto Serif", stack: '"Noto Serif Bengali",Georgia,serif' },
  { id: "roboto-slab", bn: "রোবোটো স্ল্যাব", en: "Roboto Slab", stack: '"Roboto Slab","Noto Serif Bengali",serif' },
] as const;

/* ── Chapter 2: দেখা ও পড়া ─────────────────────────────────────── */
export function AdaptReadingChapter() {
  const { prefs, reading, updatePref, updateReading } = useAdaptPreferences();
  const { language, t } = useLanguage();
  const bn = language === "bn";
  const { announcement, announce } = useAnnounce();
  const systemMore = useSystemContrastPreference();
  const L = (b: string, e: string) => (bn ? b : e);

  return (
    <>
      <PreferenceConfirmation message={announcement} className="font-semibold text-pro-primary" />
      <section className="blk" aria-labelledby="adapt-text-size">
        <h2 id="adapt-text-size" lang={language}>{L("লেখার আকার", "Text size")}</h2>
        <div className="opts" role="radiogroup" aria-label={L("লেখার আকার বেছে নিন", "Choose text size")}>
          {(
            [
              { value: "default", title: L("সাধারণ", "Default"), size: "" },
              { value: "large", title: L("বড়", "Large"), size: "l" },
              { value: "extra-large", title: L("আরও বড়", "Extra large"), size: "xl" },
              { value: "huge", title: L("সবচেয়ে বড়", "Largest"), size: "xxl" },
            ] as const
          ).map((option) => (
            <AdaptOpt
              key={option.value}
              name="prohor-text-scale"
              value={option.value}
              checked={prefs.textScale === option.value}
              title={option.title}
              leading={<span className={option.size || undefined}>Aa অ</span>}
              onSelect={() => {
                updatePref("textScale", option.value);
                announce(L(`লেখার আকার ${option.title} করা হয়েছে।`, `Text size set to ${option.title}.`));
              }}
            />
          ))}
        </div>
      </section>

      <section className="blk" aria-labelledby="adapt-contrast">
        <h2 id="adapt-contrast" lang={language}>{L("কনট্রাস্ট", "Contrast")}</h2>
        <p lang={language}>
          {L(
            "রং থেকে আলাদা। ‘ডিভাইস অনুযায়ী’ মানে আপনার ফোনের পছন্দ।",
            "Separate from colour. “Follow device” uses your phone’s choice.",
          )}
        </p>
        <div className="opts" role="radiogroup" aria-label={L("কনট্রাস্ট বেছে নিন", "Choose contrast")}>
          <AdaptOpt
            name="prohor-contrast"
            value="system"
            checked={prefs.highContrast === null}
            title={L("ডিভাইস অনুযায়ী", "Follow device")}
            leading={<span aria-hidden="true">◐</span>}
            onSelect={() => {
              updatePref("highContrast", null);
              announce(L("কনট্রাস্ট এখন ডিভাইস অনুযায়ী হবে।", "Contrast now follows your device."));
            }}
          />
          <AdaptOpt
            name="prohor-contrast"
            value="standard"
            checked={prefs.highContrast === false}
            title={L("সাধারণ", "Standard")}
            leading={<span aria-hidden="true">○</span>}
            onSelect={() => {
              updatePref("highContrast", false);
              announce(L("সাধারণ কনট্রাস্ট বেছে নেওয়া হয়েছে।", "Standard contrast selected."));
            }}
          />
          <AdaptOpt
            name="prohor-contrast"
            value="more"
            checked={prefs.highContrast === true}
            title={L("বেশি স্পষ্ট", "Higher contrast")}
            leading={<span aria-hidden="true">●</span>}
            onSelect={() => {
              updatePref("highContrast", true);
              announce(L("বেশি কনট্রাস্ট চালু হয়েছে।", "Higher contrast enabled."));
            }}
          />
        </div>
        {prefs.highContrast === null && (
          <p className="devonly" lang={language}>
            {t(systemMore ? translations.adapt.systemMore : translations.adapt.systemStandard)}
          </p>
        )}
        <p className="devonly" lang={language}>
          {L(
            "ডিভাইস অনুযায়ী পছন্দ শুধু এই ডিভাইসে থাকে; সাধারণ বা বেশি স্পষ্ট অ্যাকাউন্টে রাখা যায়।",
            "Following your device stays on this device; standard or higher can be kept in your account.",
          )}
        </p>
      </section>

      <section className="blk" aria-labelledby="adapt-theme">
        <h2 id="adapt-theme" lang={language}>{L("রং", "Colour")}</h2>
        <div className="opts" role="radiogroup" aria-label={L("রঙের থিম বেছে নিন", "Choose a colour theme")}>
          {THEMES.map((theme) => (
            <AdaptOpt
              key={theme.id}
              name="prohor-theme"
              value={theme.id}
              checked={prefs.theme === theme.id}
              title={bn ? theme.bn : theme.en}
              leading={
                <span
                  className="sws"
                  style={{ background: `linear-gradient(90deg, ${theme.dot} 55%, var(--sf) 55%)` }}
                />
              }
              onSelect={() => {
                updatePref("theme", theme.id);
                announce(bn ? `${theme.bn} থিম নির্বাচন করা হয়েছে।` : `Theme changed to ${theme.en}.`);
              }}
            />
          ))}
        </div>
      </section>

      <section className="blk" aria-labelledby="adapt-font">
        <h2 id="adapt-font" lang={language}>{L("লেখার ধরন", "Typeface")}</h2>
        <p lang={language}>
          {L("বাংলা ও ইংরেজি।", "Bangla and English.")}{" "}
          <span className="dev">{L("শুধু এই ডিভাইসে", "This device only")}</span>
        </p>
        <div className="opts" role="radiogroup" aria-label={L("অক্ষরের ধরন বেছে নিন", "Choose a typeface")}>
          {FONTS.map((font) => (
            <AdaptOpt
              key={font.id}
              name="prohor-font"
              value={font.id}
              checked={reading.font === font.id}
              title={bn ? font.bn : font.en}
              leading={<span style={{ fontFamily: font.stack }}>Aa অ আ</span>}
              onSelect={() => {
                updateReading("font", font.id);
                announce(bn ? `লেখার ধরন ${font.bn} করা হয়েছে।` : `Typeface changed to ${font.en}.`);
              }}
            />
          ))}
        </div>
      </section>

      <section className="blk" aria-labelledby="adapt-layout">
        <h2 id="adapt-layout" lang={language}>{L("ফাঁক ও বিন্যাস", "Space and layout")}</h2>
        <AdaptSeg
          value={reading.density}
          label={L("বিন্যাসের ঘনত্ব", "Layout density")}
          options={[
            { value: "compact", label: L("সংক্ষিপ্ত", "Compact") },
            { value: "comfortable", label: L("স্বচ্ছন্দ", "Comfortable") },
            { value: "spacious", label: L("খোলামেলা", "Spacious") },
          ]}
          onChange={(value) => {
            updateReading("density", value);
            announce(bn ? "বিন্যাস বদলে গেছে।" : "Layout changed.");
          }}
        />
        <p lang={language}>
          {L(
            "সংক্ষিপ্ত শুধু এই ডিভাইসে থাকে। বড় বোতাম কখনো ছোট হয় না।",
            "Compact is this device only. It never shrinks large buttons.",
          )}
        </p>
        <AdaptSeg
          value={reading.textSpacing}
          label={L("লেখার ফাঁক", "Text spacing")}
          options={[
            { value: "standard", label: L("সাধারণ", "Standard") },
            { value: "relaxed", label: L("বেশি ফাঁক", "Relaxed") },
          ]}
          onChange={(value) => {
            updateReading("textSpacing", value);
            announce(
              bn
                ? value === "relaxed"
                  ? "লেখার ফাঁক বাড়ানো হয়েছে।"
                  : "লেখার স্বাভাবিক ফাঁক ফিরেছে।"
                : value === "relaxed"
                  ? "Relaxed text spacing enabled."
                  : "Standard text spacing restored.",
            );
          }}
        />
        <AdaptSwitch
          checked={prefs.focusedView}
          label={L("মনোযোগী দৃশ্য", "Focused view")}
          help={L(
            "সাজসজ্জা কম। লেখা, সতর্কতা, সাহায্য ও কাজ থাকে।",
            "Less decoration. Text, warnings, Help and actions stay.",
          )}
          deviceOnly
          onToggle={(next) => {
            updatePref("focusedView", next);
            announce(
              bn
                ? next
                  ? "মনোযোগী দৃশ্য চালু হয়েছে। সাজসজ্জা কমেছে, মূল কাজ ও সতর্কতা আছে।"
                  : "মনোযোগী দৃশ্য বন্ধ হয়েছে। পুরো পর্দা ফিরেছে।"
                : next
                  ? "Focused view enabled. Decorative elements are reduced."
                  : "Focused view disabled. Full interface restored.",
            );
          }}
        />
        <AdaptSwitch
          checked={prefs.simplifiedLayout === true}
          label={L("সহজ বিন্যাস", "Simpler layout")}
          help={L("মূল কাজ আগে। নিরাপত্তার তথ্য থাকে।", "Main tasks first. Safety information stays.")}
          deviceOnly
          onToggle={(next) => {
            updatePref("simplifiedLayout", next);
            announce(bn ? `সহজ বিন্যাস ${next ? "চালু" : "বন্ধ"} করা হয়েছে।` : `Simpler layout turned ${next ? "on" : "off"}.`);
          }}
        />
      </section>

      <section className="blk" aria-labelledby="adapt-needs">
        <h2 id="adapt-needs" lang={language}>{L("যা আমাকে সাহায্য করে", "What helps me")}</h2>
        <p className="sub" lang={language}>
          {L("চাইলে চালু করুন, না চাইলে নয়। কাউকে জানানো হয় না।", "Only if you want. Nobody is told.")}
        </p>
        {(
          [
            ["screenReaderSummaries", "স্ক্রিন রিডারের সারাংশ", "Screen-reader summaries", "প্রতিটি অংশের শুরুতে ছোট সারাংশ।", "A short summary at the start of each part."],
            ["visualAlerts", "চোখে দেখার সংকেত", "Visual alerts", "শব্দ বা রংয়ের বদলে জোরালো পর্দার সংকেত।", "Stronger on-screen notices, not sound or colour alone."],
          ] as const
        ).map(([key, labelBn, labelEn, helpBn, helpEn]) => (
          <AdaptSwitch
            key={key}
            checked={prefs[key] === true}
            label={bn ? labelBn : labelEn}
            help={bn ? helpBn : helpEn}
            deviceOnly
            onToggle={(next) => {
              updatePref(key, next);
              announce(bn ? `${labelBn} ${next ? "চালু" : "বন্ধ"} করা হয়েছে।` : `${labelEn} turned ${next ? "on" : "off"}.`);
            }}
          />
        ))}
        {hasApprovedEasyRead() ? (
          <AdaptSwitch
            checked={prefs.simplifiedContent}
            label={L("সহজ পাঠ", "Easy Read")}
            help={L(
              "মানুষের লেখা ও পর্যালোচিত সহজ পাঠ যেখানে আছে শুধু সেখানে দেখায়। মূল লেখা সবসময় দেখা যায়।",
              "Appears only when a person has written and reviewed it. The original is always available.",
            )}
            onToggle={(next) => {
              updatePref("simplifiedContent", next);
              announce(
                bn
                  ? next
                    ? "পর্যালোচিত সহজ পাঠ যেখানে আছে সেখানে দেখানো হবে।"
                    : "মূল লেখা দেখানো হবে।"
                  : next
                    ? "Easy Read shown where a reviewed version exists."
                    : "Original text shown.",
              );
            }}
          />
        ) : (
          <div className="ctlrow">
            <div>
              <h3 lang={language}>{L("সহজ পাঠ", "Easy Read")}</h3>
              <p lang={language}>
                {L(
                  "মানুষ লিখে পর্যালোচনা করলেই আসবে।",
                  "Appears only when a person has written and reviewed it.",
                )}
              </p>
            </div>
            <span className="tag" lang={language}>{L("পরিকল্পনায়", "Planned")}</span>
          </div>
        )}
      </section>
    </>
  );
}

/* ── Chapter 3 controls: শোনা ও বলা (talking board rendered by AdaptPage) ── */
export function AdaptListeningChapter() {
  const { prefs, updatePref } = useAdaptPreferences();
  const { language, setLanguage } = useLanguage();
  const bn = language === "bn";
  const { announcement, announce } = useAnnounce();
  const [cartesiaConsent, setCartesiaConsent] = useState(false);
  useEffect(() => {
    const timer = window.setTimeout(
      () => setCartesiaConsent(localStorage.getItem("prohor-cartesia-cloud-consent-v1") === "yes"),
      0,
    );
    return () => window.clearTimeout(timer);
  }, []);
  const L = (b: string, e: string) => (bn ? b : e);

  return (
    <>
      <InlineLiveRegion message={announcement?.text ?? ""} />
      <section className="blk" aria-labelledby="adapt-listen">
        <h2 id="adapt-listen" lang={language}>{L("শোনা", "Listening")}</h2>
        <AdaptSwitch
          checked={prefs.readAloud !== false}
          label={L("শোনার বোতাম দেখান", "Show Listen buttons")}
          help={L(
            "লেখা সবসময় থাকে। আপনি না চাপলে কিছু বাজে না।",
            "Text always stays. Nothing speaks until you press.",
          )}
          onToggle={(next) => {
            updatePref("readAloud", next);
            announce(
              bn
                ? next
                  ? "শোনার বোতাম দেখানো হবে।"
                  : "শোনার বোতাম সব জায়গায় লুকানো হবে। লেখা আগের মতোই থাকবে।"
                : next
                  ? "Listen buttons will be shown."
                  : "Listen buttons are hidden everywhere. All text stays available.",
            );
          }}
        />
        <AdaptSwitch
          checked={cartesiaConsent}
          label={L("স্বাভাবিক অনলাইন কণ্ঠ", "Natural online voice")}
          help={L(
            "শুধু যে লেখায় শুনুন চাপবেন, সেটাই অনলাইন কণ্ঠসেবায় যাবে। যেকোনো সময় বন্ধ করা যায়।",
            "Only the text you press Listen on is sent to the online voice service. You can switch this off any time.",
          )}
          deviceOnly
          onToggle={(next) => {
            setCartesiaConsent(next);
            if (next) localStorage.setItem("prohor-cartesia-cloud-consent-v1", "yes");
            else localStorage.removeItem("prohor-cartesia-cloud-consent-v1");
            announce(bn ? (next ? "অনুমতি দেওয়া হয়েছে।" : "অনুমতি তুলে নেওয়া হয়েছে।") : next ? "Consent given." : "Consent withdrawn.");
          }}
        />
        <div className="ctlrow">
          <div>
            <h3 lang={language}>{L("প্রহরের সঙ্গে কথা বলুন", "Talk to PROHOR")}</h3>
            <p lang={language}>{L("কণ্ঠ সহকারী ও তার সেটিংস।", "Voice assistant and its settings.")}</p>
          </div>
          <button type="button" className="btn ghost" onClick={() => openVoicePanel(true)} lang={language}>
            {L("কণ্ঠের সেটিংস", "Voice settings")}
          </button>
        </div>
      </section>

      <section className="blk" aria-labelledby="adapt-language">
        <h2 id="adapt-language" lang={language}>{L("ভাষা", "Language")}</h2>
        <p lang={language}>
          {L(
            "মেনু ও এই সেটিংস বদলায়। অন্য মডিউলের স্বাস্থ্য লেখা নিজে থেকে অনুবাদ হয় না।",
            "Changes menus and these settings. Health text in other modules is not auto-translated.",
          )}
        </p>
        <AdaptSeg
          value={language}
          label={L("প্রহরের ভাষা", "PROHOR language")}
          options={[
            { value: "bn", label: "বাংলা" },
            { value: "en", label: "English" },
          ]}
          onChange={(value) => {
            setLanguage(value);
            announce(value === "bn" ? "ভাষা বাংলা করা হয়েছে।" : "Language set to English.");
          }}
        />
      </section>

      <section className="blk" aria-labelledby="adapt-communication">
        <h2 id="adapt-communication" lang={language}>{L("কীভাবে কথা বলবেন", "How you talk")}</h2>
        <div className="opts" role="radiogroup" aria-label={L("যোগাযোগের পছন্দ", "Communication preference")}>
          <AdaptOpt
            name="prohor-communication"
            value="text"
            checked={prefs.communication === "text"}
            title={L("লিখে", "By typing")}
            sub={L("সবসময় পাওয়া যায়", "Always available")}
            leading={<span aria-hidden="true">⌨</span>}
            onSelect={() => {
              updatePref("communication", "text");
              announce(L("লিখে কথা বলা বাছাই করা হয়েছে।", "Typing selected."));
            }}
          />
          <AdaptOpt
            name="prohor-communication"
            value="aac"
            checked={prefs.communication === "aac"}
            title={L("কথা বলার বোর্ড", "Talking board")}
            sub={L("ছবি দিয়ে বাক্য হয়", "Pictures make a sentence")}
            leading={<span aria-hidden="true">▦</span>}
            onSelect={() => {
              updatePref("communication", "aac");
              announce(L("কথা বলার বোর্ড বাছাই করা হয়েছে।", "Talking board selected."));
            }}
          />
        </div>
      </section>
    </>
  );
}


/* ── Chapter 4: চলাফেরা ও নড়াচড়া ─────────────────────────────── */
export function AdaptNavigationChapter() {
  const { prefs, updatePref } = useAdaptPreferences();
  const { language } = useLanguage();
  const bn = language === "bn";
  const { announcement, announce } = useAnnounce();
  const L = (b: string, e: string) => (bn ? b : e);
  const guide = (title: string, items: string[]) => (
    <details>
      <summary lang={language}>{title}</summary>
      <ul lang={language} style={{ color: "var(--mu)", paddingInlineStart: "1.25rem" }}>
        {items.map((item) => (
          <li key={item}>{item}</li>
        ))}
      </ul>
    </details>
  );

  return (
    <>
      <PreferenceConfirmation message={announcement} className="font-semibold text-pro-primary" />
      <section className="blk" aria-labelledby="adapt-motion">
        <h2 id="adapt-motion" lang={language}>{L("ছোঁয়া ও নড়াচড়া", "Touch and movement")}</h2>
        <AdaptSwitch
          checked={prefs.largeControls === true}
          label={L("বড় বোতাম", "Larger buttons")}
          help={L("মাঝে ফাঁকসহ ৫৬ পিক্সেলের বোতাম।", "56 px buttons with space between them.")}
          deviceOnly
          onToggle={(next) => {
            updatePref("largeControls", next);
            announce(bn ? (next ? "বড় ছোঁয়ার জায়গা চালু করা হয়েছে।" : "বড় ছোঁয়ার জায়গা বন্ধ করা হয়েছে।") : next ? "Larger touch targets turned on." : "Larger touch targets turned off.");
          }}
        />
        <AdaptSwitch
          checked={prefs.reducedMotion}
          label={L("নড়াচড়া কমান", "Reduce motion")}
          help={L("আপনার ফোনের পছন্দও মানা হয়।", "Also follows your phone’s setting.")}
          onToggle={(next) => {
            updatePref("reducedMotion", next);
            announce(bn ? (next ? "নড়াচড়া কমানো হয়েছে।" : "নড়াচড়া স্বাভাবিক করা হয়েছে।") : next ? "Reduced motion enabled." : "Reduced motion disabled.");
          }}
        />
        <AdaptSwitch
          checked={prefs.quietMode === true}
          label={L("শব্দ বন্ধ রাখুন", "Keep sounds off")}
          help={L("প্রহর নিজে থেকে কখনো শব্দ করে না।", "PROHOR never makes a sound on its own.")}
          deviceOnly
          onToggle={(next) => {
            updatePref("quietMode", next);
            announce(bn ? (next ? "শব্দ বন্ধ রাখা চালু করা হয়েছে।" : "শব্দ বন্ধ রাখা বন্ধ করা হয়েছে।") : next ? "Keep sounds off turned on." : "Keep sounds off turned off.");
          }}
        />
      </section>

      <section className="blk" aria-labelledby="adapt-device">
        <h2 id="adapt-device" lang={language}>{L("অনুসরণ করা সহজ", "Easier to follow")}</h2>
        <DeviceAccessControls adapt />
      </section>

      <AssistiveDeviceHelp adapt />

      <section className="blk" aria-labelledby="adapt-moving">
        <h2 id="adapt-moving" lang={language}>{L("চলাচলের উপায়", "Ways to move around")}</h2>
        {guide(L("কিবোর্ড", "Keyboard"), [
          L(
            "Tab দিয়ে পরের বোতামে, Shift+Tab দিয়ে আগেরটিতে যান। Enter বা Space বেছে নেয়, Esc খোলা জানালা বন্ধ করে।",
            "Tab moves forward, Shift+Tab back. Enter or Space chooses, Esc closes open windows.",
          ),
          L(
            "প্রতিটি পাতার শুরুতে প্রথম Tab-এ “মূল অংশে যান” আসে — মেনু পার না করেই লেখায় যাওয়া যায়।",
            "The first Tab on each page offers “Skip to main content”.",
          ),
          L("যেটা বেছে আছেন তার চারপাশে সবসময় স্পষ্ট দাগ থাকে।", "What you have chosen always has a clear outline."),
        ])}
        {guide(L("কণ্ঠ দিয়ে", "By voice"), [
          L(
            "ভয়েস বোতাম চাপুন, অথবা চালু করে থাকলে বলুন “হে প্রহর”। তারপর যেমন: “বার্তা খোলো”, “পথ খোলো”, “জীবনরেখা খোলো”, “এই অংশ পড়ে শোনাও”, “শোনা বন্ধ করো”।",
            "Press the voice button, or say “Hey Prohor” if turned on. Then e.g. “open Barta”, “open Poth”, “open Jibonrekha”, “read this section”, “stop listening”.",
          ),
          L(
            "পাতা খোলা সঙ্গে সঙ্গে হয়। কিছু সেভ, শেয়ার বা পাঠানোর আগে প্রহর পড়ে শোনায় এবং আপনার “হ্যাঁ”-র অপেক্ষা করে।",
            "Opening pages is immediate. Before saving, sharing or sending, PROHOR reads back and waits for your “yes”.",
          ),
          L(
            "“হে প্রহর” শুধু চালু থাকলে আর এই পাতা সামনে থাকলেই শোনে। অন্য ট্যাবে গেলে বা ফোন লক হলে থামে। এটি ফোনের নিজস্ব সহকারীর মতো সবসময় শোনে না।",
            "“Hey Prohor” only listens when enabled and this page is in front. It stops on tab switch or phone lock. It is not a phone-wide assistant.",
          ),
        ])}
        {guide(L("স্ক্রিন রিডার ও ব্রেইল", "Screen readers and Braille"), [
          L(
            "প্রহরে সাধারণ শিরোনাম, লেবেল ও ঘোষণা আছে — TalkBack, VoiceOver বা NVDA দিয়ে পড়া যায়।",
            "PROHOR uses standard headings, labels and announcements — readable with TalkBack, VoiceOver or NVDA.",
          ),
          L(
            "এসব স্ক্রিন রিডারে যুক্ত ব্রেইল ডিসপ্লেতেও কাজ করতে পারে; প্রহর নিজে সরাসরি ব্রেইল যন্ত্রে যুক্ত হয় না, আর যন্ত্র দিয়ে পরীক্ষা এখনো শেষ হয়নি।",
            "A refreshable Braille display may work through a compatible screen reader; PROHOR does not connect to Braille devices directly, and device testing is not finished.",
          ),
        ])}
        {guide(L("বাংলা ইশারা ভাষা", "Bangla Sign Language"), [
          L(
            "এখনো কোনো বাংলা ইশারা ভাষার ভিডিও প্রকাশিত হয়নি। প্রহর এআই-তৈরি ইশারা ব্যবহার করে না। জরুরি তথ্য লেখা ও ছবিতে পাওয়া যায়; জরুরি অবস্থায় ৯৯৯-এ কল করুন।",
            "No Bangla Sign Language videos have been published yet. PROHOR does not use AI-generated signing. Essential safety information is in text and pictures; call 999 in an emergency.",
          ),
        ])}
        <p className="status-lines" lang={language}>
          <b>{L("✓ এখন চালু:", "✓ Works now:")}</b>{" "}
          {L("লেখা, কনট্রাস্ট, নড়াচড়া, কিবোর্ড, কথা বলার বোর্ড", "text, contrast, motion, keyboard, talking board")}
          <br />
          <b>{L("◐ সীমিতভাবে চালু:", "◐ Works with limits:")}</b>{" "}
          {L("পড়ে শোনানো, স্ক্রিন রিডার, ব্রেইল", "read aloud, screen reader, Braille")}
          <br />
          <b>{L("○ পরিকল্পনায়:", "○ Planned:")}</b>{" "}
          {L("সহজ পাঠ, মানুষের তৈরি ইশারা ভিডিও", "Easy Read, human-made sign videos")}
        </p>
      </section>
    </>
  );
}

/* ── Chapter 6 restore: মূল পছন্দে ফিরে যান ─────────────────────── */
export function AdaptRestoreSection() {
  const { resetAll } = useAdaptPreferences();
  const { language, setLanguage } = useLanguage();
  const bn = language === "bn";
  const { announcement, announce } = useAnnounce();
  const [confirmReset, setConfirmReset] = useState(false);
  const L = (b: string, e: string) => (bn ? b : e);

  function handleReset() {
    const keep = language;
    resetAll();
    setLanguage(keep);
    setConfirmReset(false);
    announce(
      bn
        ? "সব পছন্দ মূল অবস্থায় ফিরেছে। আপনার ভাষা একই আছে।"
        : "All preferences restored to defaults. Your language stayed the same.",
    );
  }

  return (
    <section className="blk restore-zone" aria-labelledby="adapt-restore">
      <PreferenceConfirmation message={announcement} className="font-semibold text-pro-primary" />
      <h2 id="adapt-restore" lang={language}>{L("আবার শুরু করুন", "Start again")}</h2>
      {!confirmReset ? (
        <div className="acts">
          <button type="button" className="btn ghost" onClick={() => setConfirmReset(true)} lang={language}>
            {L("মূল পছন্দে ফিরে যান", "Restore defaults")}
          </button>
        </div>
      ) : (
        <div>
          <p lang={language}>
            <b>{L("সব সেটিংস আগের মতো হবে? আপনার ভাষা একই থাকবে।", "Reset every setting? Your language stays the same.")}</b>
          </p>
          <div className="acts">
            <button type="button" className="btn" onClick={handleReset} lang={language}>
              {L("হ্যাঁ, আগের মতো করুন", "Yes, reset")}
            </button>
            <button type="button" className="btn ghost" onClick={() => setConfirmReset(false)} lang={language}>
              {L("বাতিল", "Cancel")}
            </button>
          </div>
        </div>
      )}
    </section>
  );
}

/** Back-compat composition (Adapt page itself uses AdaptPage chapters). */
export function AdaptSettingsPanel() {
  return (
    <>
      <AdaptReadingChapter />
      <AdaptListeningChapter />
      <AdaptNavigationChapter />
      <AdaptRestoreSection />
    </>
  );
}
