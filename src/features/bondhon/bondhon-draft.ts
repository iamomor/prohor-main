/** Bondhon wizard draft: pure shape + storage helpers (no React, no fetch).
 * The draft lives on this device (localStorage, keyed by account) so it
 * survives reloads today, and is mirrored to the account draft store when
 * the server accepts the "bondhon" module. Nothing here is ever sent to a
 * recipient: a draft is the mother's own unfinished writing. */

export type BondhonDraft = {
  version: 1;
  savedAt: string;
  step: number;
  /** Stable key for a preset purpose, so switching language keeps the choice
   * and submits in the language she is using when she sends. */
  purposeKey: string;
  purpose: string;
  ownPurpose: boolean;
  message: string;
  recipient: string;
  method: "text" | "aac" | "call";
  hours: number;
  allowReplies: boolean;
  needs: string[];
  selection: Record<string, string[]>;
  consult: boolean;
};

const MAX_MESSAGE = 1000;
const MAX_PURPOSE = 300;
const METHODS = ["text", "aac", "call"] as const;

export function draftStorageKey(account: string): string {
  return `prohor-bondhon-draft:${account}`;
}

const str = (value: unknown, max: number): string =>
  typeof value === "string" ? value.slice(0, max) : "";

/** Parse anything (localStorage, server payload) into a safe draft, or null. */
export function parseBondhonDraft(value: unknown): BondhonDraft | null {
  if (!value || typeof value !== "object") return null;
  const raw = value as Record<string, unknown>;
  if (raw.version !== 1) return null;
  const selection: Record<string, string[]> = {};
  if (raw.selection && typeof raw.selection === "object") {
    for (const [key, fields] of Object.entries(raw.selection as Record<string, unknown>).slice(0, 100)) {
      if (typeof key !== "string" || key.length > 200 || !Array.isArray(fields)) continue;
      const clean = fields.filter((f): f is string => typeof f === "string" && f.length <= 80).slice(0, 40);
      if (clean.length) selection[key] = [...new Set(clean)];
    }
  }
  const step = typeof raw.step === "number" && Number.isFinite(raw.step)
    ? Math.min(3, Math.max(0, Math.floor(raw.step))) : 0;
  const hours = typeof raw.hours === "number" && [1, 24, 168, 720].includes(raw.hours) ? raw.hours : 24;
  const draft: BondhonDraft = {
    version: 1,
    savedAt: str(raw.savedAt, 40) || new Date(0).toISOString(),
    step,
    purposeKey: ["visit","after_birth","feeding","access"].includes(str(raw.purposeKey, 60)) ? str(raw.purposeKey, 60) : "",
    purpose: str(raw.purpose, MAX_PURPOSE),
    ownPurpose: raw.ownPurpose === true,
    message: str(raw.message, MAX_MESSAGE),
    recipient: str(raw.recipient, 80),
    method: METHODS.includes(raw.method as typeof METHODS[number]) ? raw.method as BondhonDraft["method"] : "text",
    hours,
    allowReplies: raw.allowReplies === true,
    needs: Array.isArray(raw.needs)
      ? [...new Set(raw.needs.filter((n): n is string => typeof n === "string" && ["written","interpreter","step_free","quiet","easy_read","support_person"].includes(n)))].slice(0, 12) : [],
    selection,
    consult: raw.consult === true,
  };
  return draftHasContent(draft) ? draft : null;
}

/** A draft worth keeping/resuming: she actually wrote or chose something. */
export function draftHasContent(draft: BondhonDraft): boolean {
  return Boolean(
    draft.message.trim() || draft.purpose.trim() || draft.purposeKey || draft.recipient ||
    draft.needs.length || Object.values(draft.selection).some(fields => fields.length) || draft.step > 0,
  );
}

export function readLocalDraft(account: string): BondhonDraft | null {
  try {
    const raw = localStorage.getItem(draftStorageKey(account));
    return raw ? parseBondhonDraft(JSON.parse(raw)) : null;
  } catch { return null; }
}

export function writeLocalDraft(account: string, draft: BondhonDraft): boolean {
  try {
    localStorage.setItem(draftStorageKey(account), JSON.stringify(draft));
    return true;
  } catch { return false; }
}

export function clearLocalDraft(account: string): void {
  try { localStorage.removeItem(draftStorageKey(account)); } catch { /* storage blocked */ }
}

/** A shortcut in either language: the first form is the one added, the
 * rest are the same sentence in the other language. Switching language
 * must never let her add the same sentence twice, once per language. */
export type SentenceForms = string | readonly string[];
const sentenceForms = (sentence: SentenceForms): string[] =>
  [...new Set((typeof sentence === "string" ? [sentence] : sentence).map(form => form.trim()).filter(Boolean))];

/** Add a sentence shortcut once: never duplicate it (in either language),
 * never a leading space, and report when it would pass the limit instead
 * of silently cutting. */
export function addSentence(
  message: string, sentence: SentenceForms, max = MAX_MESSAGE,
): { text: string; added: boolean; tooLong: boolean } {
  const forms = sentenceForms(sentence);
  const clean = forms[0] ?? "";
  if (!clean) return { text: message, added: false, tooLong: false };
  const lines = message.split("\n").map(line => line.trim());
  if (forms.some(form => lines.includes(form))) return { text: message, added: false, tooLong: false };
  const base = message.replace(/\s+$/u, "");
  const next = base ? `${base}\n${clean}` : clean;
  if (next.length > max) return { text: message, added: false, tooLong: true };
  return { text: next, added: true, tooLong: false };
}

