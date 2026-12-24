"use client";

import Link from "next/link";
import { ArrowUpRight, Check } from "lucide-react";
import { useEffect, useId, useRef, useState, useSyncExternalStore } from "react";
import { supportTaskListSchema } from "@/lib/contracts/support-tasks";
import { EMPTY_WATCH, readWatch, subscribeWatch } from "@/features/shonket/first-24h";
import { ui } from "../jibonrekha-ui";
import { useL } from "../use-l";
import { CarePrintDialog } from "./CarePrintDialog";
import { bagItems, cleanAmount, planItems, progress, readPlan, statuses, writePlan, type BirthPlan, type PlanItemId, type PlanStatus } from "./birth-plan";

export const itemCopy: Record<PlanItemId, { en: string; bn: string; hintEn: string; hintBn: string; link?: { href: string; en: string; bn: string } }> = {
  alt_facility: { en: "Alternative facility", bn: "বিকল্প সেবাকেন্দ্র", hintEn: "Where you would go if the first place is not possible", hintBn: "প্রথম জায়গায় যাওয়া না গেলে কোথায় যাবেন", link: { href: "/app/poth", en: "Find in Poth", bn: "পথে খুঁজুন" } },
  alt_transport: { en: "Backup transport", bn: "বিকল্প যানবাহন", hintEn: "Another vehicle or driver, with a phone number", hintBn: "আরেকটি গাড়ি বা চালক, ফোন নম্বরসহ" },
  companion: { en: "Birth companion", bn: "প্রসবের সময়ের সঙ্গী", hintEn: "Who will be with you", hintBn: "কে আপনার সঙ্গে থাকবেন", link: { href: "/app/bondhon#practical-help", en: "Ask a supporter for help (Bondhon)", bn: "সহায়কের সাহায্য চান (বন্ধন)" } },
  contacts: { en: "People to call", bn: "যাদের ফোন করবেন", hintEn: "Family or neighbours who can help at any hour", hintBn: "যেকোনো সময় সাহায্য করতে পারেন এমন পরিবার বা প্রতিবেশী" },
  money: { en: "Money set aside", bn: "আলাদা করে রাখা টাকা", hintEn: "Your own amount for travel and costs", hintBn: "যাতায়াত ও খরচের জন্য আপনার নিজের হিসাব" },
  documents: { en: "Documents to carry", bn: "সঙ্গে নেওয়ার কাগজ", hintEn: "Card, reports and test results", hintBn: "কার্ড, রিপোর্ট ও পরীক্ষার ফল", link: { href: "/app/bujhi", en: "Your reports in Bujhi", bn: "বুঝিতে আপনার রিপোর্ট" } },
  questions: { en: "Questions to ask", bn: "যা জিজ্ঞেস করবেন", hintEn: "For your next visit or the facility", hintBn: "পরের ভিজিট বা সেবাকেন্দ্রের জন্য", link: { href: "/app/ask", en: "Ask Barta for help", bn: "বার্তার সাহায্য নিন" } },
  notes: { en: "My notes", bn: "আমার নোট", hintEn: "Anything else for the day", hintBn: "সেদিনের জন্য আর যা কিছু" },
};
export const statusCopy: Record<PlanStatus, [string, string]> = {
  not_prepared: ["Not settled yet", "এখনো ঠিক হয়নি"], planned: ["Thinking about it", "ভাবছি"], partly_prepared: ["Partly settled", "কিছুটা ঠিক"], completed: ["Settled", "ঠিক হয়েছে"],
  needs_review: ["Needs review", "আবার দেখতে হবে"], not_applicable: ["Not for me", "প্রযোজ্য নয়"],
};
const bagCopy: Record<(typeof bagItems)[number], [string, string]> = {
  id_card: ["National ID or other ID", "জাতীয় পরিচয়পত্র বা অন্য পরিচয়পত্র"], health_card: ["Pregnancy or health card", "গর্ভকালীন বা স্বাস্থ্য কার্ড"],
  reports: ["Reports and test results", "রিপোর্ট ও পরীক্ষার ফল"], mother_clothes: ["Clothes for you", "আপনার কাপড়"],
  baby_clothes: ["Clothes and a wrap for the baby", "শিশুর কাপড় ও মোড়ানোর কাপড়"], cloths_pads: ["Clean cloths or pads", "পরিষ্কার কাপড় বা প্যাড"],
  money: ["Money", "টাকা"], phone_charger: ["Phone and charger", "ফোন ও চার্জার"], food_water: ["Water and light food", "পানি ও হালকা খাবার"],
};

