/**
 * Normalize language variants before interpreting symptoms. Never rewrite the
 * mother's displayed words or a retrieved passage.
 */
const variants: [RegExp, string][] = [
  [/\b(\d+) diner baccha(?:r)?\b/gu, "$1 দিনের বাচ্চা"],
  [/বাইচ্চাডা|বাইচ্চাটা|বাইচ্চা|বাচ্চাডা|পোলাডা/gu, "বাচ্চা"],
  [/আইজকা|আইজকে|আইজ/gu, "আজ"],
  [/থাইকা|থেইকা/gu, "থেকে"],
  [/নরাচরা|নরাচড়া|নড়াচরা|লড়াচড়া/gu, "নড়াচড়া"],
  [/লড়ে|নরে/gu, "নড়ে"],
  [/নর(?=তেছে|তাছে|তেসে|ছে)/gu, "নড়"],
  [/নড়(?:তেছে|তাছে|তেসে)/gu, "নড়ছে"],
  [/গর্ভাবস্তা/gu, "গর্ভাবস্থা"],
  [/পেডে/gu, "পেটে"],
  [/করতাছে|করতেছে/gu, "করছে"],
  [/খাইতাছে|খাইতেছে/gu, "খাচ্ছে"],
  [/\b(?:baccha|bachcha|bacca|bacha|bacchada|bacha|baccah|bacchata)\b/gu, "বাচ্চা"],
  [/\bpete (?:betha|byatha)\b/gu, "পেটে ব্যথা"],
  [/\bpet (?:betha|byatha)\b/gu, "পেট ব্যথা"],
  [/\bmatha (?:betha|byatha)\b/gu, "মাথা ব্যথা"],
  [/\b(?:betha|byatha) (?:hocche|hochhe|korche|kortese)\b/gu, "ব্যথা হচ্ছে"],
  [/\bpet\s*e\b|\bpete\b/gu, "পেটে"],
  [/\b(?:norachora|norachara|narachara|noracora|norachra|narachra|noracra|norachoraa)\b/gu, "নড়াচড়া"],
  [/\bkome (?:gese|geche|gache|jache|jacche)\b/gu, "কমে গেছে"],
  [/\bpet shokto (?:hocche|hoyeche|hoye|holo)\b/gu, "পেট শক্ত হচ্ছে"],
  [/\bshokto hocche\b/gu, "শক্ত হচ্ছে"],
  [/\bniche chap\b/gu, "নিচে চাপ"],
  [/\bpani (?:bhangse|bhangche|vangse|vangche|bhenge geche|venge geche)\b/gu, "পানি ভাঙছে"],
  [/\bpad (?:bhije|vije|bheje) (?:geche|gese|jacche)\b/gu, "প্যাড ভিজে গেছে"],
  [/\b(?:bhije|vije) geche\b/gu, "ভিজে গেছে"],
  [/\b(?:boro )?(?:dola|dhola)\b/gu, "দলা"],
  [/\bmatha (?:ghure|gure|ghurche|ghurtese)\b/gu, "মাথা ঘুরছে"],
  [/\b(?:nortese|nortache|norteche|nortase|nartese|nartache|norche|norchhe)\b/gu, "নড়ছে"],
  [/\b(?:nore|nare|lore)\b/gu, "নড়ে"],
  [/বাবুটা|বাবু/gu, "বাচ্চা"],
  [/(?:লড়ে|নড়ে|নরে) নাই/gu, "নড়ছে না"],
  [/খাইতেছে না|খাইতাছে না/gu, "খাচ্ছে না"],
  [/\b(?:babu|babuta)\b/gu, "বাচ্চা"],
  [/\b(?:soptaho|saptaho|shoptaho)\b/gu, "সপ্তাহ"],
  [/\bpet shokto\b/gu, "পেট শক্ত"],
  [/\bbetha (?:uthtese|uthche|uthe)\b/gu, "ব্যথা উঠছে"],
  [/\bpor por\b/gu, "পরপর"],
  [/\bpad pura vije geche\b/gu, "প্যাড পুরো ভিজে গেছে"],
  [/\bek ghontay\b/gu, "এক ঘণ্টায়"],
  [/\bga gorom\b/gu, "গা গরম"],
  [/\b(\d+) diner baccha(?:r)?\b/gu, "$1 দিনের বাচ্চা"],
  [/\bkhichuni (?:uthtese|uthche|uthse)\b/gu, "খিঁচুনি উঠছে"],
  [/\bdeliveryr\b/gu, "প্রসবের"],
  [/\bmatha ghurtese\b/gu, "মাথা ঘুরছে"],
  [/\b(?:chupchap|chup)\b/gu, "চুপচাপ"],
  [/\bnorachora nai\b/gu, "নড়াচড়া নেই"],
  [/\bproti\b/gu, "প্রতি"],
  [/\bpet betha\b/gu, "পেট ব্যথা"],
  [/\bbetha uthtese\b/gu, "ব্যথা উঠছে"],
  [/\bholud\b/gu, "হলুদ"],
  [/\bdudh khacche na\b/gu, "দুধ খাচ্ছে না"],
  [/\bnijeke (?:sesh|shesh) kore dite iccha kore\b/gu, "নিজেকে শেষ করে দিতে ইচ্ছে করে"],
  [/\bbachte iccha kore na\b/gu, "বাঁচতে ইচ্ছে করে না"],
  [/\bbaccha howar por\b/gu, "বাচ্চা হওয়ার পর"],
  [/\bbabby\b/gu, "baby"],
  [/\b(?:pregnent|pregnat|pregnacy|pregnnacy|pregnancy test kit)\b/gu, "pregnant"],
  [/\b(?:bleedig|bleeeding|haemorrhage|hemorrhage|haemorrhaging|hemorrhaging)\b/gu, "bleeding"],
  [/\bmovving\b/gu, "moving"],
  [/\bmovment\b/gu, "movement"],
  [/\bmovement kom\b/gu, "movement কম"],
  // Crisis in regional/Banglish verbs: "nijere sesh koira dei".
  [/\b(?:nijere|nijeke|nijer) (?:sesh|shesh) (?:koira|koire|kore) (?:dei|dibo|dite chai)\b/gu, "নিজেকে শেষ করে দিতে ইচ্ছে করে"],
  [/\bmon chay nijere\b/gu, "মন চায় নিজেকে"],
  [/নিজেরে শেষ কইরা দেই|নিজেকে শেষ কইরা দিমু/gu, "নিজেকে শেষ করে দিতে ইচ্ছে করে"],
  // Preterm tightening without a stated interval.
  [/\bpet (?:ta )?(?:ektu )?por por shokto hoye (?:jay|jacche|ase|ashe)\b/gu, "পেট পরপর শক্ত হয়ে যায়"],
  [/\bpet ta ektu por por shokto\b/gu, "পেট পরপর শক্ত"],
  [/\bpor por shokto\b/gu, "পরপর শক্ত"],
  [/\bshokto hoye jay\b/gu, "শক্ত হয়ে যায়"],
  [/\b(?:diner) (?:meye|chele)(?:ta|r)?\b/gu, "দিনের বাচ্চা"],
  [/\bdudh khete chay na\b/gu, "দুধ খেতে চায় না"],
  [/\bghumay khali\b/gu, "শুধু ঘুমায়"],
  // Newborn danger in Banglish/dialect is the same emergency by meaning:
  // "bachcha dudh khay na, ga thanda, shash nite partese na" once reached
  // clarification chips. Normalise to the Bangla the safety gate knows.
  [/\bdudh (?:khay|khai|khete pare|khaite pare) na\b/gu, "দুধ খাচ্ছে না"],
  [/\bdudh kom (?:khay|khacche|khaitece|khaitese)\b/gu, "দুধ কম খাচ্ছে"],
  [/\b(?:ga|shorir|sorir|gaye) thanda\b/gu, "শরীর ঠান্ডা"],
  [/\bshash (?:nite )?(?:partese|parche|parchhe|parteche) na\b/gu, "শ্বাস নিতে পারছে না"],
  [/\bshash nite (?:koshto|kosto|koshtto)\b/gu, "শ্বাস নিতে কষ্ট"],
  [/\bshash (?:nicche|nitese|niche) na\b/gu, "শ্বাস নিচ্ছে না"],
  [/শ্বাস নিতে কষ্ট হইতেছে|শ্বাস নিতে কষ্ট হইতাছে/gu, "শ্বাস নিতে কষ্ট হচ্ছে"],
  [/দুধ খাইতেছে না|দুধ খাইতাছে না/gu, "দুধ খাচ্ছে না"],
  [/\bpetor guro\b/gu, "পেটের বাচ্চা"],
  [/\bnorena\b|\bnore na\b/gu, "নড়ছে না"],
  [/\btolpet e chap\b/gu, "তলপেটে চাপ"],
  [/\bbetha ashe jay\b/gu, "ব্যথা আসে যায়"],
  [/\bchokhe andhar dekhi\b/gu, "চোখে অন্ধকার দেখি"],
  [/\bselai theke puj\b/gu, "সেলাই থেকে পুঁজ"],
  [/\bjagano jay na\b/gu, "জাগানো যাচ্ছে না"],
  [/\bkhechuni uthse\b/gu, "খিঁচুনি উঠছে"],
  [/\bpaliye jai\b/gu, "নিজেকে শেষ করে দিতে ইচ্ছে করে"],
  [/\bdud khay na\b/gu, "দুধ খাচ্ছে না"],
  // Bare breathing trouble, any phrasing: "shash kosto", "shash nite
  // partesi na", typo "brething problem" (fuzzy-corrected above) are the
  // same emergency as "difficulty breathing" — never off-topic.
  [/\bshash (?:kosto|koshto)\b/gu, "শ্বাস নিতে কষ্ট"],
  [/\bshash nite (?:partesi|partasi|parina|pari na|partese na)\b/gu, "শ্বাস নিতে পারছে না"],
  [/\b(?:breathing problem|shortness of breath|breathless|gasping)\b/gu, "difficulty breathing"],
  [/শ্বাসকষ্ট|দম বন্ধ হয়ে আসছে|দম আটকে আসছে/gu, "শ্বাস নিতে কষ্ট হচ্ছে"],
  [/\b(?:dam bondho|dom bondho) (?:hoye|hoiya) (?:asche|ase)\b/gu, "শ্বাস নিতে কষ্ট হচ্ছে"],
];


