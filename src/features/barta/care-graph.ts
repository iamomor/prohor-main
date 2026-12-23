// Care Graph, light version (Barta final edition V1): no model, no graph database.
// A question is matched to a topic, then reviewed edges are walked at most one hop to
// at most 1 action card and 2 "ask your doctor" questions for the visit pack.
// Edges keep the CSV shape (from_type, from_id, edge, to_type, to_id, reviewed_by, reviewed_on).
// shortcut: every edge is a draft (reviewed_by null) until a clinician signs it off; the UI says so.

type Words = { en: string; bn: string };
type Edge = { from_type: "topic" | "sign"; from_id: string; edge: "may_be_sign_of_concern" | "act" | "ask_doctor"; to_type: "sign" | "action" | "question"; to_id: string; reviewed_by: string | null; reviewed_on: string | null };

const topics: Record<string, RegExp> = {
  report_test: /হিমোগ্লোবিন|প্লাটিলেট|প্লেটলেট|রিপোর্ট|\b(?:ha?emoglobin|hb|hgb|platelets?|cbc|blood test results?|lab report|my report)\b/iu,
  swelling: /ফোলা|ফুলে|ফুলেছে|পানি এসেছে|\b(?:fule|fula|phule|phula|swell\w*|swollen|puffy)\b/iu,
  caesarean: /সিজার|সিজারিয়ান|অপারেশন করে (?:বাচ্চা|সন্তান)|\b(?:caesar\w*|cesar\w*|c-?section|sizar|sijar|sizer)\b/iu,
  iron_food: /আয়রন|আয়রন|রক্তস্বল্পতা|\b(?:iron|an(?:a)?emia|roktoshol?pota)\b/iu,
  low_mood: /মন খারাপ|বিষণ্ণ|কান্না পায়|\b(?:mon kharap|sad|depressed|low mood|crying a lot)\b/iu,
};

// Shonket pages hold the reviewed WHO lists these actions point to.
const actions: Record<string, { href: string; label: Words; note: Words }> = {
  "shonket.pregnancy.soon": {
    href: "/safety/information/pregnancy",
    label: { en: "Check Shonket's pregnancy warning signs", bn: "সংকেতে গর্ভাবস্থার বিপদচিহ্ন দেখুন" },
    note: { en: "The WHO list there includes swelling of the fingers, face or legs as a sign to go to a health centre as soon as possible.", bn: "সেখানে ডব্লিউএইচও-র তালিকায় আঙুল, মুখ বা পায়ে ফোলাকে যত দ্রুত সম্ভব স্বাস্থ্যকেন্দ্রে যাওয়ার লক্ষণ হিসেবে রাখা আছে।" },
  },
  "bujhi.report": {
    href: "/bujhi",
    label: { en: "Read your own report in Bujhi", bn: "বুঝিতে নিজের রিপোর্ট পড়ুন" },
    note: { en: "Bujhi reads the photo on your phone, you check each value, then it explains what the test measures. It does not judge the result.", bn: "বুঝি আপনার ফোনেই ছবি পড়ে, আপনি প্রতিটি মান মিলিয়ে দেখেন, তারপর পরীক্ষাটি কী মাপে তা বোঝায়। ফল ভালো না মন্দ, তা বলে না।" },
  },
  "shonket.feelings": {
    href: "/safety/information/perinatal-mental-health",
    label: { en: "Open Shonket: feelings in pregnancy and after birth", bn: "সংকেত খুলুন: গর্ভকালে ও প্রসবের পরে মনের অবস্থা" },
    note: { en: "It lists when to talk to a health worker, and where to get help today.", bn: "কখন স্বাস্থ্যকর্মীর সঙ্গে কথা বলবেন, আর আজই কোথায় সাহায্য পাবেন, তা সেখানে আছে।" },
  },
};

const questions: Record<string, Words> = {
  q_bp_check: { en: "Can you check my blood pressure?", bn: "আমার রক্তচাপ মেপে দেখবেন?" },
  q_swelling: { en: "Is the swelling in my feet something to watch?", bn: "আমার পায়ের ফোলা নিয়ে কি নজর রাখার কিছু আছে?" },
  q_why_caesarean: { en: "Why is a caesarean advised for me?", bn: "আমার ক্ষেত্রে কেন সিজার করার কথা বলছেন?" },
  q_if_wait: { en: "What happens if we wait?", bn: "অপেক্ষা করলে কী হতে পারে?" },
  q_iron: { en: "Do I need iron tablets or a blood test?", bn: "আমার কি আয়রন ট্যাবলেট বা রক্ত পরীক্ষা দরকার?" },
  q_report: { en: "What does this result mean for me in this pregnancy?", bn: "এই গর্ভকালে আমার এই ফলের মানে কী?" },
  q_feelings: { en: "Can we talk about how I have been feeling?", bn: "আমার মনের অবস্থা নিয়ে কি একটু কথা বলা যাবে?" },
};

