"use client";

// Bondhon must never dead-end on Next's bare "This page couldn't load".
// Her Barta consult question lives in a session draft, so retrying (or a
// full reload) re-opens the same 3-step consult with the question intact.
export default function BondhonError({ reset }: { error: Error; reset: () => void }) {
  return (
    <main className="mx-auto max-w-xl p-6">
      <h1 className="text-xl font-semibold">বন্ধন খুলতে সমস্যা হলো</h1>
      <p className="mt-2">
        আপনার প্রশ্ন হারায়নি। আবার চেষ্টা করুন — ডাক্তারকে জিজ্ঞেস করার ফর্মটি
        আপনার প্রশ্নসহই খুলবে। জরুরি সমস্যা হলে অপেক্ষা না করে ৯৯৯-এ কল করুন
        বা হাসপাতালে যান।
      </p>
      <div className="mt-4 flex flex-wrap gap-2">
        <button type="button" className="pro-btn pro-btn-primary" onClick={() => reset()}>
          আবার চেষ্টা করুন
        </button>
        <a href="/app/bondhon?entry=barta-consult" className="pro-btn pro-btn-secondary">
          বন্ধন আবার খুলুন
        </a>
        <a href="/app/ask" className="pro-btn pro-btn-secondary">
          বার্তায় ফিরে যান
        </a>
        <a href="tel:999" className="pro-btn pro-btn-secondary">
          ৯৯৯-এ কল করুন
        </a>
      </div>
    </main>
  );
}
