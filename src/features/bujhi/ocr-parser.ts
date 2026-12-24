import {administrativeContent} from "./document-content";
import { classifyDocument, scanCandidates, type OcrLine } from "./ultrasound";
import { normalizeReport } from "./report-normalization";
import type { ExtractedReport, ExtractedReportField } from "./types";
import { parseNumeric, validDate } from "./validation";
import { alignedLabRows } from "./lab-table";
import type { SourceSpan } from "./source-geometry";
import { understandDocument } from "./document-understanding";
const knownTest = /^(beta[\s-]*hcg|b[\s-]*hcg|β[\s-]*hcg|hemoglobin|haemoglobin|hgb|hba1c|hb%?|fetal heart rate|(?:(?:fasting|random|plasma)\s+)?(?:blood\s+)?glucose|fbs|rbs|platelet(?:s)?(?: count)?|plt|white blood cell(?:s)?(?: count)?|wbc|total leu[ck]ocyte count|tlc|red blood cell(?:s)?(?: count)?|rbc|hematocrit|haematocrit|hct|pcv|mean corpuscular volume|mcv|mchc?|rdw(?:-cv)?|tsh|ft[34]|free t[34]|total t[34]|blood pressure|bp|(?:s\.\s*)?creatinine|urea|bun|alt|sgpt|ast|sgot|alp)(?![\p{L}\d])/iu;
const urineHeading = /\b(?:urinalysis|urine\s+(?:R\.?E\.?|C\.?S\.?|routine|culture))\b/i;
const pressureLabel = /^(?:blood pressure|bp|রক্তচাপ)$/iu;
const unavailable = /^(?:not (?:collected|reported|available|measured)|pending|unreadable|see (?:attached|separate)|printed separately|[-—])\b/i;

const bnDigit = (text: string) => text.replace(/[০-৯]/gu, (d) => String(d.charCodeAt(0) - 0x09e6));
/** Bangla digits and the few Bangla test names on Bangladeshi reports, mapped onto the English allow-list. */
export const latinizeReportLine = (text: string) => bnDigit(text)
  .replace(/^হিমোগ্লোবিন/u, "Hemoglobin")
  .replace(/^(?:প্লাটিলেট|প্লেটলেট|প্লেটিলেট)(?: কাউন্ট)?/u, "Platelets")
  .replace(/^রক্তচাপ/u, "Blood pressure")
  .replace(/^(?:রক্তে )?(?:গ্লুকোজ|শর্করা|সুগার)/u, "Glucose");

