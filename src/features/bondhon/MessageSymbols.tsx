"use client";

import { useState } from "react";
import { Accessibility, Baby, CalendarDays, Car, ClipboardList, House, MessageSquare, Milk } from "lucide-react";
import { useLanguage } from "@/i18n/use-language";
import { words } from "./bondhon-copy";
import styles from "./bondhon.module.css";

const symbols = [
  { icon: Baby, label: words("Baby", "শিশু") },
  { icon: Milk, label: words("Feeding", "খাওয়ানো") },
  { icon: CalendarDays, label: words("Visit", "সাক্ষাৎ") },
  { icon: ClipboardList, label: words("Doctor", "ডাক্তার") },
  { icon: Accessibility, label: words("Access", "প্রবেশ ও সুবিধা") },
  { icon: Car, label: words("Travel", "যাতায়াত") },
  { icon: MessageSquare, label: words("Question", "প্রশ্ন") },
  { icon: House, label: words("Home", "বাড়ি") },
];

/** A draft stays here until the mother explicitly adds it to her message. */
export function MessageSymbols({ onInsert }: { onInsert: (text: string) => void }) {
  const { t } = useLanguage();
  const [selected, setSelected] = useState<number[]>([]);
  return <div className={styles.symbolComposer}>
    <p className={styles.symbolLine} role="status">{selected.length ? selected.map(index => t(symbols[index].label)).join(" · ") : t(words("Tap symbols to build a sentence", "বাক্য সাজাতে চিহ্নে চাপুন"))}</p>
    <div className={styles.symbolGrid}>{symbols.map(({ icon: Icon, label }, index) =>
      <button key={label.en} type="button" onClick={() => setSelected(previous => [...previous, index])}><span><Icon size={22} aria-hidden="true" /></span>{t(label)}</button>)}</div>
    <div className={styles.symbolActions}>
      <button type="button" className="pro-btn pro-btn-secondary" disabled={!selected.length} onClick={() => setSelected(previous => previous.slice(0, -1))}>{t(words("Undo", "ফিরিয়ে নিন"))}</button>
      <button type="button" className="pro-btn pro-btn-secondary" disabled={!selected.length} onClick={() => setSelected([])}>{t(words("Clear", "মুছুন"))}</button>
      <button type="button" className="pro-btn pro-btn-primary" disabled={!selected.length} onClick={() => { onInsert(`${selected.map(index => t(symbols[index].label)).join(" · ")}.`); setSelected([]); }}>{t(words("Add to my message", "আমার বার্তায় যোগ করুন"))}</button>
    </div>
    {!selected.length && <p className={styles.meta}>{t(words("Choose at least one symbol first — then Undo, Clear and Add will work.", "আগে অন্তত একটি চিহ্ন বাছুন — তারপর ফিরিয়ে নিন, মুছুন ও যোগ করুন কাজ করবে।"))}</p>}
  </div>;
}
