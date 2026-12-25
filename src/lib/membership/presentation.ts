import type { PricingAudience, PricingPlan } from "./catalog.ts";

type Locale = "en" | "bn";
type Benefit = { en: string; bn: string; availability: "available" | "demo" | "planned" };

// Display metadata only. Module authorization remains responsible for access.
export const membershipBenefits: Record<PricingAudience, readonly Benefit[]> = {
  mother: [
    { en: "Safety information and emergency guidance", bn: "সুরক্ষার তথ্য ও জরুরি নির্দেশনা", availability: "available" },
    { en: "Accessibility preferences and consent controls", bn: "ব্যবহার-পছন্দ ও সম্মতি নিয়ন্ত্রণ", availability: "available" },
    { en: "Essential health records and basic report review", bn: "অপরিহার্য স্বাস্থ্য রেকর্ড ও প্রাথমিক রিপোর্ট পর্যালোচনা", availability: "available" },
    { en: "Basic visit preparation and record export", bn: "সাক্ষাতের প্রাথমিক প্রস্তুতি ও রেকর্ড রপ্তানি", availability: "available" },
    { en: "Care Benefits simulator for proposed consultation savings", bn: "পরামর্শে প্রস্তাবিত সাশ্রয়ের কেয়ার বেনিফিট হিসাব", availability: "available" },
    { en: "Gift of Care sponsorship planner and proposal preview", bn: "যত্নের উপহারের পরিকল্পনা ও প্রস্তাবের পূর্বরূপ", availability: "available" },
    { en: "Custom visit organizer, reusable layouts and question organization", bn: "নিজের মতো সাক্ষাৎ, পুনর্ব্যবহারযোগ্য ছক ও প্রশ্ন সাজানোর সুবিধা", availability: "demo" },
    { en: "Funded consultation benefits, subject to future eligibility and funding", bn: "ভবিষ্যৎ যোগ্যতা ও অর্থায়ন সাপেক্ষে পরামর্শের খরচে সহায়তা", availability: "planned" },
    { en: "Funded membership gifting and recipient redemption", bn: "অর্থায়িত সদস্যপদ উপহার ও প্রাপকের তা ব্যবহারের সুবিধা", availability: "planned" },
  ],
  doctor: [
    { en: "Standard provider workspace and consent-based care requests", bn: "সেবাদাতার সাধারণ কর্মক্ষেত্র ও সম্মতিভিত্তিক যত্নের অনুরোধ", availability: "available" },
    { en: "Existing clinical access within provider approval and patient consent", bn: "সেবাদাতার অনুমোদন ও রোগীর সম্মতির আওতায় বর্তমান ক্লিনিক্যাল অ্যাক্সেস", availability: "available" },
    { en: "Reusable administrative templates", bn: "আবার ব্যবহার করা যায় এমন প্রশাসনিক ছক", availability: "demo" },
    { en: "Additional tools for nonclinical administrative work", bn: "চিকিৎসার বাইরের প্রশাসনিক কাজ গুছিয়ে রাখার বাড়তি টুল", availability: "planned" },
  ],
};

export function formatBdt(value: number, locale: Locale) {
  const number = new Intl.NumberFormat(locale === "bn" ? "bn-BD" : "en-BD", { maximumFractionDigits: 2 }).format(value);
  return locale === "bn" ? `${number} টাকা` : `BDT ${number}`;
}

export function commercialTerms(plan: PricingPlan, locale: Locale) {
  const price = formatBdt(plan.price, locale);
  if (plan.billing === "forever") return locale === "bn" ? `${price} · সবসময়` : `${price} · Forever`;
  if (plan.billing === "monthly") return locale === "bn" ? `প্রতি মাসে ${price}` : `${price} per month`;
  const months = new Intl.NumberFormat(locale === "bn" ? "bn-BD" : "en-BD").format(plan.durationMonths ?? 0);
  return locale === "bn" ? `${months} মাসের জন্য একবারে ${price}` : `${price} upfront for ${months} months`;
}
