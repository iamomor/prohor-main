"use client";
import { useId, useMemo, useState } from "react";
import type { z } from "zod";
import { useLanguage } from "@/i18n/use-language";
import type { availableRecordSchema } from "@/lib/contracts/coordination";
import { fieldNames, recordNames, words } from "./bondhon-copy";
import { digits, displayField, formatWhen } from "./bondhon-view";
import { recordDescription, type JourneySelection } from "./bondhon-journey";
import styles from "./bondhon.module.css";
type RecordOption = z.infer<typeof availableRecordSchema>;
const PAGE = 12;

/** Records grouped by kind, newest first, a page at a time — never one
 * 79-row scroll. Selected records stay visible under their group. */
export function RecordPicker({ records, selection, onChange }: {
  records: readonly RecordOption[]; selection: JourneySelection; onChange: (next: JourneySelection) => void;
}) {
  const { language, t } = useLanguage();
  const id = useId();
  const [query, setQuery] = useState("");
  const [shown, setShown] = useState(PAGE);
  const [onlySelected, setOnlySelected] = useState(false);
  const needle = query.trim().normalize("NFKC").toLocaleLowerCase();
  const keyOf = (item: RecordOption) => `${item.record.type}/${item.record.id}`;
  const isSelected = (item: RecordOption) => (selection[keyOf(item)]?.length ?? 0) > 0;
  const visible = useMemo(() => records
    .filter(item => !onlySelected || isSelected(item))
    .filter(({ record }) => !needle || [t(recordNames[record.type]), recordDescription(record, language) ?? "",
      displayField("fields", record.fields, language)].join(" ").normalize("NFKC").toLocaleLowerCase().includes(needle))
    .sort((a, b) => Number(isSelected(b)) - Number(isSelected(a)) ||
      Date.parse(b.recordedAt) - Date.parse(a.recordedAt) || a.record.id.localeCompare(b.record.id)),
  // eslint-disable-next-line react-hooks/exhaustive-deps
  [records, needle, onlySelected, selection, language]);
  const page = visible.slice(0, shown);
  const groups = useMemo(() => {
    const byType = new Map<string, RecordOption[]>();
    for (const item of page) byType.set(item.record.type, [...(byType.get(item.record.type) ?? []), item]);
    return [...byType.entries()];
  }, [page]);
  const selectedCount = records.filter(isSelected).length;
  function choose(key: string, fields: string[]) {
    const next = { ...selection };
    if (fields.length) next[key] = fields; else delete next[key];
    onChange(next);
  }
  const summaryOf = (item: RecordOption) => Object.entries(item.record.fields)
    .filter(([field]) => field !== "provenance")
    .slice(0, 2).map(([field, value]) => displayField(field, value, language)).join(" · ");
  return <section className={styles.choices} aria-labelledby={`${id}-title`}>
    <h3 id={`${id}-title`}>{t(words("Choose your records", "আপনার রেকর্ড বাছুন"))}</h3>
    <p>{t(words("Optional. Choose a record, or open its details to share individual fields. Nothing is selected automatically.", "ঐচ্ছিক। একটি রেকর্ড বাছুন, অথবা খুলে নির্দিষ্ট তথ্য বাছুন। কোনো কিছু স্বয়ংক্রিয়ভাবে বাছা হয় না।"))}</p>
    {records.length > 0 && <label className={styles.field}><span>{t(words("Find a record", "রেকর্ড খুঁজুন"))}</span>
      <input className={`pro-input ${styles.searchInput}`} type="search" value={query}
        onChange={event => { setQuery(event.target.value); setShown(PAGE); }}
        placeholder={t(words("For example, blood pressure or haemoglobin", "যেমন রক্তচাপ বা হিমোগ্লোবিন"))} />
    </label>}
    <div className={styles.pillRow}>
      <button type="button" className={styles.togglePill} aria-pressed={onlySelected}
        onClick={() => { setOnlySelected(value => !value); setShown(PAGE); }}>
        {t(words(`Only chosen (${selectedCount})`, `শুধু বাছা (${digits(selectedCount, "bn")})`))}
      </button>
      {selectedCount > 20 && <span role="alert" className={styles.error}>
        {t(words("More than 20 records chosen — one request can include at most 20. Untick some.", "২০টির বেশি রেকর্ড বাছা হয়েছে — এক অনুরোধে সর্বোচ্চ ২০টি যায়। কিছু বাদ দিন।"))}
      </span>}
    </div>
    <p role="status" className={styles.meta}>{t(words(
      `Showing ${page.length} of ${visible.length} matching records (${records.length} available).`,
      `মিলে যাওয়া ${digits(visible.length, "bn")}টির মধ্যে ${digits(page.length, "bn")}টি দেখানো হচ্ছে (মোট ${digits(records.length, "bn")}টি আছে)।`))}</p>
    {needle && !visible.length && <p>{t(words("No matching record. Try another word or clear your search.", "মিলে এমন রেকর্ড নেই। অন্য শব্দ লিখুন বা খোঁজার লেখা মুছুন।"))}</p>}
    {onlySelected && !visible.length && <p>{t(words("Nothing chosen yet. Turn off “Only chosen” to see all records.", "এখনও কিছু বাছা হয়নি। সব রেকর্ড দেখতে “শুধু বাছা” বন্ধ করুন।"))}</p>}
    {groups.map(([type, items]) => <div key={type} className={styles.recordGroup}>
      <h4>{t(recordNames[type as RecordOption["record"]["type"]])} <span className={styles.meta}>({digits(items.length, language)})</span></h4>
      <div className={styles.records}>{items.map(item => {
        const { record, recordedAt } = item;
        const key = keyOf(item), fields = Object.keys(record.fields), selected = selection[key] ?? [];
        const title = recordDescription(record, language);
        return <article key={key} data-record-key={key} className={styles.record}>
          <label className={styles.check}>
            <input type="checkbox" checked={fields.length > 0 && fields.every(field => selected.includes(field))}
              aria-checked={selected.length && !fields.every(field => selected.includes(field)) ? "mixed" : undefined}
              onChange={event => choose(key, event.target.checked ? fields : [])} />
            <span><strong>{title ?? t(recordNames[record.type])}</strong><br />
              <span className={styles.meta}>{formatWhen(recordedAt, language, Number.NaN)}{summaryOf(item) ? ` · ${summaryOf(item)}` : ""}</span><br />
              {t(words(`Selected fields: ${selected.length} of ${fields.length}`, `বাছা তথ্য: ${digits(fields.length, "bn")}টির মধ্যে ${digits(selected.length, "bn")}টি`))}
            </span>
          </label>
          <details><summary>{t(words("Review values and choose individual fields", "মান দেখুন ও নির্দিষ্ট তথ্য বাছুন"))}</summary>
            {Object.entries(record.fields).map(([field, value]) => <label className={styles.check} key={field}>
              <input type="checkbox" checked={selected.includes(field)} onChange={event => choose(key, event.target.checked ? [...selected, field] : selected.filter(entry => entry !== field))} />
              <span><strong>{t(fieldNames[field] ?? words(field, field))}</strong><br />{displayField(field, value, language)}</span>
            </label>)}
          </details>
        </article>;
      })}</div>
    </div>)}
    {visible.length > shown && <button type="button" className="pro-btn pro-btn-secondary" onClick={() => setShown(value => value + PAGE)}>
      {t(words(`Show more records (${visible.length - shown} more)`, `আরও রেকর্ড দেখান (আরও ${digits(visible.length - shown, "bn")}টি)`))}
    </button>}
  </section>;
}
