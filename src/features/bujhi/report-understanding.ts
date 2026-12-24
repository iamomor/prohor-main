import { contextualTopic } from "./report-education";
import type { ExtractedReportField } from "./types";
import { isHemoglobinLabel, parseNumeric } from "./validation";

export type UnderstandingLanguage = "bn" | "en";
type Copy = { bn: string; en: string };
export type LearningSource = { title: string; url: string };
type Topic = { matches: (field: ExtractedReportField) => boolean; meaning: Copy; context: Copy; question: Copy; source: LearningSource };
const generalSource = { title: "MedlinePlus · Understanding lab results", url: "https://medlineplus.gov/lab-tests/how-to-understand-your-lab-results/" };
const reviewContext = { bn: "ফলটি বুঝতে চিকিৎসক মূল রিপোর্ট ও আপনার স্বাস্থ্যতথ্য মিলিয়ে দেখবেন।", en: "Your clinician can interpret this with the original report and your health information." };
const reviewQuestion = { bn: "আমার রিপোর্টের অন্য ফলের সঙ্গে এই ফলটি কী বোঝায়?", en: "What does this result mean alongside the other findings on my report?" };
const laboratoryEducation: { label: RegExp; meaning: Copy; source: LearningSource }[] = [
  { label: /^mch$/i, meaning: { bn: "MCH প্রতিটি লোহিত রক্তকণিকায় হিমোগ্লোবিনের গড় পরিমাণ বোঝায়।", en: "MCH describes the average amount of hemoglobin in a red blood cell." }, source: { title: "MedlinePlus · RBC indices", url: "https://medlineplus.gov/lab-tests/red-blood-cell-rbc-indices/" } },
  { label: /^mchc$/i, meaning: { bn: "MCHC লোহিত রক্তকণিকার মধ্যে হিমোগ্লোবিনের ঘনত্ব বোঝায়।", en: "MCHC describes the concentration of hemoglobin in red blood cells." }, source: { title: "MedlinePlus · RBC indices", url: "https://medlineplus.gov/lab-tests/red-blood-cell-rbc-indices/" } },
  { label: /^rdw(?:-cv)?$/i, meaning: { bn: "RDW লোহিত রক্তকণিকাগুলোর আকারে কতটা পার্থক্য আছে তা বোঝায়।", en: "RDW describes variation in the size of red blood cells." }, source: { title: "MedlinePlus · RDW", url: "https://medlineplus.gov/lab-tests/rdw-red-cell-distribution-width/" } },
  { label: /^(?:s\.?\s*)?creatinine$/i, meaning: { bn: "ক্রিয়েটিনিন পেশির কাজ থেকে তৈরি বর্জ্য। কিডনি রক্ত থেকে এটি সরিয়ে দেয়।", en: "Creatinine is a waste product from muscle activity that the kidneys remove from blood." }, source: { title: "MedlinePlus · Creatinine", url: "https://medlineplus.gov/lab-tests/creatinine-test/" } },
  { label: /^(?:s\.?\s*)?(?:alt|sgpt)(?:\s*\(alt\))?$/i, meaning: { bn: "ALT বা SGPT একটি এনজাইম। রক্তের এই মান অন্য লিভার পরীক্ষার সঙ্গে দেখা হয়।", en: "ALT, also called SGPT, is an enzyme measured alongside other liver tests." }, source: { title: "MedlinePlus · ALT", url: "https://medlineplus.gov/lab-tests/alt-blood-test/" } },
  { label: /^(?:ast|sgot)(?:\s*\(ast\))?$/i, meaning: { bn: "AST বা SGOT একটি এনজাইম। লিভারসহ শরীরের বিভিন্ন অংশে এটি থাকে।", en: "AST, also called SGOT, is an enzyme found in the liver and other tissues." }, source: { title: "MedlinePlus · Liver tests", url: "https://medlineplus.gov/lab-tests/liver-function-tests/" } },
  { label: /^(?:s\.?\s*)?bilirubin$/i, meaning: { bn: "পুরোনো লোহিত রক্তকণিকা ভাঙার সময় বিলিরুবিন তৈরি হয়।", en: "Bilirubin forms when the body breaks down old red blood cells." }, source: { title: "MedlinePlus · Liver tests", url: "https://medlineplus.gov/lab-tests/liver-function-tests/" } },
  { label: /^(?:na|sodium|k|potassium)$/i, meaning: { bn: "এটি একটি ইলেক্ট্রোলাইটের মান। শরীরের তরল ভারসাম্য ও কোষের কাজে ইলেক্ট্রোলাইট দরকার।", en: "This is an electrolyte measurement. Electrolytes support fluid balance and cell function." }, source: { title: "MedlinePlus · Metabolic panel", url: "https://medlineplus.gov/lab-tests/comprehensive-metabolic-panel-cmp/" } },
];
const topics: Topic[] = [
  ...laboratoryEducation.map(item => ({ matches: (field: ExtractedReportField) => field.laboratory?.specimen !== "urine" && item.label.test(field.label.trim()), meaning: item.meaning, context: reviewContext, question: reviewQuestion, source: item.source })),
  {
    matches: field => field.laboratory?.specimen === "urine" && /^(?:colou?r|appearance|ph|sp\.?\s*gr\.?|specific gravity|albumin|protein|sugar|glucose|pus cells|rbc|nitrite|ketones?)$/i.test(field.label.trim()),
    meaning: { bn: "প্রস্রাব পরীক্ষায় নমুনার চেহারা, রাসায়নিক উপাদান বা কোষ সম্পর্কে তথ্য দেখা হয়। এই ফলটি সেই পরীক্ষার একটি অংশ।", en: "A urinalysis examines the appearance, chemical contents or cells in a urine sample. This result is one part of that examination." },
    context: reviewContext, question: reviewQuestion,
    source: { title: "MedlinePlus · Urinalysis", url: "https://medlineplus.gov/ency/article/003579.htm" },
  },
  {
    matches: field => /^tsh$/i.test(field.label.trim()),
    meaning: { bn: "TSH হলো একটি হরমোন যা থাইরয়েডকে কতটা হরমোন তৈরি করতে হবে তার সংকেত দেয়।", en: "TSH is the hormone that signals the thyroid to make thyroid hormones." },
    context: reviewContext, question: reviewQuestion,
    source: { title: "MedlinePlus · TSH test", url: "https://medlineplus.gov/lab-tests/tsh-thyroid-stimulating-hormone-test/" },
  },
  {
    matches: field => /^(?:ft4|free t4)$/i.test(field.label.trim()),
    meaning: { bn: "Free T4 রক্তে প্রোটিনের সঙ্গে বাঁধা নেই এমন থাইরয়েড হরমোনের পরিমাণ মাপে।", en: "Free T4 measures the portion of the T4 thyroid hormone that is not bound to proteins in the blood." },
    context: reviewContext, question: reviewQuestion,
    source: { title: "MedlinePlus · Free T4 test", url: "https://medlineplus.gov/ency/article/003517.htm" },
  },
  {
    matches: field => /^(?:blood pressure|bp|রক্তচাপ)$/i.test(field.label.trim()),
    meaning: { bn: "রক্তচাপের দুটি সংখ্যা হৃদপিণ্ড সংকুচিত হওয়ার সময় ও দুই স্পন্দনের মাঝের চাপ দেখায়।", en: "The two blood pressure numbers describe pressure when the heart beats and between beats." },
    context: reviewContext, question: reviewQuestion,
    source: { title: "MedlinePlus · Measuring blood pressure", url: "https://medlineplus.gov/lab-tests/measuring-blood-pressure/" },
  },
  {
    matches: (field) => /^(?:white blood cell(?:s)?(?: count)?|wbc|total leukocyte count|tlc)$/i.test(field.label.trim()),
    meaning: { bn: "শ্বেত রক্তকণিকা শরীরকে সংক্রমণের বিরুদ্ধে লড়তে সাহায্য করে। এই পরীক্ষা রক্তে সেগুলোর সংখ্যা মাপে।", en: "White blood cells help your body fight infection. This test measures their number in your blood." },
    context: { bn: "চিকিৎসক রক্তের অন্য ফল ও আপনার স্বাস্থ্যতথ্যের সঙ্গে এটি মিলিয়ে দেখেন। শুধু এই ফল দিয়ে রোগ বা চিকিৎসা নির্ধারণ করা হচ্ছে না।", en: "Your clinician interprets this alongside your other blood results and health history. This result alone is not being used to determine a diagnosis or treatment." },
    question: { bn: "অন্য রক্তপরীক্ষার সঙ্গে এই ফল কী বোঝায়? ফলোআপ দরকার কি?", en: "What does this result mean alongside my other blood tests? Is follow-up needed?" },
    source: { title: "MedlinePlus · Complete blood count", url: "https://medlineplus.gov/lab-tests/complete-blood-count-cbc/" },
  },
  {
    matches: (field) => /^(?:red blood cell(?:s)?(?: count)?|rbc)$/i.test(field.label.trim()),
    meaning: { bn: "লোহিত রক্তকণিকা শরীরে অক্সিজেন বহন করে। এই পরীক্ষা রক্তে সেগুলোর সংখ্যা মাপে।", en: "Red blood cells carry oxygen around your body. This test measures their number in your blood." },
    context: { bn: "চিকিৎসক রক্তের অন্য ফল ও আপনার স্বাস্থ্যতথ্যের সঙ্গে এটি মিলিয়ে দেখেন। শুধু এই ফল দিয়ে রোগ বা চিকিৎসা নির্ধারণ করা হচ্ছে না।", en: "Your clinician interprets this alongside your other blood results and health history. This result alone is not being used to determine a diagnosis or treatment." },
    question: { bn: "অন্য রক্তপরীক্ষার সঙ্গে এই ফল কী বোঝায়? ফলোআপ দরকার কি?", en: "What does this result mean alongside my other blood tests? Is follow-up needed?" },
    source: { title: "MedlinePlus · Complete blood count", url: "https://medlineplus.gov/lab-tests/complete-blood-count-cbc/" },
  },
  {
    matches: (field) => /^(?:hematocrit|haematocrit|hct|pcv)$/i.test(field.label.trim()),
    meaning: { bn: "হেমাটোক্রিট বলে রক্তের কতটা অংশ লোহিত রক্তকণিকা দিয়ে তৈরি।", en: "Hematocrit measures how much of your blood is made up of red blood cells." },
    context: { bn: "চিকিৎসক রক্তের অন্য ফল ও আপনার স্বাস্থ্যতথ্যের সঙ্গে এটি মিলিয়ে দেখেন। শুধু এই ফল দিয়ে রোগ বা চিকিৎসা নির্ধারণ করা হচ্ছে না।", en: "Your clinician interprets this alongside your other blood results and health history. This result alone is not being used to determine a diagnosis or treatment." },
    question: { bn: "অন্য রক্তপরীক্ষার সঙ্গে এই ফল কী বোঝায়? ফলোআপ দরকার কি?", en: "What does this result mean alongside my other blood tests? Is follow-up needed?" },
    source: { title: "MedlinePlus · Complete blood count", url: "https://medlineplus.gov/lab-tests/complete-blood-count-cbc/" },
  },
  {
    matches: (field) => /^(?:mean corpuscular volume|mcv)$/i.test(field.label.trim()),
    meaning: { bn: "MCV লোহিত রক্তকণিকার গড় আকার বোঝায়।", en: "MCV describes the average size of your red blood cells." },
    context: { bn: "চিকিৎসক রক্তের অন্য ফল ও আপনার স্বাস্থ্যতথ্যের সঙ্গে এটি মিলিয়ে দেখেন। শুধু এই ফল দিয়ে রোগ বা চিকিৎসা নির্ধারণ করা হচ্ছে না।", en: "Your clinician interprets this alongside your other blood results and health history. This result alone is not being used to determine a diagnosis or treatment." },
    question: { bn: "অন্য রক্তপরীক্ষার সঙ্গে এই ফল কী বোঝায়? ফলোআপ দরকার কি?", en: "What does this result mean alongside my other blood tests? Is follow-up needed?" },
    source: { title: "MedlinePlus · Complete blood count", url: "https://medlineplus.gov/lab-tests/complete-blood-count-cbc/" },
  },
  {
    matches: (field) => isHemoglobinLabel(field.label) || /^hb%$/i.test(field.label.trim()),
    meaning: { bn: "হিমোগ্লোবিন লোহিত রক্তকণিকার একটি প্রোটিন, যা শরীরে অক্সিজেন বহন করে।", en: "Hemoglobin is a protein in red blood cells that carries oxygen around your body." },
    context: { bn: "গর্ভাবস্থা ও অন্য স্বাস্থ্যতথ্য বিবেচনা করে চিকিৎসক এই ফল ব্যাখ্যা করেন। শুধু এই মান থেকে রক্তস্বল্পতার কারণ বা ওষুধের প্রয়োজন নির্ধারণ করা যায় না।", en: "Pregnancy and your other health information matter when interpreting this result. This number alone cannot establish the cause of anemia or which treatment you need." },
    question: { bn: "আমার গর্ভকালে এই হিমোগ্লোবিনের ফল কী বোঝায়? অন্য কোনো পরীক্ষা দরকার কি?", en: "What does this hemoglobin result mean at my stage of pregnancy? Do I need any other tests?" },
    source: { title: "MedlinePlus · Hemoglobin test", url: "https://medlineplus.gov/lab-tests/hemoglobin-test/" },
  },
  {
    matches: (field) => field.laboratory?.specimen !== "urine" && (field.observationCode === "ogtt" || /^(?:(?:fasting|random|blood|plasma)\s+)?glucose$|^(?:fbs|rbs|\d+\s*hrs?\s*abf)$/i.test(field.label.trim())),
    meaning: { bn: "এই পরীক্ষা রক্তে গ্লুকোজ বা শর্করার পরিমাণ মাপে।", en: "This test measures the amount of glucose, a type of sugar, in your blood." },
    context: { bn: "খালি পেটে, খাবারের পরে বা গ্লুকোজ পান করার পরে পরীক্ষা হয়েছে কি না জানা জরুরি। এসব পরীক্ষার ফল একভাবে ব্যাখ্যা করা যায় না। এই একটি ফল থেকে গর্ভকালীন ডায়াবেটিস নির্ণয় করা হচ্ছে না।", en: "The testing conditions matter: fasting, after a meal, and after a glucose drink are different tests. This result alone is not being used to diagnose gestational diabetes." },
    question: { bn: "এটি কোন ধরনের শর্করার পরীক্ষা? আমার গর্ভকালের জন্য ফলটি কী বোঝায়?", en: "Which type of glucose test was this, and what does the result mean for my pregnancy?" },
    source: { title: "MedlinePlus · Blood glucose test", url: "https://medlineplus.gov/lab-tests/blood-glucose-test/" },
  },
  {
    matches: (field) => /^(?:platelet(?:s)?(?: count)?|plt)$/i.test(field.label.trim()),
    meaning: { bn: "প্লেটলেট রক্ত জমাট বাঁধতে সাহায্য করে। এই পরীক্ষা রক্তে প্লেটলেটের সংখ্যা মাপে।", en: "Platelets help blood clot. This test measures how many platelets are in your blood." },
    context: { bn: "চিকিৎসক অন্য রক্তপরীক্ষা ও আপনার স্বাস্থ্যতথ্যের সঙ্গে এই ফল মিলিয়ে দেখেন। শুধু এই সংখ্যা দিয়ে রক্তপাতের ঝুঁকি বা রোগ নির্ধারণ করা হচ্ছে না।", en: "Your clinician considers this alongside other blood tests and your health information. This number is not being used on its own to determine a diagnosis or bleeding risk." },
    question: { bn: "অন্য রক্তপরীক্ষার সঙ্গে এই প্লেটলেটের ফল কী বোঝায়? আবার পরীক্ষা দরকার কি?", en: "What does this platelet result mean alongside my other blood tests? Does it need repeating?" },
    source: { title: "MedlinePlus · Complete blood count", url: "https://medlineplus.gov/lab-tests/complete-blood-count-cbc/" },
  },
];
export type RangeComparison = { position: "below" | "inside" | "above"; lower: string; upper: string; unit: string };
const normalizedUnit = (unit: string) => unit.trim().replace(/\s/g, "").replace(/µ/g, "μ").replace(/\/l$/, "/L").replace(/\/dl$/, "/dL");