/** Birth preparedness in Care Plan. On this device only, like the existing Poth/Shonket birth plan. */
export type PreparationProgress = { settled: number; total: number; bag: number; bagTotal: number };

export function BirthPlanPanel({ onProgress, bagOnly = false, accountId, active = true }: {
  onProgress?: (progress: PreparationProgress) => void; bagOnly?: boolean;
  /** Scopes the on-device plan to this account. Without it the plan reads empty and saving fails closed. */
  accountId?: string;
  /** Pass false while the panel is mounted hidden; the support-tasks fetch waits until first visible. */
  active?: boolean;
} = {}) {
  const t = useL();
  const uid = useId();
  const watch = useSyncExternalStore(subscribeWatch, readWatch, () => EMPTY_WATCH);
  const [plan, setPlan] = useState<BirthPlan>(() => readPlan(accountId));
  const [open, setOpen] = useState<PlanItemId | null>(null);
  const [saveError, setSaveError] = useState(false);
  const [amountError, setAmountError] = useState(false);
  const textTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingText = useRef<{ id: PlanItemId; text: string } | null>(null);
  const helpFetched = useRef(false);
  // A different account on the same device must never see the previous account's plan.
  const [planAccount, setPlanAccount] = useState(accountId);
  if (planAccount !== accountId) { setPlanAccount(accountId); setPlan(readPlan(accountId)); }
  const [preview, setPreview] = useState(false);
  // Compact summary of her Bondhon tasks; counts only, no task text. Silent when the service is unavailable.
  const [help, setHelp] = useState<{ open: number; seen: number; done: number } | null>(null);
  useEffect(() => {
    if (!active || helpFetched.current) return;
    helpFetched.current = true;
    let live = true;
    fetch("/api/support-tasks", { cache: "no-store", credentials: "same-origin" }).then(r => r.ok ? r.json() : null).then((body: { tasks?: unknown } | null) => {
      const parsed = supportTaskListSchema.safeParse(body?.tasks);
      if (!live || !parsed.success) return;
      const mine = parsed.data.filter(task => task.mine);
      setHelp({ open: mine.filter(x => x.status === "assigned").length, seen: mine.filter(x => x.status === "acknowledged").length, done: mine.filter(x => x.status === "completed").length });
    }).catch(() => undefined);
    return () => { live = false; };
  }, [active]);
  const number = new Intl.NumberFormat(t.bn ? "bn-BD" : "en");

  // Each change applies to the newest saved plan, so quick edits to different items never overwrite each other.
  function update(change: (current: BirthPlan) => BirthPlan) {
    const next = change(readPlan(accountId));
    setPlan(next);
    try { writePlan(next, accountId); setSaveError(false); } catch { setSaveError(true); }
  }
  // Text saves as she types (debounced), so killing the tab no longer loses it; blur/unmount flush.
  function saveText(id: PlanItemId, text: string) {
    pendingText.current = null;
    setItem(id, saved => text === saved.text ? {} : { text, status: saved.status === "not_prepared" && text.trim() ? "planned" : saved.status });
  }
  function queueText(id: PlanItemId, text: string) {
    pendingText.current = { id, text };
    if (textTimer.current) clearTimeout(textTimer.current);
    textTimer.current = setTimeout(() => saveText(id, text), 600);
  }
  function flushText(id: PlanItemId, text: string) {
    if (textTimer.current) clearTimeout(textTimer.current);
    saveText(id, text);
  }
  useEffect(() => () => {
    if (textTimer.current) clearTimeout(textTimer.current);
    const pending = pendingText.current;
    pendingText.current = null;
    if (!pending) return;
    try {
      const current = readPlan(accountId);
      const saved = current.items[pending.id];
      if (pending.text !== saved.text) writePlan({ ...current, items: { ...current.items, [pending.id]: { ...saved, text: pending.text,
        status: saved.status === "not_prepared" && pending.text.trim() ? "planned" : saved.status, updatedAt: new Date().toISOString() } } }, accountId);
    } catch { /* panel is gone; nothing honest left to show */ }
  }, [accountId]);
  function setItem(id: PlanItemId, change: (item: BirthPlan["items"][PlanItemId]) => Partial<BirthPlan["items"][PlanItemId]>) {
    update(current => {
      const changed = change(current.items[id]);
      if (Object.keys(changed).length === 0) return current; // leaving a box without editing changes nothing
      return { ...current, items: { ...current.items, [id]: { ...current.items[id], ...changed, updatedAt: new Date().toISOString() } } };
    });
  }
  const facilityDone = Boolean(watch.facilityName);
  const transportDone = Boolean(watch.transport?.name);
  const { settled, total } = progress(plan, Number(facilityDone) + Number(transportDone), 2);
  const bagCount = bagItems.filter(id => plan.bag[id]).length;
  useEffect(() => {
    onProgress?.({ settled, total, bag: bagCount, bagTotal: bagItems.length });
  }, [bagCount, onProgress, settled, total]);

  return (
    <section aria-labelledby={`${uid}-title`} className={`${ui.card} jr-plan-panel grid gap-5 sm:p-6`}>
      <header className="grid gap-2">
        <h2 id={`${uid}-title`} className="font-semibold">{bagOnly ? t("Packing checklist", "ব্যাগ গোছানো") : t("Preparing to go to hospital", "হাসপাতালে যাওয়ার প্রস্তুতি")}</h2>
        <p className="text-sm text-pro-muted">{t("Practical preparation only; it says nothing about how your birth will go. Saved on this device only, not in your account. Fill in only what applies.",
          bagOnly ? "যা নিয়েছেন, টিক দিন। এই তথ্য শুধু এই ফোনে থাকে, অ্যাকাউন্টে নয়।" : "প্রতিটা কতটা ঠিক হয়েছে, বেছে দিন। এই তথ্য শুধু এই ফোনে থাকে, অ্যাকাউন্টে নয়।")}</p>
        {saveError && <p role="alert" className="text-sm text-pro-danger">{t("Could not save on this device. Your text is still on screen.", "এই ডিভাইসে রাখা গেল না। আপনার লেখা পর্দায় রয়ে গেছে।")}</p>}
      </header>

      <ul className="jr-plan-rows" hidden={bagOnly}>
        {/* From the shared Shonket / Poth plan: one source for the facility and transport. */}
        {[
          { key: "facility", done: facilityDone, label: t("Preferred facility", "পছন্দের সেবাকেন্দ্র"), value: watch.facilityName, href: "/app/poth", action: t("Choose in Poth", "পথে বেছে নিন") },
          { key: "transport", done: transportDone, label: t("Transport", "যানবাহন"), value: watch.transport ? `${watch.transport.name}${watch.transport.phone ? ` · ${watch.transport.phone}` : ""}` : undefined, href: "/app/safety", action: t("Set in Shonket", "সংকেতে ঠিক করুন") },
        ].map(row => <li key={row.key} className="jr-plan-row">
          <span className="grid min-w-0"><span className="font-semibold">{row.label}</span><span className="text-sm text-pro-muted [overflow-wrap:anywhere]">{row.value ?? t("Not chosen yet", "এখনও বাছা হয়নি")}</span></span>
          <span className="flex items-center gap-3">{row.done && <span className={ui.tag}><Check className="size-3.5" aria-hidden="true" />{t("Done", "সম্পন্ন")}</span>}
            <Link href={row.href} className={`${ui.link} text-sm`}>{row.action}<ArrowUpRight className="size-4" aria-hidden="true" /></Link></span>
        </li>)}
        {planItems.map(id => {
          const item = plan.items[id];
          const copy = itemCopy[id];
          const panelId = `${uid}-${id}`;
          return <li key={id} className="jr-plan-row">
            <button type="button" aria-expanded={open === id} aria-controls={panelId} onClick={() => setOpen(open === id ? null : id)}
              className="flex min-h-11 w-full items-center justify-between gap-3 text-left focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-pro-focus">
              <span className="grid min-w-0"><span className="font-semibold">{t(copy.en, copy.bn)}</span>
                <span className="text-sm text-pro-muted [overflow-wrap:anywhere]">{id === "money" && item.amount !== null ? `৳${number.format(item.amount)}${item.text ? ` · ${item.text.slice(0, 60)}${item.text.length > 60 ? "…" : ""}` : ""}` : item.text ? `${item.text.slice(0, 80)}${item.text.length > 80 ? "…" : ""}` : t(copy.hintEn, copy.hintBn)}</span></span>
            </button>
            <select className={ui.input} aria-label={t(`Status: ${copy.en}`, `অবস্থা: ${copy.bn}`)} value={item.status}
              onChange={event => {
                const status = event.target.value as PlanStatus;
                setItem(id, () => ({ status }));
              }}>
                  {statuses.filter(status => status !== "needs_review" || item.status === "needs_review").map(status => <option key={status} value={status}>{t(...statusCopy[status])}</option>)}
            </select>
            {open === id && <div id={panelId} className="col-span-full grid gap-3">
              <label className={ui.field}>{t("Details", "বিস্তারিত")}
                <textarea className={`${ui.input} min-h-24`} maxLength={600} defaultValue={item.text}
                  onChange={event => queueText(id, event.target.value)}
                  onBlur={event => flushText(id, event.target.value)} />
                <span className={ui.hint}>{t("Saves as you type.", "লিখতে লিখতেই সংরক্ষিত হয়।")}</span></label>
              {id === "money" && <label className={ui.field}>{t("Amount (taka)", "পরিমাণ (টাকা)")}
                <input className={ui.input} type="text" inputMode="numeric" aria-invalid={amountError || undefined} defaultValue={item.amount ?? ""}
                  onBlur={event => {
                    const raw = event.target.value.trim();
                    const amount = cleanAmount(raw);
                    // A mistyped amount must never silently erase the saved one.
                    if (raw && amount === null) { event.target.value = item.amount === null ? "" : String(item.amount); setAmountError(true); return; }
                    setAmountError(false);
                    setItem(id, saved => amount === saved.amount ? {} : { amount, status: saved.status === "not_prepared" && amount !== null ? "planned" : saved.status });
                  }} />
                <span className={ui.hint} role={amountError ? "alert" : undefined}>{amountError
                  ? t("That amount could not be saved; your earlier amount is kept. Whole taka only, up to 10,000,000.", "এই পরিমাণ রাখা গেল না; আগের পরিমাণই রয়ে গেছে। শুধু পূর্ণ টাকা, সর্বোচ্চ ১,০০,০০,০০০।")
                  : t("Leave empty if you have not decided. Whole taka only.", "ঠিক না করলে খালি রাখুন। শুধু পূর্ণ টাকা।")}</span></label>}
              {copy.link && <Link href={copy.link.href} className={`${ui.link} w-fit text-sm sm:col-span-2`}>{t(copy.link.en, copy.link.bn)}<ArrowUpRight className="size-4" aria-hidden="true" /></Link>}
            </div>}
          </li>;
        })}
      </ul>

      {!bagOnly && help && help.open + help.seen + help.done > 0 && <p className="flex flex-wrap items-center justify-between gap-2 rounded-field bg-pro-surface p-3 text-sm">
        <span>{t(`Help from supporters: ${help.open} not yet seen · ${help.seen} seen · ${help.done} marked done`,
          `সহায়কদের সাহায্য: ${number.format(help.open)}টি এখনও দেখেননি · ${number.format(help.seen)}টি দেখেছেন · ${number.format(help.done)}টি সম্পন্ন বলেছেন`)}</span>
        <Link href="/app/bondhon#practical-help" className={`${ui.link} text-sm`}>{t("Open in Bondhon", "বন্ধনে খুলুন")}<ArrowUpRight className="size-4" aria-hidden="true" /></Link></p>}

      <details className="jr-plan-storage"><summary className="min-h-11 cursor-pointer text-sm text-pro-primary">{t("Device storage and progress", "এই ডিভাইসে রাখা ও অগ্রগতি")}</summary>        <span className={`${ui.tag} jr-plan-device`}>{t("Stored on this device", "এই ডিভাইসে রাখা")}</span>
        {!bagOnly && <><div className="h-2 rounded-pill bg-pro-surface-2" aria-hidden="true"><div className="jr-clay-button h-full rounded-pill" style={{ width: `${(settled / total) * 100}%` }} /></div>
        <p className="text-sm text-pro-muted">{t(`${settled} of ${total} settled`, `${number.format(settled)}টি ঠিক হয়েছে, ${number.format(total)}টির মধ্যে`)}</p></>}
<p className="text-sm text-pro-muted">{t("Saved on this device.", "এই তথ্য শুধু এই ফোনে থাকে।")}</p></details>
      <fieldset className="grid gap-2">
        <legend className={`${bagOnly ? "sr-only" : "mb-2 font-semibold"}`}>{t("Bag for the facility", "হাসপাতালের ব্যাগে যা নেবেন")} <small>{number.format(bagCount)}/{number.format(bagItems.length)}</small></legend>
        <div className="jr-plan-bag">
          {bagItems.map(id => <label key={id} className="jr-rail-row flex min-h-11 items-center gap-3 hover:bg-pro-surface">
            <input type="checkbox" className="size-5 accent-[var(--pro-primary)]" checked={Boolean(plan.bag[id])}
              onChange={event => { const checked = event.target.checked; update(current => ({ ...current, bag: { ...current.bag, [id]: checked } })); }} />{t(...bagCopy[id])}</label>)}
        </div>
      </fieldset>

      {!bagOnly && <div className="flex flex-wrap items-center gap-3 border-t border-pro-border pt-4">
        <button type="button" className={ui.primary} aria-haspopup="dialog" onClick={() => setPreview(true)}>{t("Preview and print summary", "সারাংশ দেখুন ও প্রিন্ট করুন")}</button>
        <Link href="/app/safety" className={`${ui.link} text-sm`}>{t("Warning signs and urgent help (Shonket)", "বিপদচিহ্ন ও জরুরি সাহায্য (সংকেত)")}</Link>
      </div>}
      {preview && <CarePrintDialog title={t("Birth preparation summary", "প্রসবের প্রস্তুতির সারাংশ")} onClose={() => setPreview(false)}>
        <p className="font-semibold">{t("My birth preparation (my own notes, not a medical document). All filled items are included, including contacts and money.", "আমার প্রসবের প্রস্তুতি (নিজের নোট, চিকিৎসা নথি নয়)। ভরা সব তথ্যই আছে, যাদের ফোন করবেন ও টাকার হিসাবসহ।")}</p>
        <p>{t("Preferred facility", "পছন্দের সেবাকেন্দ্র")}: {watch.facilityName ?? "—"}</p>
        <p>{t("Transport", "যানবাহন")}: {watch.transport?.name ?? "—"}{watch.transport?.phone ? ` · ${watch.transport.phone}` : ""}</p>
        {planItems.filter(id => plan.items[id].text || plan.items[id].amount !== null || plan.items[id].status !== "not_prepared").map(id => <p key={id} className="[overflow-wrap:anywhere]">
          {t(itemCopy[id].en, itemCopy[id].bn)} ({t(...statusCopy[plan.items[id].status])}): {plan.items[id].amount !== null ? `৳${number.format(plan.items[id].amount!)} ` : ""}{plan.items[id].text || (plan.items[id].amount === null ? "—" : "")}</p>)}
        <p>{t("Bag", "ব্যাগ")}: {bagItems.filter(id => plan.bag[id]).map(id => t(...bagCopy[id])).join(", ") || "—"}</p>
      </CarePrintDialog>}
    </section>
  );
}
