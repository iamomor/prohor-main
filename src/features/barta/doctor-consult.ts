// Barta → Bondhon doctor consult: eligibility is a fixed rule on the reply
// status plus her own words, never model output. Triage design
// (2026-12-22): safety concerns go to her selected demo doctor first, 999 is a
// quiet option; only true immediate emergencies keep 999/hospital
// primary, with the consult option beside it. Crisis keeps its own path.

/** One-question handoff draft. Session-only, never in a URL. Bondhon keeps
 * it until she sends or closes the form, so a failed page load or a reload
 * cannot lose her question; a stale draft is ignored. */
export const doctorConsultDraftKey = "prohor:barta-doctor-consult-draft";

export function parseDoctorConsultDraft(raw: string | null, now: number, account: string): string {
  try {
    const draft = raw ? JSON.parse(raw) as { account?: unknown; question?: unknown; at?: unknown } : null;
    if (draft && draft.account === account && typeof draft.question === "string" && typeof draft.at === "number"
      && now - draft.at >= 0 && now - draft.at < 30 * 60_000) {
      return draft.question.slice(0, 1000);
    }
  } catch { /* malformed draft: start with an empty question */ }
  return "";
}

// "ডাক্তারের কাছে যাব নাকি বাসায় থাকব?" is a decision she is still
// weighing, not a consult request — the CTA there was premature, before
// Barta even asked her symptoms. Only an actual ask/advice intent counts.
const explicitAsk = /ask (?:a |my |the )?doctor|talk to (?:a |my )?doctor|doctor(?:'s)? (?:advice|opinion)|should i (?:tell|call) (?:a |my )?doctor|ডাক্তার(?:কে|ের কাছে)? (?:জিজ্ঞেস|জিজ্ঞাসা|দেখাতে|পরামর্শ|জানাব|জানানো)|ডাক্তারের (?:পরামর্শ|মতামত)|daktar(?:ke|er kache)? (?:jiggasa|jigges|poramorsho|janabo)/iu;

// A comfort/rest question ("আজ রাতে আরামের জন্য কী করতে পারি?") answered
// with comfort guidance must not escalate to a doctor consult unless she
// also reports a real concern (fever, bleeding, severe pain).
const comfortAsk = /আরাম|বিশ্রাম|ঘুমাতে|শুতে পারি|relief|rest tonight|sleep better/iu;
const realConcern = /জ্বর|রক্তপাত|তীব্র|প্রচণ্ড|fever|bleeding|severe/iu;

// Non-urgent bodily concerns. Urgent phrasing is caught earlier by the
// safety gate and excluded by status below, so this list only decides
// whether an unanswered question deserves a human, not whether it is urgent.
const safetyConcern = /ব্যথা|কামড়|মোচড়|জ্বর|গা গরম|বমি|মাথা ঘোর|মাথা ঘুর|মাথা গুর|সেলাই|ফুলে|মাথা ব্যথা|মাথাব্যথা|ঝাপসা|চোখ অন্ধকার|blurred|blurry|vision|headache|চুলকানি|ফোলা|স্রাব|অস্বস্তি|জ্বালা|টান ধরে|শ্বাসকষ্ট|দুর্বল লাগ|খেতে পারছি না|দুধ খেতে পারছে না|ঘুম হচ্ছে না|১০০-১০১|১০১|100-101|above 101|betha|byatha|jor\b|bomi|matha ghor|matha gur|fule|selai|chulkani|fola|srab|pain|ache|fever|vomit|nausea|dizzy|itching|swelling|discharge|burning|cramp|discomfort|breathless|weakness/iu;

// Violence/safeguarding keeps its own path (safer place, trusted person,
// health worker privately). A Bondhon consult request is the wrong
// channel there, even when she also asks to tell a doctor.
const safeguarding = /মারধর|গায়ে হাত|সহিংসতা|beat(?:s|ing)? me|hits? me|violence|abusive/iu;

export type ConsultReply = {
  status: string;
  reason?: string;
};

/** True only for the middle tier: see a provider, not urgent, not ordinary. */
export function doctorConsultEligible(question: string, reply: ConsultReply): boolean {
  if (reply.status === "abstained" && reply.reason === "crisis_support") return false;
  // True immediate emergency: 999/hospital stays primary in the UI, and
  // the consult option sits beside it — she may still tell her doctor.
  if (reply.status === "abstained" && reply.reason === "urgent_care") return true;
  if (reply.status === "not_connected") return false;
  const text = question.normalize("NFC").slice(0, 1200);
  if (safeguarding.test(text)) return false;
  if (comfortAsk.test(text) && !realConcern.test(text) && !explicitAsk.test(text)) return false;
  if (explicitAsk.test(text)) return true;
  const medicine = /ওষুধ|ট্যাবলেট|প্যারাসিটামল|আয়রন|ফলিক|paracetamol|medicine|\biron\b|folic acid/iu.test(text.normalize("NFKC"));
  if (medicine && /কত\s*(?:mg|মিগ্রা|মিলিগ্রাম)|how many mg/iu.test(text)) return true;
  if (reply.status === "abstained" && reply.reason === "mental_health_support") return true;
  const unanswered = (reply.status === "abstained" && reply.reason === "insufficient_evidence")
    || reply.status === "clarification";
  return unanswered && (medicine || safetyConcern.test(text));
}
