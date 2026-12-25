"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useLanguage } from "@/i18n/use-language";

type Copy = { en: string; bn: string };

const MAGNIFIER_URL =
  "https://support.microsoft.com/en-us/accessibility/windows/magnifier/how-to-use-magnifier-reading";
const NARRATOR_BRAILLE_URL =
  "https://support.microsoft.com/en-us/accessibility/windows/narrator/chapter-8-using-narrator-with-braille";
const TALKBACK_BRAILLE_URL =
  "https://support.google.com/accessibility/android/answer/3535226";
const EYE_CONTROL_URL =
  "https://support.microsoft.com/en-us/accessibility/windows/eye-control/eye-control-basics-in-windows";
const BRLTTY_URL = "https://brltty.app";

const linkClassName =
  "inline-flex min-h-11 items-center text-pro-primary underline underline-offset-4 [overflow-wrap:anywhere]";

/** External help link: product name stays English, the description follows the UI language. */
function ExternalHelpLink({
  href,
  product,
  description,
}: {
  href: string;
  product: string;
  description: Copy;
}) {
  const { t } = useLanguage();
  return (
    <a className={linkClassName} href={href}>
      <span>
        <span lang="en">{product}</span> {t(description)}
      </span>
    </a>
  );
}

function HelpSection({
  id,
  title,
  urgent = false,
  children,
}: {
  id: string;
  title: Copy;
  urgent?: boolean;
  children: React.ReactNode;
}) {
  const { t } = useLanguage();
  return (
    <section
      id={id}
      aria-labelledby={`${id}-title`}
      className={`grid gap-3 rounded-field border p-4 leading-relaxed ${
        urgent
          ? "border-pro-warning bg-pro-warning-soft"
          : "border-pro-border bg-pro-surface"
      }`}
    >
      <h2 id={`${id}-title`} className="text-xl font-semibold">
        {t(title)}
      </h2>
      {children}
    </section>
  );
}

function BulletList({ items }: { items: Copy[] }) {
  const { t } = useLanguage();
  return (
    <ul className="grid list-disc gap-2 ps-6">
      {items.map((item) => (
        <li key={item.en}>{t(item)}</li>
      ))}
    </ul>
  );
}

/**
 * Compact device help shown inside Adapt / Barta / Bujhi entry points.
 * The full consolidated guide lives on the Help page linked at the end:
 * /app/help inside the signed-in mother workspace, /help everywhere else
 * (public, no account or setup needed).
 */
