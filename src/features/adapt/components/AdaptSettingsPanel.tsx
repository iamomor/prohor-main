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
        <p className="sub" lang={language}>
          {L("বদলালেই উপরের নমুনা বড়-ছোট হবে।", "The sample above grows and shrinks as you choose.")}
        </p>
        <div className="opts" role="radiogroup" aria-label={L("লেখার আকার বেছে নিন", "Choose text size")}>
          {(
            [
              { value: "default", title: L("সাধারণ", "Default"), size: "1em" },
              { value: "large", title: L("বড়", "Large"), size: "1.2em" },
              { value: "extra-large", title: L("আরও বড়", "Extra large"), size: "1.4em" },
              { value: "huge", title: L("সবচেয়ে বড়", "Largest"), size: "1.7em" },
            ] as const
          ).map((option) => (
            <AdaptOpt
              key={option.value}
              name="prohor-text-scale"
              value={option.value}
              checked={prefs.textScale === option.value}
              title={option.title}
              leading={
                <span className="aa" style={{ fontSize: option.size }} aria-hidden="true">
                  Aa অ
                </span>
              }
              onSelect={() => {
                updatePref("textScale", option.value);
                announce(L(`লেখার আকার ${option.title} করা হয়েছে।`, `Text size set to ${option.title}.`));
              }}
            />
          ))}
        </div>
      </section>

      <section className="blk" aria-labelledby="adapt-contrast">
        <h2 id="adapt-contrast" lang={language}>{L("লেখা কতটা স্পষ্ট", "How clear the text is")}</h2>
        <p className="sub" lang={language}>
          {L(
            "রঙের থেকে আলাদা — কোন সেবা পাবেন তা বদলায় না।",
            "Independent of colour — it does not change which care you can access.",
          )}
        </p>
        <div className="opts" role="radiogroup" aria-label={L("কনট্রাস্ট বেছে নিন", "Choose contrast")}>
          <AdaptOpt
            name="prohor-contrast"
            value="system"
            checked={prefs.highContrast === null}
            title={L("ডিভাইস অনুযায়ী", "Follow device")}
            sub={L("আপনার ফোন যা বলবে", "Whatever your phone prefers")}
            leading={<span className="contrast-sample device" aria-hidden="true">অ</span>}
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
            leading={<span className="contrast-sample standard" aria-hidden="true">অ</span>}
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
            sub={L("গাঢ় লেখা, স্পষ্ট ধার", "Darker text, clearer edges")}
            leading={<span className="contrast-sample more" aria-hidden="true">অ</span>}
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
        <h2 id="adapt-theme" lang={language}>{L("রং ও চেহারা", "Colour and look")}</h2>
        <p className="sub" lang={language}>
          {L("পুরো পাতাটাই বদলে যাবে — দেখুন কোনটা চোখে আরাম।", "The whole page changes — pick what rests your eyes.")}
        </p>
        <div className="opts" role="radiogroup" aria-label={L("রঙের থিম বেছে নিন", "Choose a colour theme")}>
          {THEMES.map((theme) => (
            <AdaptOpt
              key={theme.id}
              name="prohor-theme"
              value={theme.id}
              checked={prefs.theme === theme.id}
              title={bn ? theme.bn : theme.en}
              leading={
                <span className="theme-preview" aria-hidden="true">
                  <span className="theme-bar" style={{ background: theme.dot }} />
                  <span className="theme-line wide" />
                  <span className="theme-line" />
                  <span className="theme-dot" style={{ background: theme.dot }} />
                </span>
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
        <p className="sub" lang={language}>
          {L(
            "বাংলা ও ইংরেজি — সব মডিউলে একই অক্ষর। শুধু এই ডিভাইসে থাকে।",
            "Bangla and English — the same letters in every module. Stays on this device.",
          )}
        </p>
        <div className="opts" role="radiogroup" aria-label={L("অক্ষরের ধরন বেছে নিন", "Choose a typeface")}>
          {FONTS.map((font) => (
            <AdaptOpt
              key={font.id}
              name="prohor-font"
              value={font.id}
              checked={reading.font === font.id}
              title={bn ? font.bn : font.en}
              leading={
                <span className="aa" style={{ fontFamily: font.stack }} aria-hidden="true">
                  অ আ Aa
                </span>
              }
              onSelect={() => {
                updateReading("font", font.id);
                announce(bn ? `লেখার ধরন ${font.bn} করা হয়েছে।` : `Typeface changed to ${font.en}.`);
              }}
            />
          ))}
        </div>
      </section>

      <section className="blk" aria-labelledby="adapt-layout">
        <h2 id="adapt-layout" lang={language}>{L("বিন্যাস ও ফাঁকা জায়গা", "Layout and space")}</h2>
        <AdaptSeg
          value={reading.density}
          label={L("কতটা ফাঁক থাকবে", "How much space")}
          help={L("সংক্ষিপ্ত শুধু এই ডিভাইসে থাকে।", "Compact stays on this device.")}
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
        <AdaptSwitch
          checked={reading.textSpacing === "relaxed"}
          label={L("লেখার মাঝে বেশি ফাঁক", "More space between lines")}
          help={L("লাইনের উচ্চতা ও অক্ষরের ফাঁক বাড়ে — পড়তে সহজ।", "Taller lines and wider letters — easier to read.")}
          onToggle={(next) => {
            updateReading("textSpacing", next ? "relaxed" : "standard");
            announce(
              bn
                ? next
                  ? "লেখার ফাঁক বাড়ানো হয়েছে।"
                  : "লেখার স্বাভাবিক ফাঁক ফিরেছে।"
                : next
                  ? "Relaxed text spacing enabled."
                  : "Standard text spacing restored.",
            );
          }}
        />
        <AdaptSwitch
          checked={prefs.focusedView}
          label={L("মনোযোগী দৃশ্য", "Focused view")}
          help={L(
            "অপ্রয়োজনীয় সাজসজ্জা কমে; মূল কথা, সতর্কতা ও কাজ থাকে। নমুনায় দেখুন।",
            "Less decoration; core content, warnings and actions stay. See the sample.",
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
        {hasApprovedEasyRead() && (
          <AdaptSwitch
            checked={prefs.simplifiedContent}
            label={L("সহজ পাঠ দেখান", "Show Easy Read")}
            help={L(
              "মানুষের লেখা ও পর্যালোচিত সহজ পাঠ যেখানে আছে শুধু সেখানে দেখায়। মূল লেখা সবসময় দেখা যায়। স্বাস্থ্য ও জরুরি তথ্য বদলানো হয় না।",
              "Shows human-written, reviewed Easy Read only where it exists. The original is always available. Health and emergency information is never changed.",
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
        )}
      </section>

      <section className="blk" aria-labelledby="adapt-needs">
        <h2 id="adapt-needs" lang={language}>{L("আমার দরকার", "What I need")}</h2>
        <p className="sub" lang={language}>
          {L("চাইলে চালু করুন, না চাইলে নয়। কাউকে জানানো হয় না।", "Only if you want. Nobody is told.")}
        </p>
        {(
          [
            ["screenReaderSummaries", "স্ক্রিন রিডার ব্যবহার করি", "I use a screen reader", "প্রতিটি অংশের শুরুতে ছোট সারাংশ আসবে।", "Short summaries at the start of sections."],
            ["visualAlerts", "শুনতে কষ্ট হয়", "Hearing is hard for me", "শব্দের বদলে চোখে দেখার সংকেত জোরালো হবে।", "Visual notices stand out instead of sound."],
            ["simplifiedLayout", "সহজ করে দেখান", "Show a simpler view", "শুধু মূল কাজ সামনে, বাড়তি অংশ লুকানো।", "Main tasks first, extra parts hidden."],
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
      </section>
    </>
  );
}

/* ── Chapter 3 controls: শোনা ও বলা (talking board rendered by AdaptPage) ── */
export function AdaptListeningChapter() {
  const { prefs, updatePref } = useAdaptPreferences();
  const { language, setLanguage, t } = useLanguage();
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
            "উত্তরের পাশে শোনার বোতাম থাকবে। আপনি না চাপলে কোনো শব্দ বাজবে না।",
            "A Listen button sits beside answers. Nothing plays unless you press it.",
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
          label={L("স্বাভাবিক অনলাইন কণ্ঠের অনুমতি", "Allow the natural online voice")}
          help={L(
            "শুধু শোনার বোতাম চাপলে বেছে নেওয়া লেখাটা অনলাইন কণ্ঠসেবায় (Cartesia) যাবে। এই ডিভাইসেই থাকে, যেকোনো সময় বন্ধ করা যায়।",
            "Only when you press Listen, the chosen text goes to the online voice service (Cartesia). Kept on this device, revocable any time.",
          )}
          deviceOnly
          onToggle={(next) => {
            setCartesiaConsent(next);
            if (next) localStorage.setItem("prohor-cartesia-cloud-consent-v1", "yes");
            else localStorage.removeItem("prohor-cartesia-cloud-consent-v1");
            announce(bn ? (next ? "অনুমতি দেওয়া হয়েছে।" : "অনুমতি তুলে নেওয়া হয়েছে।") : next ? "Consent given." : "Consent withdrawn.");
          }}
        />
      </section>

      <section className="blk" aria-labelledby="adapt-language">
        <h2 id="adapt-language" lang={language}>{L("ভাষা", "Language")}</h2>
        <AdaptSeg
          value={language}
          label={L("প্রহরের ভাষা", "PROHOR language")}
          help={t(translations.adapt.languageHelp)}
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
            sub={L("কিবোর্ডে লিখুন — সব জায়গায় চলে।", "Type with a keyboard — works everywhere.")}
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
            sub={L(
              "ছবি ও বাক্য দিয়ে কথা বলুন। ছবি বেছে বাক্য বানান, পাঠানোর আগে দেখে নেবেন।",
              "Picture and sentence board. Pick pictures to build a sentence; you review before anything is sent.",
            )}
            onSelect={() => {
              updatePref("communication", "aac");
              announce(L("কথা বলার বোর্ড বাছাই করা হয়েছে।", "Talking board selected."));
            }}
          />
        </div>
        <p className="sub" style={{ marginTop: "1rem" }} lang={language}>
          {L(
            "ছবিতে চাপ দিন, আমরা একটি বাক্য বানিয়ে দেব। আপনি না চাইলে কিছুই পাঠানো হবে না।",
            "Tap the pictures and we will write the sentence for you. Nothing is sent until you choose.",
          )}
        </p>
      </section>
    </>
  );
}


function GuideArt({ kind }: { kind: "keyboard" | "voice" | "reader" | "sign" }) {
  const common = { viewBox: "0 0 160 110", role: "img" as const, "aria-hidden": true };
  if (kind === "keyboard") return (
    <svg {...common} className="guide-art">
      <rect x="18" y="34" width="124" height="52" rx="10" className="ga-paper ga-stroke" />
      <rect x="30" y="46" width="34" height="26" rx="6" className="ga-key ga-tab" />
      <text x="47" y="63" textAnchor="middle" className="ga-text">Tab</text>
      <rect x="72" y="46" width="26" height="26" rx="6" className="ga-key" />
      <rect x="104" y="46" width="26" height="26" rx="6" className="ga-key ga-focus" />
      <path d="M64 59h34" className="ga-arrow" /><path d="m92 52 8 7-8 7" className="ga-arrow" />
      <circle cx="117" cy="59" r="4" className="ga-fill" />
    </svg>);
  if (kind === "voice") return (
    <svg {...common} className="guide-art">
      <rect x="26" y="12" width="108" height="44" rx="22" className="ga-paper ga-stroke ga-bubble" />
      <path d="M62 54l-4 14 20-12" className="ga-paper ga-stroke" />
      <text x="80" y="41" textAnchor="middle" className="ga-text big">হে প্রহর</text>
      <path d="M58 74a26 26 0 0 0 44 0M46 82a42 42 0 0 0 68 0" className="ga-wave" />
      <circle cx="80" cy="72" r="5" className="ga-fill" />
    </svg>);
  if (kind === "reader") return (
    <svg {...common} className="guide-art">
      <rect x="24" y="16" width="78" height="78" rx="8" className="ga-paper ga-stroke" />
      <rect x="34" y="28" width="58" height="10" rx="5" className="ga-readline" />
      <rect x="34" y="46" width="58" height="7" rx="3.5" className="ga-line" />
      <rect x="34" y="60" width="44" height="7" rx="3.5" className="ga-line" />
      <path d="M112 42a18 18 0 0 1 0 26M122 34a30 30 0 0 1 0 42" className="ga-wave" />
      {[0,1,2].map(r=>[0,1].map(c=><circle key={`${r}-${c}`} cx={122+c*13} cy={80+r*9} r="3" className={(r+c)%2? "ga-dot-off":"ga-fill"} />))}
    </svg>);
  return (
    <svg {...common} className="guide-art">
      <circle cx="80" cy="34" r="15" className="ga-skin" />
      <path d="M58 94c3-24 12-34 22-34s19 10 22 34" className="ga-body" />
      <path d="M64 68c-14-4-22-14-24-28M96 68c14-4 22-14 24-28" className="ga-arm ga-arm-l" />
      <circle cx="38" cy="34" r="9" className="ga-skin ga-hand" /><circle cx="122" cy="34" r="9" className="ga-skin ga-hand" />
      <path d="M34 28v-8M44 28v-8M116 28v-8M126 28v-8" className="ga-finger" />
      <path d="M52 22a34 34 0 0 1 56 0" className="ga-wave" />
    </svg>);
}

/* ── Chapter 4: চলাফেরা ও নড়াচড়া ─────────────────────────────── */
export function AdaptNavigationChapter() {
  const { prefs, updatePref } = useAdaptPreferences();
  const { language } = useLanguage();
  const bn = language === "bn";
  const { announcement, announce } = useAnnounce();
  const L = (b: string, e: string) => (bn ? b : e);
  const guide = (kind: "keyboard" | "voice" | "reader" | "sign", title: string, items: string[]) => (
    <div className="guide">
      <GuideArt kind={kind} />
      <div className="guide-copy">
        <h3 lang={language}>{title}</h3>
        <ul lang={language}>
          {items.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
      </div>
    </div>
  );
  const status: [string, "now" | "lim" | "plan"][] = [
    [L("কণ্ঠে লেখা ও কথা বলার বোর্ড", "Voice typing and the talking board"), "now"],
    [L("লেখার আকার, স্পষ্টতা, কম অ্যানিমেশন, কিবোর্ড", "Text size, contrast, less animation, keyboard"), "now"],
    [
      L(
        "পড়ে শোনানো — অনলাইন কণ্ঠে আপনার অনুমতি ও ডিভাইসের সাপোর্ট লাগে",
        "Read aloud — online voice needs your consent and device support",
      ),
      "lim",
    ],
    [
      L(
        "স্ক্রিন রিডারে চলা; ব্রেইল ডিসপ্লে স্ক্রিন রিডারের মাধ্যমে হতে পারে",
        "Screen-reader navigation; Braille via screen reader may work",
      ),
      "lim",
    ],
    [
      L(
        "পর্যালোচিত সহজ পাঠ ও মানুষের তৈরি ইশারা ভাষার ভিডিও",
        "Reviewed Easy Read and human-made sign-language videos",
      ),
      "plan",
    ],
  ];

  return (
    <>
      <PreferenceConfirmation message={announcement} className="font-semibold text-pro-primary" />
      <section className="blk" aria-labelledby="adapt-motion">
        <h2 id="adapt-motion" lang={language}>{L("নড়াচড়া, ছোঁয়া ও শব্দ", "Motion, touch and sound")}</h2>
        <AdaptSwitch
          checked={prefs.reducedMotion}
          label={L("নড়াচড়া কমান", "Reduce motion")}
          help={L(
            "এই পাতার সব অ্যানিমেশন থেমে যাবে — এখনই দেখুন। ফোনের পছন্দও মানা হয়।",
            "All animation on this page stops — see it now. Your phone preference is respected too.",
          )}
          onToggle={(next) => {
            updatePref("reducedMotion", next);
            announce(bn ? (next ? "নড়াচড়া কমানো হয়েছে।" : "নড়াচড়া স্বাভাবিক করা হয়েছে।") : next ? "Reduced motion enabled." : "Reduced motion disabled.");
          }}
        />
        <AdaptSwitch
          checked={prefs.largeControls === true}
          label={L("বড় ছোঁয়ার জায়গা", "Larger touch targets")}
          help={L("বোতাম আর ছবির ঘর বড় হবে, চাপ দিতে সুবিধা হবে।", "Buttons and picture cells grow, easier to press.")}
          deviceOnly
          onToggle={(next) => {
            updatePref("largeControls", next);
            announce(bn ? (next ? "বড় ছোঁয়ার জায়গা চালু করা হয়েছে।" : "বড় ছোঁয়ার জায়গা বন্ধ করা হয়েছে।") : next ? "Larger touch targets turned on." : "Larger touch targets turned off.");
          }}
        />
        <AdaptSwitch
          checked={prefs.quietMode === true}
          label={L("শব্দ বন্ধ রাখুন", "Keep sounds off")}
          help={L("প্রহর নিজে থেকে কোনো শব্দ বাজাবে না।", "PROHOR will not play sounds on its own.")}
          deviceOnly
          onToggle={(next) => {
            updatePref("quietMode", next);
            announce(bn ? (next ? "শব্দ বন্ধ রাখা চালু করা হয়েছে।" : "শব্দ বন্ধ রাখা বন্ধ করা হয়েছে।") : next ? "Keep sounds off turned on." : "Keep sounds off turned off.");
          }}
        />
      </section>

      <section className="blk" aria-labelledby="adapt-device">
        <h2 id="adapt-device">{L("ডিভাইসের পছন্দ", "Device preferences")}</h2>
        <DeviceAccessControls />
        <AssistiveDeviceHelp />
      </section>

      <section className="blk" aria-labelledby="adapt-moving">
        <h2 id="adapt-moving" lang={language}>{L("কীভাবে চলবেন", "Moving around")}</h2>
        {guide("keyboard", L("কিবোর্ড", "Keyboard"), [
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
        {guide("voice", L("কণ্ঠ দিয়ে", "By voice"), [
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
        {guide("reader", L("স্ক্রিন রিডার ও ব্রেইল", "Screen readers and Braille"), [
          L(
            "প্রহরে সাধারণ শিরোনাম, লেবেল ও ঘোষণা আছে — TalkBack, VoiceOver বা NVDA দিয়ে পড়া যায়।",
            "PROHOR uses standard headings, labels and announcements — readable with TalkBack, VoiceOver or NVDA.",
          ),
          L(
            "এসব স্ক্রিন রিডারে যুক্ত ব্রেইল ডিসপ্লেতেও কাজ করতে পারে; প্রহর নিজে সরাসরি ব্রেইল যন্ত্রে যুক্ত হয় না, আর যন্ত্র দিয়ে পরীক্ষা এখনো শেষ হয়নি।",
            "A refreshable Braille display may work through a compatible screen reader; PROHOR does not connect to Braille devices directly, and device testing is not finished.",
          ),
        ])}
        {guide("sign", L("বাংলা ইশারা ভাষা", "Bangla Sign Language"), [
          L(
            "এখনো কোনো বাংলা ইশারা ভাষার ভিডিও প্রকাশিত হয়নি। প্রহর এআই-তৈরি ইশারা ব্যবহার করে না। জরুরি তথ্য লেখা ও ছবিতে পাওয়া যায়; জরুরি অবস্থায় ৯৯৯-এ কল করুন।",
            "No Bangla Sign Language videos have been published yet. PROHOR does not use AI-generated signing. Essential safety information is in text and pictures; call 999 in an emergency.",
          ),
        ])}
      </section>

      <section className="blk" aria-labelledby="adapt-status">
        <h2 id="adapt-status" lang={language}>{L("এই অংশে কী কী করা যায়", "What works here")}</h2>
        {status.map(([text, kind]) => (
          <div className="status" key={text}>
            <span className={`status-dot ${kind}`} aria-hidden="true">{kind === "now" ? "✓" : kind === "lim" ? "◐" : "○"}</span>
            <span lang={language}>{text}</span>
            <span className={`chip${kind === "lim" ? " lim" : kind === "plan" ? " plan" : ""}`} lang={language}>
              {kind === "now" ? L("এখন চালু", "Works now") : kind === "lim" ? L("সীমিতভাবে চালু", "Works with limits") : L("পরিকল্পনায়", "Planned")}
            </span>
          </div>
        ))}
        <p className="devonly" lang={language}>
          {L(
            "সহজ পাঠ এখনো দেখানো হয় না — পর্যালোচিত লেখা তৈরি হলে এখানেই আসবে।",
            "Easy Read is not shown yet — it will appear here when reviewed text exists.",
          )}
        </p>
      </section>
    </>
  );
}

/* ── Chapter 6 restore: মূল পছন্দে ফিরে যান ─────────────────────── */
export function AdaptRestoreSection() {
  const { resetAll } = useAdaptPreferences();
  const { language, setLanguage, t } = useLanguage();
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
      <div className="restore-head">
        <span className="restore-icon" aria-hidden="true">
          <svg viewBox="0 0 24 24"><path d="M4 10a8 8 0 1 1 2 6M4 16v-6h6" /></svg>
        </span>
        <div>
          <h2 id="adapt-restore" lang={language}>{L("মূল পছন্দে ফিরে যান", "Back to defaults")}</h2>
          <p className="sub" lang={language}>{t(translations.adapt.storageNote)}</p>
        </div>
      </div>
      {!confirmReset ? (
        <button type="button" className="btn danger-ghost" onClick={() => setConfirmReset(true)} lang={language}>
          {L("মূল পছন্দে ফিরে যান", "Restore defaults")}
        </button>
      ) : (
        <div className="diff restore-confirm">
          <b lang={language}>
            {L("সব পছন্দ আগের মতো হবে, ভাষা বদলাবে না।", "Everything returns to defaults; your language stays.")}
          </b>
          <div className="row-actions">
            <button type="button" className="btn" onClick={handleReset} lang={language}>
              {L("হ্যাঁ, আগের মতো করুন", "Yes, restore")}
            </button>
            <button type="button" className="btn plain" onClick={() => setConfirmReset(false)} lang={language}>
              {L("না, থাক", "No, keep mine")}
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
