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
const normalize = (value: string) => value.normalize("NFKC").toLocaleLowerCase();

/** Records grouped by kind, newest first inside each group, a page at a
 * time — never one 79-row scroll. Order never depends on selection, so
 * ticking a record cannot make it jump away from her finger or focus;
 * "Only chosen" is how she reviews what she picked. */
export function RecordPicker({ records, selection, onChange }: {
  records: readonly RecordOption[]; selection: JourneySelection; onChange: (next: JourneySelection) => void;
}) {
  const { language, t } = useLanguage();
  const id = useId();
  const [query, setQuery] = useState("");
  const [shown, setShown] = useState(PAGE);
  const [onlySelected, setOnlySelected] = useState(false);
  // Every word she typed must match, in either language: a Bangla screen
  // still finds "blood pressure", an English screen still finds রক্তচাপ.
  const terms = normalize(query.trim()).split(/\s+/).filter(Boolean);
  const keyOf = (item: RecordOption) => `${item.record.type}/${item.record.id}`;
  const isSelected = (item: RecordOption) => (selection[keyOf(item)]?.length ?? 0) > 0;
  const haystack = (item: RecordOption) => normalize([
    recordNames[item.record.type].en, recordNames[item.record.type].bn,
    recordDescription(item.record, "en") ?? "", recordDescription(item.record, "bn") ?? "",
    ...Object.entries(item.record.fields).flatMap(([field, value]) => [
      field, fieldNames[field]?.en ?? "", fieldNames[field]?.bn ?? "",
      displayField(field, value, "en"), displayField(field, value, "bn")]),
  ].join(" "));
  const visible = useMemo(() => records
    .filter(item => !onlySelected || isSelected(item))
    .filter(item => !terms.length || terms.every(term => haystack(item).includes(term)))
    .sort((a, b) => Date.parse(b.recordedAt) - Date.parse(a.recordedAt) || a.record.id.localeCompare(b.record.id)),
  // eslint-disable-next-line react-hooks/exhaustive-deps
  [records, query, onlySelected, selection]);
  const page = visible.slice(0, shown);
  // Groups keep a stable order (newest record first) and honest counts:
  // the heading counts every matching record of that kind, not just the
  // ones on this page.
  const groups = useMemo(() => {
    const totals = new Map<string, number>();
    for (const item of visible) totals.set(item.record.type, (totals.get(item.record.type) ?? 0) + 1);
    const byType = new Map<string, RecordOption[]>();
    for (const item of page) byType.set(item.record.type, [...(byType.get(item.record.type) ?? []), item]);
    return [...byType.entries()].map(([type, items]) => ({ type, items, total: totals.get(type) ?? items.length }));
  }, [page, visible]);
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
    {!records.length && <p className={styles.meta}>{t(words("No records are available to share yet. You can still send just your message.", "শেয়ার করার মতো রেকর্ড এখনও নেই। শুধু বার্তা পাঠাতে পারবেন।"))}</p>}
    {records.length > 0 && <label className={styles.field}><span>{t(words("Find a record", "রেকর্ড খুঁজুন"))}</span>
      <input className={`pro-input ${styles.searchInput}`} type="search" value={query} aria-describedby={`${id}-status`}
        onChange={event => { setQuery(event.target.value); setShown(PAGE); }}
        placeholder={t(words("For example, blood pressure or haemoglobin", "যেমন রক্তচাপ বা হিমোগ্লোবিন"))} />
    </label>}
    <div className={styles.pillRow}>
      <button type="button" className={styles.togglePill} aria-pressed={onlySelected}
        onClick={() => { setOnlySelected(value => !value); setShown(PAGE); }}>
        {onlySelected ? "✓ " : ""}{t(words(`Only chosen (${selectedCount})`, `শুধু বাছা (${digits(selectedCount, "bn")})`))}
      </button>
      {!!terms.length && <button type="button" className={styles.togglePill}
        onClick={() => { setQuery(""); setShown(PAGE); }}>
        {t(words("Clear search", "খোঁজা মুছুন"))}
      </button>}
      {selectedCount > 20 && <span role="alert" className={styles.error}>
        {t(words("More than 20 records chosen — one request can include at most 20. Untick some.", "২০টির বেশি রেকর্ড বাছা হয়েছে — এক অনুরোধে সর্বোচ্চ ২০টি যায়। কিছু বাদ দিন।"))}
      </span>}
    </div>
    <p id={`${id}-status`} role="status" className={styles.meta}>{t(words(
      `Showing ${page.length} of ${visible.length} matching records (${records.length} available).`,
      `মিলে যাওয়া ${digits(visible.length, "bn")}টির মধ্যে ${digits(page.length, "bn")}টি দেখানো হচ্ছে (মোট ${digits(records.length, "bn")}টি আছে)।`))}</p>
    {!visible.length && records.length > 0 && <p>{onlySelected && !selectedCount
      ? t(words("Nothing chosen yet. Turn off “Only chosen” to see all records.", "এখনও কিছু বাছা হয়নি। সব রেকর্ড দেখতে “শুধু বাছা” বন্ধ করুন।"))
      : t(words("No matching record. Try another word or clear your search.", "মিলে এমন রেকর্ড নেই। অন্য শব্দ লিখুন বা খোঁজার লেখা মুছুন।"))}</p>}
    {groups.map(({ type, items, total }) => <div key={type} className={styles.recordGroup}>
      <h4>{t(recordNames[type as RecordOption["record"]["type"]])} <span className={styles.meta}>({items.length < total
        ? t(words(`${items.length} of ${total} shown`, `${digits(total, "bn")}টির মধ্যে ${digits(items.length, "bn")}টি`))
        : digits(total, language)})</span></h4>
      <div className={styles.records}>{items.map(item => {
        const { record, recordedAt } = item;
        const key = keyOf(item), fields = Object.keys(record.fields), selected = selection[key] ?? [];
        const all = fields.length > 0 && fields.every(field => selected.includes(field));
        const some = selected.length > 0 && !all;
        const title = recordDescription(record, language);
        return <article key={key} data-record-key={key} className={styles.record}>
          <label className={styles.check}>
            <input type="checkbox" checked={all} disabled={!fields.length}
              ref={node => { if (node) node.indeterminate = some; }}
              aria-label={some ? t(words(`${title ?? t(recordNames[record.type])}: some fields chosen. Tick to choose all fields.`,
                `${title ?? t(recordNames[record.type])}: কিছু তথ্য বাছা আছে। সব তথ্য বাছতে টিক দিন।`)) : undefined}
              onChange={event => choose(key, event.target.checked ? fields : [])} />
            <span><strong>{title ?? t(recordNames[record.type])}</strong><br />
              <span className={styles.meta}>{formatWhen(recordedAt, language, Number.NaN)}{summaryOf(item) ? ` · ${summaryOf(item)}` : ""}</span><br />
              {fields.length
                ? t(words(`Selected fields: ${selected.length} of ${fields.length}`, `বাছা তথ্য: ${digits(fields.length, "bn")}টির মধ্যে ${digits(selected.length, "bn")}টি`))
                : t(words("No fields to share in this record.", "এই রেকর্ডে শেয়ার করার মতো তথ্য নেই।"))}
            </span>
          </label>
          {!!fields.length && <details><summary>{t(words("Review values and choose individual fields", "মান দেখুন ও নির্দিষ্ট তথ্য বাছুন"))}</summary>
            {Object.entries(record.fields).map(([field, value]) => <label className={styles.check} key={field}>
              <input type="checkbox" checked={selected.includes(field)} onChange={event => choose(key, event.target.checked ? [...selected, field] : selected.filter(entry => entry !== field))} />
              <span><strong>{t(fieldNames[field] ?? words(field, field))}</strong><br />{displayField(field, value, language)}</span>
            </label>)}
          </details>}
        </article>;
      })}</div>
    </div>)}
    {visible.length > shown && <button type="button" className="pro-btn pro-btn-secondary" onClick={() => setShown(value => value + PAGE)}>
      {t(words(`Show more records (${visible.length - shown} more)`, `আরও রেকর্ড দেখান (আরও ${digits(visible.length - shown, "bn")}টি)`))}
    </button>}
    {shown > PAGE && visible.length > PAGE && <button type="button" className={styles.textLink} onClick={() => setShown(PAGE)}>
      {t(words("Show fewer records", "কম রেকর্ড দেখান"))}
    </button>}
  </section>;
}
