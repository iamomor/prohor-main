// Barta → Bondhon doctor consult: eligibility is a fixed rule on the reply
// status plus her own words, never model output. Three tiers:
// urgent/crisis never gets the consult CTA (999/hospital instead), a
// non-urgent safety concern Barta could not answer from reviewed sources
// gets it, and ordinary answered questions do not.

/** One-question handoff draft. Session-only, never in a URL. Bondhon keeps
 * it until she sends or closes the form, so a failed page load or a reload
 * cannot lose her question; a stale draft is ignored. */
export const doctorConsultDraftKey = "prohor:barta-doctor-consult-draft";

export function parseDoctorConsultDraft(raw: string | null, now: number): string {
  try {
    const draft = raw ? JSON.parse(raw) as { question?: unknown; at?: unknown } : null;
    if (draft && typeof draft.question === "string" && typeof draft.at === "number"
      && now - draft.at >= 0 && now - draft.at < 30 * 60_000) {
      return draft.question.slice(0, 1000);
    }
  } catch { /* malformed draft: start with an empty question */ }
  return "";
}

const explicitAsk = /ask (?:a |my |the )?doctor|talk to (?:a |my )?doctor|doctor(?:'s)? (?:advice|opinion)|should i (?:see|tell|call) (?:a |my )?doctor|ডাক্তার(?:কে|ের কাছে)? (?:জিজ্ঞেস|জিজ্ঞাসা|দেখাতে|পরামর্শ|জানাব|জানানো|যাব)|ডাক্তারের (?:পরামর্শ|মতামত|কাছে যাব)|বাসায় দেখব|daktar(?:ke|er kache)? (?:jiggasa|jigges|poramorsho|janabo|jabo)/iu;

// Non-urgent bodily concerns. Urgent phrasing is caught earlier by the
// safety gate and excluded by status below, so this list only decides
// whether an unanswered question deserves a human, not whether it is urgent.
const safetyConcern = /ব্যথা|কামড়|মোচড়|জ্বর|গা গরম|বমি|মাথা ঘোর|চুলকানি|ফোলা|স্রাব|অস্বস্তি|জ্বালা|টান ধরে|শ্বাসকষ্ট|দুর্বল লাগ|খেতে পারছি না|দুধ খেতে পারছে না|ঘুম হচ্ছে না|betha|byatha|jor\b|bomi|matha ghor|chulkani|fola|srab|pain|ache|fever|vomit|nausea|dizzy|itching|swelling|discharge|burning|cramp|discomfort|breathless|weakness/iu;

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
