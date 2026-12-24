"use client";
import { useId, useMemo, useState } from "react";
import type { z } from "zod";
import { useLanguage } from "@/i18n/use-language";
import type { availableRecordSchema } from "@/lib/contracts/coordination";
import { fieldNames, recordNames, words } from "./bondhon-copy";
import { digits, displayField, formatWhen } from "./bondhon-view";
import { measurementDescription, recordDescription, type JourneySelection } from "./bondhon-journey";
import styles from "./bondhon.module.css";
type RecordOption = z.infer<typeof availableRecordSchema>;
const PAGE = 12;
const normalize = (value: string) => value.normalize("NFKC").toLocaleLowerCase()
  .replace(/[০-৯]/gu, digit => String("০১২৩৪৫৬৭৮৯".indexOf(digit)))
  .replace(/_/gu, " ");
const kindOf = (item: RecordOption) => {
  const m = (item.record.fields as Record<string, unknown>).measurement;
  return m && typeof m === "object" && "kind" in m && typeof m.kind === "string" ? m.kind : "";
};
/** Stable text for a fields object: key order never makes two records
 * look different, and every field counts — value, unit, note, source. */
const stableFields = (value: unknown): string => {
  if (Array.isArray(value)) return `[${value.map(stableFields).join(",")}]`;
  if (value && typeof value === "object")
    return `{${Object.entries(value as Record<string, unknown>).sort(([a], [b]) => a.localeCompare(b))
      .map(([key, entry]) => `${JSON.stringify(key)}:${stableFields(entry)}`).join(",")}}`;
  return JSON.stringify(value) ?? "undefined";
};
const sameInstant = (a: string, b: string) => {
  const [left, right] = [Date.parse(a), Date.parse(b)];
  return Number.isFinite(left) && Number.isFinite(right) ? left === right : a === b;
};
/** Identical means identical: same type, same recorded time and every
 * stored field equal. Same kind and value alone is not enough — a
 * different unit, note or source makes it a different record. */
const identical = (a: RecordOption, b: RecordOption) =>
  a.record.type === b.record.type && sameInstant(a.recordedAt, b.recordedAt)
  && stableFields(a.record.fields) === stableFields(b.record.fields);

/**
 * Presentation units, not raw rows. Root cause of the "83 flat rows,
 * Haemoglobin twice, BP split" report: grouping was only by record type,
 * so every measurement row rendered as its own card. Now:
 * - a systolic + diastolic pair recorded close together (timestamps a
 *   few seconds apart still pair) is ONE blood-pressure card, and
 *   identical copies of that pair merge into the same card;
 * - exact duplicates (every field and the recorded time equal) merge
 *   into one card that honestly says how many identical copies it
 *   covers; records differing in any field never merge;
 * - cards group by kind inside each record type, with honest counts.
 * Selection keys stay per-record, so consent/receipts are unchanged.
 */
type Unit = { key: string; items: RecordOption[]; recordedAt: string; title: { en: string; bn: string } | null; copies: number };
function buildUnits(records: readonly RecordOption[]): Unit[] {
  const sorted = [...records].sort((a, b) =>
    Date.parse(b.recordedAt) - Date.parse(a.recordedAt) || a.record.id.localeCompare(b.record.id));
  const used = new Set<string>();
  const units: Unit[] = [];
  const keyOf = (item: RecordOption) => `${item.record.type}/${item.record.id}`;
  const copiesOf = (item: RecordOption) =>
    sorted.filter(other => !used.has(keyOf(other)) && identical(item, other));
  for (const item of sorted) {
    if (used.has(keyOf(item))) continue;
    const kind = kindOf(item);
    // Blood pressure pair: upper + lower recorded close together. The
    // two halves are often stamped seconds apart, so pairing tolerates
    // a small gap and takes the nearest partner, not an exact string.
    if (kind === "systolic_blood_pressure" || kind === "diastolic_blood_pressure") {
      const partnerKind = kind === "systolic_blood_pressure" ? "diastolic_blood_pressure" : "systolic_blood_pressure";
      const at = Date.parse(item.recordedAt);
      const partner = sorted
        .filter(other => !used.has(keyOf(other)) && other !== item
          && other.record.type === item.record.type && kindOf(other) === partnerKind
          && Number.isFinite(at) && Math.abs(Date.parse(other.recordedAt) - at) <= 120_000)
        .sort((a, b) => Math.abs(Date.parse(a.recordedAt) - at) - Math.abs(Date.parse(b.recordedAt) - at)
          || a.record.id.localeCompare(b.record.id))[0];
      if (partner) {
        // Identical copies of either half join the same card, so a
        // duplicated reading never shows as a second blood-pressure card.
        const items = [...copiesOf(item), ...copiesOf(partner)];
        items.forEach(entry => used.add(keyOf(entry)));
        units.push({ key: items.map(keyOf).join("+"), items, recordedAt: item.recordedAt,
          title: words("Blood pressure (upper + lower)", "রক্তচাপ (ওপরের + নিচের)"),
          copies: items.length > 2 ? items.length : 1 });
        continue;
      }
    }
    // Exact duplicates merge; any field or time difference never does.
    const items = copiesOf(item);
    items.forEach(entry => used.add(keyOf(entry)));
    units.push({ key: items.map(keyOf).join("+"), items, recordedAt: item.recordedAt, title: null, copies: items.length });
  }
  return units;
}

