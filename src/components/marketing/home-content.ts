export type Locale = "en" | "bn";
export type Copy = Readonly<{ en: string; bn: string }>;
export const copy = (en: string, bn: string): Copy => ({ en, bn });
export type CapabilityStatus = "Working" | "Limited" | "Future";
export type Capability = { id: number; title: Copy; status: CapabilityStatus };
export type CapabilityGroup = { name: string; description: Copy; features: Capability[] };

// Status comes from this checkout, not the product specification. Working =
// verified in the signed-in product; Limited = working within stated bounds
// (demo/synthetic data, one saved field, clinician review pending); Future =
// not built. A designed preview is not an implemented service.
export const capabilityGroups: CapabilityGroup[] = [
  { name: "Adapt", description: copy("Your preferences, throughout your journey — text size, contrast, language and communication choices apply across modules.", "আপনার পছন্দ, পুরো যত্নের যাত্রাজুড়ে — লেখার আকার, কনট্রাস্ট, ভাষা ও যোগাযোগের পছন্দ সব মডিউলে কাজ করে।"), features: [
    { id: 1, title: copy("Universal Accessibility Profile", "সবার জন্য ব্যবহার-পছন্দের প্রোফাইল"), status: "Working" },
  ] },
  { name: "Barta", description: copy("Grounded education with visible sources. Sources are named and reviewed as sources; clinician review of answers is still pending.", "দৃশ্যমান সূত্রসহ তথ্যভিত্তিক স্বাস্থ্যশিক্ষা। সূত্রগুলো নামসহ যাচাই করা; উত্তরের চিকিৎসকীয় পর্যালোচনা এখনও বাকি।"), features: [
    { id: 2, title: copy("Bangla Multimodal AI Companion", "বাংলা বহুমাধ্যম এআই সহায়ক"), status: "Future" },
    { id: 3, title: copy("Evidence-grounded Maternal RAG", "প্রামাণ্য সূত্রভিত্তিক মাতৃস্বাস্থ্য তথ্য অনুসন্ধান"), status: "Working" },
    { id: 20, title: copy("Evidence & Protocol Overlay", "প্রমাণ ও প্রোটোকলের তথ্যস্তর"), status: "Limited" },
  ] },
  { name: "Shonket + Bondhon", description: copy("Warning-sign information and one-tap emergency calling work today; wording is a draft pending clinician sign-off. Clinical auto-flags require clinical validation before use.", "সতর্কতার লক্ষণের তথ্য ও এক চাপে জরুরি কল এখন কাজ করে; লেখা খসড়া, চিকিৎসকের অনুমোদন বাকি। স্বয়ংক্রিয় ক্লিনিক্যাল সংকেত ব্যবহারের আগে চিকিৎসাগত যাচাই প্রয়োজন।"), features: [
    { id: 4, title: copy("Maternal Safety & Human Handoff", "মাতৃস্বাস্থ্য সুরক্ষার তথ্য ও মানুষের কাছে সহায়তা চাওয়া"), status: "Limited" },
    { id: 23, title: copy("Clinical Signal Auto-flags · requires validation", "স্বয়ংক্রিয় ক্লিনিক্যাল সংকেত · যাচাই প্রয়োজন"), status: "Future" },
  ] },
  { name: "Jibonrekha", description: copy("Connected continuity; distinct mother and baby records. The tracker and timeline work from your own dates; demo accounts hold synthetic data.", "যত্নের ধারাবাহিকতা; মা ও শিশুর আলাদা রেকর্ড। আপনার দেওয়া তারিখ ধরে যাত্রা ও সময়রেখা কাজ করে; ডেমো অ্যাকাউন্টে কৃত্রিম তথ্য থাকে।"), features: [
    { id: 5, title: copy("40-week Pregnancy Tracker", "৪০ সপ্তাহের গর্ভকালীন যাত্রা"), status: "Working" },
    { id: 6, title: copy("Vitals & Baby Movement Logging", "স্বাস্থ্য পরিমাপ ও শিশুর নড়াচড়ার নোট"), status: "Limited" },
    { id: 16, title: copy("Postpartum & Early Motherhood Support", "প্রসব-পরবর্তী ও মাতৃত্বের শুরুর সহায়তা"), status: "Limited" },
    { id: 18, title: copy("Per-mother Health Timeline", "প্রত্যেক মায়ের নিজস্ব স্বাস্থ্য সময়রেখা"), status: "Working" },
  ] },
  { name: "Bujhi", description: copy("Supported formats only; today only hemoglobin is saved after you correct and verify it. It does not validate a prescription.", "শুধু সমর্থিত নথির জন্য; আজ শুধু হিমোগ্লোবিন সংশোধন ও যাচাইয়ের পর সংরক্ষিত হয়। এটি প্রেসক্রিপশন অনুমোদন করে না।"), features: [
    { id: 7, title: copy("AI Report & Prescription Reader", "এআই রিপোর্ট ও প্রেসক্রিপশন পাঠক"), status: "Limited" },
  ] },
  { name: "Shusthota", description: copy("Optional well-being, without universal targets or compulsory streaks. The private diary works today.", "সবার জন্য একই লক্ষ্য বা বাধ্যতামূলক ধারাবাহিকতা ছাড়া ঐচ্ছিক ভালো থাকার সহায়তা। ব্যক্তিগত ডায়েরি এখন কাজ করে।"), features: [
    { id: 8, title: copy("Accessible Diary & Notes", "সহজে ব্যবহারযোগ্য ডায়েরি ও নোট"), status: "Working" },
    { id: 14, title: copy("Emotional Support Companion", "মানসিক সুস্থতার সহায়ক"), status: "Limited" },
  ] },
  { name: "Poth", description: copy("Visit preparation and the facility map work within limits; facility details may be demo data. No live bookings, telemedicine or SMS service yet.", "সীমিত আকারে সাক্ষাতের প্রস্তুতি ও প্রতিষ্ঠানের মানচিত্র কাজ করে; প্রতিষ্ঠানের তথ্য ডেমো হতে পারে। এখনও সরাসরি বুকিং, টেলিমেডিসিন বা এসএমএস সেবা নেই।"), features: [
    { id: 9, title: copy("Visit Preparation & Accessible Appointments", "সাক্ষাতের প্রস্তুতি ও ব্যবহারযোগ্য সাক্ষাৎ ব্যবস্থা"), status: "Limited" },
    { id: 10, title: copy("Maternal Facility Map & Referral", "মাতৃসেবা প্রতিষ্ঠানের মানচিত্র ও রেফারাল"), status: "Limited" },
    { id: 13, title: copy("Feature-phone SMS Fallback", "সাধারণ ফোনের জন্য এসএমএস বিকল্প"), status: "Future" },
    { id: 15, title: copy("Accessible Telemedicine", "সবার জন্য ব্যবহারযোগ্য টেলিমেডিসিন"), status: "Future" },
  ] },
  { name: "Bondhon", description: copy("Selective, revocable permissions with a sharing receipt and audit history. Requests reach the connected demo provider queue; real-world provider onboarding is still limited.", "রসিদ ও কার্যকলাপের ইতিহাসসহ নির্দিষ্ট তথ্যের অনুমতি দেওয়া ও প্রত্যাহারের ব্যবস্থা। অনুরোধ সংযুক্ত ডেমো সেবাদাতার তালিকায় পৌঁছায়; বাস্তব সেবাদাতা যুক্ত করা এখনও সীমিত।"), features: [
    { id: 11, title: copy("Inclusive Mothers’ Community", "সবার জন্য মায়েদের কমিউনিটি"), status: "Future" },
    { id: 12, title: copy("Consent-based Family Link", "সম্মতিভিত্তিক পরিবারের সংযোগ"), status: "Working" },
    { id: 17, title: copy("Doctor / CHW Follow-up Queue", "চিকিৎসক ও কমিউনিটি স্বাস্থ্যকর্মীর ফলোআপ তালিকা"), status: "Limited" },
    { id: 19, title: copy("Cohort AI Assistant", "অনুমোদিত গোষ্ঠীর তথ্যের এআই সহায়ক"), status: "Future" },
    { id: 21, title: copy("District-level Aggregate Analytics", "জেলাভিত্তিক সমষ্টিগত তথ্য বিশ্লেষণ"), status: "Future" },
    { id: 22, title: copy("Voice-to-SOAP Provider Notes", "সেবাদাতার কণ্ঠ থেকে কাঠামোবদ্ধ চিকিৎসা নোট"), status: "Future" },
    { id: 24, title: copy("Accessible Care Continuity & Audit", "ব্যবহারযোগ্য যত্নের ধারাবাহিকতা ও কার্যকলাপের ইতিহাস"), status: "Limited" },
  ] },
];

