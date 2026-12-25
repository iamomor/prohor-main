export const careGuideSources = {
  who: {
    label: "WHO · Antenatal care recommendations",
    url: "https://www.who.int/teams/maternal-newborn-child-adolescent-health-and-ageing/handbooks/programme-manager-s-handbook-mncah/recommendations-on-interventions-along-life-course/maternal",
  },
  nice: {
    label: "NICE · Antenatal care (NG201)",
    url: "https://www.nice.org.uk/guidance/ng201/chapter/Recommendations",
  },
  acog: {
    label: "ACOG · Routine tests during pregnancy",
    url: "https://www.acog.org/womens-health/faqs/routine-tests-during-pregnancy",
  },
  surveillance: {
    label: "ACOG · Antenatal fetal surveillance",
    url: "https://www.acog.org/clinical/clinical-guidance/committee-opinion/articles/2021/06/indications-for-outpatient-antenatal-fetal-surveillance",
  },
  early: {
    label: "NICE · Ectopic pregnancy and miscarriage (NG126)",
    url: "https://www.nice.org.uk/guidance/NG126/chapter/diagnosis-of-viable-intrauterine-pregnancy-and-of-tubal-ectopic-pregnancy",
  },
  preterm: {
    label: "NICE · Preterm labour and birth (NG25)",
    url: "https://www.nice.org.uk/guidance/ng25/chapter/Recommendations",
  },
} as const;

export type CareGuideSource = keyof typeof careGuideSources;
export type CareGuideItem = {
  id: string;
  firstWeek: number;
  lastWeek: number;
  title: string;
  why: string;
  detail: string;
  // Faithful English translation of the Bangla fields above. Numbers, dates and
  // units are identical. NOT yet reviewed by a clinician/translator — review pending.
  titleEn: string;
  whyEn: string;
  detailEn: string;
  status: "discuss" | "optional" | "if-needed";
  source: CareGuideSource;
  additionalSource?: CareGuideSource;
};

