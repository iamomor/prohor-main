type Copy = Readonly<{ en: string; bn: string }>;
const copy = (en: string, bn: string): Copy => ({ en, bn });

export type PricingAudience = "mother" | "doctor";
export type PricingPlan = {
  id: "mother_free" | "mother_plus" | "care_pass" | "motherhood_pass" | "doctor_free" | "doctor_pro";
  audience: PricingAudience;
  name: Copy;
  price: number;
  durationMonths: number | null;
  billing: "forever" | "monthly" | "upfront";
  entitlement: "mother-essential" | "mother-premium" | "doctor-standard" | "doctor-admin";
  description: Copy;
  features: readonly Copy[];
  cta: Copy;
  featured: boolean;
} & (
  | { action: "registration"; href: string; availability: "existing-entry" }
  | { action: "preview"; availability: "planned" }
);

const plusPrice = 149;
const passFeatures = (duration: Copy) => [
  copy("All Mother Plus benefits", "মাদার প্লাসের সব সুবিধা"),
  duration,
  copy("Same premium benefits as Mother Plus", "মাদার প্লাসের সমান প্রিমিয়াম সুবিধা"),
  copy("Essential care stays free", "অপরিহার্য যত্ন ফ্রি থাকবে"),
];

// Commercial display data only. Entitlements are labels, not access checks.
export const pricingPlans: readonly PricingPlan[] = [
  {
    id: "mother_free", audience: "mother", name: copy("Mother Free", "মাদার ফ্রি"),
    price: 0, durationMonths: null, billing: "forever", entitlement: "mother-essential", featured: false,
    description: copy("Essential maternal care for every mother.", "প্রতিটি মায়ের জন্য অপরিহার্য মাতৃযত্ন।"),
    features: [
      copy("Essential maternal care", "অপরিহার্য মাতৃযত্ন"),
      copy("Safety information and emergency guidance", "সুরক্ষার তথ্য ও জরুরি নির্দেশনা"),
      copy("Accessibility preferences", "ব্যবহার-পছন্দ"),
      copy("Essential health records and report review", "অপরিহার্য স্বাস্থ্য রেকর্ড ও রিপোর্ট পর্যালোচনা"),
      copy("Basic visit planning and export", "সাক্ষাতের প্রাথমিক পরিকল্পনা ও রপ্তানি"),
    ],
    cta: copy("Continue free", "ফ্রি ব্যবহার শুরু করুন"),
    action: "registration", href: "/sign-up", availability: "existing-entry",
  },
  {
    id: "mother_plus", audience: "mother", name: copy("Mother Plus", "মাদার প্লাস"),
    price: plusPrice, durationMonths: 1, billing: "monthly", entitlement: "mother-premium", featured: true,
    description: copy("Additional organization and convenience for your care journey.", "আপনার যত্নের যাত্রা আরও সহজে গুছিয়ে রাখার সুবিধা।"),
    features: [
      copy("Everything in Mother Free", "মাদার ফ্রির সব সুবিধা"),
      copy("Custom visit organizer", "নিজের মতো সাক্ষাৎ গুছিয়ে রাখা"),
      copy("Reusable visit layouts", "আবার ব্যবহার করা যায় এমন সাক্ষাতের ছক"),
      copy("Custom question and section organization", "প্রশ্ন ও বিভাগ নিজের মতো সাজানো"),
      copy("Future consultation savings you can explore in the free Care Benefits simulator", "ভবিষ্যতে পরামর্শে সম্ভাব্য সাশ্রয় ফ্রি কেয়ার বেনিফিটের হিসাবে দেখুন"),
    ],
    cta: copy("Preview Mother Plus", "মাদার প্লাসের পূর্বরূপ দেখুন"), action: "preview", availability: "planned",
  },
  {
    id: "care_pass", audience: "mother", name: copy("Care Pass", "কেয়ার পাস"),
    price: 799, durationMonths: 6, billing: "upfront", entitlement: "mother-premium", featured: false,
    description: copy("Prepay for six months of Mother Plus.", "ছয় মাসের মাদার প্লাসের জন্য একবারে পরিশোধ।"),
    features: passFeatures(copy("Six-month membership", "ছয় মাসের সদস্যপদ")),
    cta: copy("Preview Care Pass", "কেয়ার পাসের পূর্বরূপ দেখুন"), action: "preview", availability: "planned",
  },
  {
    id: "motherhood_pass", audience: "mother", name: copy("Motherhood Pass", "মাদারহুড পাস"),
    price: 1499, durationMonths: 12, billing: "upfront", entitlement: "mother-premium", featured: false,
    description: copy("Prepay for twelve months of Mother Plus.", "বারো মাসের মাদার প্লাসের জন্য একবারে পরিশোধ।"),
    features: passFeatures(copy("Twelve-month membership", "বারো মাসের সদস্যপদ")),
    cta: copy("Preview Motherhood Pass", "মাদারহুড পাসের পূর্বরূপ দেখুন"), action: "preview", availability: "planned",
  },
  {
    id: "doctor_free", audience: "doctor", name: copy("Doctor Free", "ডাক্তার ফ্রি"),
    price: 0, durationMonths: null, billing: "forever", entitlement: "doctor-standard", featured: false,
    description: copy("Start with the standard provider workspace.", "সেবাদাতার সাধারণ কর্মক্ষেত্র দিয়ে শুরু করুন।"),
    features: [
      copy("Existing doctor onboarding", "ডাক্তার হিসেবে যোগ দেওয়ার বর্তমান প্রক্রিয়া"),
      copy("Consent-based care requests", "সম্মতিভিত্তিক যত্নের অনুরোধ"),
      copy("Standard provider workspace", "সেবাদাতার সাধারণ কর্মক্ষেত্র"),
      copy("Existing authorized clinical access", "বর্তমান অনুমোদিত ক্লিনিক্যাল অ্যাক্সেস"),
    ],
    cta: copy("Join as a doctor", "ডাক্তার হিসেবে যোগ দিন"),
    action: "registration", href: "/sign-up?next=%2Faccount", availability: "existing-entry",
  },
  {
    id: "doctor_pro", audience: "doctor", name: copy("Doctor Pro", "ডাক্তার প্রো"),
    price: 599, durationMonths: 1, billing: "monthly", entitlement: "doctor-admin", featured: false,
    description: copy("More ways to organize administrative work.", "প্রশাসনিক কাজ গুছিয়ে রাখার আরও উপায়।"),
    features: [
      copy("Everything in Doctor Free", "ডাক্তার ফ্রির সব সুবিধা"),
      copy("Reusable administrative templates", "আবার ব্যবহার করা যায় এমন প্রশাসনিক ছক"),
      copy("Additional administrative organization", "প্রশাসনিক কাজ সাজানোর বাড়তি সুবিধা"),
      copy("Same clinical access and consent requirements", "ক্লিনিক্যাল অ্যাক্সেস ও সম্মতির নিয়ম একই"),
    ],
    cta: copy("Preview Doctor Pro", "ডাক্তার প্রোর পূর্বরূপ দেখুন"), action: "preview", availability: "planned",
  },
];

export function demoPlan(value: unknown) {
  return pricingPlans.find(plan => plan.id === value && plan.action === "preview");
}

export function membershipAccountPath(plan: PricingPlan) {
  return `/account?membership=${plan.id}#membership`;
}

export function prepaidTerms(plan: PricingPlan) {
  if (plan.billing !== "upfront" || !plan.durationMonths) return null;
  return {
    monthlyEquivalent: plan.price / plan.durationMonths,
    savings: plusPrice * plan.durationMonths - plan.price,
  };
}
