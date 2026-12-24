"use client";

import { useLanguage } from "@/i18n/use-language";

// Bondhon must never dead-end on Next's bare "This page couldn't load".
// Copy stays honest: we cannot promise a typed question or a consult form
// survived the error, so we say what to check instead of promising it.
export default function BondhonError({ reset }: { error: Error; reset: () => void }) {
  const { t } = useLanguage();
  return (
    <main className="mx-auto max-w-xl p-6">
      <h1 className="text-xl font-semibold">
        {t({ en: "Bondhon could not open", bn: "বন্ধন খুলতে সমস্যা হলো" })}
      </h1>
      <p className="mt-2">
        {t({
          en: "Something went wrong while opening Bondhon. Nothing was sent by this error. Try again; if you were writing a question, check whether your words are still there before sending. If this is urgent, do not wait — call 999 or go to hospital.",
          bn: "বন্ধন খোলার সময় সমস্যা হয়েছে। এই ত্রুটিতে কিছুই পাঠানো হয়নি। আবার চেষ্টা করুন; প্রশ্ন লিখছিলেন হলে পাঠানোর আগে দেখে নিন লেখাটি এখনো আছে কি না। জরুরি সমস্যা হলে অপেক্ষা না করে ৯৯৯-এ কল করুন বা হাসপাতালে যান।",
        })}
      </p>
      <div className="mt-4 flex flex-wrap gap-2">
        <button type="button" className="pro-btn pro-btn-primary" onClick={() => reset()}>
          {t({ en: "Try again", bn: "আবার চেষ্টা করুন" })}
        </button>
        <a href="/app/bondhon" className="pro-btn pro-btn-secondary">
          {t({ en: "Open Bondhon again", bn: "বন্ধন আবার খুলুন" })}
        </a>
        <a href="/app/ask" className="pro-btn pro-btn-secondary">
          {t({ en: "Back to Barta", bn: "বার্তায় ফিরে যান" })}
        </a>
        <a href="tel:999" className="pro-btn pro-btn-secondary">
          {t({ en: "Call 999", bn: "৯৯৯-এ কল করুন" })}
        </a>
      </div>
    </main>
  );
}
