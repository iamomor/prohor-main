"use client";
import { Fragment, useId } from "react";
import { Check, Eye, Pencil, RotateCcw, X } from "lucide-react";
import type { ExtractedReportField } from "./types";
import { canConfirmTogether, explanationRows, referenceNeedsReview } from "./explanation-review";
import styles from "./extracted-results.module.css";
const control="min-h-12 w-full min-w-0 rounded-field border border-pro-control-border bg-pro-bg p-3 focus-visible:outline-3 focus-visible:outline-pro-focus";
export function ExtractedResultsReview({fields,language,onUpdate,onVerify,onExclude,onSource,errors={}}:{fields:ExtractedReportField[];language:"bn"|"en";onUpdate:(id:string,patch:Partial<ExtractedReportField>)=>void;onVerify:(field:ExtractedReportField)=>void;onExclude:(field:ExtractedReportField)=>void;onSource?:(field:ExtractedReportField)=>void;errors?:Record<string,string>}){
 const w=(bn:string,en:string)=>language==="bn"?bn:en;
 const prefix=useId();
 const focusAfter=(id:string)=>requestAnimationFrame(()=>document.getElementById(id)?.focus());
 const rows=explanationRows(fields).sort((a,b)=>Number(!canConfirmTogether(a,fields))-Number(!canConfirmTogether(b,fields)));
 return <section className={styles.review} aria-label={w("রিপোর্টের ফল যাচাই","Review extracted results")} lang={language}>
  <h3 className="sr-only">{w("রিপোর্টের ফল","Report results")}</h3>
  <div className={styles.desktopHead} aria-hidden="true">{[w("পরীক্ষা","Test name"),w("মান ও একক","Value and unit"),w("ছাপা সীমা","Printed interval"),w("যাচাই","Review")].map(label=><span key={label}>{label}</span>)}</div>
  {rows.map((field,index)=>{const uncertain=!canConfirmTogether(field,fields),checked=field.reviewStatus==="verified",excluded=field.reviewStatus==="rejected";const status=checked?(field.correctionHistory?.length?w("সংশোধিত ও যাচাই করা","Corrected and checked by you"):w("মিলিয়ে দেখেছেন","Checked by you")):excluded?w("বাদ দেওয়া","Excluded"):uncertain?w("আলাদা যাচাই দরকার","Needs individual checking"):w("মিলিয়ে দেখুন","Ready for your review");
   return <Fragment key={field.id}>
    {(index===0||uncertain!==!canConfirmTogether(rows[index-1],fields))&&<h4 className={styles.groupTitle}>{uncertain?w("আলাদা করে যাচাই দরকার","Needs individual checking"):w("পড়া যায় এমন ফল — একসঙ্গে মিলিয়ে নিন","Readable results — review together")}</h4>}
    <div className={styles.resultRow} role="group" aria-label={field.label} data-result-row>
     <dl className={styles.resultsGrid}>{[[w("পরীক্ষা","Test"),field.label],[w("মান ও একক","Value and unit"),(field.value||w("পড়া যায়নি","Unreadable"))+(field.unit?" "+field.unit:"")],[w("ছাপা সীমা","Printed interval"),field.referenceRange||w("দেওয়া নেই","Not available")],[w("যাচাই","Review"),status]].map(([label,value],cellIndex)=><div key={label} className="min-w-0"><dt className={styles.fieldLabel}>{label}</dt><dd id={cellIndex===0?`${prefix}-${field.id}-name`:undefined} className="whitespace-pre-wrap font-semibold [overflow-wrap:anywhere]">{value}</dd></div>)}</dl>
     {uncertain&&!checked&&field.extractionMethod!=="embedded-text"&&referenceNeedsReview(field.referenceRange)&&<p>{w("ছাপা সীমার দশমিক চিহ্ন মূল রিপোর্টের সঙ্গে মিলিয়ে দেখুন। কোনো দশমিক অনুমান করা হয়নি।","Check the decimal points in the printed interval against the original. No missing decimal has been guessed.")}</p>}
     <div className={styles.actions}>
      {uncertain&&!checked&&!excluded&&<button type="button" className={styles.secondaryAction} onClick={()=>{onVerify(field);focusAfter(`${prefix}-${field.id}-correct`);}} aria-label={w(`${field.label} মিলিয়ে দেখেছি`,`Mark ${field.label} as checked`)}><Check aria-hidden="true" size={18}/>{w("মিলিয়ে দেখেছি","Checked against source")}</button>}
      {!excluded&&<details className={styles.editor}><summary id={`${prefix}-${field.id}-correct`} aria-describedby={`${prefix}-${field.id}-name`} className={styles.secondaryAction}><Pencil aria-hidden="true" size={18}/>{w("সংশোধন","Correct value")}</summary><div className={styles.corrections}>
       <label>{field.label}: {w("মান","value")}<input className={control} value={field.value} onChange={e=>onUpdate(field.id,{value:e.target.value})}/></label>
       <label>{field.label}: {w("একক (থাকলে)","unit (if printed)")}<input className={control} value={field.unit} onChange={e=>onUpdate(field.id,{unit:e.target.value})}/></label>
       <label>{field.label}: {w("ছাপা সীমা (থাকলে)","printed reference (if available)")}<input className={control} value={field.referenceRange??""} onChange={e=>onUpdate(field.id,{referenceRange:e.target.value})}/></label>
       <label>{w("পরীক্ষার নাম (প্রয়োজনে)","Test name (if needed)")}<input className={control} value={field.label} onChange={e=>onUpdate(field.id,{label:e.target.value})}/></label>
      </div></details>}
      {excluded&&<button type="button" id={`${prefix}-${field.id}-restore`} className={styles.secondaryAction} onClick={()=>{onExclude(field);focusAfter(`${prefix}-${field.id}-correct`);}} aria-label={w(`${field.label} যাচাইয়ে ফিরিয়ে আনুন`,`Restore ${field.label} for review`)}><RotateCcw aria-hidden="true" size={18}/>{w("ফিরিয়ে আনুন","Restore")}</button>}
     </div>
     <div className={styles.supportActions}>
      {onSource&&(field.sourceLocation?.box||field.sourcePageId)&&<button id={`source-${field.id}`} aria-describedby={`${prefix}-${field.id}-name`} type="button" className={styles.supportAction} onClick={()=>onSource(field)}><Eye aria-hidden="true" size={18}/>{w("মূল ছবিতে দেখুন","Show source")}</button>}
      {!excluded&&<button type="button" className={styles.supportAction} onClick={()=>{onExclude(field);focusAfter(`${prefix}-${field.id}-restore`);}} aria-label={w(`${field.label} বাদ দিন`,`Exclude ${field.label}`)}><X aria-hidden="true" size={18}/>{w("বাদ দিন","Exclude")}</button>}
     </div>
     {errors[field.id]&&<p role="alert">{errors[field.id]}</p>}
    </div>
   </Fragment>;
  })}
 </section>;
}
