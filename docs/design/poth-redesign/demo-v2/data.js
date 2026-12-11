/* Synthetic demo data only. Every place is fictional ("নমুনা"). No real facility facts. */
window.POTH = {
  kinds: {
    hospital: { label: "হাসপাতাল", icon: "H" },
    clinic: { label: "ক্লিনিক", icon: "C" },
    maternity: { label: "নারী ও মাতৃসেবা", icon: "M" },
    midwife: { label: "ধাত্রী", icon: "D" },
    doctor: { label: "চিকিৎসক", icon: "Dr" },
    pharmacy: { label: "ফার্মেসি", icon: "Rx" },
  },
  needs: [
    { id: "", label: "সব", aac: "◎" },
    { id: "checkup", label: "চেকআপ", aac: "🩺", kinds: ["hospital", "clinic", "maternity", "midwife", "doctor"] },
    { id: "scan", label: "স্ক্যান / পরীক্ষা", aac: "🔬", kinds: ["hospital", "clinic"] },
    { id: "birth", label: "প্রসবের স্থান", aac: "🤱", kinds: ["hospital", "maternity"], asks: ["delivery", "night", "caesarean", "blood"] },
    { id: "baby", label: "প্রসবের পর ও শিশু", aac: "👶", kinds: ["hospital", "clinic", "maternity"], asks: ["newborn"] },
    { id: "medicine", label: "ওষুধ", aac: "💊", kinds: ["pharmacy"] },
  ],
  divisions: ["ঢাকা", "চট্টগ্রাম", "রাজশাহী", "খুলনা", "সিলেট", "বরিশাল", "রংপুর", "ময়মনসিংহ"],
  areas: ["মিরপুর", "ধানমন্ডি", "উত্তরা", "গাজীপুর"],
  // access: yes = reported available · limited · no = reported unavailable · unknown. verified = checked by a reviewer.
  places: [
    { id: "p1", name: "মিরপুর মা ও শিশু হাসপাতাল", kind: "hospital", area: "মিরপুর", district: "ঢাকা", km: 1.2, src: "registry", reviewed: "সেপ্টেম্বর ২০২৬", h24: true, phone: true, emergency: true, x: 30, y: 26, access: { wheelchair: "yes", toilet: "unknown", loop: "unknown" }, verified: ["wheelchair"] },
    { id: "p2", name: "পল্লবী মাতৃসদন", kind: "maternity", area: "মিরপুর", district: "ঢাকা", km: 2.4, src: "community", reviewed: null, h24: null, phone: true, emergency: false, x: 18, y: 40, access: { wheelchair: "limited", toilet: "no", loop: "unknown" }, verified: [] },
    { id: "p3", name: "ধানমন্ডি নারী স্বাস্থ্য ক্লিনিক", kind: "clinic", area: "ধানমন্ডি", district: "ঢাকা", km: 4.8, src: "registry", reviewed: "আগস্ট ২০২৬", h24: false, phone: true, emergency: false, x: 56, y: 60, access: { wheelchair: "unknown", toilet: "unknown", loop: "unknown" }, verified: [] },
    { id: "p4", name: "উত্তরা জেনারেল হাসপাতাল", kind: "hospital", area: "উত্তরা", district: "ঢাকা", km: 9.6, src: "registry", reviewed: "অক্টোবর ২০২৬", h24: true, phone: true, emergency: true, x: 72, y: 16, access: { wheelchair: "yes", toilet: "yes", loop: "unknown" }, verified: ["wheelchair", "toilet"] },
    { id: "p5", name: "রূপনগর ধাত্রী সেবা কেন্দ্র", kind: "midwife", area: "মিরপুর", district: "ঢাকা", km: 1.9, src: "community", reviewed: null, h24: null, phone: false, emergency: false, x: 40, y: 32, access: { wheelchair: "unknown", toilet: "unknown", loop: "unknown" }, verified: [] },
    { id: "p6", name: "সেবা ফার্মেসি, মিরপুর ১০", kind: "pharmacy", area: "মিরপুর", district: "ঢাকা", km: 0.6, src: "community", reviewed: null, h24: true, phone: true, emergency: false, x: 34, y: 46, access: { wheelchair: "yes", toilet: "unknown", loop: "unknown" }, verified: [] },
    { id: "p7", name: "গাজীপুর সদর মাতৃ ও শিশু কেন্দ্র", kind: "maternity", area: "গাজীপুর", district: "গাজীপুর", km: 21.3, src: "registry", reviewed: "জুলাই ২০২৬", h24: true, phone: true, emergency: false, x: 86, y: 8, access: { wheelchair: "unknown", toilet: "unknown", loop: "unknown" }, verified: [] },
    { id: "p8", name: "লালমাটিয়া ডায়াগনস্টিক ক্লিনিক", kind: "clinic", area: "ধানমন্ডি", district: "ঢাকা", km: 5.5, src: "community", reviewed: null, h24: false, phone: true, emergency: false, x: 47, y: 68, access: { wheelchair: "limited", toilet: "unknown", loop: "yes" }, verified: [] },
    { id: "p9", name: "ডা. নমুনা — প্রসূতি চেম্বার, মিরপুর", kind: "doctor", area: "মিরপুর", district: "ঢাকা", km: 1.5, src: "community", reviewed: null, h24: false, phone: true, emergency: false, x: 24, y: 30, access: { wheelchair: "unknown", toilet: "unknown", loop: "unknown" }, verified: [] },
  ],
  asks: {
    delivery: "এখানে কি স্বাভাবিক প্রসব করানো হয়?",
    night: "রাতে প্রসব বা জরুরি ভর্তি হয় কি?",
    caesarean: "প্রয়োজনে সিজারিয়ান করা যায় কি?",
    blood: "রক্ত পাওয়া বা রক্তের ব্যবস্থা আছে কি?",
    newborn: "নবজাতকের বিশেষ সেবা (NICU) আছে কি?",
  },
  accessAsks: {
    wheelchair: "হুইলচেয়ার বা সিঁড়ি ছাড়া ঢোকা যায় কি?",
    toilet: "প্রবেশগম্য টয়লেট আছে কি?",
    loop: "শ্রবণ সহায়তা, ইশারা ভাষা বা লিখিত সহায়তা পাওয়া যায় কি?",
  },
  access: {
    wheelchair: { label: "সিঁড়িবিহীন / হুইলচেয়ার প্রবেশ", short: "হুইলচেয়ার" },
    toilet: { label: "প্রবেশগম্য টয়লেট", short: "টয়লেট" },
    loop: { label: "হিয়ারিং লুপ", short: "হিয়ারিং লুপ" },
  },
  status: {
    yes: { text: "আছে বলে উল্লেখ", cls: "ok", mark: "●" },
    limited: { text: "সীমিত বলে উল্লেখ", cls: "mid", mark: "◐" },
    no: { text: "নেই বলে উল্লেখ", cls: "bad", mark: "○" },
    unknown: { text: "জানা নেই", cls: "unk", mark: "?" },
  },
  purposes: [
    { id: "checkup", label: "চেকআপ" },
    { id: "scan", label: "স্ক্যান / পরীক্ষা" },
    { id: "birth", label: "প্রসব" },
    { id: "after", label: "প্রসবের পর" },
  ],
  // Same 8 items as the live checklist (src/features/poth/PothVisitPreparation.tsx)
  checklist: [
    { group: "সাক্ষাৎ নিশ্চিত করুন", items: ["প্রয়োজনীয় সেবা ও রেফারেল নিশ্চিত করুন।", "সময়, খরচ ও সঠিক প্রবেশপথ জানুন।"] },
    { group: "প্রবেশ ও যোগাযোগ", items: ["সিঁড়িবিহীন প্রবেশ, টয়লেট ও পরীক্ষার সুবিধা জানুন।", "লিখিত তথ্য, সহজ ভাষা, দোভাষী বা বাড়তি সময় চান।", "চাইলে স্থানান্তর বা উপযুক্ত অবস্থানে সহায়তা চান।"] },
    { group: "গুছিয়ে নিন", items: ["রিপোর্ট, প্রেসক্রিপশন ও প্রশ্ন গুছিয়ে নিন।", "যাতায়াত ও চাইলে সহায়তাকারীর পরিকল্পনা করুন।", "কী একান্তে বলবেন ও কী শেয়ার করবেন ঠিক করুন।"] },
  ],
  bag: [
    { group: "মায়ের জন্য", items: ["আরামদায়ক কাপড় ২ সেট", "স্যানিটারি প্যাড", "জাতীয় পরিচয়পত্র ও আগের রিপোর্ট"] },
    { group: "শিশুর জন্য", items: ["নরম কাপড় ও কাঁথা", "ডায়াপার / কাপড়ের ন্যাপি"] },
  ],
  bartaQuestions: [
    { q: "এই সপ্তাহে কোন পরীক্ষা করা দরকার?", src: "বার্তা থেকে রাখা · উৎস: নমুনা নির্দেশিকা" },
    { q: "আয়রন ট্যাবলেট কখন খাওয়া ভালো?", src: "বার্তা থেকে রাখা · উৎস: নমুনা নির্দেশিকা" },
  ],
};