/** Records grouped by kind, newest first inside each group, a page at a
 * time — never one flat scroll. Order never depends on selection, so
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
  const keyOf = (item: RecordOption) => `${item.record.type}/${item.record.id}`;
  const isSelected = (item: RecordOption) => (selection[keyOf(item)]?.length ?? 0) > 0;
  const haystack = (item: RecordOption) => normalize([
    recordNames[item.record.type].en, recordNames[item.record.type].bn,
    recordDescription(item.record, "en") ?? "", recordDescription(item.record, "bn") ?? "",
    kindOf(item),
    kindOf(item) === "systolic_blood_pressure" || kindOf(item) === "diastolic_blood_pressure"
      ? "blood pressure রক্তচাপ bp" : "",
    kindOf(item) === "hemoglobin" ? "hemoglobin haemoglobin hb hgb হিমোগ্লোবিন" : "",
    ...Object.entries(item.record.fields).flatMap(([field, value]) => [
      field, fieldNames[field]?.en ?? "", fieldNames[field]?.bn ?? "",
      displayField(field, value, "en"), displayField(field, value, "bn")]),
  ].join(" "));
  const terms = normalize(query.trim()).split(/\s+/).filter(Boolean);
  const units = useMemo(() => buildUnits(records), [records]);
  const visible = useMemo(() => units
    .filter(unit => !onlySelected || unit.items.some(isSelected))
    .filter(unit => !terms.length || terms.every(term => unit.items.some(item => haystack(item).includes(term)))),
  // eslint-disable-next-line react-hooks/exhaustive-deps
  [units, query, onlySelected, selection]);
  const page = visible.slice(0, shown);
  // Groups: record type, then kind inside it. Headings count every
  // matching card of that kind, not just the ones on this page.
  const groups = useMemo(() => {
    // Headings name the kind of record only — never a record's free-text
    // label, which belongs on its own card, not over a whole group.
    const labelOf = (unit: Unit) => unit.title
      ?? { en: measurementDescription(unit.items[0].record, "en") ?? recordNames[unit.items[0].record.type].en,
           bn: measurementDescription(unit.items[0].record, "bn") ?? recordNames[unit.items[0].record.type].bn };
    const totals = new Map<string, number>();
    for (const unit of visible) {
      const groupKey = `${unit.items[0].record.type}|${labelOf(unit).en}`;
      totals.set(groupKey, (totals.get(groupKey) ?? 0) + 1);
    }
    const byGroup = new Map<string, { type: RecordOption["record"]["type"]; label: { en: string; bn: string }; items: Unit[]; total: number }>();
    for (const unit of page) {
      const label = labelOf(unit);
      const groupKey = `${unit.items[0].record.type}|${label.en}`;
      const group = byGroup.get(groupKey) ?? { type: unit.items[0].record.type, label, items: [], total: totals.get(groupKey) ?? 1 };
      group.items.push(unit);
      byGroup.set(groupKey, group);
    }
    return [...byGroup.values()];
  }, [page, visible]);
  const selectedCount = records.filter(isSelected).length;
  const visibleRecords = visible.reduce((sum, unit) => sum + unit.items.length, 0);
  const pageRecords = page.reduce((sum, unit) => sum + unit.items.length, 0);
  function chooseUnit(unit: Unit, fieldsFor: (item: RecordOption) => string[]) {
    const next = { ...selection };
    for (const item of unit.items) {
      const fields = fieldsFor(item);
      if (fields.length) next[keyOf(item)] = fields; else delete next[keyOf(item)];
    }
    onChange(next);
  }
  const summaryOf = (item: RecordOption) => Object.entries(item.record.fields)
    .filter(([field]) => field !== "provenance")
    .slice(0, 2).map(([field, value]) => displayField(field, value, language)).join(" · ");
  return <section className={styles.choices} aria-labelledby={`${id}-title`}>
    <h3 id={`${id}-title`}>{t(words("Choose your records", "আপনার রেকর্ড বাছুন"))}</h3>
    <p>{t(words("Optional. Choose a record, or open its details to share individual fields. Blood pressure upper and lower recorded close together stay together; records identical in every field are shown once. Nothing new is selected automatically.", "ঐচ্ছিক। একটি রেকর্ড বাছুন, অথবা খুলে নির্দিষ্ট তথ্য বাছুন। কাছাকাছি সময়ে লেখা রক্তচাপের ওপরের ও নিচের মান একসঙ্গে থাকে; সব তথ্যে হুবহু এক রেকর্ড একবার দেখানো হয়। নতুন করে কিছু স্বয়ংক্রিয়ভাবে বাছা হয় না।"))}</p>
    {!records.length && <p className={styles.meta}>{t(words("No records are available to share yet. You can still send just your message.", "শেয়ার করার মতো রেকর্ড এখনও নেই। শুধু বার্তা পাঠাতে পারবেন।"))}</p>}
    {records.length > 0 && <label className={styles.field}><span>{t(words("Find a record", "রেকর্ড খুঁজুন"))}</span>
      <input className="pro-input" type="search" value={query} aria-describedby={`${id}-status`}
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
    {/* Singular/plural grammar for matching cards and records. */}
    <p id={`${id}-status`} role="status" className={styles.meta}>{t(words(
      `Showing ${page.length} of ${visible.length} matching ${visible.length === 1 ? "card" : "cards"} (${pageRecords} of ${visibleRecords} ${visibleRecords === 1 ? "record" : "records"}; ${records.length} available).`,
      `মিলে যাওয়া ${digits(visible.length, "bn")}টি কার্ডের মধ্যে ${digits(page.length, "bn")}টি দেখানো হচ্ছে (${digits(visibleRecords, "bn")}টি রেকর্ডের মধ্যে ${digits(pageRecords, "bn")}টি; মোট ${digits(records.length, "bn")}টি আছে)।`))}</p>
    {!visible.length && records.length > 0 && <p>{onlySelected && !selectedCount
      ? t(words("Nothing chosen yet. Turn off “Only chosen” to see all records.", "এখনও কিছু বাছা হয়নি। সব রেকর্ড দেখতে “শুধু বাছা” বন্ধ করুন।"))
      : t(words("No matching record. Try another word or clear your search.", "মিলে এমন রেকর্ড নেই। অন্য শব্দ লিখুন বা খোঁজার লেখা মুছুন।"))}</p>}
    {groups.map(({ type, label, items, total }) => <div key={`${type}|${label.en}`} className={styles.recordGroup}>
      <h4>{t(label)} <span className={styles.meta}>({items.length < total
        ? t(words(`${items.length} of ${total} cards shown`, `${digits(total, "bn")}টি কার্ডের মধ্যে ${digits(items.length, "bn")}টি`))
        : t(words(`${digits(total, language)} ${total === 1 ? "card" : "cards"}`, `${digits(total, "bn")}টি কার্ড`))})</span></h4>
      <div className={styles.records}>{items.map(unit => {
        const allFields = unit.items.flatMap(item => Object.keys(item.record.fields).map(field => `${keyOf(item)}:${field}`));
        const selectedFields = unit.items.flatMap(item => (selection[keyOf(item)] ?? []).map(field => `${keyOf(item)}:${field}`));
        const all = allFields.length > 0 && allFields.every(field => selectedFields.includes(field));
        const some = selectedFields.length > 0 && !all;
        const title = unit.title ? t(unit.title) : recordDescription(unit.items[0].record, language);
        const summaries = [...new Set(unit.items.map(summaryOf).filter(Boolean))].join(" · ");
        return <article key={unit.key} data-record-key={unit.key} className={styles.record}>
          <label className={styles.check}>
            <input type="checkbox" checked={all} disabled={!allFields.length}
              ref={node => { if (node) node.indeterminate = some; }}
              aria-label={some ? t(words(`${title ?? t(recordNames[type])}: some fields chosen. Tick to choose all fields.`,
                `${title ?? t(recordNames[type])}: কিছু তথ্য বাছা আছে। সব তথ্য বাছতে টিক দিন।`)) : undefined}
              onChange={event => chooseUnit(unit, item => event.target.checked ? Object.keys(item.record.fields) : [])} />
            <span><strong>{title ?? t(recordNames[type])}</strong>
              {unit.copies > 1 && unit.title && <span className={styles.meta}> · {t(words(`${unit.items.length} records together — identical copies shown once, ticking shares all ${unit.items.length}`, `${digits(unit.items.length, "bn")}টি রেকর্ড একসঙ্গে — একই কপি একবার দেখানো, টিক দিলে সবকটি যাবে`))}</span>}
              {unit.copies > 1 && !unit.title && <span className={styles.meta}> · {t(words(`${unit.copies} identical copies — shown once, ticking shares all ${unit.copies}`, `${digits(unit.copies, "bn")}টি একই কপি — একবার দেখানো, টিক দিলে ${digits(unit.copies, "bn")}টিই যাবে`))}</span>}
              {unit.items.length > 1 && unit.copies === 1 && <span className={styles.meta}> · {t(words(`${unit.items.length} records together`, `${digits(unit.items.length, "bn")}টি রেকর্ড একসঙ্গে`))}</span>}
              <br />
              <span className={styles.meta}>{formatWhen(unit.recordedAt, language, Number.NaN)}{summaries ? ` · ${summaries}` : ""}</span><br />
              {allFields.length
                ? t(words(`Selected fields: ${selectedFields.length} of ${allFields.length}`, `বাছা তথ্য: ${digits(allFields.length, "bn")}টির মধ্যে ${digits(selectedFields.length, "bn")}টি`))
                : t(words("No fields to share in this record.", "এই রেকর্ডে শেয়ার করার মতো তথ্য নেই।"))}
            </span>
          </label>
          {!!allFields.length && <details><summary>{t(words("Review values and choose individual fields", "মান দেখুন ও নির্দিষ্ট তথ্য বাছুন"))}</summary>
            {unit.items.map(item => <div key={keyOf(item)}>
              {unit.items.length > 1 && <p className={styles.meta}><strong>{recordDescription(item.record, language) ?? t(recordNames[item.record.type])}</strong></p>}
              {Object.entries(item.record.fields).map(([field, value]) => <label className={styles.check} key={`${keyOf(item)}:${field}`}>
                <input type="checkbox" checked={(selection[keyOf(item)] ?? []).includes(field)}
                  onChange={event => chooseUnit(unit, entry => entry === item
                    ? event.target.checked ? [...(selection[keyOf(entry)] ?? []), field] : (selection[keyOf(entry)] ?? []).filter(name => name !== field)
                    : selection[keyOf(entry)] ?? [])} />
                <span><strong>{t(fieldNames[field] ?? words(field, field))}</strong><br />{displayField(field, value, language)}</span>
              </label>)}
            </div>)}
          </details>}
        </article>;
      })}</div>
    </div>)}
    {visible.length > shown && <button type="button" className="pro-btn pro-btn-secondary" onClick={() => setShown(value => value + PAGE)}>
      {t(words(`Show more cards (${visible.length - shown} more)`, `আরও কার্ড দেখান (আরও ${digits(visible.length - shown, "bn")}টি)`))}
    </button>}
    {shown > PAGE && visible.length > PAGE && <button type="button" className={styles.textLink} onClick={() => setShown(PAGE)}>
      {t(words("Show fewer cards", "কম কার্ড দেখান"))}
    </button>}
  </section>;
}
