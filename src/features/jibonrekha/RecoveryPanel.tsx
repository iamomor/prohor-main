"use client";

import Link from "next/link";
import { useId, type ReactNode } from "react";
import { ui } from "./jibonrekha-ui";
import { recentRecoveryNotes, recoveryTopics, type RecoveryTopicId } from "./postpartum";
import { useL } from "./use-l";

type Props = {
  notes: readonly { note: string; occurred_at: string }[];
  now: number;
  onWriteNote: (topic: RecoveryTopicId) => void;
  onAddMedicine: () => void;
  onOpenCare: () => void;
  children?: ReactNode;
};

/**
 * After-birth recovery overview. It shows only what she wrote, and opens existing places to write more.
 * There are no scores, thresholds or "all is well" messages, and a missing note is shown as "not written".
 */
export function RecoveryPanel({ notes, now, onWriteNote, onAddMedicine, onOpenCare, children }: Props) {
  const t = useL();
  const number = new Intl.NumberFormat(t.bn ? "bn-BD" : "en");
  const counts = recentRecoveryNotes(notes, now);
  const baseId = useId();
  const links: { title: [string, string]; hint: [string, string]; action: ReactNode }[] = [
    { title: ["Medicines", "ওষুধ"], hint: ["Medicines you take, in your words", "নিজের লেখা ওষুধ"], action: <button type="button" onClick={onAddMedicine} className={ui.link}>{t("Record", "লিখুন")}</button> },
    { title: ["Follow-up visit", "ফলো-আপ ভিজিট"], hint: ["Get questions and readings ready", "প্রশ্ন ও মাপ সাজিয়ে নিন"], action: <button type="button" onClick={onOpenCare} className={ui.link}>{t("Prepare", "প্রস্তুত করুন")}</button> },
    { title: ["First 24 hours", "প্রথম ২৪ ঘণ্টা"], hint: ["Warning signs, where to go, who will take you", "বিপদচিহ্ন, কোথায় যাবেন, কে নেবেন"], action: <Link href="/safety" className={ui.link}>{t("Open in Shonket", "সংকেতে খুলুন")} ↗</Link> },
    { title: ["Caring for your mind", "মনের যত্ন"], hint: ["Mental wellbeing after birth", "প্রসবের পর মানসিক সুস্থতার বিষয়"], action: <Link href="/app/shusthota" className={ui.link}>{t("Shusthota", "সুস্থতা")} ↗</Link> },
    { title: ["Have a question?", "প্রশ্ন আছে?"], hint: ["Breastfeeding, sleep, recovery — with sources", "বুকের দুধ, ঘুম, সেরে ওঠা — উৎসসহ"], action: <Link href="/app/ask" className={ui.link}>{t("Ask in Barta", "বার্তায় জিজ্ঞেস করুন")} ↗</Link> },
  ];
  return <div className="jr-recovery-panel grid gap-8">
    <section aria-labelledby={`${baseId}-title`} className="grid gap-3">
      <div className="grid gap-1">
        <h2 id={`${baseId}-title`} className="text-xl font-semibold">{t("My recovery", "আমার সেরে ওঠা")}</h2>
        <p className="text-sm text-pro-muted">{t("What will you write about? Tapping a topic starts a note; beside it is how many notes you wrote in the last 7 days. This is not a check or a score.",
          "কোন বিষয়ে লিখবেন? বোতাম চাপলে লেখা শুরু হয়ে যাবে; পাশে গত সাত দিনের নোটের সংখ্যা। এটা কোনো পরীক্ষা বা স্কোর নয়।")}</p>
      </div>
      <ul className="jr-track-grid">
        {recoveryTopics.map(topic => {
          const count = counts.get(topic.id) ?? 0;
          return <li key={topic.id}><button type="button" onClick={() => onWriteNote(topic.id)}
            className={`jr-track-tile ${count ? "has" : ""}`}>
            <b>{t(...topic.label)}</b>
            <small className="text-pro-muted">{count ? t(`${count} note${count === 1 ? "" : "s"} in the last 7 days`, `গত ৭ দিনে ${number.format(count)}টি নোট`) : t("None in the last 7 days", "গত ৭ দিনে নেই")}</small>
            <span className="jr-track-add">+ {t("Write", "লিখুন")}</span>
          </button></li>;
        })}
      </ul>
    </section>
    {children}
    <ul aria-label={t("More for your recovery", "সেরে ওঠার আরও সাহায্য")} className="jr-tiles">
      {links.map(item => <li key={item.title[0]} className="jr-tile">
        <b>{t(...item.title)}</b><small className="text-pro-muted">{t(...item.hint)}</small>{item.action}
      </li>)}
    </ul>
  </div>;
}
