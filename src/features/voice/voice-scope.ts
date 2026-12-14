// Does a search name care? Used only so "restaurant in Dhaka" is not run as a Poth facility search; those words
// go to Barta instead. PROHOR Voice never uses this to refuse or answer a question itself.
// shortcut: word list, not meaning; widen it when a real care search is sent to Barta instead of Poth.

// English and Banglish: a word that starts with one of these stems.
const LATIN = new RegExp(String.raw`(?:^|[^a-z])(?:${[
  // pregnancy, birth, the baby
  "pregnan", "preggo", "trimester", "gorbh?o", "gorvo", "garbh", "conceiv", "ovulat", "fertil", "ivf", "miscarr", "abort", "contracept",
  "family planning", "birth", "deliver", "labou?r", "caesar", "cesar", "c-?section", "siz[ae]r", "sij[ae]r", "prosob", "placenta", "womb", "uterus",
  "bab(?:y|ies)", "newborn", "infant", "toddler", "child", "kids?\\b", "bacc?h?a", "bachcha", "shishu", "sontan", "mother", "mom\\b", "mum\\b", "matern",
  "breast", "milk", "dudh", "feed", "formula", "diaper", "nappy", "kick", "movement", "nora ?chora", "norachora", "norche",
  // her body and health
  "health", "body", "pain", "ache", "cramp", "bleed", "blood", "rokto", "pressure", "bp\\b", "sugar", "diabet", "glucose", "an(?:a)?emi", "iron\\b",
  "folic", "vitamin", "calcium", "nutri", "diet", "food", "eat", "meal", "khab", "khete", "khawa", "weight", "ojon", "vomit", "nause", "bomi",
  "sick", "fever", "jor\\b", "cough", "cold\\b", "headache", "swell", "swollen", "fula", "fule", "phul", "dizz", "faint", "tired", "sleep", "ghum",
  "betha", "batha", "byatha", "period", "menstru", "masik", "urin", "pee\\b", "peshab", "prosrab", "constipat", "discharge", "itch", "rash",
  "mental", "mood", "stress", "anxi", "depress", "sad\\b", "worr", "feel", "mon kharap", "wellbeing", "well-being", "exercise", "yoga", "water",
  "ha?emoglobin", "hb\\b", "hgb", "platelet", "cbc\\b", "thyroid", "hormone", "heart", "breath", "stomach", "belly", "pet\\b", "skin",
  "teeth", "tooth", "hair\\b", "allerg", "infect", "virus", "dengue", "covid", "diarrh", "loose motion", "pressure", "smok", "alcohol",
  "symptom", "danger sign", "warning sign", "emergenc", "urgent", "ambulance", "disab", "wheelchair", "deaf", "blind",
  // care
  "doctor", "daktar", "nurse", "midwife", "hospital", "haspatal", "clinic", "care\\b", "medic", "medicine", "oshudh", "osudh", "tablet", "pill",
  "vaccin", "injection", "tika", "test\\b", "report", "scan", "ultrasound", "x-?ray", "checkup", "check-up", "anc\\b", "pnc\\b", "appointment", "serial",
  // the app
  "prohor", "barta", "poth\\b", "shonket", "bujhi", "jibonrekha", "bondhon", "shusthota", "adapt", "account", "sign (?:in|up|out)", "log ?(?:in|out)",
  "password", "profile", "record", "diary", "reminder", "setting", "language", "voice", "shar(?:e|ing)\\b(?! (?:price|market))",
].join("|")})`, "u");

// Bangla: these stems, wherever they appear (Bangla words take endings: হাসপাতালে, বাচ্চার).
// Kept out on purpose: মন (inside কেমন), পানি (inside কোম্পানি), মা (inside আমার).
const BANGLA = new RegExp([
  "গর্ভ", "প্রেগন্যান্ট", "প্রসব", "ডেলিভারি", "সিজার", "জরায়ু", "গর্ভপাত", "জন্মনিয়ন্ত্রণ", "পরিবার পরিকল্পনা", "মাতৃ", "মায়ের", "বাচ্চা", "শিশু",
  "নবজাতক", "সন্তান", "বুকের দুধ", "দুধ", "নড়াচড়া", "নড়ছে", "নড়ছে",
  "স্বাস্থ্য", "শরীর", "ব্যথা", "রক্ত", "প্রেশার", "ডায়াবেটিস", "সুগার", "আয়রন", "আয়রন", "ফলিক", "ভিটামিন", "পুষ্টি", "খাবার", "খাওয়া", "খাওয়া",
  "খাব", "ওজন", "বমি", "জ্বর", "কাশি", "ফোলা", "ফুলে", "মাথা ঘোরা", "ক্লান্ত", "ঘুম", "মাসিক", "পিরিয়ড", "প্রস্রাব", "পেশাব", "মন খারাপ", "মনের",
  "হিমোগ্লোবিন", "প্লাটিলেট", "প্লেটলেট", "থাইরয়েড", "হরমোন", "পেট", "শ্বাস", "হৃদ", "ত্বক", "চুল পড়", "দাঁত", "অ্যালার্জি", "সংক্রমণ",
  "ডেঙ্গু", "ডায়রিয়া", "পাতলা পায়খানা", "ধূমপান", "মানসিক", "দুশ্চিন্তা", "বিষণ্ণ", "অনুভূতি", "ব্যায়াম", "লক্ষণ", "জরুরি", "অ্যাম্বুলেন্স", "প্রতিবন্ধ", "হুইলচেয়ার",
  "ডাক্তার", "চিকিৎস", "নার্স", "ধাত্রী", "হাসপাতাল", "ক্লিনিক", "সেবা", "ওষুধ", "টিকা", "পরীক্ষা", "রিপোর্ট", "আল্ট্রাসাউন্ড", "চেকআপ", "সিরিয়াল",
  "প্রহর", "বার্তা", "পথ", "সংকেত", "বুঝি", "জীবনরেখা", "বন্ধন", "সুস্থতা", "অ্যাকাউন্ট", "পাসওয়ার্ড", "প্রোফাইল", "ডায়েরি", "রেকর্ড", "ভাষা", "শেয়ার(?!ের দাম| বাজার|বাজার)",
].map((word) => word.normalize("NFKC")).join("|"), "u");

export const inScope = (text: string) => {
  const t = text.normalize("NFKC").toLowerCase();
  return LATIN.test(t) || BANGLA.test(t);
};
