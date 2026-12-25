/**
 * Cross-module carry into Bondhon: the mother's saved visit question
 * (Barta → Poth) and her latest haemoglobin measurement
 * (Bujhi → Jibonrekha) arrive pre-filled for her review instead of
 * being retyped. Nothing is sent by this helper: the question only
 * joins her message when she taps Include, the Hb record is only
 * pre-ticked in the records step, and both can be removed before she
 * reviews and approves. Consent scope is unchanged.
 */
type CarryRecord = {
  recordedAt: string;
  record: { type: string; id: string; fields: Record<string, unknown> };
};

const isHb = (item: CarryRecord) => {
  if (item.record.type !== "maternal_observation") return false;
  const measurement = item.record.fields.measurement as { kind?: unknown } | undefined;
  return measurement?.kind === "hemoglobin" || measurement?.kind === "haemoglobin";
};

/** Latest Hb record + the fields worth sharing, or null when none. */
export function latestHbCarry(records: readonly CarryRecord[]):
  { key: string; fields: string[]; recordedAt: string } | null {
  const hb = records.filter(isHb)
    .sort((a, b) => Date.parse(b.recordedAt) - Date.parse(a.recordedAt))[0];
  if (!hb) return null;
  const fields = ["measurement", "observedAt", "provenance"]
    .filter(field => field in hb.record.fields);
  if (!fields.includes("measurement")) return null;
  return { key: `${hb.record.type}/${hb.record.id}`, fields, recordedAt: hb.recordedAt };
}

/** Provenance-labelled question block appended to her message. */
export function carriedQuestionBlock(question: string, language: "en" | "bn"): string {
  const label = language === "bn"
    ? "সাক্ষাতের রাখা প্রশ্ন (বার্তা → পথ → বন্ধন)"
    : "Saved visit question (Barta → Poth → Bondhon)";
  return `${label}: ${question.trim()}`;
}

export function messageHasCarriedQuestion(message: string, question: string): boolean {
  return message.includes(question.trim()) && question.trim().length > 0;
}

export function toggleCarriedQuestion(
  message: string, question: string, language: "en" | "bn",
): { text: string; added: boolean; tooLong: boolean } {
  const blockEn = carriedQuestionBlock(question, "en");
  const blockBn = carriedQuestionBlock(question, "bn");
  if (message.includes(blockEn) || message.includes(blockBn)) {
    const text = message.replace(blockEn, "").replace(blockBn, "")
      .replace(/\n{3,}/g, "\n\n").trim();
    return { text, added: false, tooLong: false };
  }
  const block = carriedQuestionBlock(question, language);
  const text = message.trim() ? `${message.trim()}\n\n${block}` : block;
  if (text.length > 1000) return { text: message, added: false, tooLong: true };
  return { text, added: true, tooLong: false };
}
