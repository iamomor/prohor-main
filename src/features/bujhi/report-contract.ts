import {administrativeContent} from "./document-content";
import type {ExtractedReport,ExtractedReportField} from "./types";
import {understandDocument,factGroup,documentFactField} from "./document-understanding";
import {explanationRows,sourceOnlyLabel,observationKey,explanationIssues} from "./explanation-review";
import {comparePrintedRange} from "./report-understanding";

/** Review projection only. Database persistence keeps its existing, narrower contract. */
export function reportObservations(report:ExtractedReport):ExtractedReportField[]{
 const fields=report.fields.filter(field=>!sourceOnlyLabel(field.label)&&!administrativeContent(field.label,field.value));
 if(report.source==="document_extracted"){
  const document=understandDocument(report.reviewText??report.rawText??"",report.ocrEvidence);
  for(const fact of document.facts){
   if(!["result","uncertain"].includes(fact.group)||administrativeContent(fact.label,fact.value)||fields.some(field=>observationKey(field.label)===observationKey(fact.label)))continue;
   fields.push({...documentFactField(fact),id:`${report.id}:${fact.id}`,reviewStatus:"pending",ocrConfidence:fact.confidence,
    parsingReliability:fact.group==="result"?"recognized":"uncertain",sourcePageId:fact.sourcePageId,sourceLocation:fact.sourceLocation});
  }
 }
 return explanationRows(fields).map(field=>({...field,reportId:report.id,sourcePageId:field.sourcePageId??`${report.id}:1`}));
}

/** Derived from the current corrected observation; never persisted as stale flags. */
export function observationEligibility(field:ExtractedReportField){
 const explanation=field.reviewStatus==="verified"&&explanationIssues(field).length===0;
 return {explanation,comparison:explanation&&comparePrintedRange(field)!==null};
}

export function reportSummary(fields:ExtractedReportField[],language:"bn"|"en"){
 const checked=explanationRows(fields).filter(field=>observationEligibility(field).explanation);
 const names=checked.map(field=>field.label).join(" ");const w=(bn:string,en:string)=>language==="bn"?bn:en;
 const urine=checked.some(f=>f.laboratory?.specimen==="urine")||/protein|appearance|pus cells|nitrite/i.test(names);
 const blood=/WBC|MCV|MCH|platelet|hemoglobin|haemoglobin/i.test(names);
 const category=urine&&blood?w("রক্ত ও প্রস্রাবের মিশ্র রিপোর্ট","Mixed blood and urine report"):/blood pressure|weight/i.test(names)?w("স্বাস্থ্য পরীক্ষার নথি","Recorded visit measurements"):/TSH|FT4|thyroid/i.test(names)?w("থাইরয়েড পরীক্ষা","Thyroid tests"):/ALT|AST|creatinine|bilirubin|urea/i.test(names)?w("লিভার বা কিডনির পরীক্ষা","Liver or kidney tests"):/fasting|hours?|OGTT|glucose/i.test(names)&&!urine?w("গ্লুকোজ পরীক্ষা","Glucose tests"):blood?w("রক্তপরীক্ষা","Blood tests"):urine?w("প্রস্রাব পরীক্ষা","Urine findings"):/finding|impression|placenta|fetal|BPD|CRL/i.test(names)?w("লিখিত স্ক্যানের তথ্য","Written scan findings"):w("রিপোর্টে লেখা তথ্য","Recorded report findings");
 const outside=checked.filter(field=>["above","below"].includes(comparePrintedRange(field)?.position??""));
 return {checked,category,outside,pending:fields.filter(f=>f.reviewStatus==="pending"),
  text:checked.length?`${category}. ${w(`মূল রিপোর্টের সঙ্গে ${new Intl.NumberFormat("bn-BD").format(checked.length)}টি তথ্য মিলিয়ে দেখা হয়েছে। নিচে সেগুলোর অর্থ আছে।`,`You checked ${checked.length} findings against the original. Their meanings are explained below.`)} ${checked.slice(0,3).map(f=>`${f.label}: ${f.value}${f.unit?" "+f.unit:""}`).join("; ")}.`:w("এখনও কোনো ফল যাচাই করা হয়নি। মূল রিপোর্টের সঙ্গে মিলিয়ে দেখুন বা পরিষ্কার ছবি দিন।","No findings have been verified yet. Check against the original or try a clearer image.")};
}

export function applyReviewedText(fields:ExtractedReportField[],text:string):ExtractedReportField[]{
 const facts=understandDocument(text).facts;
 return fields.map(field=>{
  const matches=facts.filter(fact=>observationKey(fact.label)===observationKey(field.label)&&factGroup(fact.label,fact.value)==="result");
  if(matches.length!==1)return {...field,reviewStatus:"pending"};
  const fact=matches[0];const changes=(["value","unit"] as const).filter(key=>field[key]!==fact[key]).map(property=>({property,before:field[property],after:fact[property],at:new Date().toISOString()}));
  return changes.length?{...field,value:fact.value,unit:fact.unit,reviewStatus:"pending",parsingReliability:"uncertain",correctionHistory:[...(field.correctionHistory??[]),...changes]}:{...field,reviewStatus:"pending"};
 });
}