export const statusLabels = {
  Working: copy("Working", "চলমান"),
  Limited: copy("Limited", "সীমিত"),
  Simulated: copy("Demo data (synthetic)", "ডেমো তথ্য (কৃত্রিম)"),
  Future: copy("Future", "ভবিষ্যৎ"),
};

export const journey = [
  { module: "Adapt", title: copy("Make it yours", "আপনার মতো করে নিন"), detail: copy("Choose how you read and interact.", "কীভাবে পড়বেন ও ব্যবহার করবেন, বেছে নিন।") },
  { module: "Jibonrekha", title: copy("Keep your story", "আপনার তথ্য রাখুন"), detail: copy("Keep maternal and baby records distinct.", "মা ও শিশুর রেকর্ড আলাদা রাখুন।") },
  { module: "Barta · Bujhi", title: copy("Understand more", "আরও বুঝুন"), detail: copy("Explore sources; review extracted information.", "সূত্র দেখুন; নথি থেকে নেওয়া তথ্য যাচাই করুন।") },
  { module: "Shusthota", title: copy("Notice your well-being", "নিজের ভালো থাকার খোঁজ নিন"), detail: copy("Make room for rest, mood and daily life.", "বিশ্রাম, মনের অবস্থা ও দৈনন্দিন জীবনের জন্য সময় রাখুন।") },
  { module: "Poth · Shonket", title: copy("Prepare for care", "সেবার জন্য প্রস্তুত হোন"), detail: copy("Find reviewed information and plan your visit.", "পর্যালোচিত তথ্য খুঁজুন ও সাক্ষাতের প্রস্তুতি নিন।") },
  { module: "Bondhon", title: copy("Connect on your terms", "নিজের শর্তে যুক্ত হোন"), detail: copy("Review exactly what you choose to share.", "যা শেয়ার করতে চান, তা নিজে পর্যালোচনা করুন।") },
];
