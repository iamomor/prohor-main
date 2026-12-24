import {administrativeContent} from "./document-content";
import type { ExtractedReportField } from "./types";
import type { SourceLocation } from "./report-schema";

export type DocumentFact = { id: string; label: string; value: string; unit: string; referenceRange?: string; referenceUnit?:string; kind: "numeric" | "qualitative" | "date" | "finding" | "text" | "incomplete"; group: "result"|"metadata"|"patient"|"template"|"uncertain"; confidence?: number; sourceText: string; sourceLocation?: SourceLocation; sourcePageId?: string };
export type DocumentContent = { version: 1; title: string; category: string; readable: boolean; facts: DocumentFact[]; retainedLines: string[]; narrative: string[]; incomplete: boolean; multipleDateColumns: boolean };
export type DocumentLineEvidence = {text:string;confidence:number;location?:SourceLocation};
export const templateValue = (value:string) => !value.trim() || /(?:_{2,}|\.{3,}|\[[^\]]*\]|\b(?:first\s*name|last\s*name|firstname|lastname|phonenumber|street address|month\s*\/\s*day|mm\s*\/\s*dd\s*\/\s*yyyy|select (?:status|one)|example@|sample@|@example\.com)\b)/i.test(value) || /^(?:city|state|zip|country|signature|full name|phone|email)$/i.test(value.trim());
const cleanKey=(text:string)=>text.toLowerCase().replace(/[^\p{L}\p{N}]/gu,"");
export function factGroup(label:string,value:string,confidence?:number):DocumentFact["group"] {
  if(templateValue(value))return "template";
  if(administrativeContent(label,value))return /^(?:patient|name$|first\s*name|last\s*name|age|gender|sex$|address|নাম|ঠিকানা)/iu.test(label)?"patient":"metadata";
  if(confidence!==undefined&&confidence<65 || !/[\p{L}]{2}/u.test(label)||label.length<3)return "uncertain";
  if(/^(?:city|state|zip|date of birth|dob|record (?:no|number)|specimen code|provider name|signature)$/i.test(label))return "patient";
  if(/date|issued|collected|method|facility|laboratory name|তারিখ/iu.test(label))return "metadata";
  if(!/(?:finding|impression|conclusion|recommendation|comment|note|observation|documented|recorded|pregnancy status|verification|assay|test|protein|glucose|creatinine|urea|bun|alt|ast|alp|bilirubin|tsh|ft[34]|hemoglobin|haemoglobin|hematocrit|hct|pcv|wbc|rbc|platelet|neutrophil|lymphocyte|monocyte|eosinophil|basophil|mcv|mch|rdw|sodium|potassium|magnesium|calcium|appearance|pus cells|blood pressure|weight|height|placenta|presentation|amniotic|fetal|bpd|crl|efw|পর্যবেক্ষণ|মন্তব্য|ফল|হিমোগ্লোবিন)/iu.test(label))return "uncertain";
  return "result";
}
const units = "(?:[x×]\\s*)?10\\s*\\^?\\s*(?:12|9|6|3)\\s*\\/\\s*(?:[μµu]?L|mm3)|(?:mIU|IU|mU|U|mmol|[μµu]mol|mg|ng|pg|g|gm|fL|mL|mm|cm|kg|bpm|mmHg|%|cells|mil|million)(?:\\s*\\/\\s*(?:dL|mL|L|mm3|cmm|[μµu]L|hpf))?|\\/(?:hpf|mm3|cmm)";
const measurement = new RegExp(`^([-−]?\\d[\\d,.]*(?:\\s*[-–/]\\s*\\d[\\d,.]*)?)\\s*(${units})(?:\\s+(?:[|;]\\s*)?(?:ref(?:erence)?(?: range)?\\s*[:=]?\\s*)?(.+))?$`,"i");
/** Lossless text envelope, separate from the narrower observation-save schema. */
export function understandDocument(rawText: string, evidence:DocumentLineEvidence[]=[]): DocumentContent {
  const lines=rawText.split(/\r?\n/).map(line=>line.trim()).filter(Boolean);
  const readable=lines.some(line=>(line.match(/[\p{L}]/gu)?.length??0)>=3);
  const multipleDateColumns=lines.some(line=>(line.match(/\b(?:\d{4}-\d{2}-\d{2}|\d{2}\/\d{2}\/\d{2,4})\b/g)?.length??0)>1 && !/report date|birth|issued|collected|examination/i.test(line));
  const category=/antenatal|\bANC\b|blood pressure/i.test(rawText)?"ANC / vital signs":/pregnancy\s+(?:verification|confirmation)|গর্ভধারণ.*(?:নিশ্চিত|যাচাই)/iu.test(rawText)?"Pregnancy verification":/ultrasound|sonograph|\bUSG\b/i.test(rawText)?"Written ultrasound":/\bCBC\b|hematology|haematology|hemoglobin|hematocrit/i.test(rawText)?"CBC":/urine|urinalysis/i.test(rawText)?"Urine report":/\bOGTT\b|glucose/i.test(rawText)?"Glucose / mixed laboratory":/thyroid|\bTSH\b|\bFT[34]\b/i.test(rawText)?"Thyroid":/kidney|liver|creatinine|bilirubin/i.test(rawText)?"Kidney / liver laboratory":/antenatal|\bANC\b|blood pressure/i.test(rawText)?"ANC / vital signs":/findings|impression|clinical/i.test(rawText)?"Written findings":"Unknown document";
  const facts:DocumentFact[]=[];
  for(const [index,line] of lines.entries()) {
    // Multiple labelled columns remain raw; proximity cannot establish a relationship.
    if((line.replace(/https?:\/\//gi,"").match(/:/g)?.length??0)>1)continue;
    const explicit=line.match(/^([^:|=]{2,90})\s*[:=|]\s*(.*)$/u);
    const pair=explicit ?? (!multipleDateColumns ? line.match(/^([\p{L}][\p{L}\p{N}\s_()/-]{1,80}?)\s+([-−]?\d.+)$/u) : null);
    if(!pair)continue;
    const label=pair[1].trim(),tail=pair[2].trim();
    if(!explicit && !measurement.test(tail))continue;
    let value=tail,unit="",referenceRange="";
    let kind:DocumentFact["kind"]=/date|issued|তারিখ/iu.test(label)?"date":/^(?:pending|not reported|not measured|not available|unreadable|[-—_]*)$/i.test(tail)?"incomplete":/^(?:negative|positive|non[- ]?reactive|reactive|not detected|detected|trace|indeterminate|clear|absent|present)\b/i.test(tail)?"qualitative":"finding";
    const numeric=tail.match(measurement);
    if(numeric && (!numeric[3] || /^\d[\d,.]*\s*[-–]\s*\d[\d,.]*(?:\s+\S+)?$/.test(numeric[3]))) {
      value=numeric[1];unit=numeric[2];referenceRange=numeric[3]??"";kind="numeric";
    } else if(/^[-−]?\d[\d,.]*$/.test(tail)){kind="numeric";}
    if(!tail)kind="incomplete";
    const match=evidence.find(item=>cleanKey(item.text)===cleanKey(line));
    let group=factGroup(label,value,match?.confidence);
    if(kind==="incomplete")group=templateValue(tail)?"template":"uncertain";
    if(kind==="numeric"&&match&&match.confidence<85)group="uncertain";
    if(kind==="finding" && /^(?:hemoglobin|haemoglobin|hb|glucose|creatinine|urea|tsh|ft[34]|alt|ast|wbc|rbc|platelets?|bilirubin|blood pressure|protein|nitrite|leukocytes)$/i.test(label))group="uncertain";
    if(facts.some(fact=>cleanKey(fact.label)===cleanKey(label)&&cleanKey(fact.value)===cleanKey(value)&&fact.unit===unit))continue;
    facts.push({id:`text-${index}`,label,value,unit,referenceRange:referenceRange||undefined,kind,group,confidence:match?.confidence,sourceText:line,sourceLocation:match?.location??{line:index+1}});
  }
  const narrative=lines.slice(1).filter(line=>!facts.some(fact=>fact.sourceText===line));
  const title=lines.find(line=>/pregnancy\s*(?:verification|confirmation)|ultrasound|laboratory|hematology|antenatal|clinical|নমুনা রিপোর্ট/i.test(line)&&line.length>8&&line.length<130)??lines.find(line=>/[\p{L}]{4}/u.test(line))??"";
  return {version:1,title,category,readable,facts,retainedLines:lines,narrative,multipleDateColumns,incomplete:multipleDateColumns||!readable||facts.some(fact=>fact.kind==="incomplete"||fact.group==="uncertain")||/\b(?:incomplete|unreadable|pending|not reported|blank form)\b/i.test(rawText)};
}

/** Reuse existing educational templates for reviewed facts; these are never save inputs. */
export function documentFactField(fact:DocumentFact):ExtractedReportField {
  return {id:fact.id,label:fact.label,value:fact.value,unit:fact.unit,referenceRange:fact.referenceRange,destination:"",reviewStatus:"verified",category:fact.kind==="numeric"||fact.kind==="qualitative"?"laboratory_tests":"general_notes",sourceText:fact.sourceText,rawValue:fact.value,parsingReliability:fact.kind==="incomplete"?"uncertain":"recognized",laboratory:{originalTestLabel:fact.label,referenceIntervalUnit:fact.referenceUnit}};
}
