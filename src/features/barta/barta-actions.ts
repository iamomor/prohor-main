// Barta's action registry: the only places Barta may point to inside PROHOR.
// Matching is fixed rules on her own words, never model output. A reply carries action ids only;
// the screen turns each id into a link from this table, so no generated string can become a route.
// Every entry only opens a page. Nothing here saves, sends, shares or calls.

type Words = { en: string; bn: string };
type Action = { href: `/app/${string}` | `/safety${string}`; label: Words; match: RegExp };

export const bartaActions = {
  journey: {
    href: "/app/jibonrekha?area=journey",
    label: { en: "Open my pregnancy journey", bn: "আমার গর্ভকালের যাত্রা খুলুন" },
    match: /pregnancy (?:journal|journey|diary|timeline)|\bmy journey\b|গর্ভকালের (?:যাত্রা|ডায়েরি)|আমার যাত্রা|jibonrekha|জীবনরেখা/iu,
  },
  visitPrep: {
    href: "/app/jibonrekha?area=care",
    label: { en: "Prepare for my next visit", bn: "পরের ভিজিটের প্রস্তুতি নিন" },
    match: /prepare (?:me )?for (?:my )?(?:next )?(?:visit|check-?up|appointment)|visit prep|next (?:visit|check-?up|appointment)|ভিজিটের প্রস্তুতি|চেকআপের প্রস্তুতি|ডাক্তারের কাছে যাওয়ার আগে/iu,
  },
  carePlan: {
    href: "/app/jibonrekha?area=care",
    label: { en: "Show my birth plan and care passport", bn: "আমার প্রসব-পরিকল্পনা ও কেয়ার পাসপোর্ট দেখুন" },
    match: /(?:my )?(?:care|birth) plan|care passport|প্রসব(?:ের)? পরিকল্পনা|যত্নের পরিকল্পনা|কেয়ার পাসপোর্ট/iu,
  },
  records: {
    href: "/app/jibonrekha?area=history",
    label: { en: "Open my record history", bn: "আমার রেকর্ডের ইতিহাস খুলুন" },
    match: /(?:my )?(?:record|measurement)s? history|my (?:records|measurements)|আমার (?:রেকর্ড|মাপ)|রেকর্ডের ইতিহাস/iu,
  },
  reports: {
    href: "/app/bujhi",
    label: { en: "Open my reports in Bujhi", bn: "বুঝিতে আমার রিপোর্ট খুলুন" },
    match: /(?:my )?report(?:s)? history|open my reports?|read my report|আমার রিপোর্ট|রিপোর্টের ইতিহাস|বুঝি(?=$|[\s?।,])|\bbujhi\b/iu,
  },
  poth: {
    href: "/app/poth",
    label: { en: "Find care nearby in Poth", bn: "পথ-এ কাছের সেবাকেন্দ্র খুঁজুন" },
    match: /find (?:a |the )?(?:hospital|clinic|health (?:centre|center)|facility|doctor)|(?:hospital|clinic)s? (?:near|in) (?:me|my)|nearby (?:hospital|clinic|care)|কাছের (?:হাসপাতাল|ক্লিনিক|সেবাকেন্দ্র)|হাসপাতাল খুঁজ|\bpoth\b/iu,
  },
  safety: {
    href: "/safety",
    label: { en: "Open Shonket: warning signs and emergency help", bn: "সংকেত খুলুন: বিপদচিহ্ন ও জরুরি সাহায্য" },
    match: /warning signs?|danger signs?|emergency (?:help|number)|বিপদ(?:চিহ্ন|ের লক্ষণ)|সতর্ক(?:তার)? লক্ষণ|জরুরি (?:সাহায্য|নম্বর)|shonket|সংকেত/iu,
  },
  doctorConsult: {
    href: "/app/bondhon?entry=barta-consult",
    label: { en: "Ask my doctor in Bondhon (simulated)", bn: "বন্ধনে আমার ডাক্তারকে জিজ্ঞেস করুন (সিমুলেটেড)" },
    match: /ask (?:a |my |the )?doctor|talk to (?:a |my )?doctor|ডাক্তার(?:কে|ের কাছে)? (?:জিজ্ঞেস|জিজ্ঞাসা|দেখাতে|পরামর্শ)|ডাক্তারের (?:পরামর্শ|মতামত)/iu,
  },
  careRequest: {
    href: "/app/care",
    label: { en: "Ask a person for help (Bondhon)", bn: "মানুষের সাহায্য চান (বন্ধন)" },
    match: /talk to (?:a |my )?(?:person|doctor|nurse|health worker)|ask (?:a )?(?:person|human)|care request|মানুষের সাহায্য|স্বাস্থ্যকর্মীর সঙ্গে কথা|bondhon|বন্ধন/iu,
  },
  wellbeing: {
    href: "/app/shusthota",
    label: { en: "Open Shusthota: water, rest and wellbeing", bn: "সুস্থতা খুলুন: পানি, বিশ্রাম ও ভালো থাকা" },
    match: /shusthota|সুস্থতা|my (?:water|hydration) (?:habit|tracker)|পানি পানের অভ্যাস|private diary|ব্যক্তিগত ডায়েরি/iu,
  },
} as const satisfies Record<string, Action>;

export type BartaActionId = keyof typeof bartaActions;
export const bartaActionIds = Object.keys(bartaActions) as [BartaActionId, ...BartaActionId[]];

/** At most two distinct destinations; two ids that open the same page count once. */
export function matchBartaActions(question: string): BartaActionId[] {
  const text = question.normalize("NFC").slice(0, 1200);
  const picked: BartaActionId[] = [];
  const hrefs = new Set<string>();
  for (const id of bartaActionIds) {
    const action = bartaActions[id];
    if (!action.match.test(text) || hrefs.has(action.href)) continue;
    picked.push(id); hrefs.add(action.href);
    if (picked.length === 2) break;
  }
  return picked;
}

/** Anything not in the registry is dropped: unknown ids, routes, URLs or scripts never become links. */
export function safeBartaActions(value: unknown): BartaActionId[] {
  if (!Array.isArray(value)) return [];
  return value.filter((id): id is BartaActionId => typeof id === "string" && Object.hasOwn(bartaActions, id)).slice(0, 2);
}