export function AssistiveDeviceHelp({ adapt = false }: { adapt?: boolean } = {}) {
  const { language, t } = useLanguage();
  const pathname = usePathname() ?? "";
  const helpHref =
    pathname === "/app" || pathname.startsWith("/app/") ? "/app/help" : "/help";
  if (adapt) {
    const fold = (title: Copy, body: Copy, href?: string, product?: string) => (
      <details key={title.en}>
        <summary lang={language}>{t(title)}</summary>
        <p lang={language}>{t(body)}</p>
        {href && product ? (
          <div className="acts">
            <a className="btn ghost" href={href} aria-label={`${product} — ${t({ en: "Open official guide", bn: "অফিসিয়াল গাইড খুলুন" })}`}>
              <span lang={language}>{t({ en: "Open official guide", bn: "অফিসিয়াল গাইড খুলুন" })}</span>
            </a>
          </div>
        ) : null}
      </details>
    );
    return (
      <section className="blk" aria-labelledby="adapt-device-help" lang={language}>
        <h2 id="adapt-device-help">{t({ en: "Help with your device", bn: "ডিভাইস ব্যবহারের সাহায্য" })}</h2>
        {fold(
          { en: "Browser zoom", bn: "ব্রাউজারের জুম" },
          { en: "Pinch, or Ctrl and +. Always allowed. Urgent help never waits for setup.", bn: "দুই আঙুল ছড়িয়ে, অথবা Ctrl ও + চাপুন। সবসময় করা যায়। জরুরি সাহায্যের জন্য সেটআপের অপেক্ষা নয়।" },
        )}
        {fold(
          { en: "Windows Magnifier", bn: "Windows Magnifier" },
          { en: "Windows key and +. Esc with Windows key closes it.", bn: "Windows কী ও + চাপুন। Windows কীসহ Esc চাপলে বন্ধ হয়।" },
          MAGNIFIER_URL,
          "Windows Magnifier",
        )}
        {fold(
          { en: "TalkBack Braille", bn: "TalkBack ব্রেইল" },
          { en: "Pair the display in Android settings. Bangla Braille input and output are unverified; if Bangla does not read correctly, use the English table as a fallback.", bn: "Android সেটিংসে ডিসপ্লে জুড়ুন। বাংলা ব্রেইল ইনপুট ও আউটপুট এখনো যাচাই করা হয়নি; বাংলা ঠিকমতো না পড়লে ইংরেজি টেবিল ব্যবহার করুন।" },
          TALKBACK_BRAILLE_URL,
          "TalkBack",
        )}
        {fold(
          { en: "Narrator Braille", bn: "Narrator ব্রেইল" },
          { en: "Set up the display in Windows Narrator settings. On Linux the usual driver is BRLTTY.", bn: "Windows Narrator সেটিংসে ডিসপ্লে সেটআপ করুন। Linux-এ সাধারণ ড্রাইভার BRLTTY।" },
          NARRATOR_BRAILLE_URL,
          "Narrator",
        )}
        {fold(
          { en: "Windows eye control", bn: "Windows আই কন্ট্রোল" },
          { en: "Calibration and dwell time are set in Windows. Eye-control typing works in English (US) only, so it cannot type Bangla; hovering never triggers anything by itself.", bn: "ক্যালিব্রেশন ও তাকিয়ে থাকার সময় Windows-এ ঠিক করুন। আই কন্ট্রোলে লেখা শুধু ইংরেজিতে (US) হয়, বাংলায় হয় না; শুধু তাকিয়ে থাকলেই কিছু চালু হয় না।" },
          EYE_CONTROL_URL,
          "Windows eye control",
        )}
        {fold(
          { en: "Pointer size, colour and trail", bn: "পয়েন্টারের আকার, রং ও ট্রেইল" },
          { en: "Change these in your device settings. Switch scanning is also set up in your device or screen reader settings.", bn: "ডিভাইসের সেটিংসে এগুলো বদলান। সুইচ স্ক্যানিংও ডিভাইস বা স্ক্রিন রিডারের সেটিংসে ঠিক করুন।" },
        )}
        <div className="acts">
          <Link className="btn ghost" href={helpHref}>
            {t({ en: "Open the full device help page", bn: "ডিভাইস সাহায্যের পুরো পাতা খুলুন" })}
          </Link>
        </div>
      </section>
    );
  }
  return (
    <details lang={language} className="rounded-field border border-pro-border p-3">
      <summary className="cursor-pointer font-semibold">{t({ en: "Help with your device", bn: "ডিভাইস ব্যবহারের সাহায্য" })}</summary>
      <div className="grid gap-3">
        <p>{t({ en: "Urgent help never waits for setup: you can open safety and urgent-care information without finishing any device setup, and your care is never blocked by these settings.", bn: "জরুরি সাহায্যের জন্য সেটআপ শেষ করার দরকার নেই: কোনো ডিভাইস সেটআপ ছাড়াই নিরাপত্তা ও জরুরি সেবার তথ্য খুলতে পারবেন, আর এই সেটিংসের কারণে আপনার সেবা কখনো আটকাবে না।" })}</p>
        <p>{t({ en: "Use browser zoom or pinch to enlarge the page. Set pointer size, colour, trails and touch feedback in your device settings.", bn: "পাতা বড় করতে ব্রাউজারের জুম বা দুই আঙুল ব্যবহার করুন। পয়েন্টারের আকার, রং, ট্রেইল ও স্পর্শের সংকেত ডিভাইসের সেটিংসে বদলান।" })}</p>
        <ExternalHelpLink
          href={MAGNIFIER_URL}
          product="Windows Magnifier"
          description={{ en: "help on Microsoft Support", bn: "— মাইক্রোসফটের সাপোর্ট পাতায় সাহায্য" }}
        />
        <p>{t({ en: "Pair a supported USB or Bluetooth Braille display in your screen reader settings — PROHOR does not ask for pairing permission. Choose the driver (for example BRLTTY on Linux), input and output tables, and contraction grade there. Bangla Braille input and output are unverified; if Bangla does not read correctly, use the English table as a fallback.", bn: "স্ক্রিন রিডারের সেটিংসে সমর্থিত USB বা Bluetooth ব্রেইল ডিসপ্লে জুড়ুন — প্রহর জোড়া লাগানোর অনুমতি চায় না। সেখানেই ড্রাইভার (যেমন Linux-এ BRLTTY), ইনপুট ও আউটপুট টেবিল এবং সংকোচনের গ্রেড বাছুন। বাংলা ব্রেইল ইনপুট ও আউটপুট এখনো যাচাই করা হয়নি; বাংলা ঠিকমতো না পড়লে ইংরেজি টেবিল ব্যবহার করুন।" })}</p>
        <ExternalHelpLink
          href={NARRATOR_BRAILLE_URL}
          product="Narrator"
          description={{ en: "Braille setup on Microsoft Support", bn: "— ব্রেইল সেটআপ, মাইক্রোসফটের সাপোর্ট পাতায়" }}
        />
        <ExternalHelpLink
          href={TALKBACK_BRAILLE_URL}
          product="TalkBack"
          description={{ en: "Braille setup on Google Support", bn: "— ব্রেইল সেটআপ, গুগলের সাপোর্ট পাতায়" }}
        />
        <ExternalHelpLink
          href={BRLTTY_URL}
          product="BRLTTY"
          description={{ en: "Braille display driver — official site", bn: "— ব্রেইল ডিসপ্লের ড্রাইভার, অফিসিয়াল সাইট" }}
        />
        <p>{t({ en: "Calibrate your eye tracker and set dwell timing or pause in your device settings. Note: Windows eye-control typing works in English (US) only, so it cannot type Bangla. In PROHOR, try focused view and larger targets; hovering never triggers anything by itself. In Barta you can type in Bangla with another input, or build and edit a phrase on the phrase/picture board before sending — Speak only reads it aloud, Send is separate.", bn: "ডিভাইসের সেটিংসে আই ট্র্যাকার ক্যালিব্রেট করুন এবং তাকিয়ে থাকার সময় বা বিরতি ঠিক করুন। খেয়াল করুন: Windows আই কন্ট্রোলে লেখা শুধু ইংরেজিতে (US) হয়, তাই এতে বাংলা লেখা যায় না। প্রহরে মনোযোগী দৃশ্য ও বড় ছোঁয়ার জায়গা ব্যবহার করে দেখুন; শুধু তাকিয়ে থাকলেই কিছু চালু হয় না। বার্তায় অন্য ইনপুট দিয়ে বাংলায় লিখতে পারেন, অথবা বাক্য/ছবির বোর্ডে বাক্য বানিয়ে সম্পাদনা করে পাঠাতে পারেন — ‘শুনুন’ শুধু পড়ে শোনায়, ‘পাঠান’ আলাদা।" })}</p>
        <ExternalHelpLink
          href={EYE_CONTROL_URL}
          product="Windows eye control"
          description={{ en: "help on Microsoft Support", bn: "— মাইক্রোসফটের সাপোর্ট পাতায় সাহায্য" }}
        />
        <p>{t({ en: "Keyboard: Tab moves forward, Shift+Tab moves back, Enter or Space chooses, and Esc closes a dialog. Switch scanning is set up in your device or screen reader settings.", bn: "কিবোর্ড: Tab দিয়ে সামনে, Shift+Tab দিয়ে পেছনে যান, Enter বা Space দিয়ে বাছুন, Esc দিয়ে ডায়ালগ বন্ধ করুন। সুইচ স্ক্যানিং ডিভাইস বা স্ক্রিন রিডারের সেটিংসে ঠিক করুন।" })}</p>
        <Link className={`${linkClassName} font-semibold`} href={helpHref}>
          {t({ en: "Open the full device help page", bn: "ডিভাইস সাহায্যের পুরো পাতা খুলুন" })}
        </Link>
      </div>
    </details>
  );
}

