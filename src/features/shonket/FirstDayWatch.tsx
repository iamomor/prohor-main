"use client";

import { Baby, Car, Droplet, MapPin, Phone, Printer } from "lucide-react";
import Link from "next/link";
import { useEffect, useId, useState, useSyncExternalStore, type FormEvent } from "react";
import { AppCard } from "@/components/ui/AppCard";
import { ReadAloudButton } from "@/features/adapt";
import { useLanguage } from "@/i18n/use-language";
import { WATCH_DRAFT_KEY, bloodGroups, cleanPhone, EMPTY_WATCH, hasSavedPlan, parseWatchDraft, planPrintLines, readWatch, saveWatch, subscribeWatch, watchState, type Helper, type Watch } from "./first-24h";
import styles from "./shonket.module.css";
import { topicContent } from "./topic-content";

type Words = { en: string; bn: string };
const signs = topicContent.postpartum.groups[0];

function useNow() {
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => { const tick = () => setNow(new Date()); tick(); const id = window.setInterval(tick, 60_000); return () => window.clearInterval(id); }, []);
  return [now, setNow] as const;
}

/** Saved helpers as Call links; shown on urgent cards too. Nothing is sent: each call is her tap. */
export function SavedHelpers({ watch, w }: { watch: Watch; w: (words: Words) => string }) {
  const people = [...(watch.transport ? [{ ...watch.transport, role: w({ en: "Drives", bn: "গাড়ি" }) }] : []), ...watch.donors.map((d) => ({ ...d, role: w({ en: "Gives blood", bn: "রক্ত দেবেন" }) }))];
  if (!people.length) return null;
  return (
    <ul className="grid gap-2" data-saved-helpers>
      {people.map((p, i) => (
        <li key={i} className="flex flex-wrap items-center gap-2">
          <span className="font-semibold">{p.name}</span>
          <span className="text-sm text-pro-muted">{p.role}{p.group ? ` · ${p.group}` : ""}</span>
          {p.phone && <a href={`tel:${p.phone}`} className="pro-btn pro-btn-secondary"><Phone size={16} aria-hidden="true" />{w({ en: `Call ${p.name}`, bn: `${p.name}-কে কল করুন` })}</a>}
        </li>
      ))}
    </ul>
  );
}

export function UrgentHelpers() {
  const watch = useSyncExternalStore(subscribeWatch, readWatch, () => EMPTY_WATCH);
  const { language } = useLanguage();
  const w = (words: Words) => (language === "bn" ? words.bn : words.en);
  if (!watch.transport && !watch.donors.length) return null;
  return <div className="mt-3 w-full" data-urgent-helpers><p className="text-sm font-semibold">{w({ en: "Your people", bn: "আপনার মানুষজন" })}</p><SavedHelpers watch={watch} w={w} /></div>;
}

