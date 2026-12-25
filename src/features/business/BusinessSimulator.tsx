"use client";

import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { AppButton } from "@/components/ui/AppButton";
import { AppCard } from "@/components/ui/AppCard";
import { useLanguage } from "@/i18n/use-language";
import { base, countKeys, maxAssumption, presets, project, projectionCsv, validAssumptions, type Assumptions, type Scenario } from "@/lib/business/projection";

const fields = [
  [
    "initialMothers",
    "Opening active mothers",
    "শুরুর সক্রিয় মা"
  ],
  [
    "initialDoctors",
    "Opening eligible doctors",
    "শুরুর যোগ্য চিকিৎসক"
  ],
  [
    "newMothers",
    "New mothers per month",
    "মাসে নতুন মা"
  ],
  [
    "newDoctors",
    "New eligible doctors per month",
    "মাসে নতুন যোগ্য চিকিৎসক"
  ],
  [
    "motherConversion",
    "Mother paid conversion (%)",
    "মায়েদের পেইড রূপান্তর (%)"
  ],
  [
    "doctorConversion",
    "Doctor paid conversion (%)",
    "চিকিৎসকের পেইড রূপান্তর (%)"
  ],
  [
    "freeAttrition",
    "Free account attrition (%)",
    "ফ্রি অ্যাকাউন্ট ছেড়ে যাওয়া (%)"
  ],
  [
    "motherChurn",
    "Mother Plus churn (%)",
    "মাদার প্লাস ছেড়ে যাওয়া (%)"
  ],
  [
    "doctorChurn",
    "Doctor Pro churn (%)",
    "ডক্টর প্রো ছেড়ে যাওয়া (%)"
  ],
  [
    "careMix",
    "Care Pass mix (%)",
    "কেয়ার পাসের অংশ (%)"
  ],
  [
    "annualMix",
    "Motherhood Pass mix (%)",
    "মাদারহুড পাসের অংশ (%)"
  ],
  [
    "renewal",
    "Prepaid renewal (%)",
    "প্রিপেইড নবায়ন (%)"
  ],
  [
    "giftPlus",
    "Funded Mother Plus gifts per month",
    "মাসে অর্থায়িত মাদার প্লাস উপহার"
  ],
  [
    "giftCare",
    "Funded Care Pass gifts per month",
    "মাসে অর্থায়িত কেয়ার পাস উপহার"
  ],
  [
    "giftAnnual",
    "Funded Motherhood Pass gifts per month",
    "মাসে অর্থায়িত মাদারহুড পাস উপহার"
  ],
  [
    "giftAcceptance",
    "Gift acceptance (%)",
    "উপহার গ্রহণ (%)"
  ],
  [
    "refund",
    "Refund assumption (%)",
    "ফেরতের অনুমান (%)"
  ],
  [
    "fee",
    "Processing fee (%)",
    "লেনদেন ফি (%)"
  ],
  [
    "giftFx",
    "Gift FX cost (%)",
    "উপহারে মুদ্রা রূপান্তরের খরচ (%)"
  ],
  [
    "personnel",
    "Personnel and development (BDT/month)",
    "কর্মী ও উন্নয়ন (টাকা/মাস)"
  ],
  [
    "hosting",
    "Hosting baseline (BDT/month)",
    "হোস্টিংয়ের নির্দিষ্ট খরচ (টাকা/মাস)"
  ],
  [
    "operations",
    "Operations and compliance (BDT/month)",
    "পরিচালনা ও নিয়ম মানা (টাকা/মাস)"
  ],
  [
    "marketing",
    "Marketing baseline (BDT/month)",
    "বিপণনের নির্দিষ্ট খরচ (টাকা/মাস)"
  ],
  [
    "motherAcquisition",
    "Acquisition per new mother (BDT)",
    "প্রতি নতুন মা আনার খরচ (টাকা)"
  ],
  [
    "doctorAcquisition",
    "Acquisition per new doctor (BDT)",
    "প্রতি নতুন চিকিৎসক আনার খরচ (টাকা)"
  ],
  [
    "freeCost",
    "Free account service (BDT/month)",
    "ফ্রি অ্যাকাউন্ট সেবা (টাকা/মাস)"
  ],
  [
    "paidMotherCost",
    "Paid maternal account service (BDT/month)",
    "পেইড মা অ্যাকাউন্ট সেবা (টাকা/মাস)"
  ],
  [
    "paidDoctorCost",
    "Paid doctor service (BDT/month)",
    "পেইড চিকিৎসক সেবা (টাকা/মাস)"
  ],
  [
    "aiOcr",
    "AI and OCR per active account (BDT/month)",
    "সক্রিয় অ্যাকাউন্টে এআই ও ওসিআর (টাকা/মাস)"
  ],
  [
    "subsidyUse",
    "Care Benefits participation (%)",
    "কেয়ার বেনিফিট অংশগ্রহণ (%)"
  ],
  [
    "subsidyVisits",
    "Subsidized visits per participant per month (above one tests an alternative policy)",
    "প্রতি অংশগ্রহণকারীর মাসিক সহায়তাপ্রাপ্ত সাক্ষাৎ (একটির বেশি হলে বিকল্প নীতির হিসাব)"
  ],
  [
    "invitationShare",
    "Invitation subsidy eligibility (%)",
    "আমন্ত্রণ সহায়তার যোগ্যতা (%)"
  ],
  [
    "subsidyAverage",
    "Average requested subsidy per visit (BDT)",
    "প্রতি সাক্ষাতে গড় চাওয়া সহায়তা (টাকা)"
  ]
] as const satisfies readonly [keyof Assumptions, string, string][];
const scenarios = {
  conservative: { en: "Conservative", bn: "সতর্ক" },
  base: { en: "Base case", bn: "মূল দৃশ্যপট" },
  optimistic: { en: "Optimistic", bn: "আশাবাদী" },
};
const inputClass = "pro-input min-h-12 w-full min-w-0 rounded-control border border-pro-control-border bg-pro-elevated px-3 py-2";

