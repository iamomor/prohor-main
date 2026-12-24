import {administrativeContent} from "./document-content";
import type { ExtractedReportField } from "./types";
import { parseNumeric } from "./validation";

export const observationKey = (label: string) => label.toLowerCase().replace(/haemoglobin|hgb|^hb$/g, "hemoglobin").replace(/[^\p{L}\p{N}]/gu, "").replace(/^(?:totalleu[ck]ocytecount|whitebloodcellcount|tlc)$/, "wbc").replace(/^platelets?(?:count)?$/, "platelet").replace(/^rbccount$/, "rbc");
export const sourceOnlyLabel = (label: string) => administrativeContent(label);
/** A text-format warning, never a clinical limit or a guessed decimal repair. */
export function referenceNeedsReview(range?:string){
 const bounds=range?.match(/^\s*(\d+(?:\.\d+)?)\s*[-–−]\s*(\d+(?:\.\d+)?)(?:\s+\S.*)?\s*$/u);
 return Boolean(bounds&&((bounds[1].includes(".")&&/^\d{3,}$/.test(bounds[2]))||(bounds[2].includes(".")&&/^\d{3,}$/.test(bounds[1]))));
}
const context = (f: ExtractedReportField) => [f.sourcePageId ?? f.sourceLocation?.page ?? "", f.observedAt ?? "", f.laboratory?.sampleTiming?.original ?? "", f.ultrasound?.fetus ?? ""].join("|");
/** Collapse exact repeats only within the same known page/date/specimen context. Conflicts remain reviewable. */
export function explanationRows(fields: ExtractedReportField[]) {
  const seen = new Set<string>();
  // An unreadable duplicate of a readable result is extraction noise, not a
  // second finding: drop the empty row when the same observation in the
  // same context was read with a value.
  const readable = new Set(fields.filter(f => f.value.trim())
    .map(f => [observationKey(f.label), context(f)].join("|")));
  return fields.filter(f => {
    if (!f.value.trim() && readable.has([observationKey(f.label), context(f)].join("|"))) return false;
    if (sourceOnlyLabel(f.label)||administrativeContent(f.label,f.value)) return false;
    const key = [observationKey(f.label), f.value.trim(), f.unit.trim(), f.referenceRange ?? "", context(f)].join("|");
    if (seen.has(key)) return false;
    seen.add(key); return true;
  });
}
/** Educational review never requires a save date, destination, category or unit. Missing units prevent comparisons. */
export function explanationIssues(field: ExtractedReportField): string[] {
  if (!field.label.trim() || sourceOnlyLabel(field.label)||administrativeContent(field.label,field.value)) return ["Check the observation name against the source."];
  if (!field.value.trim()) return ["No readable result. Correct it from the source or leave it excluded."];
  if(/\uFFFD|[\u0080-\u009f]|(?:Ã|Â).|à[§¦]/u.test(field.value))return ["The extracted text has an encoding error. Correct it from the original before checking it."];
  const value = parseNumeric(field.value);
  if(value.kind!=="number" && value.kind!=="ambiguous" && !/(?:[\p{L}\p{M}]{2}|\p{N})/u.test(field.value) && !/^\s*(?:\+{1,4}|[-−]|\((?:\+{1,4}|[-−])\))\s*$/u.test(field.value))return ["The result is not readable. Correct it from the source or leave it excluded."];
  return value.kind === "ambiguous" ? [value.reason!] : [];
}
export function canConfirmTogether(field: ExtractedReportField, fields: ExtractedReportField[]) {
  if (explanationIssues(field).length || field.reviewStatus === "rejected") return false;
  if(field.extractionMethod!=="embedded-text"&&referenceNeedsReview(field.referenceRange))return false;
  const conflict = fields.some(other => other.id !== field.id && observationKey(other.label) === observationKey(field.label) && context(other) === context(field) && (other.value !== field.value || other.unit !== field.unit));
  if (conflict) return false;
  // Bengali-numeral OCR lost a decimal at confidence 93 in development.
  // Until that input class is validated, require individual source checks;
  // this depends on extracted evidence, never the user's language preference.
  if(field.extractionMethod==="ocr"&&/[০-৯]/u.test(`${field.value} ${field.sourceText??""}`))return false;
  // Review safety, not a medical cutoff: development images exposed a lost decimal
  // at confidence 86 and case-corrupted units. Keep those for explicit source review.
  const unit=field.unit.replace(/\s+/g,"");
  if(unit&&!/^(?:%|(?:[x×])?10\^?(?:12|9|6|3)\/[µμu]?L|(?:cells|million|mil)?\/(?:cumm|cmm|mm3|hpf|[µμu]?L)|(?:mIU|IU|U|mU|[µμu]IU|mg|ng|pg|[µμu]g|g|gm|mmol|[µμu]mol)\/(?:L|dL|mL)|mmHg|bpm|kg|g|cm|mm|fL|pg)$/.test(unit))return false;
  if(field.extractionMethod!=="embedded-text"&&parseNumeric(field.value).kind==="number"&&(field.ocrConfidence??0)<90)return false;
  // A recognition flag only determines which items need individual inspection; it is never a medical judgment.
  return field.parsingReliability === "recognized" && (field.extractionMethod==="embedded-text" || (field.ocrConfidence ?? 0) >= 85) && (parseNumeric(field.value).kind !== "number" || Boolean(field.unit.trim()) || /^(?:ph|specific gravity|sp\.?\s*gr\.?)$/i.test(field.label));
}