function HelperFields({ label, value, onChange, withGroup }: { label: string; value?: Helper; onChange: (h: Helper | undefined) => void; withGroup?: boolean }) {
  const id = useId();
  const { language } = useLanguage();
  const w = (words: Words) => (language === "bn" ? words.bn : words.en);
  const set = (patch: Partial<Helper>) => onChange({ name: "", ...value, ...patch });
  const badPhone = Boolean(value?.phone?.trim()) && !cleanPhone(value?.phone);
  const missingName = Boolean(value?.phone?.trim() || value?.group) && !value?.name.trim();
  return (
    <fieldset className="grid min-w-0 grid-cols-1 gap-2 rounded-field border border-pro-control-border p-3">
      <legend className="px-1 font-semibold">{label}</legend>
      <label className="grid min-w-0 grid-cols-1 gap-1" htmlFor={`${id}-name`}>{w({ en: "Name", bn: "নাম" })}
        <input id={`${id}-name`} className="min-h-11 w-full min-w-0 rounded-field border border-pro-control-border bg-pro-bg px-3" value={value?.name ?? ""} maxLength={60} aria-invalid={missingName || undefined} aria-describedby={missingName ? `${id}-name-err` : undefined} onChange={(e) => set({ name: e.target.value })} />
      </label>
      {missingName && <p id={`${id}-name-err`} className="text-sm text-pro-danger [overflow-wrap:anywhere]">{w({ en: "Enter a name for this person.", bn: "এই ব্যক্তির নাম লিখুন।" })}</p>}
      <label className="grid min-w-0 grid-cols-1 gap-1" htmlFor={`${id}-phone`}>{w({ en: "Phone (optional)", bn: "ফোন (চাইলে)" })}
        <input id={`${id}-phone`} type="tel" inputMode="tel" placeholder={w({ en: "01711000000", bn: "০১৭১১০০০০০০" })} className="min-h-11 w-full min-w-0 rounded-field border border-pro-control-border bg-pro-bg px-3" value={value?.phone ?? ""} maxLength={20} aria-invalid={badPhone || undefined} aria-describedby={badPhone ? `${id}-err` : undefined} onChange={(e) => set({ phone: e.target.value })} />
      </label>
      <p className="text-sm text-pro-muted [overflow-wrap:anywhere]">{w({ en: "Bangla or English digits both work. Example: 01711000000 or +8801711000000.", bn: "বাংলা বা ইংরেজি সংখ্যা দুটোই চলবে। যেমন: ০১৭১১০০০০০০ বা +8801711000000।" })}</p>
      {badPhone && <p id={`${id}-err`} className="text-sm text-pro-danger [overflow-wrap:anywhere]">{w({ en: "Check the phone number: digits only, 6 to 15, with an optional + at the start. Correct this number or leave it blank.", bn: "ফোন নম্বরটি দেখুন: শুধু সংখ্যা, ৬ থেকে ১৫টি, শুরুতে চাইলে +। নম্বরটি ঠিক করুন অথবা খালি রাখুন।" })}</p>}
      {withGroup && (
        <label className="grid min-w-0 grid-cols-1 gap-1" htmlFor={`${id}-group`}>{w({ en: "Blood group, as they told you", bn: "রক্তের গ্রুপ, তাঁরা যেমন বলেছেন" })}
          <select id={`${id}-group`} className="min-h-11 w-full min-w-0 rounded-field border border-pro-control-border bg-pro-bg px-3" value={value?.group ?? ""} onChange={(e) => set({ group: (bloodGroups.find((g) => g === e.target.value)) })}>
            <option value="">{w({ en: "Not known", bn: "জানা নেই" })}</option>
            {bloodGroups.map((g) => <option key={g} value={g}>{g}</option>)}
          </select>
        </label>
      )}
    </fieldset>
  );
}

