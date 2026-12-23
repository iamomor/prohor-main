"use client";
/** Cartoon hero illustration ported exactly from the approved Adapt
 * prototype: a mother arranging PROHOR her way. The switch in the art is
 * the real Listen preference. Colours come from theme tokens via adapt.css. */
import { useLanguage } from "@/i18n/use-language";
import { useAdaptPreferences } from "../hooks/useAdaptPreferences";

export function AdaptHeroArt() {
  const { language } = useLanguage();
  const bn = language === "bn";
  const { prefs, updatePref } = useAdaptPreferences();
  const listen = prefs.readAloud !== false;
  return (
    <figure className="hero-art">
      <svg viewBox="0 0 560 400" role="img" aria-labelledby="adapt-hero-title adapt-hero-desc" focusable="false">
        <title id="adapt-hero-title">{bn ? "প্রহর নিজের মতো সাজানো মা" : "A mother arranging PROHOR her way"}</title>
        <desc id="adapt-hero-desc">
          {bn
            ? "একজন মা শাড়ি পরে শিশুকে কাছে নিয়ে হাসিমুখে প্রহরের পাতার বড় সুইচ টিপছেন। পাতায় বড় বাংলা অক্ষর অ আ, পাশে ছবির বক্তব্য-বুদবুদ, শোনার শব্দ-ঢেউ আর সূর্য।"
            : "A mother in a sari, her baby close by, smiling as she taps a big switch on her PROHOR page. The page shows big Bangla letters, a picture speech bubble, sound waves and the sun."}
        </desc>



<g aria-hidden="true">
<path className="art-wash" d="M70 338 C28 262 52 128 142 72 C224 20 356 26 438 66 C522 108 540 214 500 300 C462 380 356 402 252 392 C168 384 102 392 70 338 Z"/>
<g className="sun-rays" strokeLinecap="round" strokeWidth="5">
<path className="art-sun-stroke" d="M472 12v14M472 110v14M416 68h14M514 68h14M433 29l10 10M501 97l10 10M511 29l-10 10M443 97l-10 10"/>
</g>
<circle className="art-sun" cx="472" cy="68" r="31"/>
<circle cx="461" cy="63" r="3.4" fill="#7c4a12"/><circle cx="483" cy="63" r="3.4" fill="#7c4a12"/>
<path d="M460 76q12 10 24 0" fill="none" stroke="#7c4a12" strokeWidth="3.4" strokeLinecap="round"/>
{/* page / phone */}
<g transform="rotate(3 398 218)">
<rect className="art-paper art-line" x="302" y="92" width="192" height="252" rx="26" strokeWidth="2.5"/>
<rect className="art-surface2" x="302" y="92" width="192" height="34" rx="17"/>
<circle className="art-primary" cx="330" cy="109" r="7"/>
<path className="art-muted" d="M348 109h74" strokeWidth="5" strokeLinecap="round"/>
<g className="big-letters"><text x="326" y="196" fontFamily="var(--font-display)" fontSize="58" fontWeight="700" className="art-primary">অ আ</text></g>
<path className="art-line" d="M328 220h118M328 240h88" strokeWidth="7" strokeLinecap="round"/>
<path className="art-primary" d="M452 176c-8-13-30-9-30 5 0 12 16 19 30 30 14-11 30-18 30-30 0-14-22-18-30-5z" transform="translate(52 -34) scale(.62)"/>
</g>
{/* sound arcs */}
<g fill="none" strokeWidth="5" strokeLinecap="round">
<path className="art-primary-stroke sound-arc" d="M506 168q14 16 0 34"/>
<path className="art-primary-stroke sound-arc a2" d="M524 154q22 30 0 62"/>
</g>
{/* speech bubble with picture */}
<g className="bubble-float">
<path className="art-paper art-line" d="M248 34h128a18 18 0 0 1 18 18v34a18 18 0 0 1-18 18h-72l-24 22 4-22h-36a18 18 0 0 1-18-18V52a18 18 0 0 1 18-18z" strokeWidth="2.5"/>
<circle className="art-sun" cx="276" cy="69" r="14"/>
<path className="art-sun-stroke" d="M276 46v-6M276 98v-6M253 69h-6M305 69h-6M260 53l-4-4M296 89l-4-4M292 53l4-4M256 89l4-4" strokeWidth="3.4" strokeLinecap="round"/>
<path className="art-primary" d="M338 58c-5-8-19-6-19 3 0 8 10 12 19 19 9-7 19-11 19-19 0-9-14-11-19-3z"/>
<path className="art-line" d="M366 62h14M366 78h14" strokeWidth="5" strokeLinecap="round"/>
</g>
{/* mother */}
<path className="art-primary" d="M150 168 C104 196 78 282 72 392 L292 392 C284 302 262 224 224 184 C204 163 174 156 150 168 Z"/>
<path className="art-surface2" d="M118 392 C150 300 196 226 252 178 L282 204 C232 252 196 318 176 392 Z" opacity=".85"/>
<path d="M96 392 C128 316 176 240 232 192" fill="none" stroke="var(--paper)" strokeWidth="4" strokeLinecap="round" opacity=".65"/>
{/* baby */}
<g>
<path className="art-surface2" d="M66 392 C66 336 92 306 126 306 C160 306 184 338 186 392 Z"/>
<path className="art-primary" d="M76 356q50 24 100 0" fill="none" strokeWidth="5" strokeLinecap="round"/>
<circle className="art-skin" cx="126" cy="282" r="27"/>
<path className="art-hair" d="M100 276a27 27 0 0 1 52-6c-14-8-34-8-52 6z"/>
<circle cx="117" cy="284" r="3" fill="#33261f"/><circle cx="136" cy="284" r="3" fill="#33261f"/>
<path d="M118 294q8 7 17 0" fill="none" stroke="#33261f" strokeWidth="3" strokeLinecap="round"/>
<circle cx="108" cy="292" r="5" fill="#d98d6a" opacity=".7"/><circle cx="145" cy="292" r="5" fill="#d98d6a" opacity=".7"/>
</g>
{/* holding arm */}
<path className="art-skin-stroke" d="M150 252 C128 286 116 312 122 340" fill="none" strokeWidth="21" strokeLinecap="round"/>
{/* reaching arm */}
<g className="arm-reach">
<path className="art-primary" d="M214 196l44 26-18 30-46-24z"/>
<path className="art-skin-stroke" d="M238 222 C276 242 310 260 340 274" fill="none" strokeWidth="21" strokeLinecap="round"/>
<circle className="art-skin" cx="346" cy="276" r="13"/>
</g>
{/* head */}
<circle className="art-hair" cx="146" cy="92" r="21"/>
<circle className="art-skin" cx="188" cy="122" r="43"/>
<path className="art-hair" d="M145 120a43 43 0 0 1 78-24c4 22-8 34-24 36-20 3-38-8-54-12z"/>
<path className="art-hair" d="M148 104c-8 34-4 62 8 84l22-8c-12-24-16-50-12-76z"/>
<circle cx="205" cy="124" r="3.6" fill="#33261f"/>
<path d="M196 112q9-5 18-1" fill="none" stroke="#33261f" strokeWidth="3" strokeLinecap="round"/>
<path d="M222 128q7 6 1 12" fill="none" stroke="#8a5638" strokeWidth="3" strokeLinecap="round"/>
<path d="M198 146q13 10 27 2" fill="none" stroke="#7c3f2a" strokeWidth="3.6" strokeLinecap="round"/>
<circle cx="188" cy="140" r="7" fill="#d98d6a" opacity=".65"/>
<circle className="art-sun" cx="164" cy="146" r="5"/>
<path className="art-sun-stroke" d="M164 151v10" strokeWidth="3" strokeLinecap="round"/>
{/* leaves / ground */}
<g fill="none" strokeWidth="4" strokeLinecap="round">
<path className="art-primary-stroke" d="M52 392q60-14 128-4M392 392q58-12 112-2"/>
<path className="art-primary-stroke" d="M66 386q-4-20 8-32M84 388q2-18 16-26M486 386q4-20-8-32"/>
</g>
</g>
      </svg>
      <button
        type="button"
        className="switch hero-switch"
        role="switch"
        aria-checked={listen}
        aria-label={bn ? "শুনুন বোতাম দেখানো" : "Show Listen buttons"}
        onClick={() => updatePref("readAloud", !listen)}
      >
        <span className="st">{listen ? (bn ? "চালু" : "On") : bn ? "বন্ধ" : "Off"}</span>
        <span className="knob" />
      </button>
      <figcaption lang={language}>
        {bn
          ? "ছবির সুইচটা ছুঁয়ে দেখুন — নমুনায় শুনুন বোতাম আসবে-যাবে।"
          : "Tap the switch in the picture — the Listen button comes and goes in the sample."}
      </figcaption>
    </figure>
  );
}