export type PrintedComparisonStatus = RangeComparison["position"] | "qualitative-match" | "qualitative-different" | "missing-reference" | "unit-mismatch" | "uncertain" | "context-required";
const qualitativeGroups = [new Set(["negative", "positive", "trace"]), new Set(["nil", "trace", "+", "++", "+++"]), new Set(["not detected", "detected"]), new Set(["non-reactive", "reactive"])];

export function printedComparisonStatus(field: ExtractedReportField): PrintedComparisonStatus {
  if (field.reviewStatus !== "verified") return "uncertain";
  const reference = field.referenceRange?.trim();
  if (!reference) return "missing-reference";
  if (field.ultrasound || field.category === "ultrasound_report_notes" || /(?:trimester|pregnan|adult|child|male|female|fasting|postprandial|target|decision|cutoff)/i.test(reference)) return "context-required";
  if (!field.value.trim() || field.parsingReliability === "unrecognized" || field.parsingReliability === "uncertain" && !field.correctionHistory?.some(change => change.property === "value")) return "uncertain";
  const value = field.value.trim().toLowerCase();
  const expected = reference.toLowerCase();
  if (!field.unit.trim() && !field.originalUnit && !field.laboratory?.referenceIntervalUnit && qualitativeGroups.some(group => group.has(value) && group.has(expected))) return value === expected ? "qualitative-match" : "qualitative-different";
  const comparison = comparePrintedRange(field);
  if (comparison) return comparison.position;
  const numericRange = reference.match(printedNumericRange);
  if (numericRange && (!field.unit.trim() || field.unitUnavailable || normalizedUnit(numericRange[3].trim() || field.laboratory?.referenceIntervalUnit || "") !== normalizedUnit(field.unit))) return "unit-mismatch";
  return "uncertain";
}

