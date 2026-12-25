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

function PlanCard({ plan, onPreview }: { plan: PricingPlan; onPreview: (plan: PricingPlan, trigger: HTMLButtonElement) => void }) {
  const { t } = useHome();
  return <article className="plan-card" data-featured={plan.featured || undefined} data-plan={plan.id} aria-labelledby={`plan-${plan.id}`}>
    <h3 id={`plan-${plan.id}`}>{t(plan.name)}</h3>
    <PlanPrice plan={plan} />
    <p>{t(plan.description)}</p>
    <ul className="plan-features" role="list">
      {plan.features.map(feature => <li key={feature.en}><Check size={16} aria-hidden="true" /><span>{t(feature)}</span></li>)}
    </ul>
    <div className="plan-action">
      {plan.action === "registration"
        ? <Button href={plan.href} variant={plan.audience === "doctor" ? "primary" : "secondary"}>{t(plan.cta)}</Button>
        : <Button variant={plan.featured ? "primary" : "secondary"} aria-haspopup="dialog" onClick={event => onPreview(plan, event.currentTarget)}>{t(plan.cta)}</Button>}
    </div>
  </article>;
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
          <h2 id="plans-title">{t(copy("Free where it matters. ", "যেখানে দরকার, সেখানে ফ্রি। "))}<em>{t(copy("Honest about the rest.", "বাকিটা নিয়ে স্পষ্ট।"))}</em></h2>
        </div>
        <p>{t(copy("Explore plans for mothers and doctors. Paid memberships are planned for extra organization and convenience.", "মা ও ডাক্তারদের পরিকল্পনা দেখুন। কাজ আরও সহজে গুছিয়ে রাখার জন্য ভবিষ্যতে পেইড সদস্যপদ চালুর পরিকল্পনা আছে।"))}</p>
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
        {audience === id && <div className={`plan-grid plan-grid-${id}`}>
          {pricingPlans.filter(plan => plan.audience === id).map(plan => <PlanCard key={plan.id} plan={plan}
            onPreview={(plan, trigger) => setPreview({ plan, trigger })} />)}
        </div>}
      </div>)}
      <div className="mt-5 flex flex-wrap items-center justify-between gap-4 rounded-card border border-pro-border bg-pro-surface p-4 sm:px-6" id="gift-of-care-entry">
        <div className="min-w-0">
          <h3 className="text-lg font-semibold">{t(copy("Gift of Care", "যত্নের উপহার"))}</h3>
          <p>{t(copy("Preview a future membership sponsorship in BDT. No payment is collected.",
            "ভবিষ্যতে সদস্যপদের খরচ বহনের একটি প্রস্তাব টাকায় দেখুন। কোনো অর্থ নেওয়া হয় না।"))}</p>
        </div>
        <Button href={giftPath} variant="secondary">{t(copy("Explore Gift of Care", "যত্নের উপহার দেখুন"))}</Button>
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
        <p>{t(copy("Proposed commercial terms. No payment is collected. Eligible accounts can confirm a short, no-charge demo.", "ভবিষ্যৎ চালুর প্রস্তাবিত মূল্য। কোনো টাকা নেওয়া হয় না। যোগ্য অ্যাকাউন্ট স্বল্প সময়ের বিনামূল্যের ডেমো চালু করতে পারে।"))}</p>
        <PlanPrice plan={preview.plan} />
        <p>{preview.plan.audience === "doctor" ? t(copy(
          "The private administrative template library is available during an eligible Doctor Pro demo. Doctor approval and patient-record access follow the existing verification and consent process.",
          "যোগ্য ডক্টর প্রো ডেমোতে ব্যক্তিগত প্রশাসনিক ছকের তালিকা পাওয়া যায়। ডাক্তার অনুমোদন ও রোগীর রেকর্ড দেখার জন্য বর্তমান যাচাই ও সম্মতির প্রক্রিয়া প্রযোজ্য।",
        )) : t(copy(
          "The Poth Plus personal organizer is available during an eligible demo. Essential care stays free. In Account, the free Care Benefits simulator illustrates future savings. Funded discounts and redemption are unavailable.",
          "যোগ্য ডেমোতে পথ প্লাসের ব্যক্তিগত সংগঠক পাওয়া যায়। অপরিহার্য যত্ন ফ্রি থাকবে। অ্যাকাউন্টে ফ্রি কেয়ার বেনিফিটের হিসাবে ভবিষ্যতে সম্ভাব্য সাশ্রয় দেখতে পারেন। অর্থায়িত ছাড় নেওয়ার সুবিধা এখন নেই।",
        ))}</p>
        <MembershipControls key={preview.plan.id} audience={preview.plan.audience} initialPlan={preview.plan} locale={locale} inPreview />
      </div>}
    </AppDialog>
  </section>;
}