/** Remove one shortcut sentence again (exact line, either language),
 * keeping her other text. */
export function removeSentence(message: string, sentence: SentenceForms): string {
  const forms = sentenceForms(sentence);
  return message.split("\n").filter(line => !forms.includes(line.trim())).join("\n").replace(/^\n+/u, "");
}

export function hasSentence(message: string, sentence: SentenceForms): boolean {
  const forms = sentenceForms(sentence);
  return message.split("\n").some(line => forms.includes(line.trim()));
}

/** Record-picker presentation units (pure, so the grouping rules are
 * unit-testable without rendering): a systolic + diastolic pair recorded
 * close together is ONE blood-pressure unit, and records identical in
 * every field at the same recorded time merge into one unit that says
 * how many copies it covers. Records differing in any field or time
 * never merge — two haemoglobin readings are two readings unless they
 * are exact copies. Selection keys stay per-record. */
export type PickerRecordLike = {
  recordedAt: string;
  record: { type: string; id: string; fields: Record<string, unknown> };
};
export type RecordUnit<T extends PickerRecordLike> = {
  key: string; items: T[]; recordedAt: string; bloodPressure: boolean; copies: number;
};
const pickerKindOf = (item: PickerRecordLike): string => {
  const measurement = item.record.fields.measurement;
  return measurement && typeof measurement === "object" && "kind" in measurement
    && typeof measurement.kind === "string" ? measurement.kind : "";
};
const stableFields = (value: unknown): string => {
  if (Array.isArray(value)) return `[${value.map(stableFields).join(",")}]`;
  if (value && typeof value === "object")
    return `{${Object.entries(value as Record<string, unknown>).sort(([a], [b]) => a.localeCompare(b))
      .map(([key, entry]) => `${JSON.stringify(key)}:${stableFields(entry)}`).join(",")}}`;
  return JSON.stringify(value) ?? "undefined";
};
const sameInstant = (a: string, b: string): boolean => {
  const [left, right] = [Date.parse(a), Date.parse(b)];
  return Number.isFinite(left) && Number.isFinite(right) ? left === right : a === b;
};
const identicalRecord = (a: PickerRecordLike, b: PickerRecordLike): boolean =>
  a.record.type === b.record.type && sameInstant(a.recordedAt, b.recordedAt)
  && stableFields(a.record.fields) === stableFields(b.record.fields);

export function buildRecordUnits<T extends PickerRecordLike>(records: readonly T[]): Array<RecordUnit<T>> {
  const sorted = [...records].sort((a, b) =>
    Date.parse(b.recordedAt) - Date.parse(a.recordedAt) || a.record.id.localeCompare(b.record.id));
  const used = new Set<string>();
  const units: Array<RecordUnit<T>> = [];
  const keyOf = (item: PickerRecordLike) => `${item.record.type}/${item.record.id}`;
  const copiesOf = (item: T) => sorted.filter(other => !used.has(keyOf(other)) && identicalRecord(item, other));
  for (const item of sorted) {
    if (used.has(keyOf(item))) continue;
    const kind = pickerKindOf(item);
    // Blood pressure pair: upper + lower recorded close together. The
    // two halves are often stamped seconds apart, so pairing tolerates
    // a small gap and takes the nearest partner, not an exact string.
    if (kind === "systolic_blood_pressure" || kind === "diastolic_blood_pressure") {
      const partnerKind = kind === "systolic_blood_pressure" ? "diastolic_blood_pressure" : "systolic_blood_pressure";
      const at = Date.parse(item.recordedAt);
      const partner = sorted
        .filter(other => !used.has(keyOf(other)) && other !== item
          && other.record.type === item.record.type && pickerKindOf(other) === partnerKind
          && Number.isFinite(at) && Math.abs(Date.parse(other.recordedAt) - at) <= 120_000)
        .sort((a, b) => Math.abs(Date.parse(a.recordedAt) - at) - Math.abs(Date.parse(b.recordedAt) - at)
          || a.record.id.localeCompare(b.record.id))[0];
      if (partner) {
        // Identical copies of either half join the same unit, so a
        // duplicated reading never shows as a second blood-pressure card.
        const items = [...copiesOf(item), ...copiesOf(partner)];
        items.forEach(entry => used.add(keyOf(entry)));
        units.push({ key: items.map(keyOf).join("+"), items, recordedAt: item.recordedAt,
          bloodPressure: true, copies: items.length > 2 ? items.length : 1 });
        continue;
      }
    }
    const items = copiesOf(item);
    items.forEach(entry => used.add(keyOf(entry)));
    units.push({ key: items.map(keyOf).join("+"), items, recordedAt: item.recordedAt,
      bloodPressure: false, copies: items.length });
  }
  return units;
}

/** Search text comparison that treats Bangla and Latin digits as the
 * same ("১২০" finds "120" and the other way round) and ignores case
 * and underscore/space differences in stored kind names. */
export function normalizeRecordSearchText(value: string): string {
  return value.normalize("NFKC").toLocaleLowerCase()
    .replace(/[০-৯]/gu, digit => String("০১২৩৪৫৬৭৮৯".indexOf(digit)))
    .replace(/_/gu, " ");
}
export function recordSearchMatches(haystacks: readonly string[], query: string): boolean {
  const terms = normalizeRecordSearchText(query.trim()).split(/\s+/u).filter(Boolean);
  if (!terms.length) return true;
  const normalized = haystacks.map(normalizeRecordSearchText);
  return terms.every(term => normalized.some(haystack => haystack.includes(term)));
}