const printedNumericRange = /^(?:(?:ref(?:erence)?(?: range)?|range)\s*[:=]?\s*)?([0-9০-৯]+(?:\.[0-9০-৯]+)?)\s*(?:[-–—]|to)\s*([0-9০-৯]+(?:\.[0-9০-৯]+)?)\s*(.*)$/i;

/** Compare only an explicit, same-unit printed interval; never supply population/trimester cutoffs. */
export function comparePrintedRange(field: ExtractedReportField): RangeComparison | null {
  if (field.reviewStatus !== "verified" || field.ultrasound || field.category === "ultrasound_report_notes" || field.unitUnavailable || !field.unit.trim() || field.parsingReliability === "unrecognized" || field.parsingReliability === "uncertain" && !field.correctionHistory?.some(change => change.property === "value")) return null;
  const range = field.referenceRange?.trim().match(printedNumericRange);
  if (!range) return null;
  const unit = range[3].trim() || field.laboratory?.referenceIntervalUnit || "";
  if (!unit || normalizedUnit(unit) !== normalizedUnit(field.unit)) return null;
  const parsed = [field.value, range[1], range[2]].map((value) => parseNumeric(value));
  if (parsed.some((value) => value.kind !== "number")) return null;
  const [value, lower, upper] = parsed.map((item) => Number(item.normalized));
  if (![value, lower, upper].every(Number.isFinite) || lower >= upper || value < 0) return null;
  return { position: value < lower ? "below" : value > upper ? "above" : "inside", lower: range[1], upper: range[2], unit };
}

