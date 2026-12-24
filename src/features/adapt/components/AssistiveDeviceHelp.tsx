"use client";

import { useLanguage } from "@/i18n/use-language";

export function AssistiveDeviceHelp() {
  const { language, t } = useLanguage();
  return (
    <details lang={language} className="rounded-field border border-pro-border p-3">
      <summary className="cursor-pointer font-semibold">{t({ en: "Help with your device", bn: "ডিভাইস ব্যবহারের সাহায্য" })}</summary>
      <div className="grid gap-3">
        <p>{t({ en: "Use browser zoom or pinch to enlarge the page. Set pointer size, colour, trails and touch feedback in your device settings.", bn: "পাতা বড় করতে ব্রাউজারের জুম বা দুই আঙুল ব্যবহার করুন। পয়েন্টারের আকার, রং, ট্রেইল ও স্পর্শের সংকেত ডিভাইসের সেটিংসে বদলান।" })}</p>
        <a className="underline" href="https://support.microsoft.com/en-us/accessibility/windows/magnifier/how-to-use-magnifier-reading">{t({ en: "Windows Magnifier help", bn: "Windows Magnifier-এর সাহায্য" })}</a>
        <p>{t({ en: "Pair a supported USB or Bluetooth Braille display in your screen reader settings. Choose the driver, input and output tables, and contraction grade there. Bangla Braille input and output are unverified.", bn: "স্ক্রিন রিডারের সেটিংসে সমর্থিত USB বা Bluetooth ব্রেইল ডিসপ্লে জুড়ুন। সেখানেই ড্রাইভার, ইনপুট ও আউটপুট টেবিল এবং সংকোচনের গ্রেড বাছুন। বাংলা ব্রেইল ইনপুট ও আউটপুট এখনো যাচাই করা হয়নি।" })}</p>
        <a className="underline" href="https://support.microsoft.com/en-us/accessibility/windows/narrator/chapter-8-using-narrator-with-braille">{t({ en: "Narrator Braille setup", bn: "Narrator-এ ব্রেইল সেটআপ" })}</a>
        <a className="underline" href="https://support.google.com/accessibility/android/answer/3535226">{t({ en: "TalkBack Braille setup", bn: "TalkBack-এ ব্রেইল সেটআপ" })}</a>
        <p>{t({ en: "Calibrate your eye tracker and set dwell timing or pause in your device settings. In PROHOR, try focused view and larger targets. In Barta you can type in Bangla or edit a phrase from the talking board before sending.", bn: "ডিভাইসের সেটিংসে আই ট্র্যাকার ক্যালিব্রেট করুন এবং তাকিয়ে থাকার সময় বা বিরতি ঠিক করুন। প্রহরে মনোযোগী দৃশ্য ও বড় ছোঁয়ার জায়গা ব্যবহার করে দেখুন। বার্তায় বাংলায় লিখতে বা বোর্ডের বাক্য সম্পাদনা করে পাঠাতে পারবেন।" })}</p>
        <a className="underline" href="https://support.microsoft.com/en-us/accessibility/windows/eye-control/eye-control-basics-in-windows">{t({ en: "Windows eye control help", bn: "Windows আই কন্ট্রোলের সাহায্য" })}</a>
      </div>
    </details>
  );
}