/** Conservative allow-list parser. Unknown lines (including patient metadata) are never observations. */
export function parseOcrText(rawText: string, reportId: string, confidence?: number, layout?: OcrLine[], spans?: SourceSpan[]): ExtractedReport {
  const aligned = spans?.length ? alignedLabRows(spans) : undefined;
  const useTable = Boolean(aligned?.table.length);
  const entries: OcrLine[] = useTable && aligned ? aligned.remaining.map(row => ({ text: row.text, location: { line: row.line } })) : layout?.length ? layout : rawText.split(/\r?\n/).map((text, index) => ({ text, location: { line: index + 1 } }));
  const lines = entries.map((line) => latinizeReportLine(line.text.trim()));
  const fields: ExtractedReportField[] = [], used = new Set<number>();
  const dateMatch = rawText.match(/report\s*date\s*[:|]?\s*(\d{4}-\d{2}-\d{2})/i);
  const reportDate = dateMatch && validDate(dateMatch[1]) ? dateMatch[1] : "";
  const collection = latinizeReportLine(rawText).match(/\b(?:Collected|Date of collection)\s+(\d{2})\/(\d{2})\/(\d{4})\b/i);
  const collectedDate = collection && Number(collection[1]) > 12 ? `${collection[3]}-${collection[2]}-${collection[1]}` : "";
  const observedAt = validDate(collectedDate) ? collectedDate : "";
  const scanDates = new Set(Array.from(rawText.matchAll(/^[ \t]*(?:scan|examination) date[ \t]*[:|][ \t]*(\d{4}-\d{2}-\d{2})[ \t]*$/gim), (match) => match[1]).filter(validDate));
  const scanDate = scanDates.size === 1 ? [...scanDates][0] : "";
  const isScan = /ultrasound|sonograph|\bUSG\b|anomaly scan|doppler|^\s*(?:BPD|CRL|EFW)\b/im.test(rawText);
  const scans = scanCandidates(entries, scanDate, isScan);
  for (const index of scans.consumed) used.add(index);
  fields.push(...scans.fields.map((field) => ({ ...field, reportDate })));
  if (useTable && aligned) for (const row of aligned.table) {
    const label = latinizeReportLine(row.label);
    if(administrativeContent(label,row.value))continue;
    const numeric = parseNumeric(row.value);
    const isPressure = pressureLabel.test(label);
    const valueMissing = !row.value || unavailable.test(row.value);
    const uncertain = valueMissing || /\d[Oo]\.?\d/i.test(row.value) || (!row.unit && numeric.kind === "number" && !/^(?:ph|sp\.?\s*gr\.?|specific gravity)$/i.test(label));
    const sampleTiming = /\bOGTT\b/i.test(rawText) ? /^(?:fasting|0\s*min)$/i.test(label)
      ? { type: "fasting" as const, original: row.label }
      : { type: "timed" as const, original: row.label } : undefined;
    fields.push({ id: `table-${row.line}`, label, originalLabel: row.label, value: row.value, rawValue: row.value, unit: row.unit, originalUnit: row.unit,
      referenceRange: row.reference, sourceText: row.sourceText, valueSource:row.valueSource,sourceLocation: { line: row.line }, reportDate, observedAt, destination: "", reviewStatus: "pending",
      category: isPressure ? "vital_signs" : isScan ? "ultrasound_report_notes" : "laboratory_tests", observationCode: isPressure ? "blood_pressure" : sampleTiming ? "ogtt" : undefined,
      laboratory: isPressure ? undefined : { originalTestLabel: row.label, referenceIntervalUnit: row.reference && row.unit || undefined, specimen: urineHeading.test(rawText) ? "urine" : /\bvenous plasma\b/i.test(rawText) ? "venous plasma" : undefined, sampleTiming },
      parsingReliability: uncertain ? "uncertain" : "recognized", ocrConfidence: confidence });
  }
  for (let index = 0; index < lines.length; index++) {
    if (used.has(index)) continue;
    const line = lines[index], test = line.match(knownTest);
    if (!test || test.index !== 0 || /^\p{L}/u.test(line.slice(test[0].length))) continue;
    // The proof line stays exactly as printed on her report.
    const snippet = entries[index].text.trim(), tail = line.slice((test.index ?? 0) + test[0].length);
    if (!tail.trim()) continue;
    const measurement = tail.match(/^\s*[:|=]?\s*([-−]?\d[\d,.]*(?:\s*\/\s*\d+)?)\s*(mIU\s*\/\s*mL|IU\s*\/\s*L|mIU\s*\/\s*L|g(?:m)?\s*\/\s*dL|(?:mg|ng|μg|µg|ug)\s*\/\s*dL|(?:mmol|μmol|µmol|umol)\s*\/\s*L|mmHg|bpm|g\s*\/\s*L|fL|pg|%|(?:[x×]\s*)?10\s*\^\s*(?:12|9|6|3)\s*\/\s*[μµu]?L|cells\s*\/\s*[μµu]L|[μµu]IU\s*\/\s*mL|(?:lakh\s*)?\/\s*cmm|\/\s*mm3)?(.*)$/i);
    // A range without an established result is not a patient measurement.
    const rangeOnly = /^\s*[:|=]?\s*(?:reference|ref\b|range|[<>≤≥])/i.test(tail) ||
      Boolean(measurement && /^\s*(?:[-–—]\s*\d|to\s+\d)/i.test(measurement[3]));
    const suffix = measurement?.[3]?.trim() ?? "";
    const unresolved = rangeOnly || Boolean(suffix && !/^(?:[|:;]\s*|(?:ref(?:erence)?|range)\b|[<>≤≥]|\d[\d.,]*\s*(?:[-–—]|to)\s*\d)/i.test(suffix));
    const value = unresolved ? "" : measurement?.[1] ?? "", unit = unresolved ? "" : measurement?.[2] ?? "";
    const originalLabel = snippet.match(knownTest)?.[0] ?? snippet.split(/\s*[:|=]\s*|\s+(?=[০-৯0-9])/u)[0];
    const originalTail = snippet.slice(originalLabel.length);
    const rawValue = value ? originalTail.match(/^\s*[:|=]?\s*([-−]?[০-৯0-9][০-৯0-9,.]*(?:\s*\/\s*[০-৯0-9]+)?)/u)?.[1] ?? value : "";
    fields.push({ id: `field-${index}`, label: test[0], originalLabel, value, rawValue, unit, originalUnit: unit,
      destination: "", category: pressureLabel.test(test[0]) || /fetal heart rate/i.test(test[0]) ? "vital_signs" : "laboratory_tests", observationCode: pressureLabel.test(test[0]) ? "blood_pressure" : undefined, observedAt: "", reportDate, sourceLocation: entries[index].location ?? { line: index + 1 },
      referenceRange: rangeOnly ? tail.trim() : unresolved ? "" : measurement?.[3]?.replace(/^\s*[|:]\s*/, "").trim() ?? "", sourceText: snippet,
      reviewStatus: "pending", parsingReliability: value && unit ? "recognized" : "uncertain", ocrConfidence: confidence,
    }); used.add(index);
  }
  const document = understandDocument(rawText);
  for (const fact of document.facts) {
    const source=entries.find(entry=>entry.text.replace(/\s/g,"").toLowerCase()===fact.sourceText.replace(/\s/g,"").toLowerCase());
    if(source?.location)fact.sourceLocation=source.location;
  }
  const classification = classifyDocument(rawText, isScan || scans.fields.length > 0, fields.some((field) => field.category === "laboratory_tests"), fields.some((field) => field.category === "vital_signs"));
  if (document.multipleDateColumns) for (const field of fields) {
    // Historical/date columns require explicit reconstruction, not a first-number guess.
    field.value = ""; field.unit = ""; field.referenceRange = ""; field.parsingReliability = "uncertain";
  }
  return normalizeReport({ ...classification, document, id: reportId, name: "স্ক্যান করা রিপোর্ট · Scanned report", source: "document_extracted", inputMethod: "image", status: "needs_review", observedAt: "", scanDate, rawText, ocrConfidence: confidence, fields, unrecognizedText: entries.map((entry) => entry.text.trim()).filter((line, index) => line && !used.has(index)) });
}
