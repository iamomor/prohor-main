"use client";
import { useEffect, useRef } from "react";
import { ReadAloudButton } from "@/features/adapt";
import type { ExtractedReportField } from "./types";
import type { DocumentType } from "./report-schema";
import { explainCheckedField, printedComparisonStatus, type PrintedComparisonStatus, type UnderstandingLanguage } from "./report-understanding";
import { reportStory } from "./report-story";
import { ReportNextActions } from "./ReportNextActions";
import styles from "./report-explanation.module.css";

export function ReportUnderstanding({ fields, language, unreadableCount=0, onSourcePage, documentText }: { fields: ExtractedReportField[]; documentEvidence?: import("./document-understanding").DocumentLineEvidence[]; documentText?: string; originalDocumentText?: string; language: UnderstandingLanguage; reportType?: DocumentType; unreadableCount?: number; onSourcePage?: (id:string)=>void }) {
 const w=(bn:string,en:string)=>language==="bn"?bn:en;
 const heading=useRef<HTMLHeadingElement>(null);
 useEffect(()=>{heading.current?.focus();},[]);
 const story=reportStory(fields,language);
 const statuses:Record<PrintedComparisonStatus,string>={below:w("ছাপা সীমার নিচে","Below printed interval"),above:w("ছাপা সীমার ওপরে","Above printed interval"),inside:w("ছাপা সীমার মধ্যে","Within printed interval"),"qualitative-match":w("ছাপা প্রত্যাশার সঙ্গে মেলে","Matches printed expectation"),"qualitative-different":w("ছাপা প্রত্যাশা থেকে আলাদা","Differs from printed expectation"),"missing-reference":w("ছাপা সীমা নেই","No printed reference"),"unit-mismatch":w("একক মিলিয়ে দেখুন","Units need checking"),uncertain:w("তুলনা অনিশ্চিত","Comparison uncertain"),"context-required":w("প্রাসঙ্গিক তথ্য দরকার","Context needed")};
 const result=(f:ExtractedReportField)=>`${f.value}${f.unit?" "+f.unit:""}`;
 return <section className={styles.explanation} lang={language} aria-label={w("আপনার রিপোর্টের ব্যাখ্যা","Your report explained")}>
  <header className={styles.overview}>
   <div className="flex flex-wrap items-start justify-between gap-3"><div><p className="mb-2 text-sm font-semibold text-pro-primary">{story.category}</p><h2 ref={heading} tabIndex={-1} className="text-2xl font-semibold focus-visible:outline-3 focus-visible:outline-pro-focus sm:text-3xl">{w("আপনার রিপোর্ট, সহজ ভাষায়","Your report, in simple words")}</h2></div><ReadAloudButton compact sensitive language={language} label={w("সারাংশ শুনুন","Listen to the summary")} text={[story.overview,...story.groups.map(g=>g.purpose),story.comparisonText].join(" ")} /></div>
   <p role="status" className="font-semibold">{story.overview}</p>
   {story.groups.map(group=><p key={group.title}>{group.purpose}</p>)}
   {story.highlights.length>0&&<p>{w("রিপোর্টে আছে", "The report records")}{": "}{story.highlights.map((f,i)=><span key={f.id}>{i>0?"; ":""}<a href={`#explained-${f.id}`} className="underline">{f.label}: {result(f)}</a></span>)}.</p>}
   {story.checked.length>0&&<p>{story.comparisonText}</p>}
   <p className="text-sm text-pro-muted">{w("আপনার মিলিয়ে দেখা তথ্যের শিক্ষামূলক ব্যাখ্যা। ছাপা সীমার সঙ্গে মিল থাকলেও তা সুস্থতার নিশ্চয়তা নয়; আলাদা ফলও একা রোগনির্ণয় নয়।","An educational explanation of the information you checked. Matching a printed interval does not confirm good health; a difference alone is not a diagnosis.")}</p>
  </header>
  {!story.checked.length?<p>{w("ফাঁকা ঘর বা পরিচয়ের তথ্য ফল নয়। যাচাইয়ে ফিরে মূল রিপোর্ট মিলিয়ে নিন বা পরিষ্কার ছবি দিন।","Blank fields and identity details are not findings. Return to verification or replace the image with a clearer source.")}</p>:<>
   {story.different.length>0&&<section className={styles.attention} aria-label={w("আলোচনার জন্য ফল","Findings to discuss")}><h3 className="text-lg font-semibold">{w("যে ফলগুলো নিয়ে আলোচনা করবেন","Findings to discuss")}</h3><ul className="list-disc space-y-2 pl-5">{story.different.map(f=><li key={f.id}><a href={`#explained-${f.id}`} className="font-semibold underline">{f.label}: {result(f)}</a>{" — "}{statuses[printedComparisonStatus(f)]}{f.referenceRange?` (${f.referenceRange})`:""}</li>)}</ul><p className="text-sm">{w("এটি শুধু রিপোর্টে ছাপা সীমার সঙ্গে তুলনা; তীব্রতা বা চিকিৎসার সিদ্ধান্ত নয়।","These are differences from the report's own reference, not severity ratings or treatment decisions.")}</p></section>}
   <section aria-label={w("সম্পূর্ণ যাচাই করা ফল","All checked results")} className="grid gap-4"><h3 className="text-xl font-semibold">{w("ফল ও তাদের অর্থ","Results and what they mean")}</h3>
    {story.groups.map(group=><section key={group.title} className={styles.resultGroup}><h4 className="font-semibold">{group.title}</h4><div className={styles.columnHead} aria-hidden="true"><span>{w("পরীক্ষা ও ফল","Test and result")}</span><span>{w("ছাপা সীমা ও তুলনা","Printed reference and comparison")}</span></div>
     {group.fields.map(f=>{const explanation=explainCheckedField(f,language)!;return <article key={f.id} id={`explained-${f.id}`} className={styles.result}>
      <div className={styles.resultLine}><div><h5 className="font-semibold">{f.label}</h5><p className="font-semibold tabular-nums">{result(f)}</p></div><div><p>{f.referenceRange||w("ছাপা সীমা নেই","No printed reference")}</p><p className="text-sm text-pro-muted">{statuses[explanation.status]}</p></div></div>
      <details><summary className="min-h-11 cursor-pointer py-2 font-semibold text-pro-primary">{w("অর্থ ও উৎস","Meaning and source")}</summary><div className="grid gap-3 pb-3"><p>{explanation.meaning}</p><p>{explanation.context}</p><blockquote className="whitespace-pre-wrap border-l-2 border-pro-border pl-3">{f.sourceText}</blockquote>{f.correctionHistory?.length?<p>{w("আপনার সংশোধিত মান ব্যবহার করা হয়েছে; মূল লেখা রাখা আছে।","Your corrected value is used; the original wording is retained.")}</p>:null}{onSourcePage&&f.sourcePageId&&<button type="button" className="min-h-11 justify-self-start underline" onClick={()=>onSourcePage(f.sourcePageId!)}>{w("মূল পৃষ্ঠা দেখুন","Show source page")}</button>}<a className="inline-flex min-h-11 items-center underline" href={explanation.source.url}>{explanation.source.title}</a><ReadAloudButton compact sensitive language={language} label={w("এই ফলটি শুনুন","Listen to this result")} text={[f.label,result(f),statuses[explanation.status],explanation.meaning,explanation.context].join(". ")}/></div></details>
     </article>;})}
    </section>)}
   </section>
  </>}
  {(story.unresolved.length>0||story.nonComparable.length>0||unreadableCount>0)&&<aside className={styles.attention} aria-label={w("অসম্পূর্ণ ও অনিশ্চিত তথ্য","Incomplete and uncertain information")}><h3 className="text-lg font-semibold">{w("যা এখনও নিশ্চিত নয়","What remains uncertain")}</h3>{story.unresolved.length>0&&<p>{w("যাচাই বাকি; সারাংশে ব্যবহার করা হয়নি","Awaiting your check; excluded from the summary")}: {story.unresolved.map(f=>f.label).join(", ")}</p>}{story.nonComparable.length>0&&<p>{w("ফল রাখা হয়েছে, তবে নির্ভরযোগ্য তুলনা নেই","Results retained without a reliable comparison")}: {story.nonComparable.map(f=>f.label).join(", ")}</p>}{unreadableCount>0&&<p>{w("মূল রিপোর্টের কিছু লেখা নির্ভরযোগ্যভাবে সাজানো যায়নি। উৎসের সঙ্গে মিলিয়ে দেখুন।","Some source wording could not be reliably structured. Check it against the original.")}</p>}</aside>}
  {documentText&&<details><summary className="min-h-12 cursor-pointer py-3 font-semibold text-pro-primary">{w("সম্পূর্ণ উৎসের লেখা","Complete source wording")}</summary><pre className="whitespace-pre-wrap font-body">{documentText}</pre></details>}
  {story.checked.length>0&&<ReportNextActions fields={story.checked} questions={story.questions} language={language}/>}
 </section>;
}
