import type { ExtractedReportField } from "./types";
import { reportSummary } from "./report-contract";
import { explainCheckedField, printedComparisonStatus } from "./report-understanding";

/** A source-traceable educational story. Never consumes unreviewed OCR text. */
export function reportStory(fields: ExtractedReportField[], language: "bn" | "en") {
 const w=(bn:string,en:string)=>language==="bn"?bn:en;
 const base=reportSummary(fields,language), checked=base.checked;
 const groups: {title:string; purpose:string; fields:ExtractedReportField[]}[]=[];
 const definitions=[
  {key:"urine",test:(f:ExtractedReportField)=>f.laboratory?.specimen==="urine",title:w("প্রস্রাবের পরীক্ষা","Urine examination"),purpose:w("নমুনার বৈশিষ্ট্য, রাসায়নিক উপাদান ও অণুবীক্ষণে দেখা তথ্য একসঙ্গে বোঝায়।","The sample's physical properties, chemical findings and microscopy are read together.")},
  {key:"blood",test:(f:ExtractedReportField)=>/hemoglobin|haemoglobin|^hb$|^rbc|^wbc|leu[ck]ocyte|neutro|lymph|mono|eosino|baso|platelet|^mcv$|^mchc?$|^rdw|^hct$|hematocrit/i.test(f.label),title:w("রক্তকণিকার পরীক্ষা","Blood cell measurements"),purpose:w("অক্সিজেন বহনকারী লোহিত কণিকা, প্রতিরক্ষায় যুক্ত শ্বেতকণিকা ও রক্ত জমাটে সাহায্যকারী প্লেটলেটের তথ্য মিলিয়ে দেখা হয়।","These results describe oxygen-carrying red cells, white cells involved in defense, and platelets involved in clotting.")},
  {key:"glucose",test:(f:ExtractedReportField)=>/glucose|ogtt|hba1c|fasting|^\d+\s*hours?/i.test(f.label),title:w("রক্তশর্করা","Blood glucose"),purpose:w("পরীক্ষার সময় ও খালি পেটে বা গ্লুকোজ পান করার পর নেওয়া হয়েছে কি না ফলের অর্থ বোঝার জন্য জরুরি। HbA1c দীর্ঘ সময়ের গড় সম্পর্কে ধারণা দেয়।","Timing matters: fasting, after a meal and after a glucose drink are different measurements. HbA1c reflects a longer-term average.")},
  {key:"thyroid",test:(f:ExtractedReportField)=>/^(?:tsh|ft[34]|t[34]|free t[34]|thyroid)/i.test(f.label),title:w("থাইরয়েড","Thyroid tests"),purpose:w("হরমোনের ফল একসঙ্গে দেখা হয়। গর্ভকাল ও ল্যাবের পদ্ধতি অনুযায়ী প্রযোজ্য সীমা আলাদা হতে পারে।","The hormone results are considered together; the applicable interval can depend on the laboratory method and pregnancy context.")},
  {key:"chemistry",test:(f:ExtractedReportField)=>/creatinine|urea|bun|^alt|^ast|sgpt|sgot|bilirubin|albumin|globulin|^alp|protein|ggt/i.test(f.label),title:w("লিভার ও কিডনি-সম্পর্কিত পরীক্ষা","Liver and kidney-related tests"),purpose:w("এনজাইম, প্রোটিন ও বর্জ্যপদার্থের মাপ পরস্পরের সঙ্গে ও স্বাস্থ্যতথ্যের সঙ্গে মিলিয়ে দেখা হয়। কোনো একটি মান থেকে কারণ নিশ্চিত হয় না।","Enzymes, proteins and waste-product measurements are considered alongside one another and your health information. One value does not establish a cause.")},
  {key:"written",test:(f:ExtractedReportField)=>Boolean(f.ultrasound)||/finding|impression|comment|recommendation|placenta|fetal|^bpd$|^crl$|^hc$|^ac$|^fl$|^afi$/i.test(f.label),title:w("স্ক্যান ও লিখিত পর্যবেক্ষণ","Scan and written findings"),purpose:w("এগুলো রিপোর্টে লেখা মাপ ও পর্যবেক্ষণ। মূল ভাষা বজায় রাখা হয়েছে; ছবি বিশ্লেষণ বা শিশুর সুস্থতা সম্পর্কে নতুন সিদ্ধান্ত দেওয়া হয়নি।","These are measurements and statements written on the report. Source wording is retained; the scan image is not interpreted and no new fetal-health conclusion is drawn.")},
  {key:"visit",test:(f:ExtractedReportField)=>/blood pressure|^bp$|weight|gestational|lmp|edd|pregnancy|hcg/i.test(f.label),title:w("ভিজিট ও গর্ভাবস্থার নথি","Visit and pregnancy records"),purpose:w("মাপ নেওয়ার সময় ও আগের নথির সঙ্গে এই তথ্য মিলিয়ে দেখা হয়। ফাঁকা ফর্ম বা পরিচয়ের তথ্য গর্ভধারণ নিশ্চিত করে না।","These observations are considered with their timing and previous records. Empty forms or identity details do not establish pregnancy.")}
 ];
 for(const field of checked){const d=definitions.find(item=>item.test(field));const title=d?.title??w("রিপোর্টে লেখা অন্য তথ্য","Other recorded findings");let group=groups.find(g=>g.title===title);if(!group){group={title,purpose:d?.purpose??w("মূল শব্দ ও মান রাখা হয়েছে। অপরিচিত শব্দের নির্দিষ্ট ব্যাখ্যা অনুপস্থিত থাকলে তা স্পষ্ট করে বলা হয়েছে।","Original words and values are retained. Unavailable term-specific explanations are identified explicitly."),fields:[]};groups.push(group);}group.fields.push(field);}
 const different=checked.filter(f=>["above","below","qualitative-different"].includes(printedComparisonStatus(f)));
 const comparable=checked.filter(f=>["above","below","inside","qualitative-match","qualitative-different"].includes(printedComparisonStatus(f)));
 const unresolved=fields.filter(f=>f.reviewStatus!=="verified"&&f.reviewStatus!=="rejected");
 const nonComparable=checked.filter(f=>!comparable.includes(f));
 const questions=[...new Set([
  ...(different.length?[w(`রিপোর্টের ছাপা সীমা বা প্রত্যাশা থেকে আলাদা ${different.map(f=>f.label).join(", ")} অন্য ফলের সঙ্গে কী বোঝায়?`,`What do ${different.map(f=>f.label).join(", ")} mean alongside the other findings, given their difference from the printed reference?`)]:[]),
  ...(nonComparable.length?[w("যেসব ফলের তুলনা করা যায়নি, সেগুলোর জন্য কোন একক, পদ্ধতি বা প্রাসঙ্গিক তথ্য দরকার?","Which units, methods or contextual information are needed for results without a reliable comparison?")]:[]),
  ...checked.map(f=>explainCheckedField(f,language)?.question).filter((s):s is string=>Boolean(s))
 ])].slice(0,3);
 const overview=checked.length?w(`${base.category}। যাচাই করা তথ্য ${groups.map(g=>g.title).join(" ও ")} সম্পর্কে।`,`This report contains ${groups.map(g=>g.title.toLowerCase()).join(" and ")}.`):base.text;
 const comparisonText=comparable.length?w(`যাচাই করা ${checked.length}টি ফলের মধ্যে ${comparable.length}টির সঙ্গে রিপোর্টের ছাপা সীমা বা প্রত্যাশার তুলনা করা গেছে। ${different.length?`${different.length}টি আলাদা ফল নিচে দেখানো হয়েছে।`:"তুলনা করা ফলগুলো ছাপা সীমা বা প্রত্যাশার সঙ্গে মেলে।"}`,`Of ${checked.length} checked findings, ${comparable.length} have a usable printed reference. ${different.length?`${different.length} differ from that reference and are listed below.`:"The comparable findings match the printed interval or expectation."}`):w("যাচাই করা ফলের জন্য নির্ভরযোগ্য ছাপা সীমার তুলনা করা যায়নি। অনুপস্থিত সীমা যোগ করা হয়নি।","No reliable printed-reference comparison is available for the checked findings. Missing intervals have not been supplied.");
 const highlights=(different.length?different:groups.map(g=>g.fields[0])).slice(0,4);
 return {...base,groups,overview,comparisonText,different,comparable,nonComparable,unresolved,questions,highlights};
}
