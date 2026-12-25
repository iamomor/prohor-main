"use client";

import { Check } from "lucide-react";
import { useId, useState, type FormEvent } from "react";
import { BabyGrowthVisual } from "../BabyGrowthVisual";
import { DateField } from "../DateField";
import { accountJourney, type PregnancyDateRecord } from "../account-journey";
import { ui } from "../jibonrekha-ui";
import { AreaGrid, RailBlock, RailSoft, RailSteps } from "./ModuleShell";
import { useL } from "../use-l";

type Dates = { estimatedDueDate: string | null; lastMenstrualPeriodDate: string | null };
type SavePregnancy = (form: HTMLFormElement, record: Dates & { label: string }) => void;
const methods = [
  ["edd", "My clinician told me a date", "চিকিৎসক একটি তারিখ বলেছেন", "The estimated due date written on the report or card", "রিপোর্ট বা কার্ডে লেখা সম্ভাব্য প্রসবের তারিখ"],
  ["lmp", "I remember when my last period was", "শেষ মাসিক কবে হয়েছিল মনে আছে", "Give the first day of your last period", "শেষ মাসিকের প্রথম দিনটি দিন"],
  ["month", "I only know how many months it has been", "শুধু জানি কত মাস চলছে", "An estimated calculation; you can change it later", "আনুমানিক হিসাব, পরে বদলাতে পারবেন"],
] as const;
const number = new Intl.NumberFormat("bn-BD");
const dateFormat = new Intl.DateTimeFormat("bn-BD", { dateStyle: "long", timeZone: "UTC" });

export function PregnancyDatesInline({ today, busy, onSave, onMore }: {
  today: string;
  busy: boolean;
  onSave: SavePregnancy;
  onMore: () => void;
}) {
  const L = useL();
  const num = (n: number) => new Intl.NumberFormat(L.bn ? "bn-BD" : "en-GB").format(n);
  const fmtDate = (v: string) => new Intl.DateTimeFormat(L.bn ? "bn-BD" : "en-GB", { dateStyle: "long", timeZone: "UTC" }).format(new Date(v));
  const [due, setDue] = useState("");
  const [period, setPeriod] = useState("");
  const [missing, setMissing] = useState(false);
  const preview = accountJourney({ estimated_due_date: due || null, last_menstrual_period_date: period || null }, today);
  return <form className="grid max-w-[65ch] gap-4" onSubmit={event => {
    event.preventDefault();
    if (!due && !period) { setMissing(true); return; }


  const form = event.currentTarget;
    onSave(form, { label: String(new FormData(form).get("label") ?? "").trim() || L("My pregnancy", "আমার গর্ভকাল"), estimatedDueDate: due || null, lastMenstrualPeriodDate: period || null });
  }}>
    <label className={ui.field}>{L("What name will you keep this pregnancy under?", "গর্ভকালটি কী নামে রাখবেন?")}
      <span className={ui.hint}>{L("For example: first pregnancy", "যেমন: প্রথম গর্ভকাল")}</span>
      <input name="label" maxLength={100} required pattern=".*\S.*" className={ui.input} />
    </label>
    <div className="grid gap-4 sm:grid-cols-2">
      <DateField name="due" label={L("Estimated due date", "প্রসবের সম্ভাব্য তারিখ")} hint={L("Optional · given by report or clinician", "ঐচ্ছিক · রিপোর্ট বা চিকিৎসকের দেওয়া")} min={today}
        endMonth={`${Number(today.slice(0, 4)) + 1}-12-31`} onChange={value => { setDue(value); setMissing(false); }} />
      <DateField name="period" label={L("First day of last period", "শেষ মাসিকের প্রথম দিন")} hint={L("Optional", "ঐচ্ছিক")} max={today}
        onChange={value => { setPeriod(value); setMissing(false); }} />
    </div>
    {missing && <p role="alert" className="text-pro-danger">{L("Choose a date.", "একটি তারিখ বেছে নিন।")}</p>}
    {preview && <p role="status" className="rounded-field bg-pro-success-soft px-3 py-2">{L(`About ${num(preview.weeks)} weeks ${num(preview.days)} days · estimated date ${fmtDate(preview.dueDate)}`, `আনুমানিক ${number.format(preview.weeks)} সপ্তাহ ${number.format(preview.days)} দিন · সম্ভাব্য তারিখ ${dateFormat.format(new Date(preview.dueDate))}`)}</p>}
    <div className="flex flex-wrap items-center gap-3">
      <button type="submit" disabled={busy} className={`${ui.primary} jr-clay-button`}>{busy ? L("Saving…", "সংরক্ষণ হচ্ছে…") : L("Save the dates", "তারিখ সংরক্ষণ করুন")}</button>
      <button type="button" onClick={onMore} className={ui.link}>{L("I only know how many months it has been", "শুধু কত মাস চলছে জানি")}</button>
    </div>
  </form>;
}

