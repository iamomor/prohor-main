import { prepaidTerms, pricingPlans } from "./catalog.ts";
import { formatBdt } from "./presentation.ts";

type Locale = "en" | "bn";
type Copy = Readonly<Record<Locale, string>>;

export const giftPath = "/gift-of-care";
// Gift of Care sponsors a six- or twelve-month pass only (Blueprint p07);
// the monthly Mother Plus plan is not a gift option.
export const giftPlans = pricingPlans.filter(plan => plan.entitlement === "mother-premium" && plan.billing === "upfront");
export const giftLimits = { name: 60, message: 240 } as const;
export const giftRelationships = {
  family: { en: "Family member", bn: "পরিবারের সদস্য" },
  partner: { en: "Partner", bn: "জীবনসঙ্গী" },
  friend: { en: "Friend", bn: "বন্ধু" },
  other: { en: "Other", bn: "অন্য সম্পর্ক" },
  private: { en: "Prefer not to say", bn: "বলতে চাই না" },
} satisfies Record<string, Copy>;

export const giftDisclosure = {
  en: "Illustrative gift proposal at a proposed, unvalidated price. Not purchased, funded or redeemable. The recipient would accept or decline, and gifting gives no access to records.",
  bn: "প্রস্তাবিত ও যাচাই-না-হওয়া দামে উপহারের একটি নমুনা প্রস্তাব। এটি কেনা হয়নি, অর্থায়ন করা হয়নি এবং ব্যবহার করে সদস্যপদ চালু করা যাবে না। প্রাপক গ্রহণ বা প্রত্যাখ্যান করতে পারবেন, আর উপহার দিলে রেকর্ড দেখার অনুমতি পাওয়া যাবে না।",
} as const;

export type GiftDraft = { planId: string; recipient: string; sponsor: string; relationship: string; message: string };

export const initialGiftDraft: GiftDraft = {
  planId: giftPlans[0].id,
  recipient: "",
  sponsor: "",
  relationship: "",
  message: "",
};

export function giftTerms(planId: string, locale: Locale) {
  const plan = giftPlans.find(candidate => candidate.id === planId);
  if (!plan?.durationMonths) return null;
  const months = new Intl.NumberFormat(locale === "bn" ? "bn-BD" : "en-BD").format(plan.durationMonths);
  return {
    plan,
    duration: locale === "en" ? `${months} ${plan.durationMonths === 1 ? "month" : "months"}` : `${months} মাস`,
    price: formatBdt(plan.price, locale),
    savings: prepaidTerms(plan)?.savings ?? 0,
  };
}

export function giftProposal(draft: GiftDraft, locale: Locale) {
  const terms = giftTerms(draft.planId, locale);
  const { recipient, sponsor, relationship, message } = draft;
  if (!terms || recipient.length > giftLimits.name || sponsor.length > giftLimits.name ||
    message.length > giftLimits.message || (relationship && !Object.hasOwn(giftRelationships, relationship))) return null;
  const label = (en: string, bn: string) => locale === "en" ? en : bn;
  const details: [string, string][] = [
    [label("Proposed membership", "প্রস্তাবিত সদস্যপদ"), terms.plan.name[locale]],
    [label("Proposed duration", "প্রস্তাবিত মেয়াদ"), terms.duration],
    [label("Illustrative sponsorship cost", "পৃষ্ঠপোষকতার উদাহরণমূলক খরচ"), terms.price],
    [label("For", "যাঁর জন্য"), recipient.trim()],
    [label("From", "যাঁর পক্ষ থেকে"), sponsor.trim()],
    [label("Relationship", "সম্পর্ক"), relationship ? giftRelationships[relationship as keyof typeof giftRelationships][locale] : ""],
  ];
  const populated = details.filter(([, value]) => value);
  const heading = label("Gift of Care", "যত্নের উপহার");
  return {
    heading,
    details: populated,
    message: message.trim(),
    text: [
      `PROHOR | প্রহর · ${heading}`,
      giftDisclosure[locale],
      "",
      ...populated.map(([key, value]) => `${key}: ${value}`),
      ...(message.trim() ? ["", label("Personal message", "ব্যক্তিগত বার্তা"), message.trim()] : []),
    ].join("\n"),
  };
}
