// What PROHOR offers, by module, with an honest status for each feature. The single source for the
// feature overview cards and for voice answers to "what can I get here?". Never list a feature as
// available here unless it works.
export type ModuleId = "adapt" | "barta" | "shonket" | "jibonrekha" | "bujhi" | "shusthota" | "poth" | "bondhon";
export type Feature = { en: string; bn: string; status: "available" | "coming" | "limited" };
export type CatalogModule = { name: string; features: Feature[] };

export const featureCatalog: Record<ModuleId, CatalogModule> = {
  adapt: {
    name: "Adapt · অভিযোজন",
    features: [
      {
        en: "Voice input and the talking board",
        bn: "কণ্ঠে লেখা ও কথা বলার বোর্ড",
        status: "available",
      },
      {
        en: "Read Aloud; cloud voices require opt-in and device support",
        bn: "পড়ে শোনানো; ক্লাউড কণ্ঠে সম্মতি ও ডিভাইস সমর্থন লাগে",
        status: "limited",
      },
      {
        en: "Text size, contrast, reduced motion and keyboard access",
        bn: "লেখার আকার, কনট্রাস্ট, কম অ্যানিমেশন ও কিবোর্ড ব্যবহার",
        status: "available",
      },
      {
        en: "Semantic screen-reader navigation; Braille displays work through compatible assistive technology (not device-certified)",
        bn: "অর্থবহ স্ক্রিন-রিডার নেভিগেশন; সামঞ্জস্যপূর্ণ সহায়ক প্রযুক্তির মাধ্যমে ব্রেইল ডিসপ্লে কাজ করতে পারে (ডিভাইস-সনদপ্রাপ্ত নয়)",
        status: "limited",
      },
      {
        en: "More reviewed Easy Read and human-produced BdSL videos",
        bn: "আরও পর্যালোচিত সহজ পাঠ ও মানুষের তৈরি বাংলা ইশারা ভাষার ভিডিও",
        status: "coming",
      },
    ],
  },
  barta: {
    name: "Barta · বার্তা",
    features: [
      {
        en: "Bangla and English education chat",
        bn: "বাংলা ও ইংরেজিতে স্বাস্থ্যশিক্ষার কথোপকথন",
        status: "available",
      },
      {
        en: "Voice dictation, talking board, emoji and text alternatives",
        bn: "কণ্ঠে লেখা, কথা বলার বোর্ড, ইমোজি ও লেখার বিকল্প",
        status: "available",
      },
      {
        en: "Cartesia Read Aloud for configured Bangla and English voices",
        bn: "কনফিগার করা বাংলা ও ইংরেজি Cartesia কণ্ঠে পড়ে শোনানো",
        status: "limited",
      },
      {
        en: "Emergency guidance links and accessible conversation history",
        bn: "জরুরি সহায়তার লিংক ও কথোপকথনের ইতিহাস",
        status: "limited",
      },
    ],
  },
  shonket: {
    name: "Shonket · সংকেত",
    features: [
      {
        en: "Danger-sign information and direct calls to 999 / 16263",
        bn: "বিপদের লক্ষণ সম্পর্কিত তথ্য ও ৯৯৯ / ১৬২৬৩-এ সরাসরি কল",
        status: "available",
      },
      {
        en: "Talking-board concern messages and Read Aloud",
        bn: "কথা বলার বোর্ডে উদ্বেগের বার্তা ও পড়ে শোনানো",
        status: "available",
      },
      {
        en: "Some emergency information works offline; check current connection status",
        bn: "কিছু জরুরি তথ্য অফলাইনেও পাওয়া যায়; সংযোগের অবস্থা দেখে নিন",
        status: "limited",
      },
      {
        en: "Human-produced BdSL danger-sign videos and more reviewed accessible safety content",
        bn: "মানুষের তৈরি বাংলা ইশারা ভাষায় বিপদের লক্ষণের ভিডিও ও আরও পর্যালোচিত নিরাপত্তা তথ্য",
        status: "coming",
      },
    ],
  },
  jibonrekha: {
    name: "Jibonrekha · জীবনরেখা",
    features: [
      {
        en: "Separate maternal and baby records with accessible history",
        bn: "মা ও শিশুর আলাদা নথি এবং ব্যবহারযোগ্য ইতিহাস",
        status: "available",
      },
      {
        en: "Self-entered values and supported measurement units",
        bn: "নিজে লেখা মান ও সমর্থিত পরিমাপের একক",
        status: "available",
      },
      {
        en: "Read Aloud and voice entry where the control is shown",
        bn: "যেখানে বোতাম আছে সেখানে পড়ে শোনানো ও কণ্ঠে লেখা",
        status: "limited",
      },
      {
        en: "Record status reflects its source; self-reported values are not clinically verified",
        bn: "নথির অবস্থা তার উৎস দেখায়; নিজে লেখা মান চিকিৎসাগতভাবে যাচাই করা নয়",
        status: "available",
      },
    ],
  },
  bujhi: {
    name: "Bujhi · বুঝি",
    features: [
      {
        en: "Supported sample report image/PDF input and OCR",
        bn: "সমর্থিত নমুনা রিপোর্টের ছবি/PDF ও OCR",
        status: "limited",
      },
      {
        en: "Original extracted values, editable corrections and explicit review",
        bn: "মূল OCR মান, সম্পাদনাযোগ্য সংশোধন ও স্পষ্ট যাচাই",
        status: "available",
      },
      {
        en: "Verified-only saving for supported fields; unsupported fields cannot be saved",
        bn: "সমর্থিত তথ্য যাচাইয়ের পরই সংরক্ষণ; অসমর্থিত তথ্য সংরক্ষণ করা যায় না",
        status: "limited",
      },
      {
        en: "Bangla/English interface and Cartesia Read Aloud",
        bn: "বাংলা/ইংরেজি ইন্টারফেস ও Cartesia-তে পড়ে শোনানো",
        status: "limited",
      },
    ],
  },
  shusthota: {
    name: "Shusthota · সুস্থতা",
    features: [
      {
        en: "Mood, energy, activity, rest, sleep and hydration check-ins",
        bn: "মনের অবস্থা, শক্তি, কাজ, বিশ্রাম, ঘুম ও পানি পানের খোঁজখবর",
        status: "available",
      },
      {
        en: "Private diary, voice input and Read Aloud where available",
        bn: "ব্যক্তিগত ডায়েরি, কণ্ঠে লেখা ও যেখানে আছে পড়ে শোনানো",
        status: "limited",
      },
      {
        en: "Talking-board pictures in supported communication flows",
        bn: "সমর্থিত যোগাযোগের পথে কথা বলার বোর্ডের ছবি",
        status: "limited",
      },
      {
        en: "History and account workflows require sign-in; not verified in this session",
        bn: "ইতিহাস ও অ্যাকাউন্টের কাজের জন্য সাইন-ইন লাগে; এই সেশনে যাচাই হয়নি",
        status: "limited",
      },
    ],
  },
  poth: {
    name: "Poth · পথ",
    features: [
      {
        en: "Facility search, voice-assisted query and call-ahead guidance",
        bn: "প্রতিষ্ঠান খোঁজা, কণ্ঠে অনুসন্ধান ও আগে ফোনের নির্দেশনা",
        status: "available",
      },
      {
        en: "Accessibility attributes show verified, reported or unknown status",
        bn: "প্রবেশগম্যতার তথ্য যাচাইকৃত, জানানো হয়েছে, অথবা অজানা হিসেবে দেখায়",
        status: "available",
      },
      {
        en: "Read Aloud and communication needs for care visits",
        bn: "পড়ে শোনানো ও সেবা-ভিজিটে যোগাযোগের পছন্দ",
        status: "available",
      },
      {
        en: "Unknown facility information is not a claim of access",
        bn: "প্রতিষ্ঠান সম্পর্কে অজানা তথ্যকে প্রবেশগম্যতার দাবি হিসেবে দেখানো হয় না",
        status: "available",
      },
    ],
  },
  bondhon: {
    name: "Bondhon · বন্ধন",
    features: [
      {
        en: "Care requests, consent scopes, supporter access and revocation",
        bn: "সেবা-অনুরোধ, সম্মতির সীমা, সহায়তাকারীর প্রবেশাধিকার ও বাতিল",
        status: "available",
      },
      {
        en: "Voice dictation, talking board and Read Aloud in supported flows",
        bn: "সমর্থিত পথে কণ্ঠে লেখা, কথা বলার বোর্ড ও পড়ে শোনানো",
        status: "available",
      },
      {
        en: "Activity history and notification preferences; delivery depends on configuration",
        bn: "কাজের ইতিহাস ও বিজ্ঞপ্তির পছন্দ; পাঠানো কনফিগারেশনের ওপর নির্ভরশীল",
        status: "limited",
      },
      {
        en: "Phone/QR invitations, SMS replies and push notifications",
        bn: "ফোন/QR আমন্ত্রণ, SMS উত্তর ও পুশ বিজ্ঞপ্তি",
        status: "coming",
      },
      {
        en: "Care-worker-assisted registration",
        bn: "সেবাকর্মীর সহায়তায় নিবন্ধন",
        status: "coming",
      },
    ],
  },
};