export function PregnancySetup({ previous, today, busy, onSave, onBack, onBirth, wizard = false, nativeDateFields = false }: {
  previous?: PregnancyDateRecord & { label: string };
  today: string;
  busy: boolean;
  onSave: SavePregnancy;
  onBack: () => void;
  onBirth: () => void;
  wizard?: boolean;
  nativeDateFields?: boolean;
}) {
  const L = useL();
  const num = (n: number) => new Intl.NumberFormat(L.bn ? "bn-BD" : "en-GB").format(n);
  const fmtDate = (v: string) => new Intl.DateTimeFormat(L.bn ? "bn-BD" : "en-GB", { dateStyle: "long", timeZone: "UTC" }).format(new Date(v));
  const [method, setMethod] = useState<(typeof methods)[number][0]>(previous?.last_menstrual_period_date && !previous.estimated_due_date ? "lmp" : "edd");
  const [due, setDue] = useState(previous?.estimated_due_date ?? "");
  const [period, setPeriod] = useState(previous?.last_menstrual_period_date ?? "");
  const [month, setMonth] = useState<number | null>(null);
  const [error, setError] = useState("");
  const dateErrorId = useId();
  const dueCalendarEnd = `${Math.max(Number(today.slice(0, 4)) + 1, Number(due.slice(0, 4)))}-12-31`;
  const monthDate = month === null ? null : new Date(Date.parse(today) + (280 - Math.round(month * 30.4)) * 86_400_000).toISOString().slice(0, 10);
  const dates: Dates = {
    estimatedDueDate: method === "month" ? monthDate : method === "edd" ? due || null : null,
    lastMenstrualPeriodDate: method === "lmp" ? period || null
      : method === "month" ? null
      : due === (previous?.estimated_due_date ?? "") ? previous?.last_menstrual_period_date ?? null : null,
  };
  const hasDate = method === "month" ? Boolean(monthDate) : method === "lmp" ? Boolean(period) : Boolean(due);
  const preview = hasDate ? accountJourney({ estimated_due_date: dates.estimatedDueDate, last_menstrual_period_date: dates.lastMenstrualPeriodDate }, today) : null;

  const dateChanged = method === "month" ? true
    : method === "edd" ? due !== (previous?.estimated_due_date ?? "")
    : period !== (previous?.last_menstrual_period_date ?? "");
  const dateError = hasDate && !preview && dateChanged
    ? method === "edd"
      ? due < today ? L("Give an estimated due date today or after today.", "প্রসবের সম্ভাব্য তারিখ আজ বা তার পরে দিন।") : L("Give an estimated due date within 280 days from today.", "প্রসবের সম্ভাব্য তারিখ আজ থেকে ২৮০ দিনের মধ্যে দিন।")
      : L("Give the first day of your last period today or within the last 280 days.", "শেষ মাসিকের প্রথম দিন আজ বা গত ২৮০ দিনের মধ্যে দিন।")
    : "";

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!hasDate) {
      setError(L("Before saving, choose a date or month in this method.", "সংরক্ষণের আগে এই পদ্ধতিতে একটি তারিখ বা মাস বেছে নিন।"));
      return;
    }
    if (dateError) return;
    const form = event.currentTarget;
    onSave(form, { ...dates, label: String(new FormData(form).get("label") ?? "").trim() || L("My pregnancy", "আমার গর্ভকাল") });
  }

  const saveButton = <button type="submit" disabled={busy} className={`${ui.primary} jr-clay-button w-fit`}>
    {busy ? L("Saving…", "সংরক্ষণ হচ্ছে…") : previous ? L("Save changes", "পরিবর্তন সংরক্ষণ করুন") : <>{wizard ? L("Continue", "এগিয়ে যান") : L("Start", "শুরু করুন")} <span aria-hidden="true">→</span></>}
  </button>;

  const recordLabel = previous ? <label className={ui.field}>{L("What name will you keep this pregnancy under?", "গর্ভকালটি কী নামে রাখবেন?")}
          <input name="label" required pattern=".*\S.*" maxLength={100} defaultValue={previous?.label ?? L("My pregnancy", "আমার গর্ভকাল")} className={ui.input} />
        </label> : <details>
          <summary className={`${ui.link} cursor-pointer`}>{L("Change the record name", "নথির নাম বদলান")}</summary>
          <label className={ui.field}>{L("What name will you keep this pregnancy under?", "গর্ভকালটি কী নামে রাখবেন?")}
            <input name="label" maxLength={100} pattern=".*\S.*" defaultValue={L("My pregnancy", "আমার গর্ভকাল")} className={ui.input} />
          </label>
        </details>;

  const form =
    <form onSubmit={submit} className={wizard ? "jr-pregnancy-wizard grid gap-4" : "grid gap-6"}>
      <fieldset disabled={busy} className="grid min-w-0 gap-4">
        <legend className={wizard ? "sr-only" : "mb-1 text-xl font-semibold"}>{L("When might your baby come?", "শিশু কবে আসতে পারে?")}</legend>
        {!wizard && <p className="text-pro-muted">{L("Choose whichever is easy for you.", "যেটা আপনার জন্য সহজ, সেটা বেছে নিন।")}</p>}
        <div className={wizard ? "jr-setup-methods" : "jr-dating-ways"}>
          {methods.map(([value, titleEn, titleBn, hintEn, hintBn]) => <label key={value} className="jr-dating-way focus-within:outline-3 focus-within:outline-pro-focus">
            <input type="radio" name="dating-method" value={value} checked={method === value} onChange={() => { setMethod(value); setError(""); }} className="sr-only" />
            <span><span className="block font-semibold">{wizard ? L({ edd: "The doctor told me a date", lmp: "Date of last period", month: "I do not know exactly" }[value], { edd: "ডাক্তার তারিখ বলেছেন", lmp: "শেষ মাসিকের তারিখ", month: "ঠিক জানি না" }[value]) : L(titleEn, titleBn)}</span>{!wizard && <small className="block text-pro-muted">{L(hintEn, hintBn)}</small>}</span>
          </label>)}
        </div>
        {wizard && method !== "month" ? <label className={ui.field}>
          {method === "edd" ? L("The due date the doctor told you", "ডাক্তার যে প্রসবের তারিখ বলেছেন") : L("First day of last period", "শেষ মাসিকের প্রথম দিন")}
          <span className={ui.hint}>{L("Written on the card or report", "কার্ডে বা রিপোর্টে লেখা থাকে")}</span>
          <input type="date" required className={ui.input} value={method === "edd" ? due : period}
            min={method === "edd" ? today : undefined} max={method === "lmp" ? today : undefined}
            aria-invalid={dateError ? true : undefined} aria-describedby={dateError ? dateErrorId : undefined}
            onChange={event => { (method === "edd" ? setDue : setPeriod)(event.target.value); setError(""); }} />
        </label> : null}
        {!wizard && method === "edd" && <DateField native={nativeDateFields} key="due" name="due" label={L("Estimated due date", "প্রসবের সম্ভাব্য তারিখ")}
          hint={previous?.last_menstrual_period_date ? L("If you save, the calculation will use this date instead of the previous last period date.", "সংরক্ষণ করলে আগের শেষ মাসিকের তারিখ বদলে এই তারিখ ধরে হিসাব হবে।") : undefined}
          invalid={Boolean(dateError)} describedBy={dateError ? dateErrorId : undefined}
          defaultValue={due} min={previous ? undefined : today} endMonth={dueCalendarEnd} onChange={(value) => { setDue(value); setError(""); }} />}
        {!wizard && method === "lmp" && <DateField native={nativeDateFields} key="period" name="period" label={L("First day of last period", "শেষ মাসিকের প্রথম দিন")}
          hint={previous?.estimated_due_date ? L("If you save, the calculation will use the last period date instead of the previous estimated date.", "সংরক্ষণ করলে আগের সম্ভাব্য তারিখের বদলে শেষ মাসিকের তারিখ ধরে হিসাব হবে।") : undefined}
          invalid={Boolean(dateError)} describedBy={dateError ? dateErrorId : undefined}
          defaultValue={period} max={today} onChange={(value) => { setPeriod(value); setError(""); }} />}
        {method === "month" && <>
        {wizard && <p className="font-semibold">{L("How many months has it been?", "কত মাস চলছে?")}</p>}
        <div role="group" aria-label={L("How many months has it been?", "কত মাস চলছে?")} className={wizard ? "jr-setup-months" : "grid grid-cols-5 gap-2 sm:grid-cols-9"}>
          {Array.from({ length: 9 }, (_, i) => i + 1).map(value => <button key={value} type="button" aria-pressed={month === value} aria-label={L(`${num(value)} months`, `${number.format(value)} মাস`)} onClick={() => { setMonth(value); setError(""); }} className={`${ui.secondary} min-w-0 px-1 aria-pressed:bg-pro-accent aria-pressed:text-pro-on-accent`}>{num(value)}{wizard && L(" months", " মাস")}</button>)}
        </div>
        {wizard && <p className="text-sm text-pro-muted">{L("Calculation from months is estimated. It will be corrected later if you give the doctor's date.", "মাস থেকে হিসাব আনুমানিক। পরে ডাক্তারের তারিখ দিলে ঠিক হয়ে যাবে।")}</p>}
        </>}
        {!wizard && recordLabel}
      </fieldset>
      {preview && (wizard ? <div role="status" className="jr-setup-preview"><Check size={20} aria-hidden="true" />{L(`Then you are now at about ${num(Math.max(1, preview.weeks))} weeks`, `তাহলে আপনি এখন প্রায় ${number.format(Math.max(1, preview.weeks))} সপ্তাহে`)}<span className="sr-only">{L(` · about ${num(preview.weeks)} weeks ${num(preview.days)} days · estimated date ${fmtDate(preview.dueDate)}`, ` · আনুমানিক ${number.format(preview.weeks)} সপ্তাহ ${number.format(preview.days)} দিন · সম্ভাব্য তারিখ ${dateFormat.format(new Date(preview.dueDate))}`)}</span></div> : <div className="flex flex-wrap items-center gap-[1.2rem] rounded-hero bg-pro-success-soft p-[1.2rem]">
        {!wizard && <div aria-hidden="true" className="size-[110px] shrink-0 overflow-hidden rounded-full"><BabyGrowthVisual week={Math.max(1, preview.weeks)} label="" /></div>}
        <div className="grid min-w-0 flex-1 basis-40 gap-2">
          <div role="status">
            <p className="text-xl font-semibold">{L(`You are now at week ${num(Math.max(1, preview.weeks))}`, `আপনি এখন সপ্তাহ ${number.format(Math.max(1, preview.weeks))}-এ`)}<span className="sr-only">{L(` · about ${num(preview.weeks)} weeks ${num(preview.days)} days`, ` · আনুমানিক ${number.format(preview.weeks)} সপ্তাহ ${number.format(preview.days)} দিন`)}</span></p>
            <p className="text-sm text-pro-muted">{L(`Your baby may come around ${fmtDate(preview.dueDate)}${method === "month" ? " (estimated)" : ""}. From tomorrow this number will move forward by itself.`, `শিশু আসতে পারে ${dateFormat.format(new Date(preview.dueDate))}-এর কাছাকাছি${method === "month" ? " (আনুমানিক)" : ""}। কাল থেকে এই সংখ্যা নিজে এগোবে।`)}</p>
          </div>
          {!previous && !wizard && saveButton}
        </div>
      </div>)}
      {(dateError || error) && <p id={dateErrorId} role="alert" className="font-semibold text-pro-danger">{dateError || error}</p>}
      <div className="flex flex-wrap gap-3">
        {wizard && <button type="button" disabled={busy} onClick={onBack} className={ui.link}>{L("← Back", "← পেছনে")}</button>}
        {wizard ? <button type="submit" disabled={busy || !preview} className={`${ui.primary} jr-clay-button`}>{L("Continue →", "এগিয়ে যান →")}</button> : <>
          {(previous || hasDate && !preview) && saveButton}
          {!previous && <button type="button" disabled={busy} onClick={onBack} className={ui.link}>{L("I am not pregnant yet, I am planning", "এখনো গর্ভবতী নই, পরিকল্পনা করছি")}</button>}
          {!previous && <button type="button" disabled={busy} onClick={onBirth} className={ui.link}>{L("My baby is born", "শিশু জন্ম নিয়েছে")}</button>}
          <button type="button" disabled={busy} onClick={onBack} className={previous ? ui.secondary : ui.link}>{previous ? L("Cancel", "বাতিল") : L("I do not want to say now", "এখন বলতে চাই না")}</button>
        </>}
      </div>
      {wizard && recordLabel}
    </form>;

  return wizard ? form : <AreaGrid rail={<>
    <RailBlock title={L("What you will get after starting", "শুরুর পর যা পাবেন")}><RailSteps items={[
      { title: L("Today", "আজ"), hint: L("Sleep, walking, weight — tap to write", "ঘুম, হাঁটা, ওজন — চাপ দিয়ে লিখুন"), state: "next" },
      { title: L("My journey", "আমার যাত্রা"), hint: L("Picture of your baby growing, changes by itself", "শিশুর বেড়ে ওঠার ছবি, নিজে বদলায়") },
      { title: L("History", "ইতিহাস"), hint: L("Everything you wrote in one place", "যা লিখেছেন সব এক জায়গায়") },
      { title: L("Preparation", "প্রস্তুতি"), hint: L("Before hospital and seeing the doctor", "হাসপাতাল ও ডাক্তার দেখানোর আগে") },
    ]} /></RailBlock>
    <RailSoft title={L("Your information is yours", "আপনার তথ্য আপনার")}>{L("This information stays in your account. What you share, you will choose separately in Bondhon.", "এই তথ্য আপনার অ্যাকাউন্টে থাকে। কী শেয়ার করবেন, তা বন্ধনে আলাদা করে বেছে নেবেন।")}</RailSoft>
  </>}>{form}</AreaGrid>;
}