export function BusinessSimulator() {
  const { t, language } = useLanguage();
  const tx = (en: string, bn: string) => t({ en, bn });
  const [scenario, setScenario] = useState<Scenario>("base");
  const [assumptions, setAssumptions] = useState<Assumptions>(base);
  const [edits, setEdits] = useState<Partial<Record<keyof Assumptions, string>>>({});
  const [notice, setNotice] = useState("");
  const [invalid, setInvalid] = useState<(keyof Assumptions)[]>([]);
  const [period, setPeriod] = useState(36);
  const [ready, setReady] = useState(false);
  const editor = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const frame = requestAnimationFrame(() => setReady(true));
    return () => cancelAnimationFrame(frame);
  }, []);
  const output = useMemo(() => project(assumptions), [assumptions]);
  const baseline = useMemo(() => project(presets[scenario]), [scenario]);
  const row = output.rows[period - 1];
  const comparison = baseline.rows[period - 1];
  const number = new Intl.NumberFormat(language === "bn" ? "bn-BD" : "en-BD", { maximumFractionDigits: 2 });
  const unavailable = tx("Unavailable", "হিসাব প্রযোজ্য নয়");
  const money = (amount: number | null) => amount === null ? unavailable : tx(`BDT ${number.format(amount)}`, `${number.format(amount)} টাকা`);
  const metric = (value: number | null, suffix = "") => value === null ? unavailable : number.format(value) + suffix;
  const monthLabel = (month: number | null) => month === null ? tx("Not achieved in 36 months", "৩৬ মাসে অর্জিত হয়নি")
    : tx(`Month ${number.format(month)}`, `${number.format(month)} নম্বর মাস`);

  function choose(next: Scenario) {
    setScenario(next); setAssumptions(presets[next]); setEdits({}); setInvalid([]);
    setNotice(tx("Preset loaded.", "দৃশ্যপট লোড হয়েছে।"));
  }

  function calculate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const next = { ...assumptions };
    const bad: (keyof Assumptions)[] = [];
    for (const [key] of fields) {
      if (!(key in edits)) continue;
      const raw = edits[key]?.trim().replace(/[০-৯]/g, digit => String(digit.charCodeAt(0) - 0x09e6)) ?? "";
      const value = /^\d+(?:\.\d{1,2})?$/.test(raw) ? Number(raw) : NaN;
      next[key] = value;
      if (!Number.isFinite(value) || value > maxAssumption(key) || countKeys.has(key) && !Number.isInteger(value)) bad.push(key);
    }
    if (next.annualMix + next.careMix > 100) bad.push("careMix", "annualMix");
    setInvalid(bad);
    if (bad.length || !validAssumptions(next)) {
      setNotice(tx("Check the highlighted assumptions. Results show the last valid calculation.", "চিহ্নিত অনুমানগুলো দেখুন। ফলাফলে সর্বশেষ বৈধ হিসাব দেখানো হয়েছে।"));
      if (editor.current) editor.current.open = true;
      requestAnimationFrame(() => document.getElementById(`business-${bad[0]}`)?.focus());
      return;
    }
    setAssumptions(next); setEdits({});
    setNotice(tx("Projection updated.", "প্রক্ষেপণ হালনাগাদ হয়েছে।"));
  }

  function download() {
    const url = URL.createObjectURL(new Blob([projectionCsv(scenario, assumptions, output)], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `prohor-${scenario}-projection.csv`;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    setNotice(tx("Projection download started.", "প্রক্ষেপণের ফাইল নামানো শুরু হয়েছে।"));
  }

  const yearLabels = [tx("Year", "বছর"), tx("Gross receipts", "মোট প্রাপ্তি"), tx("Net receipts", "নিট প্রাপ্তি"),
    tx("Recognized revenue", "স্বীকৃত আয়"), tx("Refunds", "ফেরত"), tx("Expenses", "ব্যয়"), tx("Subsidy", "সহায়তা"),
    tx("Operating result", "পরিচালন ফল"), tx("Cumulative cash", "ক্রমপুঞ্জিত নগদ"), tx("Deferred revenue", "বিলম্বিত আয়")];
  const monthlyLabels = [tx("Month", "মাস"), tx("Active mothers", "সক্রিয় মা"), tx("Eligible doctors", "যোগ্য চিকিৎসক"),
    tx("Billed or sponsored access", "বিল করা বা পৃষ্ঠপোষকতাপ্রাপ্ত সদস্যপদ"), ...yearLabels.slice(1)];

  return <div className="mx-auto grid w-full max-w-6xl min-w-0 gap-5">
    <header className="grid gap-2">
      <h1 className="text-3xl font-semibold">{tx("Business scenario simulator", "ব্যবসায়িক দৃশ্যপটের হিসাব")}</h1>
      <p className="rounded-card bg-pro-surface p-4 font-semibold">{tx(
        "Illustrative 36-month projection in BDT. All inputs are assumptions. Results represent no actual customers, funding, or revenue.",
        "টাকায় ৩৬ মাসের উদাহরণমূলক প্রক্ষেপণ। সব ইনপুট অনুমান। ফলাফল প্রকৃত গ্রাহক, অর্থায়ন বা আয় বোঝায় না।",
      )}</p>
    </header>
    <AppCard as="section" aria-labelledby="business-assumptions">
      <form onSubmit={calculate} className="grid gap-4" noValidate>
        <h2 id="business-assumptions" className="text-xl font-semibold">{tx("Scenario assumptions", "দৃশ্যপটের অনুমান")}</h2>
        <label className="grid max-w-sm gap-1">{tx("Scenario preset", "প্রস্তুত দৃশ্যপট")}
          <select className={inputClass} value={scenario} onChange={event => choose(event.target.value as Scenario)}>
            {Object.entries(scenarios).map(([key, label]) => <option key={key} value={key}>{t(label)}</option>)}
          </select>
        </label>
        <p className="text-pro-muted">{tx(
          "Mother Plus receives the remaining plan mix. Change inputs to compare your results with the selected preset. The CSV uses your last applied values.",
          "পরিকল্পনার অবশিষ্ট অংশ মাদার প্লাসে যায়। নির্বাচিত দৃশ্যপটের সঙ্গে তুলনা করতে ইনপুট বদলান। সিএসভিতে সর্বশেষ প্রয়োগ করা মান থাকে।",
        )}</p>
        <details ref={editor}>
          <summary className="min-h-11 cursor-pointer font-semibold">{tx("Edit financial assumptions", "আর্থিক অনুমান সম্পাদনা করুন")}</summary>
          <div className="grid gap-3 py-3 sm:grid-cols-2 lg:grid-cols-3">
            {fields.map(([key, en, bn]) => <label key={key} className="grid content-start gap-1">
              {tx(en, bn)}
              <input id={`business-${key}`} className={inputClass} type="text" inputMode={countKeys.has(key) ? "numeric" : "decimal"} maxLength={16}
                aria-invalid={invalid.includes(key)} aria-describedby={invalid.includes(key) ? `business-error-${key}` : undefined}
                value={edits[key] ?? assumptions[key]} onChange={event => setEdits({ ...edits, [key]: event.target.value })} />
              {invalid.includes(key) && <span className="text-pro-danger" id={`business-error-${key}`}>{key === "annualMix" || key === "careMix"
                ? tx("Use 0–100. The two shares together cannot exceed 100%.", "০–১০০ লিখুন। দুই অংশের যোগফল ১০০%-এর বেশি হতে পারবে না।")
                : tx(`Use ${countKeys.has(key) ? "a whole number" : "an amount"} from 0 to ${number.format(maxAssumption(key))}.`,
                  `০ থেকে ${number.format(maxAssumption(key))} পর্যন্ত ${countKeys.has(key) ? "পূর্ণসংখ্যা" : "মান"} লিখুন।`)}</span>}
            </label>)}
          </div>
        </details>
        <div className="flex flex-wrap gap-2">
          <AppButton type="submit" disabled={!ready}>{tx("Apply assumptions", "অনুমান প্রয়োগ করুন")}</AppButton>
          <AppButton variant="secondary" onClick={() => choose(scenario)}>{tx("Reset to preset", "আগের অনুমানে ফিরুন")}</AppButton>
          <AppButton variant="secondary" onClick={download}>{tx("Download projection CSV", "প্রক্ষেপণের সিএসভি নামান")}</AppButton>
        </div>
        <p role="status" className="empty:sr-only">{notice}</p>
      </form>
    </AppCard>

    <AppCard as="section" aria-labelledby="business-summary" className="grid min-w-0 gap-4">
      <h2 id="business-summary" className="text-xl font-semibold">{tx("Three-year projection", "তিন বছরের প্রক্ষেপণ")}</h2>
      <DataTable label={tx("Annual summary (BDT)", "বার্ষিক সারাংশ (টাকা)")} headings={[...yearLabels, tx("Year-end annualized recurring run rate", "বছর শেষে বার্ষিকীকৃত পুনরাবৃত্ত আয়")]}
        rows={output.annualRows.map(item => [number.format(item.year), money(item.cash), money(item.netCash), money(item.recognized),
          money(item.refunds), money(item.costs), money(item.subsidy), money(item.result), money(item.cumulativeCash), money(item.deferred), money(item.runRate)])} />
      <details>
        <summary className="min-h-11 cursor-pointer font-semibold">{tx("All 36 months", "সব ৩৬ মাস")}</summary>
        <DataTable label={tx("Monthly projection (BDT)", "মাসিক প্রক্ষেপণ (টাকা)")} headings={monthlyLabels}
          rows={output.rows.map(item => [number.format(item.month), metric(item.activeMothers), metric(item.activeDoctors), metric(item.paidEntitlements),
            money(item.cash), money(item.netCash), money(item.recognized), money(item.refunds), money(item.totalCosts), money(item.subsidy),
            money(item.result), money(item.cumulativeCash), money(item.deferred)])} />
      </details>
      <dl className="grid gap-3 sm:grid-cols-3">
        <div><dt>{tx("First operating break-even", "প্রথম পরিচালন সমতা")}</dt><dd className="font-semibold">{monthLabel(output.operatingBreakEven)}</dd></div>
        <div><dt>{tx("Sustained through month 36", "৩৬ মাস পর্যন্ত টেকসই সমতা")}</dt><dd className="font-semibold">{monthLabel(output.sustainedBreakEven)}</dd></div>
        <div><dt>{tx("Cumulative cash break-even", "ক্রমপুঞ্জিত নগদের সমতা")}</dt><dd className="font-semibold">{monthLabel(output.cashBreakEven)}</dd></div>
      </dl>
    </AppCard>

    <AppCard as="section" aria-labelledby="business-month" className="grid min-w-0 gap-4">
      <h2 id="business-month" className="text-xl font-semibold">{tx("Monthly breakdown and sensitivity", "মাসিক হিসাব ও সংবেদনশীলতা")}</h2>
      <label className="grid max-w-sm gap-1">{tx("Month to inspect", "হিসাব দেখার মাস")}
        <select className={inputClass} value={period} onChange={event => setPeriod(Number(event.target.value))}>
          {output.rows.map(item => <option key={item.month} value={item.month}>{monthLabel(item.month)}</option>)}
        </select>
      </label>
      <p>{tx("Change conversion, acquisition, churn, costs, fees, refunds, subsidies, or gift acceptance above to compare outcomes with the preset.",
        "মূল দৃশ্যপটের সঙ্গে ফল তুলতে ওপরে রূপান্তর, গ্রাহক আনা, ছেড়ে যাওয়া, খরচ, ফি, ফেরত, সহায়তা বা উপহার গ্রহণ বদলান।")}</p>
      <DataTable label={tx("Comparison with preset", "প্রস্তুত দৃশ্যপটের সঙ্গে তুলনা")} headings={[tx("Metric", "সূচক"),tx("Current", "বর্তমান"),tx("Preset", "প্রস্তুত"),tx("Difference", "পার্থক্য")]}
        rows={([
          [tx("Recognized revenue", "স্বীকৃত আয়"), "recognized"], [tx("Contribution margin", "অবদান মার্জিন"), "contribution"],
          [tx("Operating result", "পরিচালন ফল"), "result"], [tx("Cumulative cash", "ক্রমপুঞ্জিত নগদ"), "cumulativeCash"],
          [tx("Care Benefits expense", "কেয়ার বেনিফিট ব্যয়"), "subsidy"],
        ] as const).map(([label,key]) => [label,money(row[key]),money(comparison[key]),money(row[key]-comparison[key])]).concat([
          [tx("First operating break-even", "প্রথম পরিচালন সমতা"),monthLabel(output.operatingBreakEven),monthLabel(baseline.operatingBreakEven),"—"],
        ])} />
      <DataTable label={tx("Revenue and costs", "আয় ও ব্যয়")} headings={[tx("Item", "খাত"), tx("Amount", "পরিমাণ")]}
        rows={[
          [tx("Self-funded mother revenue", "নিজ খরচে মা সদস্যপদের আয়"), money(row.motherRevenue)],
          [tx("Doctor Pro revenue", "ডক্টর প্রো আয়"), money(row.doctorRevenue)],
          [tx("Gift funding receipts", "উপহারের জন্য প্রাপ্তি"), money(row.giftCash)],
          [tx("Gift service revenue", "উপহার সেবার স্বীকৃত আয়"), money(row.giftRecognized)],
          [tx("Prepaid self-funded receipts", "নিজ খরচে প্রিপেইড প্রাপ্তি"), money(row.prepaidCash)],
          [tx("Recurring revenue (MRR)", "মাসিক পুনরাবৃত্ত আয়"), money(row.mrr)],
          [tx("Fixed expenses", "নির্দিষ্ট ব্যয়"), money(row.fixed)],
          [tx("Variable service costs", "পরিবর্তনশীল সেবা ব্যয়"), money(row.variable)],
          [tx("Free service baseline within variable cost", "পরিবর্তনশীল ব্যয়ে ফ্রি সেবার মূল খরচ"), money(row.freeService)],
          [tx("AI and OCR within variable cost", "পরিবর্তনশীল ব্যয়ে এআই ও ওসিআর"), money(row.aiOcr)],
          [tx("Payment and FX fees", "লেনদেন ও মুদ্রা রূপান্তর ফি"), money(row.processing)],
          [tx("Acquisition cost", "গ্রাহক আনার ব্যয়"), money(row.acquisition)],
          [tx("Care Benefits expense", "কেয়ার বেনিফিট ব্যয়"), money(row.subsidy)],
          [tx("Subsidy exposure at full participation", "পূর্ণ অংশগ্রহণে সম্ভাব্য সহায়তা ব্যয়"), money(row.subsidyExposure)],
          [tx("Subsidy per eligible paid entitlement", "প্রতি যোগ্য অর্থায়িত সদস্যপদে সহায়তা"), money(row.subsidyPerMother)],
          [tx("Subsidy share of maternal revenue", "মা সদস্যপদ আয়ে সহায়তার অংশ"), metric(row.subsidyShare === null ? null : row.subsidyShare * 100,"%")],
          [tx("Contribution margin rate", "অবদান মার্জিন হার"), metric(row.contributionRate === null ? null : row.contributionRate * 100,"%")],
        ]} />
      <DataTable label={tx("Unit economics", "একক হিসাব")} headings={[tx("Metric", "সূচক"),tx("Mothers", "মায়েরা"),tx("Doctors", "চিকিৎসকেরা")]}
        rows={[
          [tx("Recognized revenue per billed account", "বিল করা অ্যাকাউন্টপ্রতি স্বীকৃত আয়"),money(row.motherMargin),money(row.doctorMargin)],
          [tx("Contribution per paying account", "পেইড অ্যাকাউন্টপ্রতি অবদান"),money(row.motherUnit),money(row.doctorUnit)],
          [tx("Acquisition cost per paid conversion", "পেইড রূপান্তরপ্রতি আনার ব্যয়"),money(row.motherCAC),money(row.doctorCAC)],
          [tx("Lifetime contribution (LTV)", "সেবাকালে মোট অবদান"),money(row.motherLTV),money(row.doctorLTV)],
          [tx("LTV / acquisition cost", "মোট অবদান / আনার ব্যয়"),metric(row.motherRatio),metric(row.doctorRatio)],
          [tx("Acquisition payback in months", "আনার ব্যয় ফেরতের মাস"),metric(row.motherPayback),metric(row.doctorPayback)],
        ]} />
      <p>{tx("Average revenue per active account", "সক্রিয় অ্যাকাউন্টপ্রতি গড় আয়")} · {money(row.arpa)}</p>
      <p>{tx("Weighted maternal monthly equivalent", "মা সদস্যপদের ওজনযুক্ত মাসিক সমতুল্য")} · {money(output.monthlyEquivalent)}</p>
    </AppCard>
  </div>;
}

function DataTable({ label, headings, rows }: { label: string; headings: string[]; rows: string[][] }) {
  return <div tabIndex={0} role="region" aria-label={label} className="min-w-0 overflow-x-auto rounded-control border border-pro-border focus-visible:outline-3 focus-visible:outline-pro-focus">
    <table className="table! w-full border-collapse overflow-visible! text-start tabular-nums">
      <caption className="bg-pro-surface p-3 text-left font-semibold">{label}</caption>
      <thead><tr>{headings.map(heading => <th className="min-w-28 border-b border-pro-border px-3 py-2 text-start" key={heading} scope="col">{heading}</th>)}</tr></thead>
      <tbody>{rows.map(([first, ...rest]) => <tr className="border-b border-pro-border last:border-0" key={first}>
        <th scope="row" className="px-3 py-2 text-start font-medium">{first}</th>
        {rest.map((value,index) => <td key={index} className="px-3 py-2">{value}</td>)}
      </tr>)}</tbody>
    </table>
  </div>;
}
