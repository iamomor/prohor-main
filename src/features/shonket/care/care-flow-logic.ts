// Pure wizard logic for the Shonket "tell a person" flow. No imports, so the
// unit tests can run it directly with node --test (no node_modules needed).

/** Exact message the demo seed used to plant as the mother's own draft.
 *  It must never appear as her words again: not seeded, not pre-filled,
 *  and a previously saved copy is dropped wherever it is found. */
export const SEEDED_SAMPLE_MESSAGE = "নমুনা সাধারণ সাক্ষাতের প্রস্তুতিতে লিখিত যোগাযোগের সাহায্য চাই।";

export function isSeededSample(text: string): boolean {
  return text.trim() === SEEDED_SAMPLE_MESSAGE;
}

/** The seeded sample becomes empty; anything she actually wrote is kept as-is. */
export function stripSeededSample(text: string): string {
  return isSeededSample(text) ? "" : text;
}

const BN_DIGITS = "০১২৩৪৫৬৭৮৯";
export function toAsciiDigits(text: string): string {
  return text.replace(/[০-৯]/g, digit => String(BN_DIGITS.indexOf(digit)));
}

export type PhoneResult = { canonical: string; valid: boolean };

/**
 * Normalise a Bangladeshi mobile number she typed. Bangla digits (০-৯) are
 * accepted, spaces/dashes/brackets are ignored, and a leading +880 is kept
 * whole — never truncated. Canonical form is +8801XXXXXXXXX.
 */
export function normalizePhone(raw: string): PhoneResult {
  let cleaned = toAsciiDigits(raw).replace(/[\s\-().]/g, "");
  if (cleaned.startsWith("00")) cleaned = `+${cleaned.slice(2)}`;
  const match = /^(?:\+880|880|0)(1[3-9]\d{8})$/.exec(cleaned);
  if (match) return { canonical: `+880${match[1]}`, valid: true };
  return { canonical: cleaned, valid: false };
}

/** Cut at a word boundary (with … to show it was shortened), never mid-word. */
export function truncateAtWord(text: string, max: number): string {
  const trimmed = text.trim();
  if (trimmed.length <= max) return trimmed;
  if (max < 2) return "";
  const cut = trimmed.slice(0, max - 1);
  const lastSpace = cut.lastIndexOf(" ");
  if (lastSpace <= 0) return ""; // one word longer than the budget: drop it rather than slice it
  return `${cut.slice(0, lastSpace).trimEnd()}…`;
}

export type CallbackInfo = { phone: string; timeLabel?: string | null; label: string };

/**
 * Compose the purpose string that is actually submitted (contract max 300).
 * Budgeted, never slice()d: the callback phone is reserved first and is
 * never dropped or cut, the topic is shortened only at a word boundary,
 * and concerns/onset are added whole or left out. The review step shows
 * this exact string, so what she checks is what is sent.
 */
export function composeWizardPurpose(input: {
  topic: string;
  concerns: string[];
  onsetLabel?: string | null;
  sinceLabel: string;
  callback?: CallbackInfo | null;
  max?: number;
}): string {
  const max = input.max ?? 300;
  const callbackSegment = input.callback
    ? `${input.callback.label}: ${input.callback.phone}${input.callback.timeLabel ? ` (${input.callback.timeLabel})` : ""}`
    : "";
  const reserve = callbackSegment ? callbackSegment.length + 3 : 0; // " · " separator
  let budget = Math.max(0, max - reserve);
  const parts: string[] = [];
  const spend = (segment: string) => {
    const cost = segment.length + (parts.length ? 3 : 0);
    if (cost > budget) return false;
    parts.push(segment);
    budget -= cost;
    return true;
  };

  const topic = input.topic.trim();
  if (topic) {
    const fitted = topic.length + (parts.length ? 3 : 0) <= budget ? topic : truncateAtWord(topic, budget - (parts.length ? 3 : 0));
    if (fitted) spend(fitted);
  }
  const keptConcerns: string[] = [];
  for (const concern of input.concerns) {
    const label = concern.trim();
    if (!label) continue;
    const candidate = [...keptConcerns, label].join(", ");
    const already = keptConcerns.length ? keptConcerns.join(", ").length + (parts.length ? 3 : 0) : 0;
    const cost = candidate.length + (parts.length ? 3 : 0) - already;
    if (cost <= budget) { keptConcerns.push(label); budget -= cost; }
  }
  if (keptConcerns.length) parts.push(keptConcerns.join(", "));
  if (input.onsetLabel) spend(`${input.sinceLabel}: ${input.onsetLabel}`);
  if (!parts.length && !callbackSegment && topic) return truncateAtWord(topic, max) || topic.slice(0, 0);
  return [...parts, callbackSegment].filter(Boolean).join(" · ").slice(0, max);
}

const squeeze = (text: string) => text.replace(/\s+/g, " ").trim();

export function sentencePresent(message: string, sentence: string): boolean {
  const needle = squeeze(sentence);
  return needle.length > 0 && squeeze(message).includes(needle);
}

export type AppendResult = { message: string; added: boolean; reason: "added" | "duplicate" | "limit" | "empty" };