const draft = { reviewed_by: null, reviewed_on: null } as const;
export const careGraphEdges: readonly Edge[] = [
  { from_type: "topic", from_id: "swelling", edge: "may_be_sign_of_concern", to_type: "sign", to_id: "swelling", ...draft },
  { from_type: "sign", from_id: "swelling", edge: "act", to_type: "action", to_id: "shonket.pregnancy.soon", ...draft },
  { from_type: "topic", from_id: "swelling", edge: "ask_doctor", to_type: "question", to_id: "q_bp_check", ...draft },
  { from_type: "topic", from_id: "swelling", edge: "ask_doctor", to_type: "question", to_id: "q_swelling", ...draft },
  { from_type: "topic", from_id: "caesarean", edge: "ask_doctor", to_type: "question", to_id: "q_why_caesarean", ...draft },
  { from_type: "topic", from_id: "caesarean", edge: "ask_doctor", to_type: "question", to_id: "q_if_wait", ...draft },
  { from_type: "topic", from_id: "iron_food", edge: "ask_doctor", to_type: "question", to_id: "q_iron", ...draft },
  { from_type: "topic", from_id: "report_test", edge: "act", to_type: "action", to_id: "bujhi.report", ...draft },
  { from_type: "topic", from_id: "report_test", edge: "ask_doctor", to_type: "question", to_id: "q_report", ...draft },
  { from_type: "topic", from_id: "low_mood", edge: "act", to_type: "action", to_id: "shonket.feelings", ...draft },
  { from_type: "topic", from_id: "low_mood", edge: "ask_doctor", to_type: "question", to_id: "q_feelings", ...draft },
];

// Before a caesarean (V4): questions only. PROHOR never recommends for or against one.
const caesareanList: Words[] = [
  questions.q_why_caesarean,
  questions.q_if_wait,
  { en: "What are the risks and benefits for me and my baby?", bn: "আমার ও আমার শিশুর জন্য এর ঝুঁকি ও সুবিধা কী?" },
  { en: "What will recovery look like, and how long will I stay?", bn: "সেরে উঠতে কেমন সময় লাগবে, আর কতদিন থাকতে হবে?" },
  { en: "What will it cost?", bn: "খরচ কত হতে পারে?" },
];

export type CareLinks = {
  action?: { href: string; label: string; note: string };
  questions: string[];
  caesareanQuestions?: string[];
  links: number;
  reviewed: boolean;
};

export function expandCareGraph(question: string, language: "bn" | "en"): CareLinks | undefined {
  const text = question.normalize("NFKC");
  const topic = Object.keys(topics).find((id) => topics[id].test(text));
  if (!topic) return undefined;
  if (topic === "caesarean" && /সিজারের (?:পর|[০-৯\d]+ দিন)|সিজার হয়েছে|postpartum|after (?:a |my )?(?:c.?section|caesarean|cesarean)|[০-৯\d]+ days? (?:after|since)/iu.test(text)) return undefined;
  const from = careGraphEdges.filter((edge) => edge.from_type === "topic" && edge.from_id === topic);
  // One hop, except topic -> sign -> action, which is how a sign reaches its action card.
  const signs = from.filter((edge) => edge.to_type === "sign").map((edge) => edge.to_id);
  const used = [...from, ...careGraphEdges.filter((edge) => edge.from_type === "sign" && signs.includes(edge.from_id))];
  const actionEdge = used.find((edge) => edge.to_type === "action");
  const questionEdges = used.filter((edge) => edge.to_type === "question").slice(0, 2);
  const action = actionEdge && actions[actionEdge.to_id];
  return {
    ...(action && { action: { href: action.href, label: action.label[language], note: action.note[language] } }),
    questions: questionEdges.map((edge) => questions[edge.to_id][language]),
    ...(topic === "caesarean" && { caesareanQuestions: caesareanList.map((item) => item[language]) }),
    links: (actionEdge ? 1 : 0) + questionEdges.length,
    reviewed: [actionEdge, ...questionEdges].every((edge) => !edge || Boolean(edge.reviewed_by && edge.reviewed_on)),
  };
}