export const careGuideItems: CareGuideItem[] = [
  { id: "confirm", firstWeek: 3, lastWeek: 5, title: "গর্ভধারণ নিশ্চিত করা", why: "মাসিক বন্ধ হলে বা গর্ভধারণের সম্ভাবনা থাকলে পরীক্ষা ও প্রথম যোগাযোগের পরিকল্পনা করা।", detail: "প্রস্রাবের পরীক্ষার সময় ও ফল চিকিৎসকের সঙ্গে মিলিয়ে নিন। রক্তের β-hCG বারবার মাপা সবার জন্য প্রয়োজন হয় না; চিকিৎসক পরিস্থিতি অনুযায়ী বলেন।", titleEn: "Confirming the pregnancy", whyEn: "If your period has stopped or pregnancy is possible, plan a test and your first contact.", detailEn: "Check the timing and result of the urine test with your clinician. Repeated blood β-hCG measurement is not needed for everyone; your clinician will advise based on your situation.", status: "discuss", source: "who" },
  { id: "early-scan", firstWeek: 5, lastWeek: 9, title: "প্রাথমিক আল্ট্রাসাউন্ড নিয়ে আলোচনা", why: "অবস্থান বা উপসর্গ নিয়ে প্রশ্ন থাকলে চিকিৎসক স্ক্যানের প্রয়োজন নির্ধারণ করতে পারেন।", detail: "খুব তাড়াতাড়ি স্ক্যানে সব কিছু দেখা নাও যেতে পারে। একটি স্ক্যান দিয়ে একাই গর্ভের সুস্থতা নিশ্চিত বলে ধরা যাবে না।", titleEn: "Discussing an early ultrasound", whyEn: "If there are questions about location or symptoms, your clinician can decide whether a scan is needed.", detailEn: "A scan done very early may not show everything. One scan alone cannot be taken as confirming that the pregnancy is healthy.", status: "if-needed", source: "early" },
  { id: "booking", firstWeek: 6, lastWeek: 12, title: "প্রথম গর্ভকালীন ভিজিট ও রক্ত–প্রস্রাব পরীক্ষা", why: "মায়ের স্বাস্থ্য, রক্তের গ্রুপ ও Rh, রক্তশূন্যতা এবং গুরুত্বপূর্ণ সংক্রমণ নিয়ে আলোচনা ও পরীক্ষা করা।", detail: "CBC, রক্তের গ্রুপ/Rh, প্রস্রাব এবং HIV, সিফিলিস, হেপাটাইটিস B পরীক্ষার মতো বিষয় চিকিৎসকের সঙ্গে মিলিয়ে নিন। TSH বা অন্য পরীক্ষা ব্যক্তিগত কারণ অনুযায়ী যোগ হতে পারে।", titleEn: "First antenatal visit and blood and urine tests", whyEn: "Discuss and test the mother's health, blood group and Rh, anaemia and important infections.", detailEn: "Check items such as CBC, blood group/Rh, urine, and HIV, syphilis and hepatitis B tests with your clinician. TSH or other tests may be added for personal reasons.", status: "discuss", source: "nice" },
  { id: "dating", firstWeek: 11, lastWeek: 14, title: "তারিখ নির্ধারণের স্ক্যান ও বেছে নেওয়া স্ক্রিনিং", why: "গর্ভকাল, একাধিক শিশু ও শিশুর গঠন সম্পর্কে প্রাথমিক তথ্য পাওয়া।", detail: "NICE-এর নির্ধারিত স্ক্যান সময় ১১ সপ্তাহ ২ দিন থেকে ১৪ সপ্তাহ ১ দিন। NT বা রক্তভিত্তিক ক্রোমোজোম স্ক্রিনিংয়ের পছন্দ, সময় ও ফলের সীমা চিকিৎসকের সঙ্গে আলোচনা করুন; স্ক্রিনিং রোগনির্ণয় নয়।", titleEn: "Dating scan and chosen screening", whyEn: "Get early information about gestational age, multiple babies and the baby's structure.", detailEn: "NICE's set scan window is 11 weeks 2 days to 14 weeks 1 day. Discuss the choice, timing and limits of NT or blood-based chromosome screening with your clinician; screening is not a diagnosis.", status: "optional", source: "nice" },
  { id: "cervix", firstWeek: 16, lastWeek: 24, title: "জরায়ুমুখের দৈর্ঘ্য: প্রয়োজন হলে", why: "আগে অকাল প্রসব বা অন্য নির্দিষ্ট কারণ থাকলে বাড়তি মূল্যায়নের প্রয়োজন হতে পারে।", detail: "NICE-এ প্রাসঙ্গিক মূল্যায়নের সময় ১৬–২৪ সপ্তাহ। এটি সবার জন্য বাধ্যতামূলক স্ক্যান নয়; রিপোর্টের সংখ্যা দেখে নিজে চিকিৎসা শুরু করবেন না।", titleEn: "Cervical length: if needed", whyEn: "Extra assessment may be needed if there was a previous preterm birth or another specific reason.", detailEn: "In NICE, the relevant assessment window is 16–24 weeks. This is not a compulsory scan for everyone; do not start treatment yourself based on a number in the report.", status: "if-needed", source: "preterm" },
  { id: "anatomy", firstWeek: 18, lastWeek: 22, title: "শিশুর গঠন ও প্লাসেন্টার স্ক্যান", why: "শিশুর অঙ্গের গঠন ও প্লাসেন্টার অবস্থান দেখা।", detail: "NICE সাধারণত ১৮ সপ্তাহ থেকে ২০ সপ্তাহ ৬ দিনের মধ্যে স্ক্যান অফার করে; স্থানীয় সেবায় সময় কিছুটা আলাদা হতে পারে। স্বাভাবিক স্ক্রিনিংও সব অবস্থা বাদ দেয় না।", titleEn: "Scan of the baby's structure and the placenta", whyEn: "Look at the structure of the baby's organs and the position of the placenta.", detailEn: "NICE usually offers the scan between 18 weeks and 20 weeks 6 days; timing in local care may differ slightly. Even normal screening does not rule out every condition.", status: "optional", source: "nice" },
  { id: "glucose", firstWeek: 24, lastWeek: 28, title: "গর্ভকালীন ডায়াবেটিস ও রক্তশূন্যতা নিয়ে পরীক্ষা", why: "রক্তে শর্করার সমস্যা ও হিমোগ্লোবিনের অবস্থা জানা, প্রয়োজন হলে যত্নের পরিকল্পনা করা।", detail: "সাধারণত ২৪–২৮ সপ্তাহে গ্লুকোজ স্ক্রিনিং হয়। কোন পদ্ধতি ব্যবহার হবে এবং ফল কী বোঝায়, তা স্থানীয় চিকিৎসক ঠিক করবেন। Rh-নেগেটিভ হলে অ্যান্টিবডি ও Anti-D পরিকল্পনা নিয়েও কথা বলুন।", titleEn: "Tests for gestational diabetes and anaemia", whyEn: "Find out about blood sugar problems and haemoglobin status, and plan care if needed.", detailEn: "Glucose screening usually happens at 24–28 weeks. Your local clinician will decide which method is used and what the result means. If you are Rh-negative, also talk about antibodies and the Anti-D plan.", status: "discuss", source: "acog", additionalSource: "nice" },
  { id: "growth", firstWeek: 28, lastWeek: 32, title: "ভিজিটে মায়ের রক্তচাপ ও শিশুর বৃদ্ধি পর্যালোচনা", why: "আগের ফল, রক্তচাপ, প্রস্রাবের প্রোটিন ও বৃদ্ধির তথ্য একসঙ্গে দেখা।", detail: "জটিলতাহীন একক গর্ভে ২৮ সপ্তাহের পর সবার জন্য নিয়মিত আল্ট্রাসাউন্ডের পরামর্শ নেই। বৃদ্ধি নিয়ে উদ্বেগ থাকলে চিকিৎসক স্ক্যানের সিদ্ধান্ত নিতে পারেন।", titleEn: "Reviewing the mother's blood pressure and the baby's growth at the visit", whyEn: "Look at previous results, blood pressure, urine protein and growth information together.", detailEn: "In an uncomplicated singleton pregnancy, routine ultrasound for everyone after 28 weeks is not advised. If there is concern about growth, your clinician may decide on a scan.", status: "discuss", source: "nice" },
  { id: "doppler", firstWeek: 33, lastWeek: 35, title: "ডপলার বা অতিরিক্ত পরীক্ষা: কারণ থাকলে", why: "শিশুর বৃদ্ধি বা মায়ের নির্দিষ্ট স্বাস্থ্য সমস্যায় বাড়তি মূল্যায়ন করা।", detail: "ডপলার, লিভার/কিডনি পরীক্ষা বা ঘন ঘন নজরদারি রুটিন নয়। কেন, কখন এবং কীভাবে ফল ব্যবহার হবে—চিকিৎসককে জিজ্ঞেস করুন।", titleEn: "Doppler or extra tests: if there is a reason", whyEn: "Extra assessment for the baby's growth or a specific health problem of the mother.", detailEn: "Doppler, liver/kidney tests or frequent monitoring are not routine. Ask your clinician why, when and how the result will be used.", status: "if-needed", source: "surveillance" },
  { id: "birth", firstWeek: 36, lastWeek: 38, title: "প্রসবের প্রস্তুতি ও প্রয়োজনীয় নজরদারি", why: "প্রসবের পরিকল্পনা, শিশুর অবস্থান, আগের ফল ও কোথায় সহায়তা পাবেন তা পর্যালোচনা করা।", detail: "NST/CTG, BPP বা শেষের স্ক্যান সবার জন্য স্বয়ংক্রিয় পরীক্ষা নয়। নির্দিষ্ট কারণ থাকলে চিকিৎসক বলেন; কেবল স্ক্যান দিয়ে প্রসবের ধরন নিশ্চিত করা যায় না।", titleEn: "Preparing for birth and any needed monitoring", whyEn: "Review the birth plan, the baby's position, previous results and where you will get support.", detailEn: "NST/CTG, BPP or a late scan are not automatic tests for everyone. Your clinician will say if there is a specific reason; the type of birth cannot be confirmed by a scan alone.", status: "discuss", source: "nice" },
  { id: "late", firstWeek: 39, lastWeek: 41, title: "শেষ সপ্তাহের যোগাযোগ ও প্রসব-পরবর্তী পরিকল্পনা", why: "যদি এখনো প্রসব না হয়, পরবর্তী ভিজিট, প্রসবের পথ ও শিশুর জন্মের পরের যত্ন নিয়ে আলোচনা করা।", detail: "সম্ভাব্য প্রসবের তারিখ নিশ্চিত দিন নয়। ৪০ সপ্তাহের পর পরিকল্পনা চিকিৎসক ও মায়ের যৌথ সিদ্ধান্তে হবে; নতুন সমস্যা হলে নির্ধারিত ভিজিটের অপেক্ষা করবেন না।", titleEn: "Contact in the final weeks and planning for after the birth", whyEn: "If birth has not happened yet, discuss the next visit, the path to birth and care after the baby is born.", detailEn: "The estimated due date is not a fixed day. After 40 weeks the plan will be a joint decision between your clinician and you; if a new problem arises, do not wait for the scheduled visit.", status: "discuss", source: "who" },
];

export const guideWeekRange = { first: 1, last: 41 } as const;
export const whoModelContactWeeks = [12, 20, 26, 30, 34, 36, 38, 40] as const;

export function careForWeek(week: number) {
  if (!Number.isInteger(week) || week < guideWeekRange.first || week > guideWeekRange.last) throw new RangeError("Care guide week outside 1–41");
  return careGuideItems.filter(item => item.firstWeek <= week && week <= item.lastWeek);
}