export function FirstDayWatch() {
  const saved = useSyncExternalStore(subscribeWatch, readWatch, () => EMPTY_WATCH);
  const [draft, setDraft] = useState<Watch | null>(null);
  const [undo, setUndo] = useState<Watch | null>(null);
  const [message, setMessage] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const [confirmEmptySave, setConfirmEmptySave] = useState(false);
  const [now, setNow] = useNow();
  const { language } = useLanguage();
  const w = (words: Words) => (language === "bn" ? words.bn : words.en);
  const watch = draft ?? saved;
  const state = now ? watchState(saved, now) : { state: "not_started" as const };
  const n = (v: number) => v.toLocaleString(language === "bn" ? "bn-BD" : "en");
  const time = (d: Date) => d.toLocaleTimeString(language === "bn" ? "bn-BD" : "en", { hour: "numeric", minute: "2-digit" });
  const signText = signs.items.map((s) => w(s)).join("। ");
  const clearDraftStore = () => { try { localStorage.removeItem(WATCH_DRAFT_KEY); } catch { /* private mode */ } };
  // Restore an unsaved edit left on this phone, so leaving the page loses nothing.
  useEffect(() => {
    let restored: Watch | null = null;
    try { restored = parseWatchDraft(localStorage.getItem(WATCH_DRAFT_KEY)); } catch { /* private mode */ }
    if (restored) void Promise.resolve().then(() => setDraft(current => current ?? restored));
  }, []);
  const edit = (patch: Partial<Watch>) => {
    const next = { ...watch, ...patch };
    setDraft(next); setMessage(null); setConfirmClear(false); setConfirmEmptySave(false);
    try { localStorage.setItem(WATCH_DRAFT_KEY, JSON.stringify(next)); } catch { /* private mode: draft stays in memory */ }
  };
  const storageError = () => setMessage({ kind: "error", text: w({ en: "Could not save on this phone. Your saved plan is unchanged.", bn: "এই ফোনে রাখা গেল না। আগের পরিকল্পনা আগের মতোই আছে।" }) });
  function savePlan(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const invalid = event.currentTarget.querySelector<HTMLInputElement>('[aria-invalid="true"]');
    if (invalid) {
      setMessage({ kind: "error", text: w({ en: "Correct the highlighted fields before saving. Nothing was saved yet.", bn: "রাখার আগে চিহ্নিত ঘরগুলো ঠিক করুন। এখনও কিছু রাখা হয়নি।" }) });
      invalid.focus();
      return;
    }
    const next = { ...watch, birthAt: saved.birthAt, checkins: saved.checkins };
    if (!hasSavedPlan(next)) {
      if (!hasSavedPlan(saved)) {
        setMessage({ kind: "error", text: w({ en: "Nothing to save yet. Write where to go, who drives, or who gives blood first.", bn: "এখনও রাখার মতো কিছু নেই। আগে কোথায় যাবেন, কে নিয়ে যাবেন, বা কে রক্ত দেবেন লিখুন।" }) });
        return;
      }
      // An empty form must never silently destroy the saved plan.
      if (!confirmEmptySave) {
        setConfirmEmptySave(true);
        setMessage({ kind: "error", text: w({ en: "The form is empty, so nothing was saved. Your saved plan is still here. Press Save again only if you really want to clear it — that cannot be undone.", bn: "ঘরগুলো খালি, তাই কিছু রাখা হয়নি। আগের পরিকল্পনা এখনও আছে। সত্যিই মুছতে চাইলে আবার রাখুন চাপুন — মুছলে আর ফেরানো যাবে না।" }) });
        return;
      }
    }
    if (!saveWatch(next)) return storageError();
    clearDraftStore();
    setDraft(null);
    setConfirmEmptySave(false);
    setMessage({ kind: "ok", text: hasSavedPlan(next) ? w({ en: "Saved on this phone.", bn: "এই ফোনে রাখা হয়েছে।" }) : w({ en: "Plan cleared from this phone.", bn: "পরিকল্পনা এই ফোন থেকে মুছে ফেলা হয়েছে।" }) });
  }

  const printLabels = {
    facility: w({ en: "Where to go", bn: "কোথায় যাবেন" }), driver: w({ en: "Who takes you", bn: "কে নিয়ে যাবেন" }),
    donor: w({ en: "Who gives blood", bn: "কে রক্ত দেবেন" }), contact: w({ en: "Emergency contact", bn: "জরুরি যোগাযোগ" }),
    none: w({ en: "No plan saved on this phone yet.", bn: "এই ফোনে এখনও কোনো পরিকল্পনা রাখা হয়নি।" }),
  };
  return (
    <>
    <section className={styles.planPrint} aria-hidden="true">
      <h2>{w({ en: "First 24 hours — emergency plan for the family", bn: "প্রথম ২৪ ঘণ্টা — পরিবারের জন্য জরুরি পরিকল্পনা" })}</h2>
      <ul>{planPrintLines(saved).map((line, i) => <li key={i}>{line.label === "none" ? printLabels.none : <><b>{printLabels[line.label]}:</b> {line.value}</>}</li>)}</ul>
      <p className={styles.planPrintUrgent}>{w({ en: "Emergency: call 999. Health advice: 16263.", bn: "জরুরি অবস্থায় ৯৯৯-এ কল করুন। স্বাস্থ্য পরামর্শ: ১৬২৬৩।" })}</p>
      <h2>{w(signs.title)}</h2>
      <ul>{signs.items.map((item) => <li key={item.en}>{w(item)}</li>)}</ul>
      <p>{w({ en: "Source", bn: "সূত্র" })}: {signs.cite}. {w({ en: "Clinical review of this wording is pending.", bn: "এই লেখার চিকিৎসকীয় যাচাই বাকি।" })}</p>
    </section>
    <div className={`grid grid-cols-1 gap-5 ${styles.planNoPrint}`} lang={language}>
      <header className="grid grid-cols-1 gap-2">
        <p className="font-semibold text-pro-primary">{w({ en: "Shonket", bn: "সংকেত" })}</p>
        <h1 id="shonket-screen-title" tabIndex={-1} className="text-3xl font-semibold">{w({ en: "The first 24 hours", bn: "প্রথম ২৪ ঘণ্টা" })}</h1>
        <p className="max-w-prose">{w({ en: "The first day after birth matters most. If you see any one of these signs, call 999 without waiting.", bn: "প্রসবের পর প্রথম ২৪ ঘণ্টা সবচেয়ে গুরুত্বপূর্ণ। এই লক্ষণগুলোর যেকোনো একটি দেখলে দেরি না করে ৯৯৯ নম্বরে ফোন করুন।" })}</p>
        <div className="flex flex-wrap gap-2">
          <a href="tel:999" className="pro-btn pro-btn-primary"><Phone size={18} aria-hidden="true" />{w({ en: "Call 999", bn: "৯৯৯-এ কল করুন" })}</a>
          <button type="button" className="pro-btn pro-btn-secondary" onClick={() => requestAnimationFrame(() => window.print())}><Printer size={18} aria-hidden="true" />{w({ en: "Print for the family", bn: "পরিবারের জন্য প্রিন্ট করুন" })}</button>
        </div>
      </header>

      <AppCard as="section" aria-labelledby="watch-status">
        <h2 id="watch-status" className="flex items-center gap-2 text-xl font-semibold"><Baby size={20} aria-hidden="true" />{w({ en: "Watch", bn: "নজর" })}</h2>
        <div role="status" className="mt-2" data-watch-state={state.state}>
          {state.state === "not_started" && <p>{w({ en: "Not started. Tap when the baby is born, or set the time.", bn: "শুরু হয়নি। শিশু জন্মালে চাপুন, অথবা সময় লিখুন।" })}</p>}
          {state.state === "first_day" && <p className="font-semibold">{w({ en: `First day: about ${n(state.hoursLeft)} hours left.`, bn: `প্রথম দিন: আর প্রায় ${n(state.hoursLeft)} ঘণ্টা।` })}</p>}
          {state.state === "first_day" && state.nextCheckin && <p>{w({ en: `Next look at the signs: ${time(state.nextCheckin)}. Look at the signs list now. If you see any of them, press Call 999.`, bn: `পরের বার লক্ষণ দেখার সময়: ${time(state.nextCheckin)}। এখনই লক্ষণের তালিকা দেখুন। কোনোটি দেখলে ৯৯৯-এ কল চাপুন।` })}</p>}
          {state.state === "second_day" && <p>{w({ en: "Second day. The signs stay here; reminders have stopped.", bn: "দ্বিতীয় দিন। লক্ষণগুলো এখানে থাকবে; মনে করানো বন্ধ।" })}</p>}
          {state.state === "ended" && <p>{w({ en: "The first two days are over. The signs list stays in Shonket.", bn: "প্রথম দুই দিন শেষ। লক্ষণের তালিকা সংকেতে থাকবে।" })} <Link className="underline" href="/safety/information/postpartum">{w({ en: "Signs after birth", bn: "প্রসবের পরের লক্ষণ" })}</Link></p>}
        </div>
        <div className="mt-3 flex flex-wrap items-end gap-2">
          {!saved.birthAt && <button type="button" className="pro-btn pro-btn-primary" onClick={() => { const birth = new Date(); if (!saveWatch({ ...saved, birthAt: birth.toISOString() })) { setMessage({ kind: "error", text: w({ en: "Could not start the watch on this phone.", bn: "এই ফোনে নজর রাখা শুরু করা গেল না।" }) }); return; } setNow(birth); setMessage({ kind: "ok", text: w({ en: "Started. The watch runs for 24 hours on this phone.", bn: "শুরু হয়েছে। এই ফোনে ২৪ ঘণ্টা চলবে।" }) }); }}>{w({ en: "Baby is here", bn: "শিশু জন্মেছে" })}</button>}
          <label className="grid min-w-0 max-w-full grid-cols-1 gap-1">{w({ en: "Birth time", bn: "জন্মের সময়" })}
            <input type="datetime-local" className="min-h-11 w-full min-w-0 rounded-field border border-pro-control-border bg-pro-bg px-3" value={saved.birthAt ? toLocalInput(saved.birthAt) : ""} onChange={(e) => { const d = new Date(e.target.value); const current = new Date(); if (!Number.isNaN(d.getTime()) && d <= current && saveWatch({ ...saved, birthAt: d.toISOString() })) setNow(current); }} />
          </label>
          <label className="inline-flex min-h-11 items-center gap-2"><input type="checkbox" role="switch" aria-label={w({ en: "Remind us to look at the signs every 4 hours (on this screen)", bn: "প্রতি ৪ ঘণ্টায় লক্ষণ দেখতে মনে করান (এই পাতায়)" })} className="size-5 accent-pro-primary" checked={saved.checkins} onChange={(e) => saveWatch({ ...saved, checkins: e.target.checked })} />{w({ en: "Remind us to look at the signs every 4 hours (on this screen)", bn: "প্রতি ৪ ঘণ্টায় লক্ষণ দেখতে মনে করান (এই পাতায়)" })}</label>
        </div>
      </AppCard>

      <AppCard as="section" aria-labelledby="watch-signs">
        <h2 id="watch-signs" className="text-xl font-semibold">{w(signs.title)}</h2>
        <ul className="mt-3 grid list-disc gap-1 ps-5">{signs.items.map((s) => <li key={s.en}>{w(s)}</li>)}</ul>
        <p className="mt-2 text-sm text-pro-muted">{w({ en: "Source", bn: "সূত্র" })}: {signs.cite}. {w({ en: "Clinical review of this wording is pending.", bn: "এই লেখার চিকিৎসকীয় যাচাই বাকি।" })}</p>
        <div className="mt-2"><ReadAloudButton text={signText} language={language} label={w({ en: "Listen to the signs", bn: "লক্ষণগুলো শুনুন" })} /></div>
      </AppCard>

      <AppCard as="section" aria-labelledby="watch-plan">
        <h2 id="watch-plan" className="text-xl font-semibold">{w({ en: "Where to go, who drives, who gives blood", bn: "কোথায় যাবেন, কে নিয়ে যাবেন, কে রক্ত দেবেন" })}</h2>
        <SavedHelpers watch={saved} w={w} />
        {saved.facilityName && <p className="mt-2 flex items-center gap-2"><MapPin size={17} aria-hidden="true" />{saved.facilityName}</p>}
        <details className="mt-3" open={!saved.facilityName && !saved.transport && !saved.donors.length}>
          <summary className="min-h-11 cursor-pointer font-semibold text-pro-primary">{w({ en: "Edit the plan", bn: "পরিকল্পনা বদলান" })}</summary>
          <form className="mt-3 grid grid-cols-1 gap-3" onSubmit={savePlan}>
            <label className="grid min-w-0 grid-cols-1 gap-1"><span className="flex items-center gap-2 font-semibold"><MapPin size={16} aria-hidden="true" />{w({ en: "Chosen facility", bn: "বেছে নেওয়া হাসপাতাল" })}</span>
              <input className="min-h-11 w-full min-w-0 rounded-field border border-pro-control-border bg-pro-bg px-3" maxLength={120} value={watch.facilityName ?? ""} onChange={(e) => edit({ facilityName: e.target.value })} />
            </label>
            <HelperFields label={w({ en: "Who drives", bn: "কে গাড়ি নিয়ে যাবেন" })} value={watch.transport} onChange={(transport) => edit({ transport })} />
            {[0, 1, 2].map((i) => (
              <HelperFields key={i} withGroup label={w({ en: `Blood donor ${i + 1}`, bn: `রক্তদাতা ${n(i + 1)}` })} value={watch.donors[i]}
                onChange={(d) => edit({ donors: [0, 1, 2].map((j) => (j === i ? d : watch.donors[j])) as Helper[] })} />
            ))}
            <div className="flex flex-wrap gap-2">
              <button type="submit" className="pro-btn pro-btn-primary"><Car size={17} aria-hidden="true" /><Droplet size={17} aria-hidden="true" />{w({ en: "Save the plan", bn: "পরিকল্পনা রাখুন" })}</button>
              {confirmClear
                ? <><button type="button" className="pro-btn pro-btn-primary" onClick={() => { if (!saveWatch(null)) return storageError(); setUndo(saved); setDraft(null); clearDraftStore(); setConfirmClear(false); setMessage({ kind: "ok", text: w({ en: "Cleared from this phone.", bn: "এই ফোন থেকে মুছে ফেলা হয়েছে।" }) }); }}>{w({ en: "Yes, clear everything", bn: "হ্যাঁ, সব মুছুন" })}</button>
                    <button type="button" className="pro-btn pro-btn-secondary" onClick={() => setConfirmClear(false)}>{w({ en: "Keep it", bn: "রেখে দিন" })}</button></>
                : <button type="button" className="pro-btn pro-btn-secondary" onClick={() => { setConfirmClear(true); setMessage({ kind: "error", text: w({ en: "Clearing everything cannot be undone after you leave this page.", bn: "এই পাতা ছাড়ার পর সব মুছে ফেলা আর ফেরানো যাবে না।" }) }); }}>{w({ en: "Clear everything", bn: "সব মুছুন" })}</button>}
              {undo && <button type="button" className="pro-btn pro-btn-secondary" onClick={() => { if (!saveWatch(undo)) return storageError(); setUndo(null); setMessage({ kind: "ok", text: w({ en: "Restored.", bn: "ফিরিয়ে আনা হয়েছে।" }) }); }}>{w({ en: "Undo", bn: "ফিরিয়ে আনুন" })}</button>}
            </div>
          </form>
        </details>
        {draft && <p role="status" className="mt-3 text-sm font-semibold">{w({ en: "Not saved yet. This edit is kept on this phone until you press Save the plan.", bn: "এখনও রাখা হয়নি। পরিকল্পনা রাখুন না চাপা পর্যন্ত এই বদল এই ফোনেই থাকবে।" })}</p>}
        <p className="mt-3 text-sm text-pro-muted">{w({ en: "Everything here stays on this phone. Nothing is sent. To share it, print it or show this screen. Print shows the saved plan, so save first if you changed anything.", bn: "এখানের সব এই ফোনেই থাকে। কিছু পাঠানো হয় না। শেয়ার করতে প্রিন্ট করুন বা এই পাতা দেখান। প্রিন্টে রাখা পরিকল্পনাই আসবে, তাই কিছু বদলে থাকলে আগে রাখুন।" })}</p>
      </AppCard>
      {message && <p role={message.kind === "error" ? "alert" : "status"} className="text-sm">{message.text}</p>}
    </div>
    </>
  );
}

function toLocalInput(iso: string) {
  const d = new Date(iso);
  const pad = (v: number) => String(v).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
