"use client";

import { HeartHandshake, Plus, Sprout } from "lucide-react";
import { fortyDays } from "../weekly-letter";
import { useL } from "../use-l";

const shell = "relative isolate grid min-w-0 content-start gap-4 overflow-hidden rounded-hero bg-pro-primary p-5 text-pro-on-primary sm:p-8";
const light = "inline-flex min-h-12 w-fit items-center gap-2 rounded-pill bg-pro-elevated px-5 font-semibold text-pro-primary focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-pro-on-primary";

/** Shown when no pregnancy is recorded for today. Never inferred from any measurement. */
export function PreparationHero({ onAddDates, onOpenWellbeing }: { onAddDates: () => void; onOpenWellbeing: () => void }) {
  const t = useL();
  return <section className={shell} aria-labelledby="prep-hero-title">
    <Sprout className="size-10 text-pro-accent" aria-hidden="true" />
    <h2 id="prep-hero-title" className="text-[clamp(1.75rem,5vw,2.5rem)] font-semibold leading-tight">{t("Your own health, at your own pace", "নিজের স্বাস্থ্য, নিজের গতিতে")}</h2>
    <p className="max-w-[55ch] text-pro-on-primary-muted">{t("No pregnancy is recorded. You can keep your wellbeing and health notes here. If you are pregnant, add your dates and Jibonrekha will follow your weeks.",
      "কোনো গর্ভকাল লেখা নেই। এখানে নিজের সুস্থতা ও স্বাস্থ্য নোট রাখতে পারেন। গর্ভবতী হলে তারিখ যোগ করুন, জীবনরেখা আপনার সপ্তাহ অনুসরণ করবে।")}</p>
    <div className="flex flex-wrap gap-3">
      <button type="button" onClick={onAddDates} className={light}><Plus className="size-5" aria-hidden="true" />{t("Add pregnancy dates", "গর্ভকালের তারিখ যোগ করুন")}</button>
      <button type="button" onClick={onOpenWellbeing} className="min-h-12 rounded-pill border border-pro-on-primary px-5 font-semibold focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-pro-on-primary">{t("Track my wellbeing", "আমার সুস্থতা লিখুন")}</button>
    </div>
  </section>;
}

/** After a birth recorded in a baby record. Recovery-focused, no baby imagery is generated. */
export function PostpartumHero({ babyLabel, birthDate, weeksSinceBirth, now, onOpenCare }: {
  babyLabel: string; birthDate: string | null; weeksSinceBirth: number | null; now: number; onOpenCare: () => void;
}) {
  const t = useL();
  const number = new Intl.NumberFormat(t.bn ? "bn-BD" : "en");
  const forty = fortyDays(birthDate ? `${birthDate}T00:00:00+06:00` : null, new Date(now));
  return <section className={shell} aria-labelledby="pp-hero-title">
    <HeartHandshake className="size-10 text-pro-accent" aria-hidden="true" />
    <p className="text-pro-on-primary-muted [overflow-wrap:anywhere]">{t(`After birth · ${babyLabel}`, `জন্মের পরে · ${babyLabel}`)}</p>
    <h2 id="pp-hero-title" className="text-[clamp(2.5rem,7vw,3.75rem)] font-semibold leading-none">
      {forty ? t(`Day ${forty.day}`, `${forty.dayLabel} দিন`) : weeksSinceBirth !== null ? t(`${weeksSinceBirth} weeks`, `${number.format(weeksSinceBirth)} সপ্তাহ`) : t("Your recovery", "আপনার সেরে ওঠা")}</h2>
    <p className="max-w-[55ch] text-pro-on-primary-muted">{t("Recovery takes time. Rest when you can, and keep your own health notes here alongside your baby's separate record.",
      "সেরে উঠতে সময় লাগে। সুযোগ পেলে বিশ্রাম নিন, আর শিশুর আলাদা নথির পাশে নিজের স্বাস্থ্য নোটও এখানে রাখুন।")}</p>
    {forty && <ol className="grid gap-1.5 sm:grid-cols-4" aria-label={t("Postnatal contacts (WHO model)", "প্রসবোত্তর যোগাযোগ (ডব্লিউএইচও মডেল)")}>
      {forty.contacts.map(contact => <li key={contact.id} aria-current={contact.state === "now" ? "step" : undefined}
        className={`rounded-field p-2.5 text-sm ${contact.state === "now" ? "bg-pro-accent font-semibold text-pro-on-accent" : "bg-pro-on-primary/10"}`}>
        {t(contact.labelEn, contact.label)}{contact.state === "past" ? t(" · time window passed", " · সময়সীমা পেরিয়েছে") : contact.state === "now" ? t(" · now", " · এখন") : ""}</li>)}
    </ol>}
    {forty && <p className="text-sm text-pro-on-primary-muted">{t("These are the WHO's suggested times for postnatal contacts. PROHOR does not know whether a visit happened; record your visits yourself.",
      "এগুলো প্রসবোত্তর যোগাযোগের জন্য ডব্লিউএইচও-র প্রস্তাবিত সময়। ভিজিট হয়েছে কি না প্রহর জানে না; নিজের ভিজিট নিজেই লিখে রাখুন।")}</p>}
    <button type="button" onClick={onOpenCare} className={light}>{t("See my care plan", "যত্নের পরিকল্পনা দেখুন")}</button>
  </section>;
}
