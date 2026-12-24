import { z } from "zod";
import { jsonNoStore } from "@/lib/api-response";
import { readIdentity } from "@/lib/auth/access";
import { boundedJson, sameOriginPost, siteOrigin } from "@/lib/auth/validation";
import { createServerSupabase } from "@/lib/supabase/server";
import { hasPothPlace } from "@/features/poth/discoveryStore";
import { clientKey, createRateLimiter } from "@/features/poth/nearbyCore";
import { pothReviewerStatus } from "@/features/poth/reviewer-access";

const schema = z.strictObject({
  facilityId: z.string().regex(/^(dghs\/|(?:node|way|relation)\/)[A-Za-z0-9_-]{1,80}$/),
  attribute: z.enum(["wheelchair", "accessibleToilet", "hearingLoop"]),
  value: z.enum(["reported_available", "reported_limited", "reported_unavailable", "unknown"]),
  status: z.enum(["verified", "withdrawn"]),
  source: z.string().trim().max(300),
});

// Per-instance in-memory limit (not a global quota on serverless).
const reviewLimiter = createRateLimiter(30, 60_000);

function apiError(code: string, en: string, bn: string, status: number) {
  return jsonNoStore({ code, error: en, errorBn: bn }, status);
}

/**
 * A verified claim needs a real, checkable source note: at least 10 characters
 * with actual words, and no personal contact details (the note is stored with
 * the claim; it is no longer published, but it must still be safe to keep).
 */
