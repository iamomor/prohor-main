"use client";

import Link from "next/link";
import { useL } from "./use-l";
import { pregnancyReferenceGroups, pregnancyReferenceSources, type PregnancyReferenceSource } from "./pregnancy-reference-data";

function Sources({ keys }: { keys: readonly PregnancyReferenceSource[] }) {
  const L = useL();
  return <div className="flex flex-wrap gap-x-4 gap-y-2 border-t border-pro-border pt-3 text-sm" aria-label={L("Sources for this information", "এই তথ্যের উৎস")}>
    {keys.map((key) => <a key={key} href={pregnancyReferenceSources[key].url} target="_blank" rel="noopener noreferrer" className="min-h-11 content-center font-semibold text-pro-primary underline underline-offset-2 focus-visible:outline-3 focus-visible:outline-pro-focus">
      {pregnancyReferenceSources[key].label} · {L("new tab", "নতুন ট্যাব")} ↗
    </a>)}
  </div>;
}

/** A source-labelled reading library. No symptom scoring, inferred status or automatic clinical action. */
export function PregnancyReference({ week }: { week: number }) {
  const L = useL();
  return <section aria-labelledby="pregnancy-reference-title" className="grid min-w-0 gap-6 [overflow-wrap:anywhere]">
    <header className="grid gap-2">
      <p className="font-semibold text-pro-primary">{L("Jibonrekha · Care library", "জীবনরেখা · যত্নের পাঠাগার")}</p>
      <h2 id="pregnancy-reference-title" className="text-2xl font-semibold sm:text-3xl">{L("From pregnancy to after birth", "গর্ভাবস্থা থেকে জন্মের পর")}</h2>
      <p className="max-w-[65ch] text-pro-muted">{L("Read about pregnancy, common discomforts, warning signs, visits, birth and care after birth in one place. There is a checkable source under each topic. This is not your personal test or treatment plan.", "গর্ভকাল, সাধারণ অস্বস্তি, সতর্ক লক্ষণ, ভিজিট, প্রসব ও জন্মের পরের যত্ন এক জায়গায় পড়ুন। প্রতিটি বিষয়ের নিচে যাচাইযোগ্য উৎস আছে। এটি আপনার ব্যক্তিগত পরীক্ষা বা চিকিৎসা পরিকল্পনা নয়।")}</p>
    </header>

    {week >= 37 && <section className="grid gap-3 rounded-card border border-pro-info bg-pro-info-soft p-5 text-pro-info sm:p-6" aria-labelledby="near-birth-title">
      <h3 id="near-birth-title" className="text-xl font-semibold">{L("Towards 40 weeks: the date is an estimate", "৪০ সপ্তাহের দিকে: তারিখটি একটি অনুমান")}</h3>
      <p>{L("The 40-week or 280-day calculation does not give a fixed day for the baby to be born. Agree the next visit, the birth plan and when you will contact your maternity team in advance. If the baby's movements are reduced or there is another concern, do not wait until the scheduled visit.", "৪০ সপ্তাহ বা ২৮০ দিনের হিসাব সন্তান জন্মের নির্দিষ্ট দিন বলে দেয় না। পরের ভিজিট, প্রসবের পরিকল্পনা এবং কখন আপনার মাতৃসেবা দলে যোগাযোগ করবেন তা আগে মিলিয়ে নিন। শিশুর নড়াচড়া কম বা অন্য উদ্বেগ হলে নির্ধারিত ভিজিট পর্যন্ত অপেক্ষা করবেন না।")}</p>
      <div className="flex flex-wrap gap-3"><Link href="/safety" className="inline-flex min-h-11 items-center rounded-field border border-pro-info px-4 py-2 font-semibold focus-visible:outline-3 focus-visible:outline-pro-focus">{L("Path to urgent help", "জরুরি সাহায্যের পথ")}</Link><a href={pregnancyReferenceSources.week40.url} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center font-semibold underline">{L("Source:", "উৎস:")} NHS · Week 40 ↗</a></div>
    </section>}

    <div className="grid gap-4">
      {pregnancyReferenceGroups.map((group, index) => <details key={group.id} id={`reference-${group.id}`} className="group min-w-0 rounded-card border border-pro-border bg-pro-elevated open:bg-pro-surface">
        <summary className="flex min-h-16 cursor-pointer list-none items-start gap-4 p-5 focus-visible:outline-3 focus-visible:outline-pro-focus sm:p-6 [&::-webkit-details-marker]:hidden">
          <span aria-hidden="true" className="inline-flex size-9 shrink-0 items-center justify-center rounded-full border border-pro-control-border font-semibold text-pro-primary">{new Intl.NumberFormat(L.bn ? "bn-BD" : "en-GB").format(index + 1)}</span>
          <span className="min-w-0 flex-1"><strong className="block text-lg leading-snug">{L.bn ? group.title : group.titleEn}</strong><span className="mt-1 block text-pro-muted">{L.bn ? group.intro : group.introEn}</span></span>
          <span aria-hidden="true" className="mt-1 text-xl font-semibold text-pro-primary group-open:rotate-45">＋</span>
        </summary>
        <div className="grid gap-4 border-t border-pro-border px-5 py-5 sm:px-6 sm:py-6">
          {group.id === "warning" && <p className="rounded-field border border-pro-danger bg-pro-danger-soft p-4 text-pro-danger">{L("The app does not diagnose a disease or give a red-yellow-green risk class from the signs below. If you are concerned, go directly to your maternity team or emergency care.", "নিচের লক্ষণগুলো দেখে অ্যাপ রোগ নির্ণয় বা লাল-হলুদ-সবুজ ঝুঁকি শ্রেণি দেয় না। উদ্বেগ থাকলে সরাসরি মাতৃসেবা দল বা জরুরি চিকিৎসা নিন।")} <Link href="/safety" className="font-semibold underline">{L("See urgent help", "জরুরি সহায়তা দেখুন")}</Link>{L(".", "।")}</p>}
          <div className="grid gap-4 lg:grid-cols-2">
            {group.items.map((item) => <article key={item.title} className="grid min-w-0 content-start gap-3 rounded-card border border-pro-border bg-pro-elevated p-5">
              <h3 className="text-lg font-semibold">{L.bn ? item.title : item.titleEn}</h3>
              <p>{L.bn ? item.context : item.contextEn}</p>
              <ul className="grid list-disc gap-2 pl-5 text-pro-muted">{(L.bn ? item.details : item.detailsEn).map((detail) => <li key={detail}>{detail}</li>)}</ul>
              <Sources keys={item.sources} />
            </article>)}
          </div>
          {group.id === "monitoring" && <p className="text-pro-muted">{L("Blood pressure, temperature, weight, glucose, haemoglobin and supported baby information can now be written in the account. There is no separate verified form for pulse, urine protein, CTG, amniotic fluid and cervix; these are not automatically measured or judged here.", "এখন অ্যাকাউন্টে রক্তচাপ, তাপমাত্রা, ওজন, গ্লুকোজ, হিমোগ্লোবিন এবং সমর্থিত শিশুর তথ্য লেখা যায়। নাড়ি, প্রস্রাবের প্রোটিন, CTG, অ্যামনিওটিক তরল ও জরায়ুমুখের জন্য আলাদা যাচাইকৃত ফর্ম নেই; এগুলো এখানে স্বয়ংক্রিয়ভাবে মাপা বা বিচার করা হয় না।")}</p>}
          {group.id === "birth" && <div className="flex flex-wrap gap-3"><Link href="/app/poth" className="inline-flex min-h-11 items-center rounded-field border border-pro-control-border px-4 py-2 font-semibold text-pro-primary focus-visible:outline-3 focus-visible:outline-pro-focus">{L("Find care in Poth", "পথে সেবা খুঁজুন")}</Link><Link href="/app/bondhon" className="inline-flex min-h-11 items-center rounded-field border border-pro-control-border px-4 py-2 font-semibold text-pro-primary focus-visible:outline-3 focus-visible:outline-pro-focus">{L("See asking for help in Bondhon", "বন্ধনে সাহায্য চাইতে দেখুন")}</Link></div>}
          {group.id === "after-birth" && <p className="text-pro-muted">{L("Separate records for mother and baby can be kept in Jibonrekha — you can write the baby's vaccines and growth measurements and the mother's recovery notes here. Also keep the paper card given by the health worker and the scheduled follow-up.", "জীবনরেখায় মায়ের ও শিশুর আলাদা নথি রাখা যায় — শিশুর টিকা ও বৃদ্ধির মাপ এবং মায়ের সেরে ওঠার নোট এখানেই লিখতে পারবেন। পাশাপাশি স্বাস্থ্যকর্মীর দেওয়া কাগজের কার্ড ও নির্ধারিত ফলো-আপও রাখুন।")}</p>}
        </div>
      </details>)}
    </div>
    <p className="max-w-[65ch] border-t border-pro-border pt-5 text-pro-muted">{L("Sources and personal records are separate. No writing in this library is saved as a medical result in your account, and the library does not diagnose a disease or emergency from your information.", "উৎস ও ব্যক্তিগত নথি আলাদা। এই পাঠাগারের কোনো লেখা আপনার অ্যাকাউন্টের চিকিৎসা-ফল হিসেবে সংরক্ষণ হয় না, এবং পাঠাগার আপনার তথ্য থেকে রোগ বা জরুরি অবস্থা নির্ণয় করে না।")}</p>
  </section>;
}