export function explainCheckedField(field: ExtractedReportField, language: UnderstandingLanguage) {
  if (field.reviewStatus !== "verified") return null;
  const extra = contextualTopic(field);
  const topic = extra ? { ...extra, matches: () => true, question: reviewQuestion } : topics.find((item) => item.matches(field));
  const scan = Boolean(field.ultrasound);
  const fallback: Topic = {
    matches: () => true,
    meaning: {
      bn: scan ? "এটি আপনার স্ক্যান রিপোর্টে লেখা তথ্য। মূল শব্দ ও মান এখানে রাখা হয়েছে।" : "এটি মূল রিপোর্টের সঙ্গে মিলিয়ে দেখা আপনার তথ্য। এই পরীক্ষার নির্দিষ্ট ব্যাখ্যা এখনো যোগ করা হয়নি।",
      en: scan ? "This is a finding or measurement documented in your scan. Its original wording and value are preserved here." : "This is information you checked against the original report. A test-specific explanation is not available yet.",
    },
    context: { bn: "পুরো রিপোর্ট, গর্ভকাল ও স্বাস্থ্যতথ্য মিলিয়ে চিকিৎসক এর অর্থ ব্যাখ্যা করবেন। অনুপস্থিত তথ্য বা শিশুর সুস্থতা অনুমান করা হচ্ছে না।", en: "A clinician needs the full report, pregnancy context and health history to interpret this. Missing information and your baby's health are not being inferred." },
    question: { bn: "এই রিপোর্টে লেখা ফলটির অর্থ কী? পরের পদক্ষেপ বা ফলোআপ কী হবে?", en: "What does this documented finding mean, and what follow-up is needed?" },
    source: generalSource,
  };
  const selected = topic ?? fallback;
  return { meaning: selected.meaning[language], context: selected.context[language], question: selected.question[language], source: selected.source, comparison: comparePrintedRange(field), status: printedComparisonStatus(field), supported: Boolean(topic) };
}

export function understandingSummary(fields: ExtractedReportField[]) {
  const checked = fields.filter((field) => field.reviewStatus === "verified");
  const statuses = checked.map(printedComparisonStatus);
  return {
    checked: checked.length,
    pending: fields.filter((field) => field.reviewStatus === "pending").length,
    excluded: fields.filter((field) => field.reviewStatus === "rejected").length,
    outsidePrinted: statuses.filter(status => status === "below" || status === "above").length,
    differentExpectation: statuses.filter(status => status === "qualitative-different").length,
    noComparison: statuses.filter(status => !["below", "above", "inside", "qualitative-match", "qualitative-different"].includes(status)).length,
  };
}