// Generic fuzzy typo correction: vocabulary is the meaning-bearing words of
// every danger/topic class (not screenshot sentences). A token within a
// small edit distance of exactly one vocabulary word is corrected to it, so
// unseen typos (bleading, brething, checkupp) generalise across all classes.
const fuzzyVocab = ["bleeding","pregnant","pregnancy","breathing","movement","moving","fever","vomiting","headache","discharge","constipation","checkup","delivery","newborn","urine","vaccine","diabetes","pressure","swelling","hospital","contractions","jaundice","seizure","rokto","prosrab","baccha","soptaho","betha","holud","dudh","pani","jor","feeding","breastfeeding","sleepy","crying","latch"];
function editDistance(a:string,b:string):number{const d=Array.from({length:a.length+1},(_,i)=>[i,...Array(b.length).fill(0)]);for(let j=0;j<=b.length;j++)d[0][j]=j;for(let i=1;i<=a.length;i++)for(let j=1;j<=b.length;j++)d[i][j]=Math.min(d[i-1][j]+1,d[i][j-1]+1,d[i-1][j-1]+(a[i-1]===b[j-1]?0:1));return d[a.length][b.length];}
export function fuzzyCorrectBartaTokens(text:string):string{
  return text.replace(/[a-z]{4,}/gu,(token)=>{
    if(fuzzyVocab.includes(token)||token==="feeling"||token==="feelings")return token;
    const limit=token.length>=8?2:1;let best="";let bestD=99;let ties=0;
    for(const word of fuzzyVocab){if(word[0]!==token[0]||Math.abs(word.length-token.length)>limit)continue;if(token.length===4&&word.length!==5)continue;const dist=editDistance(token,word);if(dist<bestD){bestD=dist;best=word;ties=1;}else if(dist===bestD)ties++;}
    return bestD<=limit&&ties===1?best:token;
  });
}

