"use client";

import Link from "next/link";
import { useId, useState } from "react";
import { BookOpenText, CalendarDays, HeartPulse, Leaf, PenLine, Pill, TriangleAlert } from "lucide-react";
import { ui } from "./jibonrekha-ui";
import { bartaHref, recentRecoveryNotes, recoveryTopics, type RecoveryTopicId } from "./postpartum";
import { useL } from "./use-l";

type Props = {
  notes: readonly { note: string; occurred_at: string }[];
  now: number;
  onWriteNote: (topic: RecoveryTopicId) => void;
  onAddMedicine: () => void;
  onOpenCare: () => void;
};

/**
 * After-birth recovery overview. It shows only what she wrote, and opens existing places to write more.
 * There are no scores, thresholds or "all is well" messages, and a missing note is shown as "not written".
 */
export function RecoveryPanel({ notes, now, onWriteNote, onAddMedicine, onOpenCare }: Props) {
  const t = useL();
  const number = new Intl.NumberFormat(t.bn ? "bn-BD" : "en");
  const [open, setOpen] = useState<RecoveryTopicId | null>(null);
  const counts = recentRecoveryNotes(notes, now);
  const baseId = useId();
  return <section aria-labelledby={`${baseId}-title`} className="grid gap-4 rounded-hero bg-pro-surface p-5 sm:p-6">
    <div className="grid gap-1">
      <h2 id={`${baseId}-title`} className="text-xl font-semibold">{t("Your recovery, in your own words", "আপনার সেরে ওঠা, নিজের ভাষায়")}</h2>
      <p className="text-sm text-pro-muted">{t("Choose what you want to note or learn about. Nothing here is a check or a score; a topic with no note only means you have not written one.",
        "যা নিয়ে লিখতে বা জানতে চান, বেছে নিন। এটা কোনো পরীক্ষা বা স্কোর নয়; কোনো বিষয়ে নোট না থাকলে শুধু বোঝায় আপনি এখনও লেখেননি।")}</p>
    </div>
    <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
      {recoveryTopics.map(topic => {
        const count = counts.get(topic.id) ?? 0;
        const expanded = open === topic.id;
        const panelId = `${baseId}-${topic.id}`;
        const barta = bartaHref(topic, t.bn);
        return <li key={topic.id} className="grid content-start rounded-field border border-pro-border bg-pro-elevated">
          <button type="button" aria-expanded={expanded} aria-controls={panelId} onClick={() => setOpen(expanded ? null : topic.id)}
            className="grid min-h-16 gap-0.5 rounded-field p-3 text-left focus-visible:outline-3 focus-visible:-outline-offset-2 focus-visible:outline-pro-focus">
            <span className="font-semibold">{t(...topic.label)}</span>
            <span className="text-sm text-pro-muted">{count
              ? t(`${count} note${count === 1 ? "" : "s"} in the last 7 days`, `গত ৭ দিনে ${number.format(count)}টি নোট`)
              : t("Not written in the last 7 days", "গত ৭ দিনে লেখা হয়নি")}</span>
          </button>
          <div id={panelId} hidden={!expanded} className="grid gap-2 border-t border-pro-border p-3 text-sm">
            <button type="button" onClick={() => onWriteNote(topic.id)} className={`${ui.secondary} ${ui.small} w-fit`}><PenLine className="size-4" aria-hidden="true" />{t("Write a note", "নোট লিখুন")}</button>
            {barta && <Link href={barta} className={`${ui.link} w-fit`}><BookOpenText className="size-4" aria-hidden="true" />{t("Read a reviewed answer in Barta", "বার্তায় যাচাই করা উত্তর পড়ুন")}</Link>}
            {topic.shonket && <Link href={`/safety/information/${topic.shonket}`} className={`${ui.link} w-fit`}><TriangleAlert className="size-4" aria-hidden="true" />{t("Warning signs after birth (Shonket, WHO)", "জন্মের পর সতর্ক লক্ষণ (সংকেত, ডব্লিউএইচও)")}</Link>}
            {topic.shusthota && <Link href="/app/shusthota" className={`${ui.link} w-fit`}><Leaf className="size-4" aria-hidden="true" />{t("Wellbeing support in Shusthota", "সুস্থতায় সহায়তা")}</Link>}
          </div>
        </li>;
      })}
    </ul>
    <div className="flex flex-wrap gap-x-5 gap-y-2 border-t border-pro-border pt-3 text-sm">
      <button type="button" onClick={onAddMedicine} className={ui.link}><Pill className="size-4" aria-hidden="true" />{t("Record a medicine", "ওষুধ লিখুন")}</button>
      <button type="button" onClick={onOpenCare} className={ui.link}><CalendarDays className="size-4" aria-hidden="true" />{t("Follow-up visits and preparation", "ফলো-আপ ভিজিট ও প্রস্তুতি")}</button>
      <Link href="/safety" className={ui.link}><HeartPulse className="size-4" aria-hidden="true" />{t("Need help now? Shonket", "এখনই সাহায্য? সংকেত")}</Link>
    </div>
  </section>;
}
