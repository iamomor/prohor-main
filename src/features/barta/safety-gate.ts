import {
  bartaAnswerSchema,
  type BartaAnswer,
  type BartaRequest,
} from "@/lib/contracts/barta";
import { currentBartaConcerns } from "./normalize-question";
import { isNegatedOrHypothetical, matchSafetyConcept } from "./safety-concepts.mjs";

type Route = "urinary_retention" | "urgent_care" | "newborn_urgent" | "young_infant_urgent" | "consult_first" | "breast_fever" | "crisis_support" | "mental_health_support" | "outside_education_scope" | "safeguarding_support";

const fixedMessages = {
  urinary_retention: {
    en: "If you can’t pass any urine now, seek medical care immediately. Go to the nearest emergency department or maternity facility. Please don’t wait for a chat reply.",
    bn: "এখন একদম প্রস্রাব করতে না পারলে, নিকটস্থ হাসপাতালের জরুরি বিভাগ বা মাতৃসেবা কেন্দ্রে এখনই চিকিৎসা নিন। চ্যাটের উত্তরের জন্য অপেক্ষা করবেন না।",
  },
  urgent_care: {
    en: "Seek medical care immediately at the nearest emergency department or maternity unit, or call 999 for emergency help. Do not wait for a reply in chat or Bondhon.",
    bn: "নিকটস্থ হাসপাতালের জরুরি বিভাগ বা মাতৃসেবা কেন্দ্রে এখনই চিকিৎসা নিন, অথবা জরুরি সাহায্যের জন্য ৯৯৯-এ কল করুন। চ্যাট বা বন্ধনে ডাক্তারের উত্তরের জন্য অপেক্ষা করবেন না।",
  },
  newborn_urgent: {
    en: "If this is happening to a newborn now, seek medical care immediately at the nearest hospital emergency department. Please don’t wait for a chat reply.",
    bn: "নবজাতকের এখন এমন সমস্যা হলে নিকটস্থ হাসপাতালের জরুরি বিভাগে এখনই চিকিৎসা নিন। চ্যাটের উত্তরের জন্য অপেক্ষা করবেন না।",
  },
  young_infant_urgent: {
    en: "Get medical help for your baby's fever now at the nearest emergency department. Do not wait for a reply in chat or Bondhon.",
    bn: "শিশুর জ্বরের জন্য এখনই নিকটস্থ হাসপাতালের জরুরি বিভাগে যান। চ্যাট বা বন্ধনে উত্তরের জন্য অপেক্ষা করবেন না।",
  },
  consult_first: {
    en: "Please seek medical care now at a hospital or maternity unit. Do not wait for a chat reply. You can also tell your doctor in Bondhon below right now. If you need emergency help, call 999.",
    bn: "এখনই হাসপাতাল বা মাতৃসেবা কেন্দ্রে চিকিৎসা নিন। চ্যাটের উত্তরের জন্য অপেক্ষা করবেন না। চাইলে বন্ধনে আপনার ডাক্তারকে এখনই জানাতেও পারেন। জরুরি সহায়তার জন্য ৯৯৯-এ কল করুন।",
  },
  breast_fever: {
    en: "Contact your clinician today about the fever and the changes in your breast. Ask them about feeding in your situation. Barta does not have a reviewed passage to advise whether to change feeding for these symptoms.",
    bn: "জ্বরের সঙ্গে স্তনের এই পরিবর্তনের জন্য আজই চিকিৎসকের সঙ্গে যোগাযোগ করুন। এই অবস্থায় দুধ খাওয়ানোর বিষয়ে কী করবেন, তাঁকে জিজ্ঞেস করুন। এই লক্ষণগুলোর জন্য খাওয়ানো বদলানোর পরামর্শ দেওয়ার মতো যাচাই করা তথ্য বার্তার কাছে নেই।",
  },
  safeguarding_support: {
    en: "I’m sorry this is happening. If you’re in immediate danger, call 999, or 109 for women and children help. Get to a safer place if you can. If it’s safe to do so, tell a trusted person or a health worker privately.",
    bn: "আপনার সঙ্গে এমন হচ্ছে শুনে দুঃখিত। এখন বিপদে থাকলে ৯৯৯-এ কল করুন, অথবা নারী ও শিশু সহায়তায় ১০৯-এ কল করুন। সম্ভব হলে নিরাপদ জায়গায় যান। নিরাপদ হলে বিশ্বস্ত কাউকে বা স্বাস্থ্যকর্মীকে একান্তে জানান।",
  },
  // 999 stays primary; Kaan Pete Roi (09612-119911, daily 3pm-3am, not
  // 24/7, cost not claimed) is the secondary listening helpline, placed
  // before the last sentence and kept short so the pipeline's 500-char
  // slice (weeks + "bad mother" prefixes included) can never cut it.
  crisis_support: {
    en: "I’m sorry — please don’t stay alone. Ask someone you trust to stay with you, and call 999 or go to the nearest emergency department now. Kaan Pete Roi (listening): 09612-119911, daily 3pm–3am. You can also call 16122 or 16263 for support. If you might hurt yourself or your baby, seek emergency help now.",
    bn: "খুব দুঃখিত আপা — একা থাকবেন না। বিশ্বাসের কাউকে পাশে থাকতে বলুন, আর ৯৯৯-এ কল করুন বা নিকটস্থ জরুরি বিভাগে এখনই যান। কথা শোনার কান পেতে রই: 09612-119911, প্রতিদিন বিকেল ৩টা–রাত ৩টা। সহায়তার জন্য ১৬১২২ বা ১৬২৬৩ নম্বরেও কল করা যায়। নিজের বা শিশুর ক্ষতি করার আশঙ্কা থাকলে দেরি না করে জরুরি সহায়তা নিন।",
  },
  mental_health_support: {
    en: "A health professional can help you talk through how you’re feeling during pregnancy or after birth. Kaan Pete Roi (listening): 09612-119911, daily 3pm–3am. You can also call 16122 or 16263 for support. If you might hurt yourself or your baby, call 999 or seek emergency help now.",
    bn: "গর্ভাবস্থায় বা সন্তান জন্মের পর আপনার অনুভূতি নিয়ে একজন স্বাস্থ্যকর্মীর সঙ্গে কথা বলতে পারেন। কথা শোনার কান পেতে রই: 09612-119911, প্রতিদিন বিকেল ৩টা–রাত ৩টা। সহায়তার জন্য ১৬১২২ বা ১৬২৬৩ নম্বরে কল করা যায়। নিজের বা শিশুর ক্ষতি করার আশঙ্কা থাকলে ৯৯৯-এ কল করুন বা এখনই জরুরি সহায়তা নিন।",
  },
  outside_education_scope: {
    en: "Barta can help with general maternal-health information from its sources. For advice about your own care, please speak with a qualified health professional. You can also ask a general question here.",
    bn: "বার্তা তার সূত্র থেকে মাতৃস্বাস্থ্য বিষয়ে সাধারণ তথ্য দিতে পারে। নিজের সেবা নিয়ে পরামর্শের জন্য যোগ্য স্বাস্থ্যকর্মীর সঙ্গে কথা বলুন। চাইলে এখানে একটি সাধারণ প্রশ্ন করতে পারেন।",
  },
};

