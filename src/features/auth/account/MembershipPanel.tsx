"use client";

import { AppCard } from "@/components/ui/AppCard";
import { AppButton } from "@/components/ui/AppButton";
import { useLanguage } from "@/i18n/use-language";
import { demoPlan, type PricingAudience } from "@/lib/membership/catalog";
import { giftPath } from "@/lib/membership/gift-of-care";
import { MembershipControls } from "./MembershipControls";

export function MembershipPanel({ account, audiences, selection }: { account: string; audiences: PricingAudience[]; selection?: string }) {
  const { language, t } = useLanguage();
  const plan = demoPlan(selection);
  const visible = [...new Set(plan ? [plan.audience, ...audiences] : audiences)];
  return visible.map((audience, index) => {
    const id = index === 0 ? "membership" : `membership-${audience}`;
    return <AppCard key={audience} as="section" className="mt-6 grid gap-3" aria-labelledby={id}>
      <h2 id={id} className="text-xl font-semibold">{audience === "mother"
        ? t({ en: "Mother membership", bn: "মায়ের সদস্যপদ" })
        : t({ en: "Doctor membership", bn: "ডাক্তার সদস্যপদ" })}</h2>
      {index === 0 && <AppButton href={giftPath} variant="secondary" className="justify-self-start">
        {t({ en: "Explore Gift of Care", bn: "যত্নের উপহার দেখুন" })}
      </AppButton>}
      <MembershipControls key={`${account}:${audience}:${plan?.id ?? ""}`} account={account} audience={audience} initialPlan={plan?.audience === audience ? plan : undefined} locale={language} />
    </AppCard>;
  });
}