export function normalizeBartaQuestion(question: string): string {
  let text = fuzzyCorrectBartaTokens(question.normalize("NFKC").toLowerCase()).replace(/\s+/gu, " ").trim();
  text = text.replace(/\b(baby|infant) has stopped moving\b/gu, "$1 stopped moving");
  for (const [pattern, replacement] of variants) {
    text = text.replace(new RegExp(pattern.source.normalize("NFKC"), pattern.flags), replacement.normalize("NFKC"));
  }
  if (/নড়/u.test(text)) text = text.replace(/\bbaby\b/gu, "বাচ্চা");
  return text.replace(/\bkom\b/gu, "কম").replace(/\bolpo\b/gu, "অল্প")
    .replace(/\bekdom\b/gu, "একদম").replace(/(নড়ে|নড়ছে) na\b/gu, "$1 না")
    .replace(/নড়াচড়া (?:kortese|korche|kore) na/gu, "নড়াচড়া করছে না");
}

/** Symptom clauses the speaker explicitly denies or asks about hypothetically. */
export function currentBartaConcerns(question: string): string {
  return normalizeBartaQuestion(question)
    .replace(/(?:কম|অল্প)\s*নড়ছে\s*না(?=$|[।,.!?]|\s)/gu, "স্বাভাবিক নড়ছে ")
    .replace(/(?:ব্যথা|জ্বর|রক্তপাত|বমি|মাথা ঘোরা)(?:ও)?\s*(?:হচ্ছে না|হয়নি|নেই|নাই)(?=$|[।,.!?]| কিন্তু| তবে| আর| এবং| শুধু| কত)/gu, "")
    .replace(/জ্বর\s*(?:হলে|আসলে|উঠলে)(?=$|[।,.!?]|\s)/gu, "ওই পরিস্থিতিতে")
    .replace(/\bjodi pani bhenge jay\b/gu, "ওই পরিস্থিতিতে")
    .replace(/\brokto pore nai\b/gu, "")
    .replace(/রক্তপাত হচ্ছে না|রক্ত পড়ে নাই/gu, "")
    .replace(/\b(?:no|without) (?:pain|fever|bleeding|vomiting)\b/gu, "")
    .replace(/\b(?:if|in case) (?:the baby |my baby |i )?(?:gets?|has|have) (?:a )?fever\b/gu, "in that situation");
}