/** Add a chip/board sentence once only — repeats are refused, not duplicated. */
export function appendOnce(message: string, sentence: string, max = 1000): AppendResult {
  const text = sentence.trim();
  if (!text) return { message, added: false, reason: "empty" };
  if (sentencePresent(message, text)) return { message, added: false, reason: "duplicate" };
  const merged = message.trimEnd() ? `${message.trimEnd()} ${text}` : text;
  if (merged.length > max) return { message, added: false, reason: "limit" };
  return { message: merged, added: true, reason: "added" };
}

/** Shortcut chips toggle: tap adds the sentence, tap again removes it. */
export function toggleSentence(message: string, sentence: string, max = 1000): AppendResult & { removed: boolean } {
  const text = sentence.trim();
  if (text && sentencePresent(message, text)) {
    const at = squeeze(message).indexOf(squeeze(text));
    const flat = squeeze(message);
    const next = squeeze(`${flat.slice(0, at)} ${flat.slice(at + squeeze(text).length)}`);
    return { message: next, added: false, removed: true, reason: "duplicate" };
  }
  return { ...appendOnce(message, sentence, max), removed: false };
}

export type NextBlock =
  | "method" | "message" | "phone" | "recipients-loading" | "recipients-failed"
  | "recipient" | "recipient-stale" | "own-purpose" | "records-too-many" | null;

/** Why Next/Send is blocked, so the button can say so instead of going dead. */
export function nextBlockReason(input: {
  step: number;
  method: string | null;
  message: string;
  phoneValid: boolean;
  recipientsState: "loading" | "ready" | "failed";
  to: string | null;
  toStale: boolean;
  purpose: string;
  own: string;
  chosenRecordCount: number;
}): NextBlock {
  if (input.step === 1) return input.method ? null : "method";
  if (input.step === 2) {
    if (!input.message.trim()) return "message";
    if (input.method === "call" && !input.phoneValid) return "phone";
    return null;
  }
  if (input.step === 4) {
    if (input.recipientsState === "loading") return "recipients-loading";
    if (input.recipientsState === "failed") return "recipients-failed";
    if (input.toStale) return "recipient-stale";
    if (!input.to) return "recipient";
    if (input.purpose === "own" && !input.own.trim()) return "own-purpose";
    return null;
  }
  if (input.step === 5 || input.step === 6) {
    if (input.chosenRecordCount > 20) return "records-too-many";
    if (input.step === 6 && input.toStale) return "recipient-stale";
    return null;
  }
  return null;
}

export function hasMeaningfulDraft(draft: {
  step: number; method: string | null; message: string; concerns: unknown[];
  to: string | null; own: string; phone?: string; retry: unknown;
}): boolean {
  return Boolean(
    draft.retry || draft.message.trim() || draft.method || draft.concerns.length ||
    draft.to || draft.own.trim() || draft.phone?.trim() || draft.step > 1,
  );
}

const MEASUREMENT_TITLES: Record<string, { en: string; bn: string }> = {
  systolic_blood_pressure: { en: "Blood pressure", bn: "রক্তচাপ" },
  diastolic_blood_pressure: { en: "Blood pressure", bn: "রক্তচাপ" },
  hemoglobin: { en: "Haemoglobin", bn: "হিমোগ্লোবিন" },
  weight: { en: "Weight", bn: "ওজন" },
  temperature: { en: "Temperature", bn: "তাপমাত্রা" },
  glucose: { en: "Blood glucose", bn: "রক্তের গ্লুকোজ" },
  fetal_heart_rate: { en: "Baby's heart rate", bn: "শিশুর হৃৎস্পন্দন" },
  note: { en: "Recorded note", bn: "লিপিবদ্ধ নোট" },
};
const RECORD_TYPE_TITLES: Record<string, { en: string; bn: string }> = {
  pregnancy_record: { en: "Pregnancy record", bn: "গর্ভাবস্থার রেকর্ড" },
  maternal_condition: { en: "Recorded condition", bn: "লিপিবদ্ধ অবস্থার তথ্য" },
  maternal_observation: { en: "Mother's observation", bn: "মায়ের পর্যবেক্ষণ" },
  maternal_symptom_note: { en: "Symptom note", bn: "উপসর্গের নোট" },
  baby_record: { en: "Baby's record", bn: "শিশুর রেকর্ড" },
  baby_observation: { en: "Baby's observation", bn: "শিশুর পর্যবেক্ষণ" },
  wellness_entry: { en: "Wellbeing note", bn: "ভালো থাকার নোট" },
};

/**
 * Plain title for a record in the wizard's own lists. Synthetic/demo labels
 * stored on the record ("Synthetic …", codes) are never shown when a plain
 * mapping exists; the raw stored label is not used at all here.
 */
export function plainRecordTitle(
  record: { type: string; fields: Record<string, unknown> },
  language: "en" | "bn",
): string {
  const measurement = record.fields.measurement;
  if (measurement && typeof measurement === "object" && "kind" in measurement &&
      typeof (measurement as { kind: unknown }).kind === "string") {
    const mapped = MEASUREMENT_TITLES[(measurement as { kind: string }).kind];
    if (mapped) return mapped[language];
  }
  return RECORD_TYPE_TITLES[record.type]?.[language] ?? (language === "bn" ? "স্বাস্থ্য নথি" : "Health record");
}
