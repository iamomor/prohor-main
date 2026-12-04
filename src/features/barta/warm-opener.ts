// Warm opener (Barta B9): a fixed rule picks one of a few written openers when a question
// carries worry or sadness. It never writes comfort text, and urgent replies never get one.
// Copy is draft until native-speaker and clinician review.

type Words = { en: string; bn: string };

const openers: { id: string; match: RegExp; words: Words }[] = [
  { id: "scared", match: /ভয় (?:লাগছে|পাচ্ছি|করছে)|ভয় লাগে|\b(?:scared|afraid|frightened|bhoy)\b/iu,
    words: { en: "Feeling scared about this is understandable. Let's look at it together.", bn: "এ নিয়ে ভয় লাগা খুব স্বাভাবিক। চলুন একসাথে দেখি।" } },
  { id: "worried", match: /চিন্তা|দুশ্চিন্তা|টেনশন|\b(?:worried|worry|anxious|nervous|tension|chinta|dushchinta)\b/iu,
    words: { en: "It makes sense to be worried. Here is what the reviewed sources say.", bn: "চিন্তা হওয়াটা স্বাভাবিক। যাচাই করা সূত্র কী বলে, দেখুন।" } },
  { id: "sad", match: /মন খারাপ|কষ্ট লাগছে|কান্না|একা লাগ|\b(?:sad|lonely|crying|mon kharap|eka lage)\b/iu,
    words: { en: "Thank you for telling me how you feel. You are not alone in this.", bn: "মনের কথা বলার জন্য ধন্যবাদ। আপনি একা নন।" } },
  { id: "tired", match: /ক্লান্ত|আর পারছি না|\b(?:exhausted|overwhelmed|so tired|klanto)\b/iu,
    words: { en: "That sounds tiring. Let's take it one small step at a time.", bn: "শুনে মনে হচ্ছে খুব ক্লান্ত লাগছে। চলুন ছোট ছোট করে এগোই।" } },
];

export function pickWarmOpener(question: string, language: "bn" | "en") {
  const text = question.normalize("NFKC");
  return openers.find((opener) => opener.match.test(text))?.words[language];
}
