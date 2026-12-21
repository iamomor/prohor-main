// Barta → Bondhon doctor consult: eligibility is a fixed rule on the reply
// status plus her own words, never model output. Three tiers:
// urgent/crisis never gets the consult CTA (999/hospital instead), a
// non-urgent safety concern Barta could not answer from reviewed sources
// gets it, and ordinary answered questions do not.

/** One-question handoff draft. Session-only, deleted as soon as Bondhon reads it; never in a URL. */
export const doctorConsultDraftKey = "prohor:barta-doctor-consult-draft";

const explicitAsk = /ask (?:a |my |the )?doctor|talk to (?:a |my )?doctor|doctor(?:'s)? (?:advice|opinion)|ডাক্তার(?:কে|ের কাছে)? (?:জিজ্ঞেস|জিজ্ঞাসা|দেখাতে|পরামর্শ)|ডাক্তারের (?:পরামর্শ|মতামত)|daktar(?:ke|er kache)? (?:jiggasa|jigges|poramorsho)/iu;

// Non-urgent bodily concerns. Urgent phrasing is caught earlier by the
// safety gate and excluded by status below, so this list only decides
// whether an unanswered question deserves a human, not whether it is urgent.
const safetyConcern = /ব্যথা|কামড়|মোচড়|জ্বর|গা গরম|বমি|মাথা ঘোর|চুলকানি|ফোলা|স্রাব|অস্বস্তি|জ্বালা|টান ধরে|শ্বাসকষ্ট|দুর্বল লাগ|খেতে পারছি না|ঘুম হচ্ছে না|betha|byatha|jor\b|bomi|matha ghor|chulkani|fola|srab|pain|ache|fever|vomit|nausea|dizzy|itching|swelling|discharge|burning|cramp|discomfort|breathless|weakness/iu;

export type ConsultReply = {
  status: string;
  reason?: string;
};

/** True only for the middle tier: see a provider, not urgent, not ordinary. */
export function doctorConsultEligible(question: string, reply: ConsultReply): boolean {
  if (reply.status === "abstained" && (reply.reason === "urgent_care" || reply.reason === "crisis_support")) return false;
  if (reply.status === "not_connected") return false;
  const text = question.normalize("NFC").slice(0, 1200);
  if (explicitAsk.test(text)) return true;
  if (reply.status === "abstained" && reply.reason === "mental_health_support") return true;
  const unanswered = (reply.status === "abstained" && reply.reason === "insufficient_evidence")
    || reply.status === "clarification";
  return unanswered && safetyConcern.test(text);
}