type Words = { en: string; bn: string };
/** What each module is for, in one line, and whether it needs a signed-in account. Spoken by voice. */
export const moduleSummaries: Record<ModuleId, { name: Words; purpose: Words; account: boolean }> = {
  barta: { name: { en: "Barta", bn: "বার্তা" }, account: false,
    purpose: { en: "answers to pregnancy and baby-care questions from reviewed sources", bn: "যাচাই করা সূত্র থেকে গর্ভাবস্থা ও শিশুর যত্নের প্রশ্নের উত্তর" } },
  shonket: { name: { en: "Shonket", bn: "সংকেত" }, account: false,
    purpose: { en: "warning signs, and how to get urgent help", bn: "বিপদের লক্ষণ, আর জরুরি সাহায্য পাওয়ার উপায়" } },
  jibonrekha: { name: { en: "Jibonrekha", bn: "জীবনরেখা" }, account: true,
    purpose: { en: "your pregnancy and baby records, kept separately", bn: "আপনার গর্ভকাল ও শিশুর আলাদা রেকর্ড" } },
  bujhi: { name: { en: "Bujhi", bn: "বুঝি" }, account: true,
    purpose: { en: "help reading your medical reports; you check everything before it is saved", bn: "মেডিকেল রিপোর্ট বুঝতে সাহায্য; সংরক্ষণের আগে সব আপনি যাচাই করেন" } },
  shusthota: { name: { en: "Shusthota", bn: "সুস্থতা" }, account: true,
    purpose: { en: "wellbeing, daily habits and a private diary", bn: "সুস্থতা, দৈনন্দিন অভ্যাস ও ব্যক্তিগত ডায়েরি" } },
  poth: { name: { en: "Poth", bn: "পথ" }, account: false,
    purpose: { en: "finding hospitals and clinics, and preparing for a visit", bn: "হাসপাতাল ও ক্লিনিক খোঁজা, আর সাক্ষাতের প্রস্তুতি" } },
  bondhon: { name: { en: "Bondhon", bn: "বন্ধন" }, account: true,
    purpose: { en: "sharing chosen records with family or a provider, only with your consent", bn: "আপনার সম্মতিতে পরিবার বা সেবাদাতার সঙ্গে বাছাই করা রেকর্ড শেয়ার" } },
  adapt: { name: { en: "Adapt", bn: "অ্যাডাপ্ট" }, account: false,
    purpose: { en: "changing how PROHOR looks, reads and listens: text size, contrast and voice", bn: "প্রহর কীভাবে দেখাবে, পড়বে ও শুনবে তা বদলানো: লেখার আকার, কনট্রাস্ট ও কণ্ঠ" } },
};
