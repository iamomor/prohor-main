"use client";

import { useEffect, useState } from "react";
import { AppButton } from "@/components/ui/AppButton";
import { AppCard } from "@/components/ui/AppCard";
import { invitationFetch, invitationsResponse } from "@/features/bondhon/doctor-invitation";
import { calculateCareBenefits, careAssumptions, motherPlans, parseConsultationCount, parseConsultationFee } from "@/lib/membership/care-benefits";
import type { MembershipSummary } from "@/lib/membership/entitlements";
import { commercialTerms, formatBdt } from "@/lib/membership/presentation";

const initialFee = String(careAssumptions.fee / 100);
const initialCount = String(careAssumptions.defaultVisits);
const control = "pro-input w-full min-w-0 min-h-12 rounded-control border border-pro-control-border bg-pro-elevated px-3 py-2";

export function CareBenefits({ account, membership, locale }: {
  account: string;
  membership: MembershipSummary | null;
  locale: "en" | "bn";
}) {
  const t = (en: string, bn: string) => locale === "bn" ? bn : en;
  const [planId, setPlanId] = useState("mother_free");
  const [fee, setFee] = useState(initialFee);
  const [visits, setVisits] = useState(initialCount);
  const [invitation, setInvitation] = useState(false);
  const [announcement, setAnnouncement] = useState("");
  const [progress, setProgress] = useState<{ account: string; pending: number; accepted: number }>();
  const confirmedAccount = membership ? account : null;

  useEffect(() => {
    if (!confirmedAccount) return;
    let current = true;
    void invitationFetch(confirmedAccount).then(({ status, data }) => {
      const parsed = invitationsResponse.safeParse(data);
      if (current && status === 200 && parsed.success) {
        setProgress({
          account: confirmedAccount,
          pending: parsed.data.invitations.filter(item => item.status === "pending").length,
          accepted: parsed.data.invitations.filter(item => item.status === "accepted").length,
        });
      } else if (current) setProgress(undefined);
    }).catch(() => { if (current) setProgress(undefined); });
    return () => { current = false; };
  }, [confirmedAccount]);

  const feeMinor = parseConsultationFee(fee);
  const count = parseConsultationCount(visits);
  const result = feeMinor === null || count === null ? null : calculateCareBenefits(feeMinor, count, planId, invitation);
  const money = (minor: number, months = 1) => formatBdt(minor / (100 * months), locale);
  const number = new Intl.NumberFormat(locale === "bn" ? "bn-BD" : "en-BD");
  const inputNumber = new Intl.NumberFormat(locale === "bn" ? "bn-BD" : "en-BD", { useGrouping: false });
  const currentPlan = motherPlans.find(plan => plan.id === membership?.planId);

  function announce(estimate = result) {
    setAnnouncement(estimate ? t(
      `Estimated mother payment per consultation: ${money(estimate.payment)}. Simulated savings: ${money(estimate.savings)}.`,
      `প্রতি পরামর্শে মায়ের আনুমানিক পরিশোধ ${money(estimate.payment)}। উদাহরণমূলক সাশ্রয় ${money(estimate.savings)}।`,
    ) : t("Enter a valid fee and consultation count to see estimates.", "আনুমানিক হিসাব দেখতে সঠিক ফি ও পরামর্শের সংখ্যা লিখুন।"));
  }

  function reset() {
    setPlanId("mother_free"); setFee(initialFee); setVisits(initialCount); setInvitation(false);
    setAnnouncement(t("Assumptions reset to their defaults.", "হিসাবের শর্ত আগের মতো হয়েছে।"));
  }

  const consultationRows = result && [
    [t("Illustrative doctor gross fee", "ডাক্তারের উদাহরণমূলক মোট ফি"), money(result.fee)],
    [t("Simulated membership savings", "সদস্যপদে উদাহরণমূলক সাশ্রয়"), money(result.membership)],
    [t("Simulated invitation savings", "আমন্ত্রণে উদাহরণমূলক সাশ্রয়"), money(result.invitation)],
    [t("Total simulated savings", "মোট উদাহরণমূলক সাশ্রয়"), money(result.savings)],
  ];
  const monthlyRows = result && [
    [t("Consultations before any benefits", "কোনো সুবিধা ছাড়া পরামর্শের খরচ"), money(result.monthly.gross)],
    [t("Simulated membership savings", "সদস্যপদে উদাহরণমূলক সাশ্রয়"), money(result.monthly.membership)],
    [t("Simulated invitation savings", "আমন্ত্রণে উদাহরণমূলক সাশ্রয়"), money(result.monthly.invitation)],
    [t("Total simulated consultation savings", "পরামর্শে মোট উদাহরণমূলক সাশ্রয়"), money(result.monthly.savings)],
    [t("Consultations after simulated benefits", "উদাহরণমূলক সুবিধার পর পরামর্শের খরচ"), money(result.monthly.consultation)],
    [result.plan.billing === "upfront" ? t("Membership cost, monthly equivalent", "সদস্যপদের খরচ, মাসিক সমতুল্য") : t("Monthly membership cost", "মাসিক সদস্যপদের খরচ"), money(result.monthly.price, result.months)],
    [t("Combined monthly spending", "মোট আনুমানিক মাসিক খরচ"), money(result.monthly.combined, result.months)],
    [t("Mother Free with the same assumptions", "একই ধরে নেওয়া শর্তে মাদার ফ্রি"), money(result.monthly.freeConsultation)],
    [t("Additional savings from membership", "শুধু সদস্যপদ থেকে বাড়তি সাশ্রয়"), money(result.monthly.extraSavings)],
    [t("Net membership cost after additional savings", "বাড়তি সাশ্রয়ের পর সদস্যপদের নিট খরচ"), money(result.monthly.netPrice, result.months)],
  ];

  return <AppCard as="section" aria-labelledby="care-benefits" className="grid min-w-0 gap-5">
    <header className="grid gap-2">
      <h3 id="care-benefits" tabIndex={-1} className="scroll-mt-32 text-xl font-semibold">{t("Care Benefits", "কেয়ার বেনিফিট")}</h3>
      <p>{t("Explore potential consultation savings using illustrative fees and proposed plans. Available to Free and premium mothers.", "উদাহরণমূলক ফি ও প্রস্তাবিত পরিকল্পনা দিয়ে পরামর্শের খরচে সম্ভাব্য সাশ্রয় দেখুন। ফ্রি ও প্রিমিয়াম সদস্যরা এটি ব্যবহার করতে পারেন।")}</p>
      <p className="rounded-control bg-pro-surface p-3 font-semibold">{t("Simulation only. Actual discounts, payments and provider settlement are unavailable.", "শুধু অনুকরণ। প্রকৃত ছাড়, অর্থ পরিশোধ ও ডাক্তারের পাওনা মেটানোর সুবিধা এখন নেই।")}</p>
      <p>{t(
        "How the proposed benefit would work: 25 taka membership saving on one discounted consultation per paid membership month, plus 25 taka invitation saving once per verified doctor connection — 50 taka total cap per consultation. Extra consultations in the month are at the full fee. The doctor would receive the agreed fee and PROHOR would fund the subsidy; if the subsidy budget is exhausted, no discount applies and that is explained before booking. Essential care is never gated by this benefit.",
        "প্রস্তাবিত সুবিধাটি যেভাবে কাজ করবে: প্রতি পরিশোধিত সদস্য-মাসে একটি ছাড়ের পরামর্শে সদস্যপদে ২৫ টাকা, আর যাচাইকৃত ডাক্তার-সংযোগে একবার আমন্ত্রণে ২৫ টাকা — প্রতি পরামর্শে মোট সর্বোচ্চ ৫০ টাকা। মাসের বাকি পরামর্শে পুরো ফি লাগবে। ডাক্তার সম্মত ফি পাবেন, ভর্তুকি দেবে প্রহর; ভর্তুকির বাজেট শেষ হলে ছাড় মিলবে না এবং বুকিংয়ের আগেই তা জানানো হবে। অপরিহার্য যত্ন এই সুবিধার ওপর নির্ভর করে না।",
      )}</p>
      <p className="text-pro-muted">
        {currentPlan ? <>
          {t("Current account membership", "অ্যাকাউন্টের বর্তমান সদস্যপদ")} · {currentPlan.name[locale]}
          {membership?.expiresAt && <> · {t("No-charge demo ends", "বিনামূল্যের ডেমো শেষ হবে")} <time dateTime={membership.expiresAt}>
            {new Intl.DateTimeFormat(locale === "bn" ? "bn-BD" : "en-BD", { dateStyle: "medium", timeStyle: "short" }).format(new Date(membership.expiresAt))}
          </time></>}
        </> : t("Account membership could not be confirmed yet. You can still use the simulator.", "অ্যাকাউন্টের সদস্যপদ এখনো নিশ্চিত করা যায়নি। তবু হিসাবটি ব্যবহার করতে পারবেন।")}
      </p>
    </header>
    <div className="grid items-start gap-5 lg:grid-cols-2">
      <fieldset className="grid min-w-0 gap-4">
        <legend className="mb-2 font-semibold">{t("Simulation assumptions", "হিসাবের জন্য ধরে নেওয়া শর্ত")}</legend>
        <label className="grid gap-1">
          {t("Hypothetical membership plan", "ধরে নেওয়া সদস্যপদ")}
          <select className={control} value={planId} onChange={event => {
            const selected = event.target.value;
            setPlanId(selected);
            announce(feeMinor === null || count === null ? null : calculateCareBenefits(feeMinor, count, selected, invitation));
          }}>
            {motherPlans.map(plan => <option key={plan.id} value={plan.id}>{plan.name[locale]}</option>)}
          </select>
        </label>
        <div className="grid gap-1">
          <label htmlFor="care-benefits-fee">{t("Illustrative consultation fee (BDT)", "উদাহরণমূলক পরামর্শ ফি (টাকা)")}</label>
          <input id="care-benefits-fee" className={control} type="text" inputMode="decimal" autoComplete="off" maxLength={16}
            value={fee} onChange={event => setFee(event.target.value)} onBlur={() => announce()} aria-invalid={feeMinor === null} aria-describedby="care-benefits-fee-hint" />
          <p id="care-benefits-fee-hint" className={feeMinor === null ? "text-pro-danger" : "text-pro-muted"}>
            {feeMinor === null && t("Enter a valid fee. ", "সঠিক ফি লিখুন। ")}
            {t(
              `Use ${inputNumber.format(0)} to ${inputNumber.format(careAssumptions.maxFee / 100)} in BDT, with up to two decimal places and no grouping separators.`,
              `${inputNumber.format(0)} থেকে ${inputNumber.format(careAssumptions.maxFee / 100)} টাকা লিখুন। দশমিকের পরে সর্বোচ্চ দুই অঙ্ক দিন, সংখ্যা ভাগ করতে কমা দেবেন না।`,
            )}
          </p>
        </div>
        <div className="grid gap-1">
          <label htmlFor="care-benefits-visits">{t("Illustrative consultations per month", "মাসে উদাহরণমূলক পরামর্শের সংখ্যা")}</label>
          <input id="care-benefits-visits" className={control} type="text" inputMode="numeric" autoComplete="off" maxLength={4}
            value={visits} onChange={event => setVisits(event.target.value)} onBlur={() => announce()} aria-invalid={count === null} aria-describedby="care-benefits-visits-hint" />
          <p id="care-benefits-visits-hint" className={count === null ? "text-pro-danger" : "text-pro-muted"}>
            {t(`Enter a whole number from 0 to ${number.format(careAssumptions.maxVisits)}. Only one consultation per month can carry the simulated saving. Consult based on medical need.`,
              `০ থেকে ${number.format(careAssumptions.maxVisits)} পর্যন্ত পূর্ণসংখ্যা লিখুন। মাসে একটি পরামর্শেই উদাহরণমূলক সাশ্রয় ধরা হয়। চিকিৎসার প্রয়োজন অনুযায়ী পরামর্শ নিন।`)}
          </p>
        </div>
        <label className="flex min-h-12 items-center gap-3">
          <input type="checkbox" className="size-5 shrink-0 accent-pro-primary focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-pro-focus"
            checked={invitation} onChange={event => {
              const checked = event.target.checked;
              setInvitation(checked);
              announce(feeMinor === null || count === null ? null : calculateCareBenefits(feeMinor, count, planId, checked));
            }} aria-describedby="care-benefits-invitation-note" />
          {t("Include a hypothetical eligible invitation benefit", "যোগ্য আমন্ত্রণের সুবিধা ধরে হিসাব করুন")}
        </label>
        <p id="care-benefits-invitation-note" className="text-pro-muted">
          {t("Invitation progress and doctor verification do not establish funding. Anyone using this simulator can explore the assumption.", "আমন্ত্রণের অগ্রগতি বা ডাক্তারের যাচাই অর্থায়নের প্রমাণ নয়। এই হিসাব ব্যবহার করে যে কেউ শর্তটি পরীক্ষা করতে পারেন।")}
        </p>
        {progress && progress.account === confirmedAccount && <p className="text-pro-muted">
          {t(
            `Your Bondhon invitations: ${number.format(progress.pending)} pending, ${number.format(progress.accepted)} accepted.`,
            `বন্ধনে আপনার আমন্ত্রণ: ${number.format(progress.pending)}টি অপেক্ষায়, ${number.format(progress.accepted)}টি গৃহীত।`,
          )}
        </p>}
        <AppButton variant="secondary" className="justify-self-start" onClick={reset}>{t("Reset assumptions", "হিসাবের শর্ত আগের মতো করুন")}</AppButton>
      </fieldset>
      {result && consultationRows ? <section aria-labelledby="care-benefits-per-visit" className="grid min-w-0 gap-3 rounded-card bg-pro-surface p-[var(--pro-pad-card)]">
        <h4 id="care-benefits-per-visit" className="font-semibold">{t("Per consultation", "প্রতি পরামর্শে")}</h4>
        <p className="grid gap-1">
          <span>{t("Estimated mother payment", "মায়ের আনুমানিক পরিশোধ")}</span>
          <strong className="text-3xl font-semibold tabular-nums">{money(result.payment)}</strong>
        </p>
        <Breakdown rows={consultationRows} />
      </section> : <p className="rounded-card bg-pro-surface p-4">{t("Enter a valid fee and consultation count to see estimates.", "আনুমানিক হিসাব দেখতে সঠিক ফি ও পরামর্শের সংখ্যা লিখুন।")}</p>}
    </div>
    <p className="sr-only" role="status">{announcement}</p>
    {result && monthlyRows && <section aria-labelledby="care-benefits-monthly" className="grid min-w-0 gap-3 border-t border-pro-border pt-4">
      <h4 id="care-benefits-monthly" className="font-semibold">{t("Monthly comparison", "মাসিক তুলনা")}</h4>
      <p><strong>{result.plan.name[locale]}</strong> · {commercialTerms(result.plan, locale)} · {t("Proposed commercial terms", "ভবিষ্যতের প্রস্তাবিত মূল্য ও মেয়াদ")}</p>
      {result.plan.billing === "upfront" && <p>{t("The monthly equivalent is for comparison. The proposed price is paid upfront.", "মাসিক সমতুল্য মূল্য শুধু তুলনার জন্য। প্রস্তাবিত মূল্য একবারে পরিশোধযোগ্য।")}</p>}
      <Breakdown rows={monthlyRows} />
      <p className="text-pro-muted">{t(
        "The Free comparison uses the same fee, number of consultations and invitation assumption. Simulated saving applies to one consultation per month only, capped at 50 taka in total. A negative net membership cost means the extra simulated savings exceed the proposed membership cost.",
        "ফ্রি পরিকল্পনার তুলনায় একই ফি, পরামর্শের সংখ্যা ও আমন্ত্রণের শর্ত ধরা হয়েছে। উদাহরণমূলক সাশ্রয় মাসে একটি পরামর্শেই প্রযোজ্য, মোট সর্বোচ্চ ৫০ টাকা। নিট সদস্যপদের খরচ ঋণাত্মক হলে বাড়তি উদাহরণমূলক সাশ্রয় প্রস্তাবিত সদস্যপদের খরচের চেয়ে বেশি।",
      )}</p>
    </section>}
  </AppCard>;
}

function Breakdown({ rows }: { rows: string[][] }) {
  return <dl className="divide-y divide-pro-border">
    {rows.map(([label, value]) => <div key={label} className="flex flex-wrap justify-between gap-x-4 gap-y-1 py-2">
      <dt>{label}</dt><dd className="font-semibold tabular-nums">{value}</dd>
    </div>)}
  </dl>;
}