/**
 * Consolidated device Help page content (audit PDF pp. 5–6).
 * Rendered at /help (public, reachable without account or setup) and
 * /app/help (inside the signed-in mother workspace shell).
 */
export function AssistiveDeviceHelpPage({ variant }: { variant: "public" | "app" }) {
  const { language, t } = useLanguage();
  const safetyHref = variant === "app" ? "/app/safety" : "/safety";
  const bartaHref = variant === "app" ? "/app/ask" : "/ask";
  const adaptHref = variant === "app" ? "/app/accessibility" : "/accessibility";

  const contents: { id: string; title: Copy }[] = [
    { id: "help-urgent", title: { en: "Urgent help, without any setup", bn: "জরুরি সাহায্য, কোনো সেটআপ ছাড়াই" } },
    { id: "help-zoom", title: { en: "Making the page bigger: zoom and magnifier", bn: "পাতা বড় করা: জুম ও ম্যাগনিফায়ার" } },
    { id: "help-pointer", title: { en: "Pointer and touch settings", bn: "পয়েন্টার ও স্পর্শের সেটিংস" } },
    { id: "help-braille", title: { en: "Screen reader and Braille display", bn: "স্ক্রিন রিডার ও ব্রেইল ডিসপ্লে" } },
    { id: "help-eye", title: { en: "Eye control", bn: "আই কন্ট্রোল (চোখ দিয়ে চালানো)" } },
    { id: "help-keyboard", title: { en: "Keyboard and switch scanning basics", bn: "কিবোর্ড ও সুইচ স্ক্যানিংয়ের মূল বিষয়" } },
  ];

  return (
    <article lang={language} className="mx-auto grid w-full max-w-3xl gap-4">
      <header className="grid gap-3">
        <h1 className="text-3xl font-bold leading-tight">
          {t({ en: "Help with your device", bn: "ডিভাইস ব্যবহারের সাহায্য" })}
        </h1>
        <p className="leading-relaxed">
          {t({
            en: "One place for setting up zoom, pointer, screen reader, Braille, eye control, keyboard and switch access with PROHOR. Most of these settings live on your own device, so the steps below point you to the right place on the device and to the official help pages. Nothing here changes your care: every PROHOR feature stays available whichever way you use your device.",
            bn: "প্রহরের সঙ্গে জুম, পয়েন্টার, স্ক্রিন রিডার, ব্রেইল, আই কন্ট্রোল, কিবোর্ড ও সুইচ ব্যবহারের সেটআপের সব তথ্য এক জায়গায়। এসব সেটিংসের বেশিরভাগই আপনার নিজের ডিভাইসে থাকে, তাই নিচের ধাপগুলো ডিভাইসের ঠিক জায়গা ও অফিসিয়াল সাহায্যের পাতার দিকে নির্দেশ করে। এখানকার কোনো কিছুই আপনার সেবা বদলায় না: যেভাবেই ডিভাইস ব্যবহার করুন, প্রহরের সব সুবিধাই পাবেন।",
          })}
        </p>
        <nav aria-label={t({ en: "On this page", bn: "এই পাতায় যা আছে" })}>
          <ul className="grid gap-1">
            {contents.map((item) => (
              <li key={item.id}>
                <a className={linkClassName} href={`#${item.id}`}>
                  {t(item.title)}
                </a>
              </li>
            ))}
          </ul>
        </nav>
      </header>

        <HelpSection
          id="help-urgent"
          urgent
          title={{ en: "Urgent help, without any setup", bn: "জরুরি সাহায্য, কোনো সেটআপ ছাড়াই" }}
        >
          <p>
            {t({
              en: "You never need to finish device setup, create an account, or change any setting before getting urgent help. Safety and urgent-care information is open to everyone, and your care is never blocked or reduced because of how you use your device.",
              bn: "জরুরি সাহায্য পেতে ডিভাইস সেটআপ শেষ করা, অ্যাকাউন্ট খোলা বা কোনো সেটিংস বদলানোর দরকার নেই। নিরাপত্তা ও জরুরি সেবার তথ্য সবার জন্য খোলা, আর ডিভাইস যেভাবেই ব্যবহার করুন, আপনার সেবা কখনো আটকাবে বা কমবে না।",
            })}
          </p>
          <p>
            <Link className={`${linkClassName} font-semibold`} href={safetyHref}>
              {t({ en: "Open safety and urgent help now", bn: "এখনই নিরাপত্তা ও জরুরি সাহায্য খুলুন" })}
            </Link>
          </p>
      </HelpSection>

        <HelpSection
          id="help-zoom"
          title={{ en: "Making the page bigger: zoom and magnifier", bn: "পাতা বড় করা: জুম ও ম্যাগনিফায়ার" }}
        >
          <BulletList
            items={[
              {
                en: "Browser zoom: use your browser's zoom control, or press Ctrl and + (Cmd and + on a Mac) to enlarge, Ctrl and − to shrink, and Ctrl and 0 to return to normal size. PROHOR pages reflow as you zoom, so you should not need to scroll sideways.",
                bn: "ব্রাউজারের জুম: ব্রাউজারের জুম বোতাম ব্যবহার করুন, অথবা বড় করতে Ctrl ও + (Mac-এ Cmd ও +), ছোট করতে Ctrl ও −, আর আগের আকারে ফিরতে Ctrl ও 0 চাপুন। জুম করলে প্রহরের পাতা নিজে থেকে সাজিয়ে নেয়, তাই পাশে স্ক্রল করার দরকার হওয়ার কথা নয়।",
              },
              {
                en: "Touch screens: pinch with two fingers to enlarge part of the page, and pinch back to shrink it again.",
                bn: "টাচ স্ক্রিন: দুই আঙুল ছড়িয়ে পাতার অংশ বড় করুন, আবার কাছাকাছি এনে ছোট করুন।",
              },
              {
                en: "In PROHOR itself you can also increase text size and spacing, and turn on focused view, under “Adjust how you use PROHOR” (Adapt). These work together with browser zoom.",
                bn: "প্রহরের ভেতরেও ‘প্রহর কীভাবে ব্যবহার করবেন ঠিক করুন’ (Adapt) থেকে লেখার আকার ও ফাঁক বাড়াতে এবং মনোযোগী দৃশ্য চালু করতে পারবেন। এগুলো ব্রাউজারের জুমের সঙ্গে একসঙ্গে কাজ করে।",
              },
              {
                en: "Device magnifier: Windows, Android and iPhone/iPad each have a built-in magnifier in their accessibility settings that enlarges everything on screen, not just the browser.",
                bn: "ডিভাইসের ম্যাগনিফায়ার: Windows, Android ও iPhone/iPad — প্রতিটির অ্যাক্সেসিবিলিটি সেটিংসে বিল্ট-ইন ম্যাগনিফায়ার আছে, যা শুধু ব্রাউজার নয়, পুরো স্ক্রিন বড় করে।",
              },
            ]}
          />
          <p>
            <ExternalHelpLink
              href={MAGNIFIER_URL}
              product="Windows Magnifier"
              description={{ en: "help on Microsoft Support", bn: "— মাইক্রোসফটের সাপোর্ট পাতায় সাহায্য" }}
            />
          </p>
          <p>
            <Link className={linkClassName} href={adaptHref}>
              {t({ en: "Adjust text size and view in PROHOR (Adapt)", bn: "প্রহরে লেখার আকার ও দৃশ্য ঠিক করুন (Adapt)" })}
            </Link>
          </p>
      </HelpSection>

        <HelpSection
          id="help-pointer"
          title={{ en: "Pointer and touch settings", bn: "পয়েন্টার ও স্পর্শের সেটিংস" }}
        >
          <p>
            {t({
              en: "Pointer size, pointer colour, pointer trails, and touch feedback are device settings, so they apply to every app, including PROHOR. Change them in your device settings:",
              bn: "পয়েন্টারের আকার, পয়েন্টারের রং, পয়েন্টারের ট্রেইল ও স্পর্শের সংকেত ডিভাইসের সেটিংস, তাই প্রহরসহ সব অ্যাপেই এগুলো কাজ করে। ডিভাইসের সেটিংসে গিয়ে বদলান:",
            })}
          </p>
          <BulletList
            items={[
              {
                en: "Windows: Settings → Accessibility → Mouse pointer and touch, for pointer size and colour; pointer trails are under the mouse settings. Touch feedback is under Settings → Accessibility → Touch.",
                bn: "Windows: Settings → Accessibility → Mouse pointer and touch থেকে পয়েন্টারের আকার ও রং বদলান; পয়েন্টারের ট্রেইল মাউসের সেটিংসে পাবেন। স্পর্শের সংকেত পাবেন Settings → Accessibility → Touch-এ।",
              },
              {
                en: "Android: Settings → Accessibility for touch and hold timing, touch feedback and pointer options (names vary a little by phone maker).",
                bn: "Android: Settings → Accessibility-তে স্পর্শ ধরে রাখার সময়, স্পর্শের সংকেত ও পয়েন্টারের অপশন পাবেন (ফোনের কোম্পানি অনুযায়ী নাম একটু আলাদা হতে পারে)।",
              },
              {
                en: "iPhone/iPad: Settings → Accessibility → Touch for touch accommodations and feedback, and Pointer Control for pointer size and colour when a mouse or trackpad is connected.",
                bn: "iPhone/iPad: Settings → Accessibility → Touch-এ স্পর্শের সুবিধা ও সংকেত পাবেন; মাউস বা ট্র্যাকপ্যাড জোড়া থাকলে Pointer Control থেকে পয়েন্টারের আকার ও রং বদলাতে পারবেন।",
              },
              {
                en: "Inside PROHOR, larger touch targets and spacious layout are available in Adapt, and they combine with your device settings.",
                bn: "প্রহরের ভেতরে Adapt থেকে বড় ছোঁয়ার জায়গা ও বেশি ফাঁকের সাজানো চালু করতে পারবেন; এগুলো ডিভাইসের সেটিংসের সঙ্গে একসঙ্গে কাজ করে।",
              },
            ]}
          />
          <p>
            <Link className={linkClassName} href={adaptHref}>
              {t({ en: "Turn on larger targets in PROHOR (Adapt)", bn: "প্রহরে বড় ছোঁয়ার জায়গা চালু করুন (Adapt)" })}
            </Link>
          </p>
      </HelpSection>

        <HelpSection
          id="help-braille"
          title={{ en: "Screen reader and Braille display", bn: "স্ক্রিন রিডার ও ব্রেইল ডিসপ্লে" }}
        >
          <p>
            {t({
              en: "PROHOR works with your own screen reader — for example Narrator on Windows or TalkBack on Android — using headings, labels and real buttons and links. A refreshable Braille display is set up with the screen reader on your device, not inside PROHOR.",
              bn: "প্রহর আপনার নিজের স্ক্রিন রিডারের সঙ্গে কাজ করে — যেমন Windows-এ Narrator বা Android-এ TalkBack — শিরোনাম, লেবেল ও আসল বোতাম-লিংক ব্যবহার করে। রিফ্রেশেবল ব্রেইল ডিসপ্লে প্রহরের ভেতরে নয়, ডিভাইসের স্ক্রিন রিডারের সঙ্গে সেটআপ করতে হয়।",
            })}
          </p>
          <BulletList
            items={[
              {
                en: "Pair the display in your screen reader or device settings: connect a supported display by USB cable, or pair it over Bluetooth there. PROHOR never asks for Bluetooth or USB pairing permission for a Braille display — if a pairing prompt appears, it comes from your device or screen reader, and you can allow or refuse it there.",
                bn: "ডিসপ্লেটি স্ক্রিন রিডার বা ডিভাইসের সেটিংসে জুড়ুন: সমর্থিত ডিসপ্লে USB তার দিয়ে জুড়ুন, অথবা সেখানেই Bluetooth দিয়ে পেয়ার করুন। ব্রেইল ডিসপ্লের জন্য প্রহর কখনো Bluetooth বা USB পেয়ারিংয়ের অনুমতি চায় না — পেয়ারিংয়ের বার্তা এলে তা আপনার ডিভাইস বা স্ক্রিন রিডার থেকে আসে, সেখানেই অনুমতি দিতে বা না দিতে পারবেন।",
              },
              {
                en: "Choose the driver in the screen reader settings. On Linux the usual driver is BRLTTY; on Windows and Android the screen reader includes support for many displays, and some displays need their maker's driver installed first.",
                bn: "স্ক্রিন রিডারের সেটিংসে ড্রাইভার বাছুন। Linux-এ সাধারণ ড্রাইভার হলো BRLTTY; Windows ও Android-এ স্ক্রিন রিডারেই অনেক ডিসপ্লের সমর্থন থাকে, আর কিছু ডিসপ্লের জন্য আগে নির্মাতার ড্রাইভার ইনস্টল করতে হয়।",
              },
              {
                en: "In the same settings, choose the input table (how Braille keys you press become text), the output table (how text becomes Braille cells), and the contraction grade (for example uncontracted/Grade 1 or contracted/Grade 2) that you read best.",
                bn: "একই সেটিংসে ইনপুট টেবিল (আপনার চাপা ব্রেইল কী কীভাবে লেখা হবে), আউটপুট টেবিল (লেখা কীভাবে ব্রেইল সেলে দেখাবে) এবং সংকোচনের গ্রেড (যেমন সংকোচন ছাড়া/Grade 1 বা সংকুচিত/Grade 2) বাছুন — যেটা পড়তে আপনার সবচেয়ে সুবিধা হয়।",
              },
              {
                en: "Honest status: Bangla Braille input and output in PROHOR are UNVERIFIED — we have not yet tested them with real Bangla Braille readers and displays. If Bangla text does not read or type correctly on your display, switch the input/output table to English as a fallback and use the screen reader's speech for Bangla, rather than trusting a wrong reading.",
                bn: "সৎ অবস্থা: প্রহরে বাংলা ব্রেইল ইনপুট ও আউটপুট এখনো যাচাই করা হয়নি (UNVERIFIED) — আসল বাংলা ব্রেইল পাঠক ও ডিসপ্লে দিয়ে আমরা এখনো পরীক্ষা করিনি। ডিসপ্লেতে বাংলা ঠিকমতো না পড়লে বা লেখা না গেলে, ভুল পড়ার ওপর ভরসা না করে ইনপুট/আউটপুট টেবিল ইংরেজিতে বদলে নিন এবং বাংলার জন্য স্ক্রিন রিডারের কণ্ঠ ব্যবহার করুন।",
              },
            ]}
          />
          <ul className="grid gap-1">
            <li>
              <ExternalHelpLink
                href={NARRATOR_BRAILLE_URL}
                product="Narrator"
                description={{ en: "Braille setup on Microsoft Support", bn: "— ব্রেইল সেটআপ, মাইক্রোসফটের সাপোর্ট পাতায়" }}
              />
            </li>
            <li>
              <ExternalHelpLink
                href={TALKBACK_BRAILLE_URL}
                product="TalkBack"
                description={{ en: "Braille setup on Google Support", bn: "— ব্রেইল সেটআপ, গুগলের সাপোর্ট পাতায়" }}
              />
            </li>
            <li>
              <ExternalHelpLink
                href={BRLTTY_URL}
                product="BRLTTY"
                description={{ en: "Braille display driver — official site", bn: "— ব্রেইল ডিসপ্লের ড্রাইভার, অফিসিয়াল সাইট" }}
              />
            </li>
          </ul>
      </HelpSection>

        <HelpSection
          id="help-eye"
          title={{ en: "Eye control", bn: "আই কন্ট্রোল (চোখ দিয়ে চালানো)" }}
        >
          <BulletList
            items={[
              {
                en: "Calibrate the eye tracker, and set dwell timing (how long you look at something to choose it) and pause, in your device's eye-control settings. Recalibrate if choices start landing in the wrong place, and use pause whenever you want to rest your eyes without choosing anything.",
                bn: "ডিভাইসের আই কন্ট্রোল সেটিংসে আই ট্র্যাকার ক্যালিব্রেট করুন এবং তাকিয়ে থাকার সময় (কিছু বাছতে কতক্ষণ তাকাতে হবে) ও বিরতি (pause) ঠিক করুন। বাছাই ভুল জায়গায় পড়তে শুরু করলে আবার ক্যালিব্রেট করুন, আর কিছু না বেছে চোখকে বিশ্রাম দিতে চাইলে বিরতি ব্যবহার করুন।",
              },
              {
                en: "Important limitation: Windows eye-control typing works in English (US) only — it cannot type Bangla. Please do not rely on the eye-control keyboard for Bangla words.",
                bn: "গুরুত্বপূর্ণ সীমাবদ্ধতা: Windows আই কন্ট্রোলে লেখা শুধু ইংরেজিতে (US) হয় — এতে বাংলা লেখা যায় না। বাংলা শব্দের জন্য আই কন্ট্রোলের কিবোর্ডের ওপর ভরসা করবেন না।",
              },
              {
                en: "For Bangla in Barta: if you have another input (touch, keyboard, switch), you can type in Bangla directly. With eye control alone, use Barta's phrase/picture board: choose a phrase or picture, edit the words if you need to, and only then send it.",
                bn: "বার্তায় বাংলার জন্য: অন্য ইনপুট থাকলে (স্পর্শ, কিবোর্ড, সুইচ) সরাসরি বাংলায় লিখতে পারবেন। শুধু আই কন্ট্রোল থাকলে বার্তার বাক্য/ছবির বোর্ড ব্যবহার করুন: বাক্য বা ছবি বাছুন, দরকার হলে শব্দ সম্পাদনা করুন, তারপরই পাঠান।",
              },
              {
                en: "In PROHOR, focused view and larger targets (in Adapt) make eye control easier: fewer things on screen and bigger places to look at.",
                bn: "প্রহরে মনোযোগী দৃশ্য ও বড় ছোঁয়ার জায়গা (Adapt-এ) আই কন্ট্রোল সহজ করে: স্ক্রিনে কম জিনিস, তাকানোর জায়গা বড়।",
              },
              {
                en: "Hovering or looking at something in PROHOR never triggers it by itself — nothing is sent, saved or chosen just because your gaze passed over it. Choosing always needs your dwell or click action.",
                bn: "প্রহরে কোনো কিছুর ওপর তাকিয়ে থাকলেই তা নিজে থেকে চালু হয় না — দৃষ্টি পেরিয়ে গেলেই কিছু পাঠানো, সংরক্ষণ বা বাছাই হয় না। বাছতে সবসময় আপনার তাকিয়ে-থাকা (dwell) বা ক্লিকের কাজ লাগবে।",
              },
              {
                en: "In Barta, Speak and Send are separate: Speak only reads your message aloud so you can check it; nothing is sent until you choose Send yourself.",
                bn: "বার্তায় ‘শুনুন’ ও ‘পাঠান’ আলাদা: ‘শুনুন’ শুধু আপনার বার্তা পড়ে শোনায় যাতে যাচাই করতে পারেন; আপনি নিজে ‘পাঠান’ না বাছলে কিছুই পাঠানো হয় না।",
              },
            ]}
          />
          <p>
            <ExternalHelpLink
              href={EYE_CONTROL_URL}
              product="Windows eye control"
              description={{ en: "help on Microsoft Support", bn: "— মাইক্রোসফটের সাপোর্ট পাতায় সাহায্য" }}
            />
          </p>
          <ul className="grid gap-1">
            <li>
              <Link className={linkClassName} href={bartaHref}>
                {t({ en: "Open Barta and its phrase/picture board", bn: "বার্তা ও তার বাক্য/ছবির বোর্ড খুলুন" })}
              </Link>
            </li>
            <li>
              <Link className={linkClassName} href={adaptHref}>
                {t({ en: "Turn on focused view and larger targets (Adapt)", bn: "মনোযোগী দৃশ্য ও বড় ছোঁয়ার জায়গা চালু করুন (Adapt)" })}
              </Link>
            </li>
          </ul>
      </HelpSection>

        <HelpSection
          id="help-keyboard"
          title={{ en: "Keyboard and switch scanning basics", bn: "কিবোর্ড ও সুইচ স্ক্যানিংয়ের মূল বিষয়" }}
        >
          <BulletList
            items={[
              {
                en: "Tab moves to the next link, button or field; Shift+Tab moves back. The focused item is outlined so you can see where you are.",
                bn: "Tab দিয়ে পরের লিংক, বোতাম বা ঘরে যান; Shift+Tab দিয়ে পেছনে ফিরুন। যেখানে আছেন তা বোঝাতে সেই জায়গাটি ঘিরে দাগ দেখা যায়।",
              },
              {
                en: "Enter or Space chooses the focused button or link. Arrow keys move inside some lists and menus. Esc closes a dialog and returns you to where you were.",
                bn: "Enter বা Space দিয়ে বাছাই করা বোতাম বা লিংক চালু করুন। কিছু তালিকা ও মেনুর ভেতরে তীর-কী দিয়ে চলুন। Esc দিয়ে ডায়ালগ বন্ধ করে আগের জায়গায় ফিরুন।",
              },
              {
                en: "Switch scanning: set up your switch, scanning speed and step/advance keys in your device or screen reader settings (for example Switch Access on Android or Switch Control on iPhone/iPad). PROHOR buttons and links are real controls, so scanning can reach them in order.",
                bn: "সুইচ স্ক্যানিং: ডিভাইস বা স্ক্রিন রিডারের সেটিংসে সুইচ, স্ক্যানিংয়ের গতি ও এগিয়ে যাওয়ার কী ঠিক করুন (যেমন Android-এ Switch Access বা iPhone/iPad-এ Switch Control)। প্রহরের বোতাম ও লিংক আসল কন্ট্রোল, তাই স্ক্যানিং পরপর সবগুলোতে পৌঁছাতে পারে।",
              },
              {
                en: "If focus ever seems lost, press Tab once and look for the outline, or reload the page — your saved preferences and drafts are kept.",
                bn: "ফোকাস হারিয়ে গেছে মনে হলে একবার Tab চাপুন ও দাগটি খুঁজুন, অথবা পাতাটি আবার লোড করুন — আপনার সংরক্ষিত পছন্দ ও খসড়া থেকে যাবে।",
              },
            ]}
          />
          <p>
            <Link className={linkClassName} href={adaptHref}>
              {t({ en: "Adjust how you use PROHOR (Adapt)", bn: "প্রহর কীভাবে ব্যবহার করবেন ঠিক করুন (Adapt)" })}
            </Link>
          </p>
      </HelpSection>
    </article>
  );
}
