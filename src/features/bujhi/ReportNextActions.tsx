"use client";
import Link from "next/link";
import { useState } from "react";
import { saveVisitQuestion, visitQuestionsHref } from "@/features/shared/visit-questions";
import type { ExtractedReportField } from "./types";
import { explainCheckedField } from "./report-understanding";

/** Explicit educational handoff only: no report values, identities or source images in URLs. */
export function ReportNextActions({ fields, questions, language }: { fields: ExtractedReportField[]; questions: string[]; language: "bn"|"en" }) {
 const w=(bn:string,en:string)=>language==="bn"?bn:en;
 const supported=fields.filter(f=>explainCheckedField(f,language)?.supported);
 const [selected,setSelected]=useState("");
 const [saveStatus,setSaveStatus]=useState<ReturnType<typeof saveVisitQuestion>>();
 const saveQuestions=()=>{let status:ReturnType<typeof saveVisitQuestion>="saved";for(const q of questions){status=saveVisitQuestion(q);if(status!=="saved")break;}setSaveStatus(status);};
 const field=supported.find(f=>f.id===selected);
 const question=field?w(`${field.label} পরীক্ষাটি কী মাপে?`,`What does the ${field.label} test measure?`):"";
 return <section className="grid gap-4 border-t border-pro-border pt-5" aria-label={w("পরের পদক্ষেপ","Next steps")}>
  <div><h3 className="text-lg font-semibold">{w("চিকিৎসকের সঙ্গে আলোচনা","Questions for your care visit")}</h3><ul className="mt-2 list-disc space-y-2 pl-5">{questions.map(q=><li key={q}>{q}</li>)}</ul></div>
  <div className="flex flex-wrap items-center gap-3"><button type="button" className="min-h-12 rounded-control border border-pro-control-border px-4 font-semibold text-pro-primary" onClick={saveQuestions}>{w("ভিজিটের প্রশ্নে রাখুন","Save to my visit questions")}</button>{saveStatus==="saved"&&<Link href={visitQuestionsHref} target="_blank" rel="opener" className="inline-flex min-h-12 items-center underline">{w("পথে প্রশ্নগুলো দেখুন","Review questions in Poth")}</Link>}<p role="status">{saveStatus==="saved"?w("এই ডিভাইসে রাখা হয়েছে; কাউকে পাঠানো হয়নি। পথে পাবেন।","Saved on this device; not sent to anyone. Find them in Poth."):saveStatus==="full"?w("প্রশ্নের তালিকা পূর্ণ; আগে একটি সরান।","Your question list is full; remove one first."):saveStatus==="unavailable"?w("এই ব্রাউজারে রাখা যায়নি। প্রশ্নগুলো লিখে রাখতে পারেন।","This browser could not save the questions. You can write them down."):""}</p></div>
  {supported.length>0&&<details><summary className="min-h-12 cursor-pointer py-3 font-semibold text-pro-primary">{w("বার্তায় একটি শব্দ সম্পর্কে জানুন","Learn about a term with Barta")}</summary><div className="grid max-w-[65ch] gap-3 py-3">
   <label>{w("শুধু যে শব্দটি নিয়ে জানতে চান","Choose the term to ask about")}<select className="mt-2 min-h-12 w-full rounded-field border border-pro-control-border bg-pro-bg px-3" value={selected} onChange={e=>setSelected(e.target.value)}><option value="">{w("একটি বেছে নিন","Choose a term")}</option>{supported.map(f=><option key={f.id} value={f.id}>{f.label}</option>)}</select></label>
   {field&&<><p>{question}</p><p className="text-pro-muted">{w("শুধু এই প্রশ্নটি বার্তার খসড়ায় যাবে। কোনো মান, রিপোর্টের ছবি বা পরিচয়ের তথ্য যাবে না। পাঠানোর আগে বার্তায় দেখে নিন।","Only this question opens in Barta's editable draft. Values, images and identity details are excluded. Review it in Barta before sending.")}</p><Link className="inline-flex min-h-12 items-center font-semibold text-pro-primary underline" href={`/ask?q=${encodeURIComponent(question)}`} target="_blank" rel="noopener noreferrer">{w("প্রশ্নটি বার্তায় খুলুন","Open this question in Barta")}</Link></>}
  </div></details>}
  <div className="flex flex-wrap gap-4"><Link href="/poth" target="_blank" rel="noopener noreferrer" className="inline-flex min-h-12 items-center font-semibold text-pro-primary underline">{w("পথে সেবার জায়গা খুঁজুন","Find care with Poth")}</Link><Link href="/safety" className="inline-flex min-h-12 items-center font-semibold text-pro-primary underline">{w("জরুরি সাহায্য","Safety information and urgent help")}</Link></div>
  <p className="text-sm text-pro-muted">{w("এই ব্যাখ্যা থেকে রোগনির্ণয় বা ওষুধ পরিবর্তন করবেন না। কোনো রিপোর্ট স্বয়ংক্রিয়ভাবে পাঠানো বা সংরক্ষণ করা হয়নি।","Do not diagnose a condition or change medicines from this explanation. No report has been sent or saved automatically.")}</p>
 </section>;
}
