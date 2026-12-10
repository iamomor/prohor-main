/* PROHOR Poth design preview — SYNTHETIC FIXTURES ONLY. No real facility, phone or person. */
window.POTH = (function () {
  const L = (en, bn) => ({ en, bn });
  const SRC = {
    dghs: L("DGHS registry listing", "ডিজিএইচএস নিবন্ধন তালিকা"),
    osm: L("Community map listing (OpenStreetMap)", "কমিউনিটি মানচিত্রের তালিকা (OpenStreetMap)"),
  };
  const TYPES = {
    uhc: L("Upazila Health Complex", "উপজেলা স্বাস্থ্য কমপ্লেক্স"),
    dh: L("District hospital", "জেলা হাসপাতাল"),
    mch: L("Mother & child welfare centre", "মা ও শিশু কল্যাণ কেন্দ্র"),
    clinic: L("Clinic", "ক্লিনিক"),
    mc: L("Medical college hospital", "মেডিকেল কলেজ হাসপাতাল"),
  };
  const DIV = {
    dhaka: L("Dhaka", "ঢাকা"),
    sylhet: L("Sylhet", "সিলেট"),
    rajshahi: L("Rajshahi", "রাজশাহী"),
  };
  const DIST = {
    dhaka: { div: "dhaka", n: L("Dhaka", "ঢাকা") },
    gazipur: { div: "dhaka", n: L("Gazipur", "গাজীপুর") },
    sylhet: { div: "sylhet", n: L("Sylhet", "সিলেট") },
    rajshahi: { div: "rajshahi", n: L("Rajshahi", "রাজশাহী") },
  };
  const D = "2026-11-12";
  const acc = (w, tl, lp) => ({ wheelchair: w, toilet: tl, loop: lp });
  const ver = (date, src) => ({ s: "verified", date, src });
  const rep = (s) => ({ s: s || "reported" });
  const unk = { s: "unknown" };
  const DEMO = L("Demo reviewer visit", "ডেমো পর্যালোচকের পরিদর্শন");
  const FAC = [
    { id: "f1", name: L("Sample Upazila Health Complex", "নমুনা উপজেলা স্বাস্থ্য কমপ্লেক্স"), area: L("Gazipur Sadar", "গাজীপুর সদর"),
      dist: "gazipur", type: "uhc", src: "dghs", mat: true, srcDate: "2026-09-30",
      phone: { s: "listed", v: "01700-000101" }, hours: { s: "none" }, addr: { s: "none" },
      acc: acc(ver(D, DEMO), unk, unk), km: { gazipur: 1.2, dhaka: 28 }, pos: [150, 120] },
    { id: "f2", name: L("Sample Mother & Child Welfare Centre", "নমুনা মা ও শিশু কল্যাণ কেন্দ্র"), area: L("Tongi, Gazipur", "টঙ্গী, গাজীপুর"),
      dist: "gazipur", type: "mch", src: "dghs", mat: true, srcDate: "2026-08-14",
      phone: { s: "conflict", v: "01700-000102", alt: "01700-000999", altSrc: L("community map", "কমিউনিটি মানচিত্র") },
      hours: { s: "listed", v: L("Sat–Thu 9:00–14:00 (source-listed)", "শনি–বৃহ ৯:০০–১৪:০০ (উৎসে উল্লেখ)") },
      addr: { s: "listed", v: L("Sample Road, Tongi", "নমুনা সড়ক, টঙ্গী") },
      acc: acc(rep(), rep("limited"), rep("unavailable")), km: { gazipur: 6.8, dhaka: 21 }, pos: [250, 70] },
    { id: "f3", name: L("Sample Community Health Post", "নমুনা কমিউনিটি স্বাস্থ্যকেন্দ্র"), area: L("Kaliakair, Gazipur", "কালিয়াকৈর, গাজীপুর"),
      dist: "gazipur", type: "clinic", src: "osm", mat: false, srcDate: "2026-06-02",
      phone: { s: "none" }, hours: { s: "none" }, addr: { s: "none" },
      acc: acc(unk, unk, unk), km: { gazipur: 14.5, dhaka: 38 }, pos: [60, 60] },
    { id: "f4", name: L("Sample Women's & Children's Hospital", "নমুনা নারী ও শিশু হাসপাতাল"), area: L("Dhaka", "ঢাকা"),
      dist: "dhaka", type: "mc", src: "dghs", mat: true, srcDate: "2026-10-05",
      phone: { s: "listed", v: "01700-000104" }, hours: { s: "listed", v: L("Open 24 hours (source-listed)", "২৪ ঘণ্টা খোলা (উৎসে উল্লেখ)") },
      addr: { s: "listed", v: L("Sample Avenue, Dhaka", "নমুনা এভিনিউ, ঢাকা") },
      acc: acc(rep(), rep(), unk), km: { gazipur: 27, dhaka: 3.1 }, pos: [300, 170] },
    { id: "f5", name: L("Sample District Hospital", "নমুনা জেলা হাসপাতাল"), area: L("Sylhet", "সিলেট"),
      dist: "sylhet", type: "dh", src: "dghs", mat: true, srcDate: "2026-07-21",
      phone: { s: "listed", v: "01700-000105" }, hours: { s: "none" }, addr: { s: "listed", v: L("Sample Hill, Sylhet", "নমুনা টিলা, সিলেট") },
      acc: acc(rep(), ver("2026-10-20", DEMO), unk), km: {}, pos: [200, 190] },
    { id: "f6", name: L("Sample Clinic (emergency tagged)", "নমুনা ক্লিনিক (জরুরি ট্যাগযুক্ত)"), area: L("Gazipur Sadar", "গাজীপুর সদর"),
      dist: "gazipur", type: "clinic", src: "osm", mat: false, emerg: true, srcDate: "2026-05-18",
      phone: { s: "listed", v: "01700-000106" }, hours: { s: "none" }, addr: { s: "none" },
      acc: acc(rep(), unk, unk), km: { gazipur: 2.4, dhaka: 29 }, pos: [110, 175] },
    { id: "f7", name: L("Sample Medical College Hospital", "নমুনা মেডিকেল কলেজ হাসপাতাল"), area: L("Rajshahi", "রাজশাহী"),
      dist: "rajshahi", type: "mc", src: "dghs", mat: true, srcDate: "2026-04-09",
      phone: { s: "listed", v: "01700-000107" }, hours: { s: "none" }, addr: { s: "none" },
      acc: acc(unk, unk, unk), km: {}, pos: [320, 90] },
    { id: "f8", name: L("Sample Maternity Clinic", "নমুনা প্রসূতি ক্লিনিক"), area: L("Tongi, Gazipur", "টঙ্গী, গাজীপুর"),
      dist: "gazipur", type: "clinic", src: "osm", mat: true, srcDate: "2026-03-30",
      phone: { s: "listed", v: "01700-000108" }, hours: { s: "none" }, addr: { s: "none" },
      acc: acc(unk, rep(), unk), km: { gazipur: 7.9, dhaka: 20 }, pos: [275, 125] },
  ];
  /* Access needs: chosen by the mother, never inferred. Grouped by what helps, not by who she is. */
  const FAMS = [L("Getting around", "চলাফেরা"), L("Seeing", "দেখা"), L("Hearing and talking", "শোনা ও কথা বলা"), L("Understanding and feeling at ease", "বোঝা ও স্বস্তি"), L("Other", "অন্যান্য")];
  const N = (id, f, i, s, l) => ({ id, f, i, s, l });
  const NEEDS = [
    N("step", 0, "wheel", L("Step-free", "সিঁড়িবিহীন"), L("Step-free entrance", "সিঁড়িবিহীন প্রবেশপথ")),
    N("wc", 0, "toilet", L("Toilet", "শৌচাগার"), L("Accessible toilet", "প্রবেশযোগ্য শৌচাগার")),
    N("loop", 2, "ear", L("Hearing loop", "শ্রবণ লুপ"), L("Hearing loop", "শ্রবণ লুপ")),
    N("sign", 2, "hands", L("Sign language", "ইশারা ভাষা"), L("Sign-language interpreter", "ইশারা ভাষার দোভাষী")),
    N("quiet", 3, "moon", L("Quiet space", "শান্ত জায়গা"), L("Quiet, low-sensory waiting space", "শান্ত, কম আওয়াজ-আলোর অপেক্ষার জায়গা")),
    N("support", 3, "userplus", L("Support person", "সহায়ক সঙ্গী"), L("A support person can stay with me", "সহায়ক সঙ্গী আমার সঙ্গে থাকতে পারবেন")),
    N("lift", 0, "lift", L("Lift or ramp", "লিফট বা র‍্যাম্প"), L("Lift or ramp inside", "ভেতরে লিফট বা র‍্যাম্প")),
    N("table", 0, "bed", L("Exam table", "পরীক্ষার টেবিল"), L("Adjustable exam table or transfer help", "সমন্বয়যোগ্য পরীক্ষার টেবিল বা উঠানামায় সাহায্য")),
    N("park", 0, "car", L("Drop-off", "নামার জায়গা"), L("Accessible drop-off or parking", "সহজে নামার জায়গা বা পার্কিং")),
    N("guide", 1, "eye", L("Guide on arrival", "পথ দেখানো"), L("Someone to guide me on arrival", "পৌঁছালে পথ দেখানোর কেউ")),
    N("alt", 1, "doc", L("Large print / braille", "বড় অক্ষর / ব্রেইল"), L("Forms in large print, braille or screen-reader format", "বড় অক্ষর, ব্রেইল বা স্ক্রিন-রিডারে ফর্ম")),
    N("written", 2, "chat", L("Text or writing", "লিখে যোগাযোগ"), L("Written or text communication", "লিখিত বা টেক্সটে যোগাযোগ")),
    N("plain", 3, "book", L("Plain words", "সহজ ভাষা"), L("Plain-language explanation and extra time", "সহজ ভাষায় ব্যাখ্যা ও বাড়তি সময়")),
    N("animal", 4, "paw", L("Service animal", "সহায়ক প্রাণী"), L("Service animal welcome", "সহায়ক প্রাণী নিয়ে যাওয়া যায়")),
    N("rest", 4, "seat", L("Rest spots", "বিশ্রামের জায়গা"), L("Seating, rest spots and flexible waiting", "বসা-বিশ্রামের জায়গা ও নমনীয় অপেক্ষা")),
  ];
  const XTRA = { f1: { support: rep() }, f2: { lift: rep(), quiet: rep() }, f4: { lift: rep(), quiet: rep(), written: rep(), support: rep() }, f8: { support: rep() }, f6: { park: rep() } };
  const MAPK = { wheelchair: "step", toilet: "wc", loop: "loop" };
  FAC.forEach((f) => { const a = {}; Object.keys(f.acc).forEach((k) => { a[MAPK[k]] = f.acc[k]; }); f.acc = Object.assign(a, XTRA[f.id] || {}); });
  const ATTRS = {
    wheelchair: { l: L("Wheelchair access", "হুইলচেয়ারে প্রবেশ"), q: L("Is there a step-free way in, and which entrance should I use?", "ভেতরে ঢোকার সিঁড়িবিহীন পথ আছে কি? কোন প্রবেশদ্বার ব্যবহার করব?") },
    toilet: { l: L("Accessible toilet", "প্রবেশযোগ্য শৌচাগার"), q: L("Is there a toilet a wheelchair user can use, on the same floor?", "হুইলচেয়ার ব্যবহারকারী ব্যবহার করতে পারেন এমন শৌচাগার আছে কি? একই তলায়?") },
    loop: { l: L("Hearing loop", "শ্রবণ লুপ"), q: L("Is there a hearing loop, or another way to follow what staff say?", "শ্রবণ লুপ আছে কি? না থাকলে কর্মীদের কথা বোঝার অন্য উপায় কী?") },
  };
  const BIRTH_Q = [
    { id: "night", t: L("Is a doctor or midwife there at night for a delivery?", "রাতে প্রসবের জন্য চিকিৎসক বা ধাত্রী থাকেন কি?") },
    { id: "cs", t: L("Can a caesarean be done here, if it is needed?", "প্রয়োজন হলে এখানে সিজারিয়ান করা যায় কি?") },
    { id: "blood", t: L("Is blood available, or who arranges it?", "রক্ত পাওয়া যায় কি, না হলে কে ব্যবস্থা করে?") },
    { id: "nb", t: L("Is there a newborn care unit, or where would a newborn be sent?", "নবজাতকের যত্ন ইউনিট আছে কি? না থাকলে নবজাতককে কোথায় পাঠানো হয়?") },
  ];
  const CHECKS = [
    { g: 0, id: "svc", t: L("Ask which services are offered and whether a referral letter is needed", "কোন সেবা দেওয়া হয় এবং রেফারেল চিঠি লাগবে কি না জিজ্ঞেস করুন") },
    { g: 0, id: "hrs", t: L("Confirm opening hours, fees and which entrance to use", "খোলার সময়, ফি এবং কোন প্রবেশদ্বার ব্যবহার করবেন তা নিশ্চিত করুন") },
    { g: 1, id: "phys", t: L("Ask about physical access: step-free entrance, toilet, seating", "চলাচলের সুবিধা জিজ্ঞেস করুন: সিঁড়িবিহীন প্রবেশ, শৌচাগার, বসার জায়গা") },
    { g: 1, id: "comm", t: L("Say how you prefer to communicate: written notes, slower speech, interpreter", "আপনি কীভাবে কথা বলতে স্বচ্ছন্দ তা জানান: লিখে, ধীরে বলা, দোভাষী") },
    { g: 1, id: "xfer", t: L("Ask who can help if you need to be moved or transferred", "স্থানান্তরের প্রয়োজন হলে কে সাহায্য করবেন জিজ্ঞেস করুন") },
    { g: 2, id: "rep", t: L("Gather reports and write your questions", "রিপোর্টগুলো গুছিয়ে নিন এবং প্রশ্নগুলো লিখে রাখুন") },
    { g: 2, id: "trn", t: L("Plan transport and decide whether a supporter comes with you", "যাতায়াতের পরিকল্পনা করুন এবং সঙ্গে কেউ যাবেন কি না ঠিক করুন") },
    { g: 2, id: "prv", t: L("Decide what you are comfortable sharing and with whom", "কী তথ্য কার সঙ্গে ভাগ করতে চান তা ঠিক করুন") },
  ];
  const GROUPS = [L("Before you set out", "রওনা দেওয়ার আগে"), L("At the place", "প্রতিষ্ঠানে পৌঁছে"), L("Bring and plan", "সঙ্গে নিন ও পরিকল্পনা")];
  const BARTA_Q = L("What should I ask about the newborn unit before I choose a place for the birth?", "প্রসবের জন্য প্রতিষ্ঠান বেছে নেওয়ার আগে নবজাতক ইউনিট নিয়ে কী জিজ্ঞেস করা উচিত?");
  return { L, SRC, TYPES, DIV, DIST, FAC, ATTRS, NEEDS, FAMS, BIRTH_Q, CHECKS, GROUPS, BARTA_Q };
})();
