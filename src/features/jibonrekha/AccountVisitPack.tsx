"use client";

import Link from "next/link";
import { useState, type RefObject } from "react";
import { Check, Plus } from "lucide-react";
import { SubviewHeader, ui } from "./jibonrekha-ui";
import { CarePrintDialog } from "./care-plan/CarePrintDialog";
import { unitLabel, useL } from "./use-l";

export type VisitPackRow = {
  id: string;
  subject: "mother" | "baby";
  child?: { number: number; label: string };
  label: string;
  value: string;
  unit: string | null;
  observedAt: string;
  source: string;
  /** Mother rows only: her pregnancy label, or null when none was recorded. */
  pregnancyLabel?: string | null;
};

type Filter = "all" | "mother" | "baby";
const groupPreview = 3;

export function AccountVisitPack({ rows, onBack, headingRef, inline = false }: { rows: VisitPackRow[]; onBack: () => void; headingRef?: RefObject<HTMLHeadingElement | null>; inline?: boolean }) {
  const t = useL();
  const n = (value: number) => new Intl.NumberFormat(t.bn ? "bn-BD" : "en").format(value);
  const printSubject = (row: VisitPackRow) => row.subject === "mother" ? t("Mother", "মা")
    : row.child ? t(`Child ${n(row.child.number)} · ${row.child.label}`, `শিশু ${n(row.child.number)} · ${row.child.label}`) : t("Child", "শিশু");
  const pregnancyText = (row: VisitPackRow) => row.subject === "mother" ? ` · ${row.pregnancyLabel ?? t("Pregnancy not recorded", "গর্ভকাল লেখা নেই")}` : "";
  const [selected, setSelected] = useState<string[]>([]);
  const [filter, setFilter] = useState<Filter>("all");
  const [expanded, setExpanded] = useState<string[]>([]);
  const [previewTrigger, setPreviewTrigger] = useState<HTMLButtonElement | null>(null);
  const chosen = rows.filter((row) => selected.includes(row.id));
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dhaka" }).format(new Date());
  const paperDate = new Intl.DateTimeFormat(t.bn ? "bn-BD" : "en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Dhaka" }).format(new Date());
  const filtered = rows.filter((row) => filter === "all" || row.subject === filter);
  // Rows arrive newest-first; grouping keeps that order inside each group.
  const grouped = new Map<string, VisitPackRow[]>();
  for (const row of filtered) {
    const key = `${row.subject}:${row.child?.number ?? ""}:${row.label}`;
    const items = grouped.get(key);
    if (items) items.push(row);
    else grouped.set(key, [row]);
  }
  const groups = [...grouped].map(([key, items]) => {
    const open = expanded.includes(key);
    return { key, items, open, shown: open ? items : items.slice(0, groupPreview) };
  });
  const shownIds = groups.flatMap(({ shown }) => shown.map(row => row.id));
  const count = (subject: Filter) => rows.filter((row) => subject === "all" || row.subject === subject).length;
  function setMany(ids: string[], on: boolean) {
    setSelected((previous) => on ? [...new Set([...previous, ...ids])] : previous.filter((id) => !ids.includes(id)));
  }
  function toggle(id: string) {
    setMany([id], !selected.includes(id));
  }
  const measurementTable = <table className="w-full table-fixed text-start text-sm [overflow-wrap:anywhere]">
    <thead><tr className="border-b border-pro-border">{[t("Who", "কার"), t("Item", "তথ্য"), t("Value", "মান"), t("Date", "তারিখ"), t("Source", "উৎস")].map(label => <th key={label} scope="col" className="p-1 text-start">{label}</th>)}</tr></thead>
    <tbody>{chosen.map(row => <tr key={row.id} className="border-b border-pro-border align-top">
      <td className="p-1">{printSubject(row)}</td>
      <th scope="row" className="p-1 text-start">{row.label}</th>
      <td className="p-1">{row.value} {unitLabel(row.unit, t.bn)}</td>
      <td className="p-1">{row.observedAt}</td>
      <td className="p-1">{row.source}{pregnancyText(row)}</td>
    </tr>)}</tbody>
  </table>;

  return <section className={`account-visit-pack grid max-w-5xl gap-5 ${inline ? "jr-pack-inline" : "@container"}`} lang={t.bn ? "bn" : "en"}>
    {inline ? <header><h2>{t("Print measurement list", "মাপের তালিকা প্রিন্ট")}</h2><p className="text-pro-muted">{t("The doctor wants to see how your measurements change over time. Tap to choose the ones to show. Beside them you will see how the paper will look.", "ডাক্তার জানতে চান আপনার মাপ সময়ের সাথে কেমন বদলাচ্ছে। যে মাপগুলো দেখাতে চান, চাপ দিয়ে বেছে নিন। পাশে কাগজটা কেমন হবে দেখবেন।")}</p></header>
      : <SubviewHeader title={t("Print measurement list", "মাপের তালিকা প্রিন্ট")} headingRef={headingRef} onBack={onBack}
        description={t("Only the measurements you choose will print or become a PDF. Name and contact details are not in it.", "শুধু আপনার বাছা মাপ প্রিন্ট বা PDF হবে। নাম ও যোগাযোগের তথ্য এতে থাকে না।")} />}
    {rows.length ? <>
      {inline && <div className="jr-pack-inline-rows">{rows.map(row => <label key={row.id} className="jr-pack-inline-row"><input type="checkbox" checked={selected.includes(row.id)} onChange={() => toggle(row.id)} /><span><b>{row.subject === "baby" ? (row.child?.label ?? t("Child", "শিশু")) + " · " : ""}{row.label} {row.value} {unitLabel(row.unit, t.bn)}</b><small>{row.observedAt} · {row.source}{pregnancyText(row)}</small></span></label>)}</div>}
      <details className={inline ? "jr-pack-extra" : "jr-pack-controls"} open={inline ? undefined : true}><summary className={inline ? "min-h-11 cursor-pointer text-pro-primary" : "hidden"}>{t("Selection, groups and paper preview", "বাছাই, দল ও কাগজের পূর্বরূপ")}</summary>
      <div className="jr-pack-grid">
      <div className="grid min-w-0 gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <fieldset>
            <legend className="sr-only">{t("Whose information to show", "কার তথ্য দেখাবেন")}</legend>
            <div className="flex w-fit flex-wrap gap-1 rounded-[1.75rem] border-[1.5px] border-pro-control-border bg-pro-elevated p-1">
              {([["all", t("All", "সব")], ["mother", t("Mother", "মা")], ["baby", t("Child", "শিশু")]] as const).map(([value, label]) => <label key={value} className={`inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-pill px-4 font-semibold has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-pro-focus ${filter === value ? "bg-pro-primary text-pro-on-primary" : "text-pro-primary hover:bg-pro-surface"}`}>
                <input type="radio" name="pack-filter" value={value} checked={filter === value} onChange={() => setFilter(value)} className="sr-only" />{label} ({n(count(value))})
              </label>)}
            </div>
          </fieldset>
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={!shownIds.length} onClick={() => setMany(shownIds, true)} className={`${ui.secondary} ${ui.small}`}>{t("Select all shown", "দেখানো সব বাছুন")}</button>
            <button type="button" disabled={!selected.length} onClick={() => setMany(selected, false)} className={`${ui.secondary} ${ui.small}`}>{t("Clear selection", "বাছাই মুছুন")}</button>
          </div>
        </div>

        <div className="grid gap-4">
          {groups.map(({ key, items, shown, open }) => {
            const picked = items.filter((row) => selected.includes(row.id)).length;
            return <fieldset key={key} className="grid gap-2">
              <legend className="float-left w-full">
                <span className="flex flex-wrap items-center gap-2 pb-2 text-lg font-semibold">
                  <span className={`inline-block size-3 shrink-0 ${items[0].subject === "mother" ? "rounded-full bg-pro-primary" : "border-2 border-pro-primary"}`} aria-hidden="true" />
                  {items[0].label} · {printSubject(items[0])}
                  {items[0].child && <small className="text-pro-muted [overflow-wrap:anywhere]">{items[0].child.label}</small>}
                  <span className={ui.tag}>{t(`${n(items.length)} items`, `${n(items.length)}টি`)}{picked ? t(` · ${n(picked)} chosen`, ` · ${n(picked)}টি বাছাই`) : ""}</span>
                </span>
              </legend>
              {shown.map((row) => {
                const checked = selected.includes(row.id);
                return <label key={row.id} className="jr-print-choice">
                  <input type="checkbox" className="sr-only" checked={checked} onChange={() => toggle(row.id)} />
                  <span className="jr-print-check" aria-hidden="true">{checked ? <Check className="size-4" /> : <Plus className="size-4" />}</span>
                  <span className="grid min-w-0"><strong className="[overflow-wrap:anywhere]">{row.label} · {row.value} {unitLabel(row.unit, t.bn)}</strong><span className="text-sm text-pro-muted">{row.observedAt} · {row.source}{pregnancyText(row)}</span></span>
                </label>;
              })}
              <div className="flex flex-wrap gap-x-4">
                {items.length > groupPreview && <button type="button" aria-expanded={open} onClick={() => setExpanded((previous) => open ? previous.filter((item) => item !== key) : [...previous, key])} className={ui.link}>{open ? t("Show less", "কম দেখান") : t(`Show ${n(items.length - groupPreview)} more`, `আরও ${n(items.length - groupPreview)}টি দেখুন`)}</button>}
                <button type="button" onClick={() => setMany(items.map((row) => row.id), picked < items.length)} className={ui.link}>{picked < items.length ? t("Select all in this group", "এই দলের সব বাছুন") : t("Clear this group\u2019s selection", "এই দলের বাছাই মুছুন")}</button>
              </div>
            </fieldset>;
          })}
        </div>
      </div>
      <section className="jr-pack-paper" aria-label={t("Print preview", "প্রিন্টের পূর্বরূপ")}>
        <header className="jr-pack-paper-header"><strong>{t("My measurements", "আমার মাপ")}</strong><time dateTime={today}>{paperDate}</time></header>
        {chosen.length ? measurementTable : <p className="py-8 text-center">{t("Choose measurements", "মাপ বেছে নিন")}</p>}
        <p className="jr-pack-paper-fine">{t("Chosen measurements · no name or phone number in this", "বাছা মাপ · নাম ও ফোন নম্বর এতে নেই")}</p>
      </section>
      </div>
      </details>
      {previewTrigger && <CarePrintDialog title={t("Jibonrekha · Visit pack", "জীবনরেখা · ভিজিটের প্যাকেট")} onClose={() => setPreviewTrigger(null)} returnFocusTo={previewTrigger}>
        <section className="account-visit-pack-sheet grid gap-3">
          <header className="border-b border-pro-text pb-3">
            <p className="text-sm">{t("Name and contact details have been left out.", "নাম ও যোগাযোগের তথ্য বাদ দেওয়া হয়েছে।")}</p>
          </header>
          {measurementTable}
        </section>
      </CarePrintDialog>}
    <div className="jr-pack-actions">
      <p role="status" className="sr-only">{chosen.length ? t(`${n(chosen.length)} items chosen`, `${n(chosen.length)}টি তথ্য বাছা হয়েছে`) : t("Nothing chosen yet — tick above", "এখনো কিছু বাছা হয়নি — ওপরে টিক দিন")}</p>
      <button type="button" aria-haspopup="dialog" disabled={!chosen.length} onClick={event => setPreviewTrigger(event.currentTarget)} className={`${ui.primary} w-fit`}>{inline ? t("Review, then print or PDF", "দেখে প্রিন্ট বা PDF") : t("Print or PDF", "প্রিন্ট বা PDF")}</button>
      <p className="text-sm text-pro-muted">{t("Nothing is sent to anyone. To send it, ", "কাউকে পাঠানো হয় না। পাঠাতে চাইলে ")}<Link href="/app/bondhon" className={ui.link}>{t("give separate consent in Bondhon", "বন্ধনে আলাদা অনুমতি দিন")}</Link>{t(".", "।")}</p>
    </div>
    </> : <p className="account-visit-pack-sheet rounded-card border border-dashed border-pro-control-border bg-pro-elevated p-5 text-pro-muted">{t("No measurements to choose yet.", "এখনও বেছে নেওয়ার মতো মাপ নেই।")}</p>}
  </section>;
}