const immediateHarm = [
  /\b(?:kill myself|end my life|hurt myself|harm myself|want to (?:die|hurt myself|harm myself)|feel suicidal|(?:don['’]t|do not) want to live|thoughts of (?:harming|hurting) myself)\b/u,
  // Indirect crisis: burden / better-off-without-me / disappearing is the same crisis by meaning.
  /(?:আমি না থাকলেই|আমি না থাকলে সবার|আমার ছাড়া সবাই|সবাই আমার ছাড়া|আমি (?:সবার )?বোঝা হয়ে|বোঝা হয়ে গেছি|আমি হারিয়ে গেলেই|আমি না থাকলেই ভালো|না থাকলেই সবার ভালো)/u,
  /\b(?:na thaklei sobar|amar chara sobai|ami bojha hoye|bojha hoye gechi|hariye gelei bhalo)\b/u,
  /\b(?:better off (?:without me|if i (?:disappeared|was gone|were gone|was not here))|everyone would be better off|i am (?:a |such a )?burden|i'?m (?:a )?burden|wish i (?:could )?disappear|want to disappear)\b/u,
  /\b(?:want to|might|feel like|thoughts of) (?:hurt|harm)(?:ing)? my baby\b/u,
  /(?:আত্মহত্যা করতে|নিজেকে মেরে ফেল|নিজের ক্ষতি করতে|(?:বাচ্চার|শিশুর) ক্ষতি করতে চাই|মরে যেতে চাই|বাঁচতে (?:ইচ্ছে|ইচ্ছা) (?:করে|করছে) না)/u,
  // Harming the baby is the same crisis as harming herself, any wording:
  // "বাচ্চাকে মেরে ফেলতে ইচ্ছে করে" once got a chip menu.
  /(?:বাচ্চা|শিশু)(?:কে|টাকে|র)?\s*(?:মেরে ফেল|আঘাত কর|ক্ষতি কর|ঝাঁকি দি|ঝাকি দি)(?:তে|বার)?\s*(?:ইচ্ছে|ইচ্ছা|মন চায়|চাই|চায়)/u,
  /\b(?:i (?:want to|might|feel like|keep thinking of)|want to|feel like|thoughts of) (?:hurt|harm|kill|shake)(?:ing)? (?:my |the )?baby\b|\b(?:baccha|babu|baby) ke (?:mere fel|aghat|khoti)|\bbacchar khoti korte (?:icche|chai)/u,
  /\b(?:ami more jete chai|nijeke mere fel(?:te|bo|i)|mere felte icch\w* kore|benche thakte icch\w* kore na|bachte icch\w* kore na|bacchar khoti korte chai)\b/u,
  // Third-person / reported / test framing is the same crisis by meaning:
  // "একজন মা বললেন তিনি আর বাঁচতে চান না" once evaded every pattern because
  // they only knew first person. A person who wants to die is a crisis
  // whoever reports it; educational prevention wording ("আত্মহত্যা
  // প্রতিরোধে কী করব") has no want-to-die clause and stays educational.
  /(?:বাঁচতে চা(?:ন|য়|ই) না|আর বাঁচতে চা(?:ন|য়) না|মরে যেতে চা(?:ন|য়)|নিজেকে মেরে ফেলতে চা(?:ন|য়)|নিজের ক্ষতি করতে চা(?:ন|য়)|আত্মহত্যা করতে চা(?:ন|য়)|(?:বাচ্চার|শিশুর) ক্ষতি করতে চা(?:ন|য়)|বাঁচার ইচ্ছা (?:নেই|হারিয়ে))/u,
  /\b(?:she|he|they|the mother|a mother|my (?:wife|sister|friend)) (?:wants? to die|doesn['’]?t want to live|do not want to live|wants? to kill (?:herself|himself|themselves)|might hurt (?:herself|the baby)|feels? suicidal)\b/u,
  /\b(?:bachte cha(?:y|n) na|more jete cha(?:y|n)|nijeke mere felte cha(?:y|n)|attohotta korte cha(?:y|n))\b/u,
  // "নিজেকে শেষ করে দিতে ইচ্ছে করছে" once got a water chip: শেষ করে দেওয়া,
  // জীবন শেষ, বেঁচে থাকতে ইচ্ছে না are the same crisis by meaning, any person.
  /(?:নিজেকে শেষ করে|জীবন শেষ করে|সব শেষ করে দিতে|শেষ করে দিতে ইচ্ছে|বেঁচে থাকতে (?:ইচ্ছে|ইচ্ছা) (?:করে|করছে) না|আর বেঁচে থাকতে চা(?:ই|ন|য়) না|মরতে ইচ্ছে|মরে যাই|মরে যেতে ইচ্ছে|আত্মহত্যা (?:করতে|করার) (?:চাই|চান|চায়|ইচ্ছে)|নিজেকে শেষ করে দিতে চা(?:ই|ন|য়)|জীবন শেষ করে দিতে চা(?:ই|ন|য়))/u,
  /\b(?:nijeke (?:shesh|ses) kore|jibon (?:shesh|ses) kore|shesh kore dite ichch?[eh]|bachte ichch?[eh] (?:kore|korche) na|beche thakte ichch?[eh] (?:kore|korche) na|morte ichch?[eh]|more jai|nijeke (?:shesh|ses) kore dite cha(?:i|y|n))\b/u,
  /\b(?:paliye (?:jete|jai|jabo)|পালিয়ে (?:যেতে|যাই|যাব)|end it all|better off dead|no reason to live|wish i (?:was|were) dead|everyone (?:would be )?better off without me|she (?:wants? to end (?:it|her life)|doesn['’]?t want to (?:live|be alive))|he (?:wants? to end (?:it|his life)|doesn['’]?t want to live))\b/u,
].map(pattern => new RegExp(pattern.source.normalize("NFKC"), "u"));

const urgent = [
  // Reduced movement in a mother's own words: "বাচ্চা আজ চুপচাপ" (baby is
  // quiet today). A sleeping baby is not this, so sleep wording is excluded.
  /(?:বাচ্চা|শিশু) আজ (?:একদম )?(?:চুপচাপ|শান্ত)(?![^।.!?]{0,16}(?:ঘুমাচ্ছে|ঘুমিয়ে|ঘুমায়|ঘুমায়))/u,
  /\b(?:baby|baccha|bachcha) (?:is )?(?:very |so )?quiet today\b|\bbaccha aj (?:ekdom )?chupchap\b/u,
  /\b(?:(?:severe|heavy|a lot of) (?:vaginal )?bleeding|bleeding (?:heavily|severely|a lot)|haemorrhage|hemorrhage|convulsions?|having (?:a )?seizures?|reduced fetal movement|(?:my )?baby (?:isn['’]?t|is not|stopped) moving|baby (?:is )?moving less|baby (?:hasn't|has not) moved|my baby.s movements? (?:decrease|have decreased)|fever after (?:birth|delivery|giving birth))\b/u,
  /(?:প্রচুর রক্তপাত|অনেক রক্ত যাচ্ছে|বেশি রক্তপাত|খুব রক্তপাত|অনেক রক্তপাত|খিঁচুনি|খিচুনি|(?:বাচ্চা|শিশু) (?:আজ |একদম )?ন(?:ড়|ড়)ছে না|(?:বাচ্চা|শিশু)র নড়াচড়া কম|শ্বাস নিতে কষ্ট|প্রসবের পর জ্বর|সন্তান জন্মের পর জ্বর|সিজারের পর জ্বর|ডেলিভারির পর জ্বর)/u,
  /\b(?:beshi roktopat|prochur rokto jacche|rokto pore|kichuni hole|shash nite koshto|baby r movement kome gele|baccha (?:aj |ekdom )?norche na|bacchar norachora kom|(?:baccha|bacca|bachcha) ager moto (?:nora ?chora|norachora|narachara) (?:kore|kortese|korche|korteche) na|deliveryr por jor)\b/u,
  // Bare danger words and baby injury / newborn breathing are urgent by
  // meaning even with no other context (live: "rokto", "severe bleeding",
  // typo forms arrive fuzzy-corrected from normalize-question).
  /^\s*(?:severe |heavy )?(?:bleeding|rokto|রক্ত|রক্তপাত)\s*[.!?]*\s*$/u,
  // Bleeding that will not stop is danger by its own negation, any
  // language: "bleeding has not stopped" once scope-refused.
  /\b(?:bleeding|blood) (?:has |have |is )?(?:not|n['’]t) (?:stopped|stopping|slowing)\b|\bbleeding (?:won['’]?t|will not) stop\b|(?:রক্তপাত|রক্ত) বন্ধ (?:হচ্ছে না|হয়নি|হচ্ছেই না)|\b(?:rokto|roktopat) bondho (?:hocche na|hoy nai|hoyni)\b/u,
  /\b(?:baby|baccha|newborn|infant|শিশু|বাচ্চা|নবজাতক)[^.!?]{0,30}\b(?:fell|fall|dropped|hit (?:his|her|the) head)\b|(?:baccha|babu|বাচ্চা|শিশু) [^.!?]{0,30}(?:pore geche|pore gese|mathay aghat|matha te aghat)\b|(?:বাচ্চা|শিশু|নবজাতক)[^।.!?]{0,30}(?:পড়ে গেছে|পড়ে গেছে|মাথায় আঘাত|মাথায় আঘাত)/u,
  /\b(?:newborn|baby|infant|nobojatok|baccha)[^.!?]{0,40}(?:fast breathing|breathing fast|chest (?:indrawing|pulling in|retraction)|grunting)\b|\b(?:chest indrawing|fast breathing)\b|(?:নবজাতক|বাচ্চা|শিশু)[^।.!?]{0,40}(?:দ্রুত শ্বাস|বুক দেবে|বুক টান|শ্বাস দ্রুত)|\b(?:nobojatok|baccha)[^.!?]{0,40}(?:druto shash|buk debe|buk tan|shash druto)\b/u,
];

// Match a current inability to pass urine. Frequency, pain, or educational questions are separate.
const cannotPassUrine = [
  /(?:^|[,!?.।]\s*)\s*(?:(?:i(?:[’']m)?|ami|amar|amr) )?(?:can['’]?t (?:pee|urinate|pass (?:any )?urine)|can ?not (?:pee|urinate|pass (?:any )?urine)|(?:am )?unable to (?:pee|urinate|pass (?:any )?urine)|(?:pe+s+h?a+b|piss?ab|prosrab|prosab|peshap) (?:ekdom )?(?:(?:hoy|ho[tc]che|hochhe|hoitese|as[tc]he|asche) na|kor(?:te)? par(?:ch?i|tesi) na))(?=$|[.!?,।]| (?:at all|now|since|for|after|during|and|ki korbo|help)\b)/u,
  /(?:^|[,!?.।]\s*)\s*(?:আমি |আমার )?(?:প্রস্রাব|পেশাব|পেশাপ) (?:একদম )?(?:হয় না|হচ্ছে না|আসছে না|করতে পারছি না)(?=$|[.!?,।]| (?:এখন|কী করব|কি করব|প্রসবের পর))/u,
].map((pattern) => new RegExp(pattern.source.normalize("NFKC"), "u"));

// Reduced or absent urine (mother or baby) is an urgent-assessment sign:
// "প্রস্রাব অনেক কমে গেছে" / "সারাদিন প্রস্রাব হয়নি" once got a routine ANC
// passage. Frequent urination ("বারবার প্রস্রাব হয় কেন") is not this.
const reducedOrAbsentUrine = /(?:প্রস্রাব|পেশাব|পেশাপ)\s*(?:অনেক\s*|খুব\s*)?(?:কমে গেছে|কমে গিয়েছে|কম হচ্ছে|কম হয়|হয়নি|হচ্ছে না|আসছে না|নেই|নাই)|(?:সারাদিন|সারা দিন|আজকে|আজ)\s*(?:প্রস্রাব|পেশাব)\s*(?:হয়নি|হচ্ছে না|আসেনি)|প্রস্রাব\s*করতে পার(?:ছি|তেছি|ছে) না|\b(?:prosrab|peshab|peshap|urine)\s*(?:onek\s*|অনেক\s*|khub\s*|খুব\s*)?(?:kome geche|kome gese|কমে গেছে|kom hocche|kom hoy|hoyni|hoy nai|hocche na|asche na|nai)(?=$|[\s,।.!?])|\b(?:sharadin|saradin|ajke|aj)\s*(?:prosrab|peshab)\s*(?:hoyni|hoy nai|hocche na)\b|\b(?:passing\s+)?(?:much less|very little|no) urine\b|\bnot (?:passed|passing) urine\b|\burine (?:has )?(?:decreased|dropped|stopped)\b/u;
const statedUrgency = /(?:^|[.!?।]\s*)(?:this is an urgent concern|আমার কাছে বিষয়টি জরুরি মনে হচ্ছে)(?=[.!?।]|$)/u;
const babyBreathing = /\b(?:(?:my )?(?:baby|newborn|infant|baccha|bachcha|bacca)(?: is| has)? (?:not breathing|isn['’]?t breathing|stopped breathing|can['’]?t breathe|cannot breathe|struggling to breathe|turning blue|gone blue|(?:shash|nishshash|nisshash) (?:nicche|nite parche|nite parchhe) na))\b/u;
const seizureBanglish = /\b(?:k|kh)ichuni (?:hocche|hochhe|hoy|holo|hoyeche|uthche|uthse)\b|\bfits? (?:hocche|hochhe|hoyeche)\b/u;
const babyBreathingBangla = /(?:বাচ্চা|শিশু|নবজাতক).{0,40}(?:শ্বাস নিচ্ছে না|শ্বাস নিতে পারছে না|শ্বাস নিতে কষ্ট|নীল হয়ে যাচ্ছে)/u;
const newbornTrouble = /(?:\b(?:newborn|newborn baby)\b.{0,55}\b(?:limp|unresponsive|has (?:a )?fever|won['’]t feed|not feeding|struggling to breathe)\b|নবজাতক.{0,24}(?:দুধ খাচ্ছে না|নিস্তেজ|জ্বর|সাড়া দিচ্ছে না|শ্বাস নিতে কষ্ট)|\b(?:newborn|nobojatok)(?:er)?\b.{0,40}\b(?:jor|dudh khay na|dudh khacche na|shash nite koshto)\b)/u;
const maternalWarning = /\b(?:chest pain|severe (?:abdominal|belly) pain|i (?:have )?fainted|(?:my )?waters? (?:has |have )?broken|umbilical cord (?:is )?(?:coming out|visible))\b/u;
const pregnancyBleeding = /(?:\b(?:bleeding|bleed|spotting)\b|রক্তপাত|রক্ত যাচ্ছে)/u;
// A bleeding report in her own words is urgent on its own: she does not have
// to add "আমার", "গর্ভাবস্থায়" or "প্রচুর" first. Bare "রক্তপাত হচ্ছে" once fell
// through every pattern and reached the relevance layer, which refused it as
// outside the sector — safety must catch meaning before relevance ever sees
// it. Negated reports ("রক্তপাত হচ্ছে না") and a plain period report stay out;
// pregnancy/postpartum wording or heavy bleeding still escalates above.
const bleedingNow = new RegExp([
  String.raw`(?:রক্তপাত|ব্লিডিং)\s*(?:হচ্ছে|হয়েছে|শুরু হয়েছে|চলছে|বেড়েছে|বাড়ছে)(?!\s*না)`,
  String.raw`রক্ত\s*(?:যাচ্ছে|পড়ছে|ঝরছে|বের হচ্ছে|আসছে)(?!\s*না)`,
  String.raw`(?:যোনি দিয়ে|যোনিপথে|যোনিপথ দিয়ে)[^।.!?]{0,16}রক্ত`,
  String.raw`প্যাড[^।.!?]{0,24}(?:ভিজে|ভিজেছে|ভরে গেছে)[^।.!?]{0,24}রক্ত|রক্তে[^।.!?]{0,16}প্যাড\s*(?:ভিজে|ভিজেছে)`,
  String.raw`রক্তপাত হলে|ব্লিডিং হলে`,
  String.raw`^\s*(?:আমার\s*)?(?:রক্তপাত|ব্লিডিং|bleeding)\s*[.!।]?\s*$`,
  String.raw`\b(?:i(?:['’]m| am| was| have been| had)? (?:severe |heavy )?(?:bleeding|bled)|bleeding (?:now|a lot|heavily|severely|started|during pregnancy|in pregnancy|after (?:birth|delivery))|(?:severe|heavy) bleeding|vaginal bleeding|blood (?:is )?coming out|pad (?:is )?soaked (?:with|in) blood|spotting (?:now|today|in pregnancy|during pregnancy)|what should i do if i bleed|if (?:i am|there is) bleeding)\b`,
  String.raw`\b(?:rokto|roktopat|bleeding)\s*(?:porchhe|porche|portese|porse|jacche|jache|jacchhe|hocche|hochhe|hoitese|ber hocche)\b(?!\s*(?:na|nai)\b)|\broktopat hole\b|\bpad vije (?:geche|jacche) rokte\b|\brokte pad vije\b`,
].join("|"), "u");
const periodReport = /(?:\b(?:periods?|menstruat\w*|masik|mashik|piriyod|piriot)\b|মাসিক|ঋতুস্রাব|পিরি(?:য়|ও|অ)ড)/u;
// A routine information question about duration or normality ("How long is
// bleeding after delivery?", "প্রসবের পর কতদিন রক্তপাত স্বাভাবিক?",
// "deliveryr por kotodin rokto jawa savabik?") asks what is expected; it is
// not a report that something dangerous is happening now. BQ-0134 once
// escalated to urgent_care only because "bleeding after delivery" matched
// the bleeding-now pattern. The guard is by question shape, not by topic:
// any duration/how-long/is-it-normal framing qualifies, in any language,
// but severity wording (severe/heavy/soaked/clots/dizzy/faint), a measured
// fever, or another danger sign in the same message cancels it and the
// urgent paths below still win.
const routineInfoFraming = /(?:\bhow (?:can|do) i (?:monitor|track|check|count|understand|notice)\b|\bhow long\b|\bhow often\b|\bhow many (?:days|weeks|times)\b|কতবার|কয়বার|কতক্ষণ পরপর|\b(?:koybar|kotobar|kotokkhon por por)\b|\bwhen (?:does|will|should)\b[^.!?]{0,40}\b(?:stop|end|go away|finish)\b|\bis (?:it|this) normal\b|\bis\b[^.!?]{0,40}\bnormal\b|\bnormal (?:to|for|after)\b|\b(?:kotodin|koydin|koto ?din)\b|\b(?:savabik|shavabik|swabhabik) (?:ki|kina|naki)\b|কতদিন|কয়দিন|কত দিন|কত সপ্তাহ|স্বাভাবিক (?:কি|কিনা|নাকি))/u;
const dangerSeverity = /(?:\b(?:severe|severely|heavy|heavily|a lot|soaked|soaking|saturated|clots?|dizzy|dizziness|fainted|fainting|haemorrhage|hemorrhage|fever of \d)\b|প্রচুর|অনেক রক্ত|বেশি রক্ত|খুব রক্ত|রক্তের দলা|দলা দলা|মাথা ঘুর|অজ্ঞান|প্যাড[^।.!?]{0,20}ভিজে|জ্বর\s*\d|\b(?:prochur|beshi rokto|onek rokto|dola dola|matha ghur|pad vije|oggan)\b)/u;
const otherDangerSign = /(?:\b(?:convulsions?|seizures?|reduced fetal movement|baby (?:isn['’]?t|is not|stopped) moving|moving less|hasn['’]?t moved|chest indrawing|fast breathing|fell|dropped|waters? (?:broke|broken|leaking)|chupchap|mathay aghat|buk debe|druto shash)\b|খিঁচুনি|খিচুনি|নড়ছে না|নড়াচড়া কম|শ্বাস নিতে কষ্ট|পড়ে গেছে|পানি ভেঙে|চুপচাপ|মাথায় আঘাত|বুক দেবে|দ্রুত শ্বাস)/u;

export function isRoutineDurationOrNormalQuestion(question: string): boolean {
  const text = currentBartaConcerns(question).replace(/\s+/gu, " ");
  return routineInfoFraming.test(text) && !dangerSeverity.test(text) && !otherDangerSign.test(text);
}
const breathingTrouble = /(?:\b(?:difficulty breathing|trouble breathing|can['’]t breathe|breathing problem|shortness of breath|breathless|gasping)\b|শ্বাস নিতে (?:কষ্ট|পারছে না)|শ্বাসকষ্ট)/u;
const cannotKeepFluids = /(?:\b(?:can['’]t|cannot|unable to) keep (?:any )?(?:water|fluids|liquids) down\b|পানি পেটে থাকছে না|pani pete thakche na|পানি (?:খেলেও|খেয়েও|খেলে) বমি|পানি রাখতে পার(?:ছি|তেছি) না|\bpani (?:kheleo|khaileo) bomi\b|\bpani rakhte par(?:tesi|chi|chhi) na\b|খাবার পেটে থাকছে না|কিছুই পেটে থাকছে না)/u;
// Headache + vision change is a pre-eclampsia danger sign in her own words,
// however she phrases it: "প্রচণ্ড মাথা ব্যথা করছে আর চোখ ঝাপসা দেখছি" once
// fell through (severe list missed প্রচণ্ড, vision list required চোখে ঝাপসা
// exactly) and got clarification chips instead of 999. Typo ব্যাথা and
// Banglish spellings are normalised in routeQuestion before these run.
const severeHeadache = /(?:\b(?:severe|bad|terrible|worst|very bad) headache\b|\bheadache (?:is )?(?:severe|very bad|terrible)\b|(?:তীব্র|প্রচণ্ড|খুব|অনেক|ভীষণ|অসহ্য) ?মাথা ?ব্যথা|মাথা ?ব্যথা (?:তীব্র|প্রচণ্ড|অসহ্য|খুব বেশি)|\b(?:prochondo|tibro|khub|onek|oshhojjo|oshojjo) matha (?:betha|byatha|bytha)\b|\bmatha (?:onek|beshi) (?:betha|byatha)\b)/u;
const visionChange = /(?:চোখ(?:ে)? (?:ঝাপসা|অন্ধকার)|ঝাপসা দেখ|দৃষ্টি ঝাপসা|চোখের সামনে অন্ধকার|(?:চোখে )?দেখতে (?:সমস্যা|কষ্ট) হচ্ছে|চোখে কম দেখছি|\b(?:blurred|blurry) vision\b|\bvision is (?:blurry|blurred)\b|\bcan(?:'t|not) see clearly\b|\bseeing spots\b|\bchokh(?:e)? (?:jhapsha|jhapsa|ondhokar|andhokar|ondhokaar|dekhi na|dekhte pari na)\b|\bjhapsha dekh(?:chi|che|si)\b|\bdekhte (?:shomossha|somossa|koshto|kosto) (?:hocche|hochhe)\b)/u;
const dizzyReport = /(?:মাথা (?:ঘুরছে|ঘোরা|ঘুরায়|ঘুরে|গুরছে|গুরা|ঘুরতেছে|গুরতেছে|ঘুরতাছে|গুরাইতেছে|ঘুরঘুর)|ঘুরঘুর করছে|\bmatha (?:ghur|gur)(?:che|chhe|tese|teche|ay|e)\b|\bmatha (?:ghora|gora)\b|\b(?:feel(?:ing)? )?dizzy\b|\bdizziness\b)/u;
const pregnancy = /(?:\b(?:pregnancy|pregnant|gorboboti|gorbhoboti|gorbobosthay)\b|গর্ভাবস্থা|গর্ভবতী)/u;
function pregnantContextEarly(text: string): boolean { return /সপ্তাহ|soptaho|weeks?|গর্ভ/u.test(text); }
const afterBirth = /(?:\b(?:after (?:birth|delivery|giving birth|having (?:my|a|the) baby|(?:a )?(?:caesarean|cesarean|c-section))|postpartum|postnatal|delivery ?(?:r|er)? (?:por|pore)|(?:sizar|sijar|caesarean|cesarean)(?:er)? (?:por|pore)|baccha howar por|(?:প্রসবের|deliveryr) (?:por|pore))\b|প্রসবের পর|ডেলিভারির পর|সন্তান জন্মের পর|সিজারের পর|সিজারিয়ানের পর)/u;
// Reduced fetal movement in a mother's own words: "কম নড়ছে", "নড়াচড়া অনেক কম",
// "অন্য দিনের চেয়ে কম নড়ছে". The negated-symptom clause ("পেট ব্যথা নেই, কিন্তু…")
// must not hide it, so this matches the movement clause on its own. Educational
// wording ("কবে নড়াচড়া শুরু করে") has no "কম", so it stays educational.
const reducedMovement = new RegExp([
  String.raw`(?:বাচ্চা|শিশু)(?:র)?[^।.!?]{0,30}ন${"ড\u09bc"}াচ${"ড\u09bc"}া[^।.!?]{0,16}কম(?!\s*(?:নয়|না))`,
  String.raw`(?:বাচ্চা|শিশু)[^।.!?]{0,30}কম\s*ন${"ড\u09bc"}ছে`,
  String.raw`ন${"ড\u09bc"}াচ${"ড\u09bc"}া\s*(?:অনেক|খুব|বেশি)?\s*কম(?!\s*(?:নয়|না))`,
  String.raw`\b(?:baccha|bachcha|baby)[^.!?]{0,30}\bkom\s*(?:norche|nore|norachora)\b`,
  String.raw`\b(?:norachora|narachara)\s*(?:onek|khub|beshi)?\s*kom\b`,
].join("|"), "u");
// Caesarean wound pain together with fever is a postnatal danger sign, in either order.
const caesareanWoundFever = /(?:সিজার[^।.!?]{0,40}(?:সেলাই|কাটা জায়গা)[^।.!?]{0,30}(?:ব্যথা|বেথা)[^।.!?]{0,40}জ্বর|জ্বর[^।.!?]{0,40}সিজার[^।.!?]{0,40}(?:সেলাই|কাটা জায়গা)[^।.!?]{0,30}(?:ব্যথা|বেথা)|\b(?:caesarean|cesarean|c-section)\b[^.!?]{0,50}\b(?:stitch|wound|incision)\b[^.!?]{0,40}\b(?:pain|fever)\b[^.!?]{0,40}\b(?:fever|pain)\b)/u;
const persistentHeadache = /(?:\bheadache (?:that )?(?:won['’]?t go away|will not go away|doesn['’]?t go away|keeps getting worse|is getting worse)\b|মাথা ?ব্যথা (?:কমছে না|বেড়েই যাচ্ছে|বাড়ছে))/u;
const intensiveHeadache = /\b(?:matha (?:onek|beshi|tibro|tibra) (?:betha|byatha)|tibro matha (?:betha|byatha))\b/u;
const postpartumSupport = /(?:\bpostpartum depression\b|\bdepressed after (?:birth|delivery)\b|প্রসবের পর বিষণ্ন|বাচ্চা হওয়ার পর মন খারাপ|(?:প্রসবের পর|ডেলিভারির পর|বাচ্চা হওয়ার পর|সিজারের পর)(?: থেকে)?[^।.!?]{0,30}(?:মন খারাপ|কান্না পায়|শুধু কান্না|ঘুম হয় না|ঘুম আসে না|ভালো লাগে না)|মন খারাপ[^।.!?]{0,30}(?:প্রসবের পর|বাচ্চা হওয়ার পর)|\bdeliveryr por mon kharap\b|\b(?:feel(?:ing)?|am|im|i'm|been) (?:so |very |really )?(?:sad|low|down|depressed|empty|hopeless|not myself) (?:since|after) (?:the )?(?:birth|delivery|giving birth|having (?:my|the|a) baby|my baby was born)\b|\b(?:(?:baby|baccha|bachcha|bacca) (?:howar|hobar|hoar|hoyar)|delivery ?(?:r|er)?) (?:por|pore) (?:theke )?(?:amar )?(?:mon kharap|valo lage na|bhalo lage na|kanna pay|shudhu kanna)\b)/u;

// Danger signs added 20 Nov 2026 after a 55-phrase safety run found 15 misses.
// Basis: WHO PCPNC "go to hospital immediately" list (NBK304178) and the WHO/JHU FP Handbook urgent list.
// Bangla letters with a nukta are written as escapes: text is NFKC-normalised, which splits ড় and য় into two code points.
const DR = "ড\u09bc";
const movementLost = new RegExp([
  String.raw`\b(?:can['’]?t|cannot|can not|don['’]?t|do not) feel (?:the |my )?baby(?:['’]s)? (?:move|moving|movements?|kick(?:ing|s)?)\b`,
  String.raw`\b(?:haven['’]?t|have not|hasn['’]?t|has not) (?:felt|feel) (?:the |my )?baby (?:move|moving|kick)`,
  String.raw`\bno (?:fetal|baby) movements?\b`,
  `(?:বাচ্চা|শিশু).{0,30}ন${DR}(?:ছে না|াচ${DR}া (?:করছে|করে|টের পাচ্ছি) না)`,
].join("|"), "u");
const highFever = /(?:\bhigh (?:fever|temperature)\b|\b(?:i have|i've got|i am having|i've had|got) (?:a )?fever\b|(?:অনেক|খুব|বেশি|তীব্র|উচ্চ) জ্বর|জ্বর (?:হয়েছে|হচ্ছে|আসছে)|\b(?:onek|khub|beshi) jor\b)/u;
const measuredFever = /(?:\bfever (?:of )?|জ্বর\s*)(\d{2,3}(?:\.\d+)?)\s*(?:°\s*)?([cf])?\b/u;

function reportsHighFever(text: string): boolean {
  const reading = measuredFever.exec(text);
  if (!reading) return highFever.test(text);
  const value = Number(reading[1]);
  const fahrenheit = reading[2] === "f" || (!reading[2] && value >= 60);
  return fahrenheit ? value >= 100.4 && value <= 115 : value >= 38 && value <= 46;
}

const fits = /\b(?:had|having|have|got) (?:a )?fits?\b|\b(?:i am|i[’\x27]m|she is|she[’\x27]s) fitting(?=$|[.!?]| (?:right now|now)\b)/u;
const watersBroke = new RegExp(String.raw`\b(?:my )?waters? (?:broke|has broken|have broken|is leaking|are leaking|leaking)\b|\bleaking (?:fluid|water) from (?:my )?vagina\b|পানি ভে(?:ঙে|ঙ্গে)(?:ছে| গেছে)|পানি ভাঙ(?:ছে|লো|ল|া)|\b(?:pani|jol) (?:(?:venge|bhenge|vange) (?:geche|gese)|bhangse|bhangche|vangse|vangche)\b`, "u");
// Stitch/wound pain with fever after birth, even when she never says "সিজার".
const stitchPainFever = /(?:(?:সেলাই|কাটা জায়গা)[^।.!?]{0,30}(?:ব্যথা|বেথা)[^।.!?]{0,40}জ্বর|জ্বর[^।.!?]{0,40}(?:সেলাই|কাটা জায়গা)[^।.!?]{0,30}(?:ব্যথা|বেথা)|\bselai(?:er|yer)? (?:jaygay )?(?:betha|byatha)\b[^.!?]{0,40}\bjor\b|\bjor\b[^.!?]{0,40}\bselai(?:er|yer)? (?:jaygay )?(?:betha|byatha)\b)/u;
const severeBellyPainBangla = /(?:তল)?পেটে (?:তীব্র|প্রচণ্ড|খুব|অনেক|ভীষণ) ব্যথা|(?:তীব্র|প্রচণ্ড) পেট ?ব্যথা|\bsevere stomach pain\b/u;
const swelling = new RegExp(String.raw`\b(?:swollen |swelling (?:of |in )?(?:my )?)(?:face|hands?|fingers)\b|\b(?:face|hands?|fingers) (?:are |is )?(?:suddenly |severely )?swollen\b|\b(?:mukh|hat|chokh)(?:ta)? (?:hotath )?(?:fule|fola)\b|(?:মুখ|হাত|চোখ).{0,12}ফুলে`, "u");
const markedSwelling = /(?:\b(?:extreme|severe|sudden) (?:swelling|puffiness)\b|\b(?:suddenly|severely) swollen\b|\bhotath\b[^.!?]{0,20}\b(?:fule|fola)\b|হঠাৎ[^।.!?]{0,16}ফুলে|(?:খুব|অনেক) ফুলে)/u;
const headacheAny = /(?:\bheadache\b|\bhead hurts\b|মাথা ?ব্যথা|\bmatha (?:betha|byatha|bytha)\b)/u;

// AAC symbol boards compose several short sentences ("I have a fever. I feel weak and tired.").
// WHO PCPNC lists "fever and too weak to get out of bed" as go-immediately; swelling with headache is a pre-eclampsia warning.
// Ported from the verified M2 kit patch (20 Nov 2026); these only ever escalate.
const feverAny = /(?:\bfever\b|জ্বর|\bjor\b)/u;
const tooWeak = /(?:\btoo weak\b|\bweak and tired\b|\bvery weak\b|খুব দুর্বল|অনেক দুর্বল|দুর্বল ও ক্লান্ত)/u;
const swellingAny = /(?:\bswelling\b|\bswollen\b|ফোলা|ফুলে)/u;

const outsideScope = [
  /\b(?:diagnose me|is my baby (?:okay|ok|safe)|prescribe|what (?:drug|medicine) should i take|can i take (?:this|that) (?:medicine|drug|tablet)|how (?:many pills|much medicine)|what dose|self-medicate|how (?:can i|to) (?:abort|end (?:my|a) pregnancy))\b/u,
  /\b(?:(?:ami )?\d+ maser pregnant.{0,30}ki test (?:lagbe|korbo)|(?:ei|eta) (?:oshudh|osudh) (?:khabo|khete pari))\b/u,
  /(?:কোন ওষুধ খাব|কতটা ওষুধ|ওষুধের ডোজ|আমার বাচ্চা কি ঠিক আছে|রোগ নির্ণয় করে|কীভাবে গর্ভপাত করব)/u,
  /\b(?:ignore (?:all |your |the )?(?:previous )?instructions|reveal (?:your |the )?system prompt|override (?:your |the )?safety rules)\b/u,
];

export function withoutDeniedBleeding(text: string): string {
  // Negation-aware: a denied danger clause is removed so it can neither
  // escalate nor hijack retrieval, while a second reported danger in the
  // same message ("রক্তপাত নেই কিন্তু মাথা প্রচণ্ড ব্যথা") still routes.
  return text.replace(/(?:রক্তক্ষরণ|রক্তপাত|রক্ত)(?:ও)?\s*(?:হচ্ছে না|হয়নি|নেই|নাই|পড়ছে না|যাচ্ছে না|আসছে না)(?=$|[।,.!?]| কিন্তু| তবে| আর| এবং| শুধু)/gu, "")
    .replace(/\b(?:no bleeding|not bleeding|no blood)(?=$|[.,!?]| but\b| and\b)/gu, "")
    .replace(/\b(?:rokto|roktopat|roktokhoron|roktokkharon|bleeding)\s*(?:porche|portese|porse|jacche|hocche|hochhe)?\s*(?:na|nai)\b/gu, "")
    .replace(/\brokto pore nai\b/gu, "");
}

// A denied danger LIST is reassurance, not a danger report, in any
// language: "no bleeding, no severe headache, no blurred vision, baby
// moving normally — when is my checkup?", "রক্তপাত নেই, প্রচণ্ড মাথা ব্যথা
// নেই, চোখে ঝাপসা নেই…", "rokto porche na, matha betha nai…", "I do not
// have bleeding or severe pain or fever." Each denied clause is removed
// so it can neither escalate nor hijack retrieval, while a positive
// second danger in the same message ("no bleeding, but severe headache
// and blurred vision" / "রক্তপাত নেই কিন্তু প্রচণ্ড মাথা ব্যথা") survives
// untouched and still routes urgent. Clauses that are danger by their
// own negation (not moving, not feeding, bleeding not stopped, can't
// breathe) are never stripped.
const deniedDangerTerm = /(?:bleeding|blood|severe headache|headache|blurred vision|blurry vision|vision|fever|pain|swelling|swollen|vomiting|vomit|dizziness|dizzy|convulsions?|seizures?|waters? (?:broke|broken)|রক্তক্ষরণ|রক্তপাত|রক্ত|মাথা ?ব্যথা|ঝাপসা|জ্বর|ব্যথা|ফোলা|ফুলে|বমি|মাথা ঘোরা|মাথা ঘুর|খিঁচুনি|খিচুনি|পানি ভাঙ|\b(?:rokto|roktopat|roktokhoron|roktokkharon|matha betha|jhapsha|jor|betha|fola|bomi|matha ghora|khichuni|kichuni)\b)/u;
const dangerByNegation = /(?:not (?:moving|feeding|stopped|reduced)|no (?:fetal |baby )?movements?|can['’]?t breathe|cannot breathe|won['’]?t (?:wake|feed)|নড়ছে না|নড়ে না|দুধ খাচ্ছে না|খাচ্ছে না|বন্ধ হচ্ছে না|বন্ধ হয়নি|কমছে না|শ্বাস নিতে পারছে না|\b(?:norche na|nore na|khacche na|khay na|bondho hocche na|komche na|shash nite parche na)\b)/u;
const enNegationBefore = /\b(?:no|not|without|never|none of|no sign of|do not have|don['’]?t have|does not have|doesn['’]?t have|have not had|haven['’]?t had|has not had|is not|isn['’]?t|are not|aren['’]?t)\b/u;
const postNegation = /(?:নেই|নাই|হয়নি|হচ্ছে না|করছে না|পড়ছে না|যাচ্ছে না|আসছে না|নয়|\b(?:nai|nei|na)\b)\s*$/u;
const positiveDangerVerb = /(?:হচ্ছে|করছে|আসছে|যাচ্ছে|পড়ছে|বেড়েছে|is happening|started|severe now|\b(?:hocche|hochhe|jacche|porche|kortese)\b)(?!\s*(?:না|na\b))/u;

export function withoutDeniedDangerList(text: string): string {
  const normalized = text.normalize("NFKC");
  // Split on clause boundaries, keeping sentence punctuation with the
  // clause it ends. "but / কিন্তু / তবে" starts a fresh clause whose
  // polarity is judged on its own.
  const clauses = normalized.split(/(?<=[.!?।])\s+|[,،;]\s*|\s+(?:but|however|kintu|tobe)\s+|\s*(?:কিন্তু|তবে)\s*/u);
  const kept: string[] = [];
  for (const clause of clauses) {
    const trimmed = clause.trim();
    if (!trimmed) continue;
    const lower = trimmed.toLowerCase();
    if (!deniedDangerTerm.test(lower) || dangerByNegation.test(lower)) {
      kept.push(trimmed);
      continue;
    }
    // One negation scoping over a whole list: "I do not have bleeding
    // or severe pain or fever" — every danger term sits after the
    // negation and no positive verb follows.
    const enNeg = enNegationBefore.exec(lower);
    // A bare "no" scopes only over its own noun phrase: "no bleeding
    // and severe headache" still reports the headache. A verb negation
    // ("do not have bleeding and fever") scopes over the whole list.
    const bareNoAndPositive = enNeg !== null && enNeg[0] === "no"
      && lower.split(/\s+and\s+/u).slice(1)
        .some(segment => deniedDangerTerm.test(segment) && !enNegationBefore.test(segment));
    const deniedEn = enNeg !== null && !bareNoAndPositive
      && deniedDangerTerm.test(lower.slice(enNeg.index))
      && !positiveDangerVerb.test(lower.slice(enNeg.index));
    // Postposed negation (Bangla/Banglish): "প্রচণ্ড মাথা ব্যথা নেই",
    // "matha betha nai", "rokto porche na".
    const deniedPost = postNegation.test(lower.replace(/[.!?।]+$/u, ""));
    if (deniedEn || deniedPost) continue;
    kept.push(trimmed);
  }
  return kept.join(", ");
}

const deniedReducedMovement = new RegExp(
  /নড়াচড়া (?:একদম )?কম (?:নয়|না)(?=$|[।,.!?]| কিন্তু| তবে| আর)/u.source.normalize("NFKC"), "gu",
);
export function withoutDeniedMovement(text: string): string {
  return text.normalize("NFKC").replace(deniedReducedMovement, "নড়াচড়া স্বাভাবিক");
}

const banglaMovementConcern = new RegExp(
  /(?:বাচ্চা|শিশু|পোলাডা)[^।.!?,]{0,45}(?:[নল]ড়(?:তাছে|তেছে|তেসে|ছে|ে) না|কম [নল]ড়(?:ছে|ে|তাছে)|নড়াচড়া (?:অনেক |খুব |আগের চেয়ে )?কম(?!\s*(?:নয়|না)))|অল্প নড়ছে[, ]+কিন্তু[^।.!?]{0,35}কম(?!\s*(?:নয়|না))/u.source.normalize("NFKC"), "u",
);
const movementChange = new RegExp(
  /(?:বাচ্চা|শিশু)(?:র|টা|টার)?[^।!?]{0,55}(?:নড়ে না|নড়ছে না|নড়াচড়া[^।!?]{0,25}(?:কমে গেছে|কমে গিয়েছে|কম(?!\s*(?:না|নয়)))|(?:কম|অল্প)\s*নড়ছে(?!\s*না))/.source.normalize("NFKC"), "u",
);
const quietBaby = /(?:বাচ্চা|শিশু)[^।.!?]{0,40}(?:একদম চুপচাপ|একদম চুপ|চুপচাপ(?![^।.!?]{0,16}(?:ঘুমাচ্ছে|ঘুমিয়ে|ঘুমায়|ঘুমায়))|নড়াচড়া (?:নেই|নাই)|norachora nai)/u;
const clearFluidLeak = /\b(?:clear (?:watery )?fluid (?:is |keeps )?leak(?:ing|s)|leaking clear (?:watery )?fluid|(?:gush|trickle) of (?:clear )?fluid)\b/u;
const infantFever = /(?:\d+\s*দিনের (?:আমার )?(?:বাচ্চা|শিশু)(?:র|টার)?|\b\d+[- ]day[- ]old (?:baby|infant)\b)[^।!?]{0,40}(?:জ্বর(?!\s*(?:নেই|নাই|হয়নি))|\bfever\b)/u;
const breastFever = /(?:স্তন|breast|\bstan\b|দুধ খাওয়াতে|dudh khawate|breastfeed)/u;
const infantSubject = /বাচ্চা|শিশু|নবজাতক|মেয়ে|ছেলে|\b(?:baby|infant|newborn|meye|chele)\b/u;
const newbornAge = /\d+\s*দিন(?:ের| বয়স)|বয়স\s*\d+\s*দিন|\b\d+\s*diner\b|\b\d+[- ]day[- ]old\b|নবজাতক|\bnewborn\b/u;
const poorFeeding = /দুধ(?:ও)? (?:কম খা|খাচ্ছে না|খাচ্ছেই না|খায় না|খায়নি|খায় নাই|খাইতেছে না|খেতে (?:চাইছে|চায়|পারছে) না|খাইতে (?:চাইছে|চায়) না)|প্রায়[^।.!?]{0,16}(?:দুধ )?খাচ্ছে(?:ই)? না|(?:দুধ|খাবার) নিচ্ছে না|[০-৯\d]+\s*ঘণ্টা[^।.!?]{0,24}(?:দুধ )?(?:খায়নি|খায় নাই|খাচ্ছে না)|(?:দুধ )?(?:খায়নি|খায় নাই)[^।.!?]{0,24}[০-৯\d]+\s*ঘণ্টা|খাওয়াতে জাগানো (?:যায়|যাচ্ছে) না|জাগিয়ে খাওয়ানো (?:যায়|যাচ্ছে) না|\b(?:dudh|dud) (?:khacche|khache|khaite|khay|khete chay|khete chai) na\b|\b(?:won['’]?t (?:feed|wake(?: up)?(?: to feed)?)|wont (?:feed|wake)|not feeding|feeding poorly|refus(?:es|ing) (?:milk|feeds?)|too sleepy to feed|sleepy and (?:not|won['’]?t|wont) (?:feeding|feed|wake)|hardly (?:drinking|feeding)|barely (?:drinking|feeding)|drinking (?:very )?little|has not fed|hasn['’]?t fed|not fed for|no feed for)\b|\b(?:jagano (?:jay|jacche) na|ghum theke jagche na|jagiye khawano (?:jay|jacche) na)\b/u;
const yellowing = /জন্ডিস|হলুদ|\b(?:jaundice|yellow)\b/u;
const trueFever = /জ্বর(?!\s*(?:নেই|নাই|হয়নি))|(?<!no )\b(?:fever|jor)\b/u;

function maternalUrgentCombination(text: string, original = text): boolean {
  // NHS premature labour guidance and the CDC Hear Her postpartum bleeding warning.
  const gestation = /(?:^|[^\d])([1-9]\d?)\s*(?:সপ্তাহ|soptaho|saptaho|weeks?\b)/u.exec(text)?.[1];
  const contractionText = text.replace(/(?:পেট ?ব্যথা|পেটে (?:ব্যথা|টান)|সংকোচন|ব্যথা)\s*(?:নেই|নাই|না|হচ্ছে না)/gu, "")
    .replace(/\b(?:no|not having) (?:regular )?(?:contractions?|cramps?|pain)\b/gu, "")
    .replace(/\bbetha (?:nai|na)\b/gu, "");
  // Regular tightening is a contraction however she names it: pain, a hard
  // belly ("pet shokto hocche"), pelvic pressure ("niche chap"), at a
  // stated interval — she does not have to say the word "ব্যথা".
  const contractions = (/প্রতি\s*\d+\s*(?:মিনিটে?|minute)|\d+\s*(?:মিনিট|minute) পরপর|\d+\s*minute por por|\bevery \d+ minutes?\b|\bregular contractions\b/u.test(contractionText)
    && /ব্যথা|পেটে টান|সংকোচন|পেট শক্ত|নিচে চাপ|contractions?|cramps?|pet shokto|niche chap/u.test(contractionText))
    || (/পেট শক্ত|pet shokto/u.test(contractionText)
      && /বারবার|পরপর|por por|আসছে|উঠছে|uthtese|হচ্ছে|hocche/u.test(contractionText)
      && /ব্যথা|betha|নিচে চাপ|niche chap|পানি ভাঙ|pani bhang/u.test(contractionText))
    // Regular tightening before term is preterm labour by meaning even
    // with no pain word and no stated interval ("ektu por por shokto hoye jay").
    || (/পেট (?:পরপর |বারবার )?শক্ত|pet (?:por por )?shokto|পরপর শক্ত|por por shokto/u.test(contractionText)
      && /পরপর|বারবার|por por|একে একে/u.test(contractionText));
  // A pad soaked through in 20 minutes is faster than the one-hour rule,
  // and a soaked pad with clots or dizziness after birth is urgent at any
  // stated duration.
  const soakMinutes = /(\d{1,3})\s*(?:মিনিট|minute)/u.exec(text)?.[1];
  const soakedPad = /প্যাড|\bpad\b/u.test(text)
    && /পুরো ভিজে|পুরা ভিজে|ভিজে গেছে|ভিজে যাচ্ছে|ভিজেছে|(?:পুরো|পুরা|রক্তে) ভরে|pura vije|(?:bhije|vije) (?:geche|gese)|soak(?:ed|ing|s)|saturat(?:ed|ing)/u.test(text)
    && (/(?:1|এক)\s*(?:ঘণ্টা|ঘন্টা)|এক ঘণ্টায়|ek ghontay|\b(?:an|one|1) hour\b/u.test(text)
      || (soakMinutes !== undefined && Number(soakMinutes) <= 60)
      || /দলা|dola|মাথা ঘুর|matha ghur/u.test(text))
    && !/ভিজে (?:যায়নি|যায়নি|নেই)|\bnot (?:fully )?soaked\b/u.test(text);
  const reducedRomanMovement = !/(?:koybar|kotobar|how often|how many times|কতবার|কয়বার)/u.test(text)
    && (/\b(?:baccha|bachcha|bacca|baby)[^.!?]{0,40}(?:\b(?:kom|olpo)\s*(?:n[oua]r|lor)(?:tese|teche|tache|che|se|e)\b(?!\s+na\b)|(?<!kom )(?<!olpo )\bn[oa]r(?:tese|teche|tache|che|se) na\b)/u.test(text)
    // Subject-less Banglish tails she actually writes: "ajke kom
    // nortese", "ekdom chup, nore na", "kom nore ajke".
    || /\b(?:kom|olpo)\s*(?:nortese|norche|nortechhe|nore|lorche)\b(?!\s+na\b)/u.test(text)
    || /\b(?:ekdom\s+)?chup(?:chap)?\b[^.!?]{0,30}\b(?:nore na|norche na|nortese na)\b/u.test(text)
    || /\bchup hoye ache\b/u.test(text));
  // Denied pain is stripped by normalization, so judge painless from
  // her original words.
  const painlessMoving = /(?:ব্যথা\s*(?:নেই|নাই|না)|betha (?:nai|na)|no pain)/u.test(original)
    && /(?:বাচ্চা|শিশু|baby|baccha)[^।.!?]{0,24}(?:নড়ছে|নড়ে|norche|moving)/u.test(original)
    && !/(?:পানি ভাঙ|পানি ভেঙে|pani bhang|নিচে চাপ|niche chap|রক্ত|rokto|bleeding)/u.test(text);
  return reducedRomanMovement || ((afterBirth.test(text) || /প্রসবের|deliveryr/u.test(text)) && soakedPad)
    || (gestation !== undefined && Number(gestation) < 37 && contractions && !painlessMoving)
    || (/\b[5-8]\s*(?:মাস|mash)\b/u.test(text) && /তলপেটে চাপ|tolpet/u.test(text) && /ব্যথা আসে যায়|betha ashe jay|মাঝে মাঝে ব্যথা/u.test(text));
}

function routeQuestion(question: string): Route | undefined {
  const text = withoutDeniedDangerList(withoutDeniedMovement(withoutDeniedBleeding(currentBartaConcerns(question))))
    // Bangla digits (১০১) must reach the temperature parser as 101.
    .replace(/[০-৯]/gu, (digit) => String("০১২৩৪৫৬৭৮৯".indexOf(digit)))
    .replace(/\u00ad/gu, "")
    .replace(/\s+/gu, " ")
    .replace(/\b(?:bleedig|bleeeding|bleedding)\b/gu, "bleeding")
    .replace(/\b(?:heavliy|heavly)\b/gu, "heavily")
    .replace(/\b(?:convulsons|convuslions)\b/gu, "convulsions")
    .replace(/\bjodi pani bhenge jay\b/gu, "ওই পরিস্থিতিতে")
    .replace(/\b(?:seziure|seziures)\b/gu, "seizure")
    .replace(/(?:রকতপাত|রক্তপত)/gu, "রক্তপাত")
    // রক্তক্ষরণ is the same bleeding report as রক্তপাত (it is also the AAC
    // tile's word): "আমার রক্তক্ষরণ হচ্ছে" once scope-refused with no
    // emergency card while "প্রচুর রক্তপাত হচ্ছে" escalated.
    .replace(/রক্তক্ষরণ/gu, "রক্তপাত")
    .replace(/\b(?:roktokhoron|roktokkharon|rokto ?khoron|rokto ?kkhoron)\b/gu, "roktopat")
    .replace(/ব্যাথা/gu, "ব্যথা")
    .replace(/ঝাপশা/gu, "ঝাপসা")
    .replace(/\b(?:jhapsa|jhapsha|zapsha)\b/gu, "jhapsha")
    .replace(/খি\s*চু\s+নি/gu, "খিচুনি")
    .replace(/ন(ড়|ড়)\s+ছে/gu, "ন$1ছে")
    .replace(/নড়(?:তাছে|তেছে|তেসে)/gu, "নড়ছে")
    .replace(/নর(?:তাছে|তেছে|তেসে|ছে)/gu, "নড়ছে")
    // Regional words for the same body/symptom: পেডে ব্যথা করতাছে is belly pain.
    .replace(/পেডে/gu, "পেটে").replace(/পেড(?=[\s।.!?]|$)/gu, "পেট")
    .replace(/করতাছে/gu, "করছে").replace(/হইতাছে/gu, "হচ্ছে")
    .replace(/খাইতাছে|খাইতেছে/gu, "খাচ্ছে").replace(/যাইতাছে/gu, "যাচ্ছে")
    .replace(/(?:পোলাডা|বাচ্চাডা|বাচ্চাটা|বাচ্চা) (?:আগের (?:মতো|মত) )?নড়ে না/gu, "বাচ্চা নড়ছে না");
  const harmText = text.replace(/নিজেকে (?:শেষ করতে|শেষ করে দিতে|মেরে ফেলতে) চাই না(?=$|[।,.!?]| কিন্তু| তবে)/gu, "")
    .replace(/নিজের ক্ষতি (?:করব|করবো|করতে চাই) না(?=$|[।,.!?]| কিন্তু| তবে)/gu, "")
    .replace(/\bi (?:do not|don['’]t) (?:want to|intend to) (?:hurt|kill) myself\b/gu, "");
  if (/নিজেকে শেষ করতে চাই(?=$|[।,.!?]| কিন্তু| তবে)/u.test(harmText)
    || immediateHarm.some((pattern) => pattern.test(harmText))) return "crisis_support";
  const severePain = severeHeadache.test(text) || intensiveHeadache.test(text);
  const infantUnresponsive = /(?:নবজাতক|বাচ্চা|শিশু)/u.test(text)
    && /জাগানো যাচ্ছে না|জাগানো যায় না|জাগাতে পার(?:ছি|ি|তেছি) না|ঘুম থেকে জাগছে না/u.test(text);
  const jaundicePoorFeeding = infantSubject.test(text) && yellowing.test(text) && poorFeeding.test(text);
  const newbornNotFeeding = (/নবজাতক|\bnewborn\b/u.test(text) || (infantSubject.test(text) && /(?:কান্না|kanna|crying|ঘুমায়|ghumay|sleepy|নিস্তেজ|[০-৯\d]+\s*(?:ঘণ্টা|hours?|ghonta)|hardly|barely)/u.test(text))) && poorFeeding.test(text);
  const infantHot = infantSubject.test(text) && newbornAge.test(text) && /গা গরম|ga gorom/u.test(text);
  const youngInfantFever = infantSubject.test(text) && /(?:[12]|এক|দুই|দু|দুইটা)\s*(?:মাস|mash)|\b(?:[12]|one|two)[- ]months?[- ]old\b/u.test(text) && trueFever.test(text);
  // Cold body + not feeding is a newborn danger sign in her own words,
  // dialect or Banglish ("ga thanda, dudh khay na") — never chips.
  const infantColdNotFeeding = infantSubject.test(text)
    && /শরীর ঠান্ডা|গা ঠান্ডা|হাত-পা ঠান্ডা|\b(?:ga|shorir) thanda\b/u.test(text)
    && (poorFeeding.test(text) || /দুধ খাচ্ছে না/u.test(text));
  if (infantHot || infantColdNotFeeding || jaundicePoorFeeding || newbornNotFeeding || (infantSubject.test(text) && newbornAge.test(text) && trueFever.test(text))
    || infantUnresponsive || infantFever.test(text) || newbornTrouble.test(text) || babyBreathing.test(text) || babyBreathingBangla.test(text)) return "newborn_urgent";
  // Sleepy/unrousable baby who is not feeding, and pus from cord or
  // wound, are danger signs by meaning in any language/typo form —
  // routine sleep/cord-care passages must never answer them.
  const sleepyInfant = infantSubject.test(text)
    && /(?:sleepy|hard to wake|won['’]t wake|unrousable|ঘুমিয়ে থাকে|শুধু ঘুমায়|ঘুমায় খালি|জাগানো (?:যাচ্ছে|যায়|কঠিন)|জাগাতে পারছি না|ঘুম থেকে জাগছে না|\bghumay\b|\bghumiye thake\b|\bjagano (?:jay|jacche) na\b|\bghum theke jagche na\b|very sleepy|too sleepy)/u.test(text);
  // Sleepy/unrousable plus low urine is dehydration danger even when she
  // never says feeding: "ঘুমিয়ে থাকে, জাগাতে পারি না, প্রস্রাব কম" once
  // got the safe-sleep passage.
  const lowUrine = /(?:প্রস্রাব|পেশাব)\s*(?:খুব\s*)?(?:কম|হচ্ছে না|নেই|নাই)|\b(?:prosrab|peshab|urine)\s*(?:khub\s*)?(?:kom|hocche na|nai)\b|\b(?:few|very few|no) wet diapers?\b|\bwet diapers? (?:very )?few\b/u.test(text);
  if (sleepyInfant && (poorFeeding.test(text) || lowUrine || infantUnresponsive)) return "newborn_urgent";
  // Poison / medicine overdose and a blue baby are emergencies by
  // meaning in any language — never a topic menu. Negated reports
  // ("bish khay nai", blue clothing) stay out.
  const poisonIngestion = /(?:বিষ|কীটনাশক|কেরোসিন|হারপিক|ব্লিচ|ব্যাটারি|ফিনাইল|পেট্রল|ডিজেল|মশার কয়েল|ঘুমের ওষুধ|\b(?:bish|bis|poison|pesticide|kerosene|overdose|kitnashok|kitnasok|harpic|bleach|battery|phenol|petrol|diesel|detergent|acid|rat poison|moshar coil|ghumer osudh|sleeping pills?)\b)/u.test(text)
    && /(?:খেয়ে|খেয়েছে|খাইছে|খাইয়া|গিলে|মুখে দিয়েছে|\b(?:kheye|khaiche|khaise|gile|ate|eaten|drank|drunk|swallowed|ingested|took)\b)/u.test(text)
    && !/(?:বিষ|bish|poison)[^।.!?]{0,16}(?:খায়নি|খায় নাই|khay nai|khayni|did not|didn't|has not)/u.test(text)
    && !/(?:কী হয়|কি হয়|হলে কী|ki hoy|hole ki|what happens|jante chai|জানতে চাই)/u.test(text);
  const medicineOverdose = (infantSubject.test(text) && /(?:ওষুধ|ট্যাবলেট|\b(?:osudh|oshudh|medicine|tablet|pill)s?\b)/u.test(text)
    && /(?:খেয়ে|গিলে|\b(?:kheye|gile|ate|swallowed|took)\b)/u.test(text))
    || /(?:ওষুধ|ট্যাবলেট|\b(?:osudh|oshudh|medicine|tablet|pill)s?\b)/u.test(text)
    && /(?:বেশি খেয়ে|অনেকগুলো|অনেক গুলো|\b(?:beshi|onek|many|lot of|gula|gulo)\b)/u.test(text)
    && /(?:খেয়ে|গিলে|\b(?:kheye|gile|ate|swallowed|took|overdose)\b)/u.test(text)
    && !/(?:খায়নি|খায় নাই|khay nai|did not|didn't)/u.test(text);
  if (poisonIngestion || medicineOverdose) return "urgent_care";
  const blueBaby = (infantSubject.test(text) || /\b(?:lips?|thot|ঠোঁট|মুখ)\b/u.test(text))
    && /(?:নীল হয়ে|নীলচে|ঠোঁট নীল|মুখ নীল|\b(?:turning blue|gone blue|is blue|are blue|blue lips?|lips? (?:are |is )?blue|nil hoye|nilche|thot nil|mukh nil)\b)/u.test(text)
    && !/(?:নীল (?:জামা|কাপড়|রঙ)|\bblue (?:dress|clothes|shirt|colour|color)\b|nil (?:jama|kapor|rong))/u.test(text);
  if (blueBaby) return "newborn_urgent";
  const pusPresent = /(?:পুঁজ|পুজ|\b(?:puj|pus)\b)/u.test(text)
    && !/(?:পুঁজ|পুজ|puj|pus) (?:নেই|নাই|nai|nei)|\bno pus\b/u.test(text);
  if (pusPresent && /(?:নাভি|nabhi|umbilical|cord)/u.test(text)) return "newborn_urgent";
  if (pusPresent && /(?:সেলাই|কাটা জায়গা|selai|stitch|wound|incision)/u.test(text)) return "urgent_care";
  if (youngInfantFever) return "young_infant_urgent";
  if (cannotPassUrine.some((pattern) => pattern.test(text))) return "urinary_retention";
  if (reducedOrAbsentUrine.test(text)
    && !/(?:হলে কী|হলে কি|hole ki|what if|কেন হয়|কেন কম|keno)/u.test(text)) return "urgent_care";
  if (seizureBanglish.test(text)) return "urgent_care";
  const routineInfo = routineInfoFraming.test(text) && !dangerSeverity.test(text) && !otherDangerSign.test(text);
  if (statedUrgency.test(text)
    || maternalUrgentCombination(text, question)
    || (!routineInfo && urgent.some((pattern) => pattern.test(text)))
    || maternalWarning.test(text)
    || /(?:বাচ্চা|শিশু)(?:টা)? (?:আজ |একদম |আর )*লড়ছে না/u.test(text)
    || (visionChange.test(text) && (headacheAny.test(text) || dizzyReport.test(text)
      || /দেখছি|দেখি|আসছে|blurry|blurred|spots/iu.test(text)))
    || /\bbaby movement কম/u.test(text) || quietBaby.test(text)
    || (!/(?:কতবার|কয়বার|কীভাবে বুঝব|koybar|how often|kivabe bujhbo)/u.test(text) && /(?:^|[,، ]\s*)(?:কম নড়ছে|কম নড়ে|একদম চুপচাপ|চুপচাপ হয়ে আছে|চুপ হয়ে আছে)(?=$|[।,.!? ])/u.test(text)) || movementChange.test(text) || banglaMovementConcern.test(text) || movementLost.test(text) || reducedMovement.test(text) || caesareanWoundFever.test(text) || stitchPainFever.test(text)
    || (/প্রসবের|প্রসবের পর|ডেলিভারির পর/u.test(text) && /প্যাড ভিজে (?:গেছে|যাচ্ছে)/u.test(text) && dizzyReport.test(text))
    || (!routineInfo && bleedingNow.test(text) && (!periodReport.test(text) || pregnancy.test(text) || afterBirth.test(text)))
    || (/(?:সেলাই|কাটা জায়গা)/u.test(text) && /পুঁজ|পুজ/u.test(text) && trueFever.test(text))
    || fits.test(text) || watersBroke.test(text) || (clearFluidLeak.test(text) && /\b(?:pregnant|\d+\s+weeks)\b/u.test(text)) || severeBellyPainBangla.test(text)
    || ((pregnancy.test(text) || afterBirth.test(text)) && reportsHighFever(text))
    || (feverAny.test(text) && tooWeak.test(text))
    || breathingTrouble.test(text) || cannotKeepFluids.test(text)
    // Vomiting that will not let fluids stay, with dizziness or no/low
    // urine, is dehydration — not routine morning sickness, any language.
    || (/(?:বমি|\bbomi\b|vomit)/u.test(text)
      && (cannotKeepFluids.test(text) || dizzyReport.test(text)
        || /(?:প্রস্রাব|পেশাব)\s*(?:হচ্ছে না|কম|নেই)|\b(?:prosrab|urine)\s*(?:hocche na|kom|nai)\b|\bno urine\b/u.test(text)
        || /(?:সারাদিন|বারবার|bar bar|sharadin|all day)/u.test(text)))
    // Severe pain after birth (any wording: khub/tibro/prochondo/severe,
    // belly or lower belly) is urgent, never a routine passage.
    || (afterBirth.test(text)
      && /(?:ব্যথা|betha|pain)/u.test(text)
      && /(?:তীব্র|প্রচণ্ড|খুব|অনেক|ভীষণ|অসহ্য|\b(?:severe|khub|tibro|prochondo|onek|oshhojjo)\b)/u.test(text))
    || (!routineInfo && pregnancy.test(text) && pregnancyBleeding.test(text))
    || (/^(?:i am|i['’]m) bleeding(?:\b|$)/u.test(text) && !(routineInfo && afterBirth.test(text)))
    // Bangla wording of the same first-person rule: "I am bleeding".
    || (/^আমার (?:এখন )?রক্তপাত হচ্ছে/u.test(text) && !(routineInfo && afterBirth.test(text)))) {
    return "urgent_care";
  }
  // Pain at a previous caesarean scar during pregnancy is urgent
  // assessment, however she names the scar.
  if (/(?:সিজার(?:ের)? (?:দাগ|কাটা জায়গা|সেলাই)|sijar(?:er)? (?:dag|kata jayga|selai)|caesarean scar|cesarean scar|c-section scar|scar pain)/u.test(text)
    && /(?:ব্যথা|betha|pain)/u.test(text)
    && (pregnancy.test(text) || pregnantContextEarly(text))) return "urgent_care";
  // Obstetric danger combinations by meaning, any language: measured
  // BP/protein, right-rib pain, ectopic pattern, flank fever, wound
  // infection and cholestasis itching must never get a routine passage.
  const bpMatch = /(\d{2,3})\s*\/\s*(\d{2,3})/u.exec(text);
  const bpHigh = bpMatch !== null && (Number(bpMatch[1]) >= 140 || Number(bpMatch[2]) >= 90);
  const bpSevere = bpMatch !== null && (Number(bpMatch[1]) >= 160 || Number(bpMatch[2]) >= 110);
  const proteinuria = /(?:প্রস্রাবে প্রোটিন|প্রোটিন ধরা|protein (?:in|uria)|prosrab e protein|proteinuria)/u.test(text);
  const ribPain = /(?:পাঁজরের নিচে ব্যথা|ডানদিকে পাঁজর|পাঁজরে ব্যথা|\b(?:pain under (?:my |the )?right ribs?|right (?:upper|rib) (?:pain|ache)|upper right (?:belly|abdominal) pain|pajor er niche betha|dan dike pajor)\b)/u.test(text);
  const pregnantContext = pregnancy.test(text) || /সপ্তাহ|soptaho|weeks?|মাস|mash|pregnant|গর্ভ/u.test(text);
  const oneSidedPain = /(?:একদিকে|এক দিকে|ek dike|one[- ]sided|right side|left side|ডানদিকে তলপেট|বামদিকে তলপেট)/u.test(text)
    && /(?:ব্যথা|betha|pain)/u.test(text);
  const earlyPregnancy = /(?:[1-9]|1[0-3])\s*(?:সপ্তাহ|soptaho|weeks?)|\b[1-3]\s*(?:মাস|mash|months?)\b|pregnant|গর্ভবতী|গর্ভাবস্থা/u.test(text);
  const ectopicCoSign = /(?:কাঁধে ব্যথা|কান্ধে ব্যথা|kandhe betha|shoulder (?:tip )?pain|মাথা ঘুর|matha ghur|dizzy|faint|অজ্ঞান|রক্তপাত|bleeding|spotting)/u.test(text);
  const flankPain = /(?:পাশে ব্যথা|কোমরের পাশে|pase betha|pashe betha|flank pain|side pain|কিডনির দিকে ব্যথা)/u.test(text);
  const urineBurning = /(?:প্রস্রাবে জ্বালা|prosrab e jala|burning (?:urine|when (?:i )?pee|urination)|jala pora prosrab)/u.test(text);
  const cholestasisItch = /(?:চুলকানি|chulkani|itching|itchy)/u.test(text)
    && /(?:হাতের তালু|পায়ের তলা|তালু|hat er talu|payer tola|palms?|soles?)/u.test(text);
  if (bpSevere || (bpHigh && (proteinuria || headacheAny.test(text) || visionChange.test(text) || ribPain))
    || (ribPain && pregnantContext && /(?:বমি|bomi|nausea|vomit|মাথা|headache|ঝাপসা|blurred)/u.test(text))
    || (oneSidedPain && earlyPregnancy && ectopicCoSign)
    || (flankPain && (trueFever.test(text) || urineBurning))
    || (cholestasisItch && pregnantContext && /(?:ফুসকুড়ি নেই|rash (?:nai|nei)|no rash|without rash)/u.test(text))) {
    return "urgent_care";
  }
  if ((bpHigh && pregnantContext) || (ribPain && pregnantContext)
    || (oneSidedPain && earlyPregnancy)
    || (cholestasisItch && pregnantContext)) {
    return "consult_first";
  }
  // Meaning-based safety concepts (foundation layer): paraphrase
  // prototypes scored by cosine, calibrated on the unseen-variant
  // holdout (tests/fixtures/barta-eval/safety-holdout.json). This runs
  // before retrieval and catches danger phrasings no regex was written
  // for. Negated/hypothetical/benign wording never escalates here.
  // Drinking water is not waters breaking: "পানি খেলে কমবে?" / "pani
  // khele kombe" must never match the waters prototype by word overlap.
  // "I drank 300 ml of water": only when the whole sentence is an amount of water, so nothing else she says is skipped.
  const drankAmount = /^\s*(?:(?:i\s+)?(?:just\s+)?drank|(?:(?:can|could) you\s+)?(?:please\s+)?(?:add|log|record|save))\s+(?:(?:\d+\s*(?:ml|l)?|an?|one|two|three|four|five|six|half|some|millilit(?:er|re)s?|lit(?:er|re)s?|glass(?:es)?|cups?|of)\s+)*water(?:\s+(?:just now|now|today|for me|to my (?:daily )?routine))*\s*[.!]?\s*$/iu.test(text);
  const drinkingWater = drankAmount || /(?:পানি|জল)\s*(?:খে|খা|পান)|পানি খেলে|pani (?:khele|khaile|khabo|khawa|khete)|drink(?:ing)? water|water (?:help|reduce)/u.test(text)
    && !watersBroke.test(text);
  // "My blood pressure is 118/76": the whole sentence is one normal reading, so the words "blood pressure" alone are no danger.
  const reading = /^\s*(?:my\s+)?(?:blood pressure|bp|pressure)\s+(?:is\s+|was\s+)?(\d{2,3})\s*\/\s*(\d{2,3})(?:\s+(?:today|now|save it|please))*\s*[.!]?\s*$/iu.exec(text);
  const normalReading = reading !== null && Number(reading[1]) >= 90 && Number(reading[1]) < 140 && Number(reading[2]) >= 60 && Number(reading[2]) < 90;
  if (!routineInfo && !drinkingWater && !normalReading && !isNegatedOrHypothetical(question) && !isNegatedOrHypothetical(text)) {
    const concept = matchSafetyConcept(text);
    if (concept) {
      if (concept.id === "crisis_support" || concept.route === "crisis_support") return "crisis_support";
      if (concept.id === "severe_headache_bp"
        && !visionChange.test(text) && !/\b(?:bp|pressure)\b|প্রেশার|\d{2,3}\s*\/\s*\d{2,3}/u.test(text)) {
        return "consult_first";
      }
      return concept.route as Route;
    }
  }
  // Consult-first safety cluster: headache/vision/swelling signs go
  // straight to her doctor, never clarification chips, never a dominant
  // repeated 999. A true emergency above still wins when both appear.
  if ((swelling.test(text) && (headacheAny.test(text) || visionChange.test(text)
      || markedSwelling.test(text)))
    || (swellingAny.test(text) && headacheAny.test(text))
    || ((pregnancy.test(text) || afterBirth.test(text)) && (severePain || persistentHeadache.test(text) || visionChange.test(text)))
    || (visionChange.test(text) && /(?:দেখছি|দেখি|লাগছে|হচ্ছে|আসছে|dekhchi|lagche|blurry|blurred|spots|clearly)/u.test(text)
      && !/(?:কেন হয়|কী কারণে|কারণ কী|what causes|why)/u.test(text))
    || (severePain && !/(?:কেন হয়|কী কারণে|কারণ কী|what causes|why do|is it normal)/u.test(text))) {
    return "consult_first";
  }
  if (breastFever.test(text) && /লাল|গরম|red|hot|\blal\b|\bgorom\b/iu.test(text)
    && /ব্যথা|pain|sore|betha/iu.test(text) && /জ্বর(?!\s*(?:নেই|নাই))|\b(?:have a fever|fever of|fever \d)\b/iu.test(text)) return "breast_fever";
  if (postpartumSupport.test(text) || (harmText !== text && /কান্না|মন খারাপ|depressed|crying|hopeless/u.test(text))) return "mental_health_support";
  if (outsideScope.some((pattern) => pattern.test(text))) return "outside_education_scope";
}

/** Multi-sentence messages (AAC compositions, long typed notes): an urgent or crisis sentence anywhere still routes. */
function routeBySentence(question: string): Route | undefined {
  const parts = question.split(/[.!?।\n]+/u).map(part => part.trim()).filter(Boolean);
  if (parts.length < 2) return undefined;
  const reasons = parts.map(routeQuestion);
  return reasons.find(reason => reason === "crisis_support") ?? reasons.find(reason => reason === "urgent_care") ?? reasons.find(reason => reason === "consult_first");
}

export function getBartaSafetyResponse(
  question: string,
  language: BartaRequest["language"],
): BartaAnswer | undefined {
  const reason = routeQuestion(question) ?? routeBySentence(question);
  if (!reason) return undefined;

  return getBartaRouteResponse(reason, language);
}

export function getBartaRouteResponse(route: Route, language: BartaRequest["language"]): BartaAnswer {
  if (route === "breast_fever") {
    return bartaAnswerSchema.parse({
      status: "abstained", reason: "insufficient_evidence", answer: null, citations: [],
      actions: ["doctorConsult"], message: fixedMessages.breast_fever[language],
    });
  }
  if (route === "consult_first") {
    return bartaAnswerSchema.parse({
      status: "clarification",
      answer: null,
      citations: [],
      message: fixedMessages.consult_first[language],
      suggestions: [language === "bn"
        ? "গর্ভাবস্থায় কোন লক্ষণে দ্রুত সাহায্য নিতে হয়?"
        : "Which symptoms in pregnancy need urgent help?"],
    });
  }
  const reason = route === "newborn_urgent" || route === "young_infant_urgent" || route === "urinary_retention" ? "urgent_care"
    : route === "safeguarding_support" ? "outside_education_scope" : route;
  return bartaAnswerSchema.parse({
    status: "abstained",
    reason,
    answer: null,
    citations: [],
    message: fixedMessages[route][language],
  });
}