function sourceProblem(source: string): string | null {
  const trimmed = source.trim();
  if (trimmed.length < 10) return "too-short";
  if (!/\p{L}/u.test(trimmed)) return "no-words";
  if (/[^\s@]+@[^\s@]+\.[^\s@]+/.test(trimmed)) return "contains-email";
  if (/https?:\/\//i.test(trimmed)) return "contains-url";
  if (/(?:\+?880|0)1[3-9]\d{8}/.test(trimmed.replace(/[\s()-]/g, ""))) return "contains-phone";
  return null;
}

// Reviewer membership is checked by the database (poth_access_reviewers); this route never trusts a client-sent role.
export async function GET() {
  try {
    const status = await pothReviewerStatus();
    const message = status.reviewer
      ? { en: "You are a Poth access reviewer.", bn: "আপনি পথের প্রবেশ-তথ্য যাচাইকারী।" }
      : status.reason === "signed-out"
        ? { en: "Sign in to check reviewer access.", bn: "যাচাইকারীর অনুমতি দেখতে সাইন ইন করুন।" }
        : status.reason === "not-reviewer"
          ? { en: "Your account is not listed as a Poth access reviewer, so the review form is not shown.",
              bn: "আপনার অ্যাকাউন্ট পথের যাচাইকারীর তালিকায় নেই, তাই যাচাইয়ের ফর্ম দেখানো হচ্ছে না।" }
          : { en: "Reviewer access could not be checked right now.",
              bn: "যাচাইকারীর অনুমতি এখন যাচাই করা যাচ্ছে না।" };
    return jsonNoStore({ reviewer: status.reviewer, reason: status.reason, message }, 200);
  } catch (error) {
    console.error("Poth reviewer check failed", error instanceof Error ? error.name : "unknown");
    return jsonNoStore({
      reviewer: false, reason: "unavailable",
      message: { en: "Reviewer access could not be checked right now.", bn: "যাচাইকারীর অনুমতি এখন যাচাই করা যাচ্ছে না।" },
    }, 200);
  }
}

export async function POST(request: Request) {
  try {
    if (reviewLimiter.check(clientKey(request))) {
      return apiError("rate-limited", "Too many review requests. Please wait a moment.",
        "যাচাইয়ের অনেক বেশি অনুরোধ হয়েছে। একটু অপেক্ষা করুন।", 429);
    }
    if (!sameOriginPost(request, siteOrigin(process.env.NEXT_PUBLIC_SITE_URL))) {
      return apiError("request-denied", "This request was denied.", "এই অনুরোধটি গ্রহণ করা হয়নি।", 403);
    }
    let input: unknown;
    try { input = await boundedJson(request, 2048); } catch {
      return apiError("invalid-input", "Check the evidence form and try again.", "ফর্মটি দেখে আবার চেষ্টা করুন।", 400);
    }
    const parsed = schema.safeParse(input);
    if (!parsed.success) {
      return apiError("invalid-input", "Check the evidence form and try again.", "ফর্মটি দেখে আবার চেষ্টা করুন।", 400);
    }
    const v = parsed.data;
    // Claim integrity, checked here and again in the database function:
    // "unknown" can never be verified, and a verified claim needs a real source.
    if (v.status === "verified" && v.value === "unknown") {
      return apiError("invalid-claim",
        "An unknown finding cannot be published as verified. Choose what you actually found.",
        "“জানা নেই” যাচাইকৃত হিসেবে প্রকাশ করা যায় না। যা পেয়েছেন তা বাছুন।", 400);
    }
    if (v.status === "verified" && sourceProblem(v.source)) {
      return apiError("invalid-source",
        "A verified claim needs a source note of at least 10 characters (for example, who you spoke to and when), without phone numbers, emails or links.",
        "যাচাইকৃত দাবির জন্য কমপক্ষে ১০ অক্ষরের উৎসের নোট লাগবে (যেমন কার সঙ্গে কবে কথা হয়েছে), ফোন নম্বর, ইমেইল বা লিংক ছাড়া।", 400);
    }
    // A verified claim must attach to a facility that exists in the directory.
    // Withdrawing is always allowed so stale claims can be cleaned up.
    if (v.status === "verified" && !hasPothPlace(v.facilityId)) {
      return apiError("facility-unknown",
        "This facility is not in the Poth directory, so a verified claim cannot be attached to it.",
        "এই জায়গাটি পথের তালিকায় নেই, তাই যাচাইকৃত তথ্য যোগ করা যাচ্ছে না।", 400);
    }
    const db = await createServerSupabase();
    const identity = await readIdentity(db);
    if (!db || identity.status !== 200) {
      return apiError("session-required", "Sign in as a reviewer to save evidence.",
        "তথ্য রাখতে যাচাইকারী হিসেবে সাইন ইন করুন।", identity.status === 200 ? 503 : identity.status);
    }
    const result = await db.rpc("poth_set_access_claim", {
      p_facility_id: v.facilityId, p_attribute: v.attribute, p_value: v.value,
      p_status: v.status, p_source: v.source,
    });
    if (result.error) {
      const status = result.error.code === "42501" ? 403 : result.error.code === "22023" ? 400 : 503;
      return status === 403
        ? apiError("access-denied", "You are not an authorised reviewer. Nothing was changed.",
            "আপনি অনুমোদিত যাচাইকারী নন। কিছু বদলায়নি।", 403)
        : status === 400
          ? apiError("invalid-claim", "This claim was rejected. Nothing was changed.",
              "এই দাবিটি গ্রহণ করা হয়নি। কিছু বদলায়নি।", 400)
          : apiError("unavailable", "Could not save. Nothing was changed. Try again.",
              "রাখা যায়নি। কিছু বদলায়নি। আবার চেষ্টা করুন।", 503);
    }
    return jsonNoStore({
      code: "saved",
      message: v.status === "verified"
        ? { en: "Saved as verified under your reviewer identity.", bn: "আপনার যাচাইকারী পরিচয়ে যাচাইকৃত হিসেবে রাখা হয়েছে।" }
        : { en: "Claim withdrawn. It is no longer shown as verified.", bn: "দাবিটি প্রত্যাহার করা হয়েছে। এটি আর যাচাইকৃত দেখাবে না।" },
    }, 200);
  } catch (error) {
    console.error("Poth review route failed", error instanceof Error ? error.name : "unknown");
    return apiError("unavailable", "Could not save. Nothing was changed. Try again.",
      "রাখা যায়নি। কিছু বদলায়নি। আবার চেষ্টা করুন।", 503);
  }
}
