"use client";

import { useRef, useState, type KeyboardEvent } from "react";
import { Check } from "lucide-react";
import { AppDialog } from "@/components/ui/AppDialog";
import { Button } from "@/components/ui/button";
import { MembershipControls } from "@/features/auth/account/MembershipControls";
import { giftPath } from "@/lib/membership/gift-of-care";
import { useHome } from "./HomeContext";
import { SectionEyebrow } from "./SectionEyebrow";
import { copy, type Locale } from "./home-content";
import { prepaidTerms, pricingPlans, type PricingAudience, type PricingPlan } from "./pricing-catalog";
import "./homepage-pricing.css";

const audiences = [
  { id: "mother", label: copy("For mothers", "মায়েদের জন্য") },
  { id: "doctor", label: copy("For doctors", "ডাক্তারদের জন্য") },
] as const;

function taka(amount: number, locale: Locale, decimals = 0) {
  const value = new Intl.NumberFormat(locale === "bn" ? "bn-BD" : "en-BD", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(amount);
  return locale === "bn" ? `${value} টাকা` : `৳${value}`;
}

function PlanPrice({ plan }: { plan: PricingPlan }) {
  const { locale, t } = useHome();
  const prepaid = prepaidTerms(plan);
  const months = plan.durationMonths === 6 ? t(copy("6", "৬")) : t(copy("12", "১২"));
  return <div className="plan-price">
    <p className="plan-amount">{taka(plan.price, locale)}</p>
    <p>{plan.billing === "forever" ? t(copy("Forever", "সবসময়"))
      : plan.billing === "monthly" ? t(copy("Per month", "প্রতি মাসে"))
      : t(copy(`Upfront for ${months} months`, `${months} মাসের জন্য একবারে`))}</p>
    {prepaid && <div className="plan-prepaid">
      <p>{t(copy(`Equivalent to ${taka(prepaid.monthlyEquivalent, locale, 2)} per month`, `মাসে ${taka(prepaid.monthlyEquivalent, locale, 2)}-এর সমান`))}</p>
      <p className="plan-savings">{t(copy(
        `Save ${taka(prepaid.savings, locale)} compared with ${months} monthly Mother Plus payments.`,
        `মাদার প্লাসের ${months}টি মাসিক কিস্তির তুলনায় ${taka(prepaid.savings, locale)} সাশ্রয়।`,
      ))}</p>
    </div>}
  </div>;
}

function durationLabel(plan: PricingPlan) {
  if (plan.durationMonths === 1) return copy("1 month", "১ মাস");
  if (plan.durationMonths === 6) return copy("6 months", "৬ মাস");
  if (plan.durationMonths === 12) return copy("12 months", "১২ মাস");
  return copy("Free forever", "সবসময় ফ্রি");
}

/**
 * Reference layout (user-supplied pricing UI, layout only): one large
 * primary card with selectable duration tiles + benefits + big CTA, beside
 * a light Free card. Content, prices and colours are PROHOR's own theme
 * tokens, so Quiet Garden / Original Rose / Morning Mist all recolour it.
 * Mother panel shows all four mother options (3 paid tiles + Free card);
 * doctor panel shows Doctor Pro + Doctor Free the same way.
 */
function AudiencePricing({ audience, onPreview }: {
  audience: PricingAudience;
  onPreview: (plan: PricingPlan, trigger: HTMLButtonElement) => void;
}) {
  const { t, locale } = useHome();
  const plans = pricingPlans.filter(plan => plan.audience === audience);
  const free = plans.find(plan => plan.billing === "forever")!;
  const paid = plans.filter(plan => plan.billing !== "forever");
  const [selectedId, setSelectedId] = useState(paid[0].id);
  const selected = paid.find(plan => plan.id === selectedId) ?? paid[0];
  const benefits = audience === "mother"
    ? pricingPlans.find(plan => plan.id === "mother_plus")!.features
    : selected.features;
  const groupName = `pricing-${audience}-duration`;
  return <div className="pricing-layout">
    <article className="pricing-main" aria-labelledby={`pricing-${audience}-title`}>
      <div className="pricing-main-head">
        <h3 id={`pricing-${audience}-title`}>{audience === "mother"
          ? t(copy("Mother Plus", "মাদার প্লাস")) : t(copy("Doctor Pro", "ডাক্তার প্রো"))}</h3>
        <p>{t(copy("Choose your plan", "আপনার পরিকল্পনা বেছে নিন"))}</p>
      </div>
      <fieldset className="pricing-tiles">
        <legend className="sr-only">{t(copy("Choose a duration", "মেয়াদ বেছে নিন"))}</legend>
        {paid.map(plan => {
          const prepaid = prepaidTerms(plan);
          const active = plan.id === selected.id;
          return <label key={plan.id} className="pricing-tile" data-selected={active || undefined}>
            <input type="radio" name={groupName} value={plan.id} checked={active}
              onChange={() => setSelectedId(plan.id)} />
            {prepaid && <span className="pricing-tile-badge">{t(copy(
              `Save ${taka(prepaid.savings, locale)}`, `${taka(prepaid.savings, locale)} সাশ্রয়`))}</span>}
            {active && <span className="pricing-tile-check" aria-hidden="true"><Check size={14} /></span>}
            <span className="pricing-tile-duration">{t(durationLabel(plan))}</span>
            <span className="pricing-tile-price">{taka(plan.price, locale)}</span>
            <span className="pricing-tile-note">{prepaid
              ? t(copy(`about ${taka(prepaid.monthlyEquivalent, locale, 2)} a month`,
                  `মাসে প্রায় ${taka(prepaid.monthlyEquivalent, locale, 2)}`))
              : t(copy("per month", "প্রতি মাসে"))}</span>
            <span className="pricing-tile-plan">{t(plan.name)}</span>
          </label>;
        })}
      </fieldset>
      <h4>{audience === "mother"
        ? t(copy("What you get with Plus", "প্লাসে যা পাবেন"))
        : t(copy("What you get with Pro", "প্রোতে যা পাবেন"))}</h4>
      <ul className="pricing-benefits" role="list">
        {benefits.map(feature => <li key={feature.en}><Check size={16} aria-hidden="true" /><span>{t(feature)}</span></li>)}
      </ul>
      <div className="pricing-cta-row">
        <button type="button" className="pricing-cta" aria-haspopup="dialog"
          onClick={event => onPreview(selected, event.currentTarget)}>
          {t(selected.cta)} · {taka(selected.price, locale)}
          {selected.billing === "monthly" ? t(copy("/month", "/মাস")) : ""}
        </button>
        <p>{t(copy(
          "Proposed price, no payment today. Confirm the no-charge demo next — nothing is charged.",
          "প্রস্তাবিত মূল্য, আজ পেমেন্ট নয়। পরের ধাপে বিনামূল্যের ডেমো নিশ্চিত করুন — কোনো টাকা কাটা হবে না।",
        ))}</p>
      </div>
    </article>
    <article className="pricing-free" aria-labelledby={`pricing-${audience}-free-title`}>
      <h3 id={`pricing-${audience}-free-title`}>{t(free.name)}</h3>
      <p className="pricing-free-sub">{t(copy("Free forever", "সবসময় ফ্রি"))}</p>
      <h4>{t(copy("Included free", "ফ্রিতে যা আছে"))}</h4>
      <ul className="pricing-free-list" role="list">
        {free.features.map(feature => <li key={feature.en}><Check size={16} aria-hidden="true" /><span>{t(feature)}</span></li>)}
      </ul>
      <div className="pricing-free-action">
        {free.action === "registration" && <a className="pricing-free-cta" href={free.href}>
          {t(copy("Continue with Free", "ফ্রি দিয়ে চালিয়ে যান"))}</a>}
        <p>{t(copy("No payment needed. Essential care stays free on every plan.",
          "পেমেন্ট লাগবে না। সব পরিকল্পনায় অপরিহার্য যত্ন ফ্রি থাকবে।"))}</p>
      </div>
    </article>
  </div>;
}

export function PlansStory() {
  const { t, locale } = useHome();
  const [audience, setAudience] = useState<PricingAudience>("mother");
  const [preview, setPreview] = useState<{ plan: PricingPlan; trigger: HTMLButtonElement } | null>(null);
  const tabs = useRef<Partial<Record<PricingAudience, HTMLButtonElement | null>>>({});

  function moveTab(event: KeyboardEvent<HTMLButtonElement>, current: PricingAudience) {
    let next: PricingAudience;
    if (event.key === "Home") next = "mother";
    else if (event.key === "End") next = "doctor";
    else if (event.key === "ArrowLeft" || event.key === "ArrowRight") next = current === "mother" ? "doctor" : "mother";
    else return;
    event.preventDefault();
    setAudience(next);
    tabs.current[next]?.focus();
  }

  return <section id="plans" tabIndex={-1} className="upgrade-plans story-section" aria-labelledby="plans-title">
    <div className="home-container">
      <div className="story-section-heading">
        <div>
          <SectionEyebrow>{t(copy("Plans", "পরিকল্পনা"))}</SectionEyebrow>
          <h2 id="plans-title">{t(copy("How do you want PROHOR ", "প্রহরকে কীভাবে "))}<em>{t(copy("beside you?", "পাশে চান?"))}</em></h2>
        </div>
        <p>{t(copy("Start free today and try Plus whenever you like. More convenience, same care — from BDT 149/month proposed, no payment today.", "আজ ফ্রি শুরু করুন, যখন ইচ্ছা প্লাস ডেমো চেষ্টা করুন। বাড়তি সুবিধা, একই যত্ন — প্রস্তাবিত মূল্য মাসে ১৪৯ টাকা থেকে, আজ পেমেন্ট নয়।"))}</p>
      </div>
      <p className="plan-notice">{t(copy(
        "Proposed future-launch pricing. No payment is collected today. Essential care, safety and accessibility remain free.",
        "এগুলো ভবিষ্যৎ চালুর প্রস্তাবিত মূল্য। আজ কোনো টাকা নেওয়া হয় না। অপরিহার্য যত্ন, সুরক্ষা ও ব্যবহার-পছন্দ ফ্রি থাকবে।",
      ))} {t(copy("Paid-plan previews describe planned features.", "পেইড সদস্যপদের পূর্বরূপে ভবিষ্যতের সুবিধাগুলো দেখানো হয়েছে।"))}</p>
      <div className="plan-tabs" role="tablist" aria-label={t(copy("Plan audience", "যাঁদের জন্য পরিকল্পনা"))}>
        {audiences.map(({ id, label }) => <button key={id} type="button" role="tab" id={`plans-tab-${id}`}
          aria-controls={`plans-panel-${id}`} aria-selected={audience === id} tabIndex={audience === id ? 0 : -1}
          ref={node => { tabs.current[id] = node; }} onClick={() => setAudience(id)} onKeyDown={event => moveTab(event, id)}>
          {t(label)}
        </button>)}
      </div>
      {audiences.map(({ id }) => <div key={id} role="tabpanel" id={`plans-panel-${id}`} aria-labelledby={`plans-tab-${id}`}
        hidden={audience !== id} tabIndex={0}>
        {audience === id && <AudiencePricing audience={id}
          onPreview={(plan, trigger) => setPreview({ plan, trigger })} />}
      </div>)}
      <div className="mt-5 flex flex-wrap items-center justify-between gap-4 rounded-card border border-pro-border bg-pro-surface p-4 sm:px-6" id="gift-of-care-entry">
        <div className="min-w-0">
          <h3 className="text-lg font-semibold">{t(copy("Gift of Care", "যত্নের উপহার"))}</h3>
          <p>{t(copy("Preview a future membership sponsorship in BDT. No payment is collected.",
            "ভবিষ্যতে সদস্যপদের খরচ বহনের একটি প্রস্তাব টাকায় দেখুন। কোনো অর্থ নেওয়া হয় না।"))}</p>
        </div>
        <Button href={giftPath} variant="secondary">{t(copy("Explore Gift of Care", "যত্নের উপহার দেখুন"))}</Button>
      </div>
      <div className="mt-5 grid gap-4 rounded-card border border-pro-border bg-pro-surface p-4 sm:p-6" id="compare-benefits">
        <h3 className="text-lg font-semibold">{t(copy("Compare benefits", "সুবিধা তুলনা করুন"))}</h3>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[34rem] text-left">
            <caption className="sr-only">{t(copy("What each plan includes", "কোন পরিকল্পনায় কী আছে"))}</caption>
            <thead><tr>
              <th scope="col" className="py-2 pe-3">{t(copy("Benefit", "সুবিধা"))}</th>
              <th scope="col" className="py-2 pe-3">{t(copy("Mother Free", "মাদার ফ্রি"))}</th>
              <th scope="col" className="py-2 pe-3">{t(copy("Mother Plus / Passes", "মাদার প্লাস / পাস"))}</th>
              <th scope="col" className="py-2">{t(copy("Doctor Free / Pro", "ডাক্তার ফ্রি / প্রো"))}</th>
            </tr></thead>
            <tbody>
              {[
                [copy("Safety, urgent help and accessibility", "সুরক্ষা, জরুরি সাহায্য ও ব্যবহার-পছন্দ"), copy("Free", "ফ্রি"), copy("Free, same care", "ফ্রি, একই যত্ন"), copy("Free", "ফ্রি")],
                [copy("Records, report review, visit plan and export", "রেকর্ড, রিপোর্ট পর্যালোচনা, সাক্ষাৎ পরিকল্পনা ও রপ্তানি"), copy("Included", "আছে"), copy("Included", "আছে"), copy("Consented records only", "শুধু সম্মতিসহ রেকর্ড")],
                [copy("Custom visit organizer and reusable layouts", "নিজের মতো সাক্ষাৎ সংগঠক ও পুনর্ব্যবহারযোগ্য ছক"), copy("—", "—"), copy("Plus demo", "প্লাস ডেমো"), copy("—", "—")],
                [copy("Administrative templates", "প্রশাসনিক ছক"), copy("—", "—"), copy("—", "—"), copy("Pro demo; filters/reminders later", "প্রো ডেমো; ফিল্টার/মনে করিয়ে দেওয়া পরে")],
                [copy("Simulated consultation savings", "উদাহরণমূলক পরামর্শ সাশ্রয়"), copy("Invitation ৳25 once", "আমন্ত্রণে একবার ২৫ টাকা"), copy("Up to ৳50, capped", "সর্বোচ্চ ৫০ টাকা, সীমাসহ"), copy("Agreed fee unchanged", "সম্মত ফি অপরিবর্তিত")],
              ].map(([benefit, free, plus, doctor]) => <tr key={benefit.en} className="border-t border-pro-border">
                <th scope="row" className="py-2 pe-3 font-medium">{t(benefit)}</th>
                <td className="py-2 pe-3">{t(free)}</td><td className="py-2 pe-3">{t(plus)}</td><td className="py-2">{t(doctor)}</td>
              </tr>)}
            </tbody>
          </table>
        </div>
        <div id="savings-preview" className="grid gap-1">
          <h4 className="font-semibold">{t(copy("Savings preview (simulated)", "সাশ্রয়ের উদাহরণ (অনুকরণ)"))}</h4>
          <p>{t(copy(
            "On an illustrative ৳500 consultation: Mother Free pays ৳500, a paid mother pays ৳475, with an eligible invited doctor ৳475 on Free and ৳450 on a paid plan. That is ৳25 membership saving on one consultation per paid month plus ৳25 invitation saving once per verified connection, capped at ৳50. No discount can be redeemed yet.",
            "উদাহরণমূলক ৫০০ টাকার পরামর্শে: মাদার ফ্রিতে পরিশোধ ৫০০ টাকা, পেইড মায়ের ৪৭৫ টাকা, যোগ্য আমন্ত্রিত চিকিৎসক থাকলে ফ্রিতে ৪৭৫ টাকা ও পেইড পরিকল্পনায় ৪৫০ টাকা। অর্থাৎ প্রতি পরিশোধিত মাসে একটি পরামর্শে সদস্যপদে ২৫ টাকা, আর যাচাইকৃত সংযোগে একবার আমন্ত্রণে ২৫ টাকা — মোট সর্বোচ্চ ৫০ টাকা। এখনো ছাড় নেওয়া যায় না।",
          ))}</p>
        </div>
      </div>
      <div className="mt-5 grid gap-3" id="plans-faq">
        <h3 className="text-lg font-semibold">{t(copy("Questions about plans", "পরিকল্পনা নিয়ে প্রশ্ন"))}</h3>
        {[
          [copy("Do I have to pay for essential care?", "অপরিহার্য যত্নের জন্য টাকা দিতে হবে?"),
           copy("No. Safety information, urgent help, accessibility, essential records, report review, the basic visit plan and export stay free on every plan. Membership sells optional organization and convenience, never medical accuracy or priority care.",
                "না। সুরক্ষার তথ্য, জরুরি সাহায্য, ব্যবহার-পছন্দ, অপরিহার্য রেকর্ড, রিপোর্ট পর্যালোচনা, প্রাথমিক সাক্ষাৎ পরিকল্পনা ও রপ্তানি সব পরিকল্পনায় ফ্রি। সদস্যপদে বিক্রি হয় ঐচ্ছিক গোছানো ও সুবিধা, চিকিৎসার নির্ভুলতা বা অগ্রাধিকার নয়।")],
          [copy("What happens in the Try Plus demo?", "প্লাস ডেমোতে কী হয়?"),
           copy("Every signed-in mother can activate a short no-charge demo, use the custom visit organizer, and return to Free at any time. No payment method, no subscription, no automatic renewal. Layouts stay readable and exportable on Free.",
                "সাইন-ইন করা প্রতিটি মা স্বল্প সময়ের বিনামূল্যের ডেমো চালু করে নিজের মতো সাক্ষাৎ সংগঠক ব্যবহার করতে পারেন, আর যেকোনো সময় ফ্রি পরিকল্পনায় ফিরতে পারেন। পেমেন্ট পদ্ধতি নেই, সাবস্ক্রিপশন নেই, স্বয়ংক্রিয় নবায়ন নেই। ফ্রিতেও ছক পড়া ও রপ্তানি করা যাবে।")],
          [copy("Can I bring my own doctor?", "নিজের চিকিৎসককে আনতে পারি?"),
           copy("Yes, voluntarily and free: copy the generic invitation link from Bondhon and share it yourself. Nothing is sent automatically and no health data is in the link. Your doctor applies, is reviewed, and only sees records you separately consent to share.",
                "হ্যাঁ, স্বেচ্ছায় ও বিনামূল্যে: বন্ধন থেকে সাধারণ আমন্ত্রণ লিংক কপি করে নিজে পাঠান। নিজে থেকে কিছু পাঠানো হয় না, লিংকে স্বাস্থ্যের তথ্য থাকে না। চিকিৎসক আবেদন করবেন, যাচাই হবে, আর শুধু আপনার আলাদা সম্মতি দেওয়া রেকর্ডই দেখতে পাবেন।")],
          [copy("Does paying make a doctor approved?", "টাকা দিলে চিকিৎসক অনুমোদিত হন?"),
           copy("No. Doctor approval follows credential review. Doctor Pro only adds administrative templates; it never sells privileged access, queue priority, ranking or referrals.",
                "না। চিকিৎসক অনুমোদন হয় যোগ্যতা যাচাইয়ের পর। ডাক্তার প্রোতে শুধু প্রশাসনিক ছক বাড়ে; বিশেষ প্রবেশ, সারিতে অগ্রাধিকার, র‍্যাংকিং বা রেফারেল বিক্রি হয় না।")],
        ].map(([question, answer]) => <details key={question.en} className="rounded-card border border-pro-border bg-pro-surface p-4">
          <summary className="cursor-pointer font-semibold">{t(question)}</summary>
          <p className="mt-2">{t(answer)}</p>
        </details>)}
      </div>
      <div className="mt-5 grid gap-2" id="pricing-terms">
        <h3 className="text-lg font-semibold">{t(copy("Pricing terms", "মূল্যের শর্ত"))}</h3>
        <p>{t(copy(
          "All prices are proposed for a future launch and are not validated yet. No payment is taken today, there is no checkout, and the no-charge demo is not a subscription. Prepaid passes would show the full price first, with the monthly equivalent only for comparison. Gift of Care is a future add-on preview for six- or twelve-month passes, not a seventh plan, and cannot be bought or redeemed yet.",
          "সব মূল্য ভবিষ্যৎ চালুর জন্য প্রস্তাবিত এবং এখনো যাচাই হয়নি। আজ কোনো টাকা নেওয়া হয় না, কেনার ব্যবস্থা নেই, আর বিনামূল্যের ডেমো সাবস্ক্রিপশন নয়। প্রিপেইড পাসে পূর্ণ মূল্য আগে দেখানো হবে, মাসিক সমতুল্য শুধু তুলনার জন্য। যত্নের উপহার ছয় বা বারো মাসের পাসের ভবিষ্যৎ বাড়তি সুবিধার পূর্বরূপ, সপ্তম পরিকল্পনা নয়, আর এখনো কেনা বা ব্যবহার করা যায় না।",
        ))}</p>
      </div>
      <p className="plan-guarantee">{t(copy(
        "Always free: essential maternal care, emergency guidance, accessibility preferences, essential records, basic report review and export, and consent controls. Membership does not change clinical verification or record access.",
        "সবসময় ফ্রি: অপরিহার্য মাতৃযত্ন, জরুরি নির্দেশনা, ব্যবহার-পছন্দ, অপরিহার্য রেকর্ড, প্রাথমিক রিপোর্ট পর্যালোচনা ও রপ্তানি এবং সম্মতি নিয়ন্ত্রণ। সদস্যপদে চিকিৎসকের যাচাই বা রেকর্ড দেখার অনুমতি বদলায় না।",
      ))}</p>
    </div>
    <AppDialog open={preview !== null} onClose={() => setPreview(null)} labelledBy="plan-preview-title"
      returnFocusTo={preview?.trigger} className="plan-preview" bare>
      {preview && <div>
        <Button autoFocus variant="secondary" onClick={() => setPreview(null)}>{t(copy("Close preview", "পূর্বরূপ বন্ধ করুন"))}</Button>
        <h2 id="plan-preview-title">{t(preview.plan.cta)}</h2>
        <p>{t(copy("Proposed commercial terms. No payment is collected today, there is no automatic renewal, and you can return to Free at any time. Every signed-in account can confirm a short, no-charge demo below — it is not a subscription and no charge will be made.", "ভবিষ্যৎ চালুর প্রস্তাবিত মূল্য। আজ কোনো টাকা নেওয়া হয় না, স্বয়ংক্রিয় নবায়ন নেই, আর যেকোনো সময় ফ্রি পরিকল্পনায় ফিরতে পারবেন। সাইন-ইন করা প্রতিটি অ্যাকাউন্ট নিচে স্বল্প সময়ের বিনামূল্যের ডেমো চালু করতে পারে — এটি সাবস্ক্রিপশন নয়, কোনো টাকা কাটা হবে না।"))}</p>
        <PlanPrice plan={preview.plan} />
        <p>{preview.plan.audience === "doctor" ? t(copy(
          "The private administrative template library is available during the Doctor Pro demo. Payment or a demo never grants doctor approval: approval follows credential review, and patient-record access always needs the mother's separate consent. Nonclinical filters and reminders are planned for later.",
          "ডক্টর প্রো ডেমোতে ব্যক্তিগত প্রশাসনিক ছকের তালিকা পাওয়া যায়। টাকা বা ডেমোতে ডাক্তার অনুমোদন পাওয়া যায় না: অনুমোদন হয় যোগ্যতা যাচাইয়ের পর, আর রোগীর রেকর্ড দেখতে সবসময় মায়ের আলাদা সম্মতি লাগে। চিকিৎসার বাইরের ফিল্টার ও মনে করিয়ে দেওয়া পরের পরিকল্পনায় আছে।",
        )) : t(copy(
          "The Poth Plus personal organizer is available during the demo: choose your existing questions, reorder them, name the layout, preview and print. Essential care stays free, and layouts stay readable and exportable after returning to Free. In Account, the free Care Benefits simulator illustrates future savings. Funded discounts and redemption are unavailable.",
          "ডেমোতে পথ প্লাসের ব্যক্তিগত সংগঠক পাওয়া যায়: নিজের প্রশ্ন বেছে নিন, ক্রম সাজান, ছকের নাম দিন, পূর্বরূপ দেখুন ও ছাপুন। অপরিহার্য যত্ন ফ্রি থাকবে, আর ফ্রি পরিকল্পনায় ফিরলেও ছক পড়া ও রপ্তানি করা যাবে। অ্যাকাউন্টে ফ্রি কেয়ার বেনিফিটের হিসাবে ভবিষ্যতে সম্ভাব্য সাশ্রয় দেখতে পারেন। অর্থায়িত ছাড় নেওয়ার সুবিধা এখন নেই।",
        ))}</p>
        <MembershipControls key={preview.plan.id} audience={preview.plan.audience} initialPlan={preview.plan} locale={locale} inPreview />
      </div>}
    </AppDialog>
  </section>;
}
