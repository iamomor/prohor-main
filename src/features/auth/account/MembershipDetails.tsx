import type { PricingPlan } from "@/lib/membership/catalog";
import type { MembershipSummary } from "@/lib/membership/entitlements";
import { commercialTerms, formatBdt, membershipBenefits } from "@/lib/membership/presentation";
import { AppButton } from "@/components/ui/AppButton";

export function MembershipDetails({ plan, membership, locale }: {
  plan: PricingPlan;
  membership: MembershipSummary;
  locale: "en" | "bn";
}) {
  const t = (en: string, bn: string) => locale === "bn" ? bn : en;
  const date = new Intl.DateTimeFormat(locale === "bn" ? "bn-BD" : "en-BD", { dateStyle: "medium", timeStyle: "short" });
  const number = new Intl.NumberFormat(locale === "bn" ? "bn-BD" : "en-BD");
  const status = {
    active: t("Demo active", "ডেমো চালু"),
    expired: t("Demo expired", "ডেমোর মেয়াদ শেষ"),
    ended: t("Demo ended", "ডেমো শেষ হয়েছে"),
    free: t("Free", "ফ্রি"),
  }[membership.status];
  const benefits = membershipBenefits[plan.audience];

  return <div className="grid items-start gap-5 md:grid-cols-2">
      <section className="min-w-0 rounded-card bg-pro-surface p-[var(--pro-pad-card)]">
        <h3 className="font-semibold">{t("Current membership", "বর্তমান সদস্যপদ")}</h3>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <strong className="text-xl">{plan.name[locale]}</strong>
          <span className="rounded-pill border border-pro-border bg-pro-elevated px-3 py-1 text-sm font-semibold">{status}</span>
        </div>
        <dl className="mt-3 grid gap-2">
          <div>
            <dt className="font-medium">{plan.price ? t("Proposed commercial terms", "প্রস্তাবিত মূল্য ও মেয়াদ") : t("Price and duration", "মূল্য ও মেয়াদ")}</dt>
            <dd>{commercialTerms(plan, locale)}</dd>
          </div>
          {membership.demo && membership.startsAt && membership.expiresAt && <>
            <div>
              <dt className="font-medium">{t("Demo duration", "ডেমোর মেয়াদ")}</dt>
              <dd>{number.format(membership.demoHours)} {t("hours", "ঘণ্টা")}</dd>
            </div>
            <div><dt className="font-medium">{t("Demo started", "ডেমো শুরু")}</dt><dd><time dateTime={membership.startsAt}>{date.format(new Date(membership.startsAt))}</time></dd></div>
            <div><dt className="font-medium">{t("Demo ends", "ডেমো শেষ হবে")}</dt><dd><time dateTime={membership.expiresAt}>{date.format(new Date(membership.expiresAt))}</time></dd></div>
          </>}
        </dl>
        {(membership.status === "expired" || membership.status === "ended") &&
          <p className="mt-3">{t("Your demo allowance has been used. Your existing care and account tools remain available.", "আপনার ডেমোর সুযোগ ব্যবহার হয়ে গেছে। বর্তমান যত্ন ও অ্যাকাউন্টের সুবিধা ব্যবহার করতে পারবেন।")}</p>}
      </section>
    <section className="grid min-w-0 gap-3">
      <h3 className="font-semibold">{t("Your benefits", "আপনার সুবিধা")}</h3>
      <p className="text-pro-muted">{t("Existing features follow your account permissions.", "বর্তমান সুবিধাগুলো আপনার অ্যাকাউন্টের অনুমতির আওতায় পাওয়া যায়।")}</p>
      <div className="grid gap-3">
        {(["available", "planned"] as const).map(availability => <div key={availability}>
          <h4 className="font-semibold">{availability === "available" ? t("Available with existing permissions", "বর্তমান অনুমতিতে পাওয়া যায়") : t("Planned premium features", "ভবিষ্যতের প্রিমিয়াম সুবিধা")}</h4>
          <ul className="mt-2 list-disc space-y-1 ps-5">
            {benefits.filter(benefit => benefit.availability === availability).map(benefit => <li key={benefit.en}>{benefit[locale]}</li>)}
          </ul>
        </div>)}
      </div>
      {benefits.filter(benefit => benefit.availability === "demo").map(benefit => <div className="grid gap-1" key={benefit.en}>
        <h4 className="font-semibold">{t("Available during an eligible demo", "যোগ্য ডেমোতে পাওয়া যায়")}</h4>
        <p>{benefit[locale]}</p>
        <AppButton className="justify-self-start" variant="secondary" href={plan.audience === "doctor" ? "/provider/templates" : "/app/poth?tab=plan#personal-organizer"}>
          {plan.audience === "doctor" ? t("Open administrative templates", "প্রশাসনিক ছক খুলুন")
            : membership.entitlement === "mother-premium" ? t("Open personal organizer", "ব্যক্তিগত সংগঠক খুলুন") : t("Explore Poth Plus", "পথ প্লাস দেখুন")}
        </AppButton>
      </div>)}
    </section>
    <section className="min-w-0 rounded-card border border-pro-border p-[var(--pro-pad-card)] md:col-span-2">
      <h3 className="font-semibold">{t("Billing and payments", "বিল ও অর্থ পরিশোধ")}</h3>
      {membership.demo && <p className="mt-2 font-semibold">{t(
        `${formatBdt(0, locale)} charged for this demo.`, `এই ডেমোর জন্য নেওয়া হয়েছে ${formatBdt(0, locale)}।`,
      )}</p>}
      <p className="mt-2">{t(
        "Prices are proposed for a future launch. No payment method is required today and automatic renewal is off.",
        "মূল্যগুলো ভবিষ্যৎ চালুর জন্য প্রস্তাবিত। আজ কোনো পেমেন্ট পদ্ধতি লাগবে না এবং স্বয়ংক্রিয় নবায়ন বন্ধ।",
      )}</p>
      <p className="mt-2">{t("Payments and subscription management are planned for a future release.", "অর্থ পরিশোধ ও সাবস্ক্রিপশন ব্যবস্থাপনা ভবিষ্যতের পরিকল্পনায় আছে।")}</p>
    </section>
  </div>;
}
