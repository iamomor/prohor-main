import { z } from "zod";
import { jsonNoStore } from "@/lib/api-response";
import { readIdentity } from "@/lib/auth/access";
import { boundedJson, sameOriginRequest, siteOrigin } from "@/lib/auth/validation";
import { createTwoTierRateLimiter } from "@/features/poth/nearbyCore";
import { normalizeBdPhones } from "@/features/poth/poth-text";
import { createServerSupabase } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

// Per-instance in-memory limits (see nearbyCore): a signed-in provider is
// limited by their own id, so a shared hospital/carrier NAT cannot use up
// their allowance; the high per-IP ceiling only stops floods (m14).
const readLimiter = createTwoTierRateLimiter(120, 1200, 60_000);
const writeLimiter = createTwoTierRateLimiter(30, 300, 60_000);
const MAX_BODY_BYTES = 8192;

const facilityIdSchema = z.string().regex(/^(dghs\/|(?:node|way|relation)\/)[A-Za-z0-9_-]{1,80}$/);
const cleanText = (max: number) => z.string().max(max + 200)
  .transform(value => value.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim())
  .refine(value => value.length <= max);
const claimSchema = z.strictObject({
  facilityId: facilityIdSchema,
  facilityName: cleanText(160).refine(value => value.length >= 2),
  contactPhone: z.string().trim().min(6).max(40),
  contactEmail: z.union([z.literal(""), z.string().trim().max(254)
    .regex(/^[^@\s]+@[^@\s]+\.[^@\s]+$/)]).default(""),
  openingHours: cleanText(120).default(""),
  // The note may keep line breaks; other control characters are removed.
  accessibilityNote: z.string().max(700)
    .transform(value => value.replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, " ").trim())
    .refine(value => value.length <= 500).default(""),
});
const patchSchema = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("withdraw"), facilityId: facilityIdSchema }),
  z.strictObject({
    action: z.literal("review"),
    claimId: z.uuid(),
    decision: z.enum(["approved", "rejected"]),
    note: cleanText(300).default(""),
  }),
]);
const claimRowSchema = z.object({
  id: z.uuid(),
  facility_id: facilityIdSchema,
  facility_name: z.string(),
  contact_phone: z.string(),
  contact_email: z.string().nullable(),
  opening_hours: z.string().nullable(),
  accessibility_note: z.string().nullable(),
  status: z.enum(["pending", "approved", "rejected", "withdrawn"]),
  review_note: z.string().nullable(),
  created_at: z.string(),
  updated_at: z.string(),
});

type ClaimRow = z.infer<typeof claimRowSchema>;

function apiError(code: string, en: string, bn: string, status: number, retryAfter?: number) {
  return jsonNoStore(
    { code, error: en, errorBn: bn, ...(retryAfter ? { retryAfter } : {}) },
    status,
  );
}
const rateLimited = (retryAfter: number) => apiError("rate-limited",
  "Too many requests. Please wait a moment and try again.",
  "অনেক বেশি অনুরোধ হয়েছে। একটু অপেক্ষা করে আবার চেষ্টা করুন।", 429, retryAfter);
const unavailable = () => apiError("unavailable",
  "Facility claims are unavailable right now. Nothing was changed; please try again shortly.",
  "সেবাকেন্দ্রের দাবি এখন পাওয়া যাচ্ছে না। কিছু বদলায়নি; একটু পরে আবার চেষ্টা করুন।", 503);
// Honest state before the migration runs: the feature exists in code but is
// not switched on in the database yet. Never pretend a claim was saved.
const notSwitchedOn = () => apiError("not-switched-on",
  "Facility claims are not switched on yet. Nothing was saved; please try again later.",
  "সেবাকেন্দ্র দাবির সুবিধা এখনো চালু হয়নি। কিছু রাখা হয়নি; পরে আবার চেষ্টা করুন।", 503);

function isMissingSchema(error: { code?: string } | null): boolean {
  // PGRST202: function not in PostgREST schema cache. 42883/42P01: the
  // function/table does not exist in Postgres yet.
  return error?.code === "PGRST202" || error?.code === "42883" || error?.code === "42P01";
}

function rpcFailure(error: { code?: string } | null) {
  if (isMissingSchema(error)) return notSwitchedOn();
  if (error?.code === "42501") {
    return apiError("access-denied",
      "Your account cannot do this. Claiming needs a provider account; reviewing needs a reviewer account, and nobody can review their own claim. Nothing was changed.",
      "আপনার অ্যাকাউন্ট দিয়ে এটি করা যাবে না। দাবি করতে সেবাদাতা অ্যাকাউন্ট লাগবে; পর্যালোচনায় যাচাইকারী অ্যাকাউন্ট লাগবে, আর নিজের দাবি নিজে পর্যালোচনা করা যায় না। কিছু বদলায়নি।", 403);
  }
  if (error?.code === "23505") {
    return apiError("already-approved",
      "Another provider already holds the approved claim for this facility, so this claim cannot be approved. Nothing was changed.",
      "এই সেবাকেন্দ্রের অনুমোদিত দাবি ইতিমধ্যে অন্য সেবাদাতার কাছে আছে, তাই এই দাবি অনুমোদন করা যাবে না। কিছু বদলায়নি।", 409);
  }
  if (error?.code === "22023") {
    return apiError("invalid-input",
      "Some details were not accepted. Check the facility, name and phone number, then try again. Nothing was changed.",
      "কিছু তথ্য গ্রহণ করা যায়নি। সেবাকেন্দ্র, নাম ও ফোন নম্বর দেখে আবার চেষ্টা করুন। কিছু বদলায়নি।", 400);
  }
  return unavailable();
}

/** Fields are picked explicitly, never spread from the row. */
function publicClaim(row: ClaimRow) {
  return {
    id: row.id,
    facilityId: row.facility_id,
    facilityName: row.facility_name,
    contactPhone: row.contact_phone,
    contactEmail: row.contact_email,
    openingHours: row.opening_hours,
    accessibilityNote: row.accessibility_note,
    status: row.status,
    reviewNote: row.review_note,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

async function signedIn(request: Request, limiter: typeof readLimiter) {
  const ipRetryAfter = limiter.checkIp(request);
  if (ipRetryAfter) return { db: null, userId: null, failure: rateLimited(ipRetryAfter) };
  const db = await createServerSupabase();
  const identity = await readIdentity(db);
  if (!db || identity.status !== 200) {
    return {
      db: null, userId: null,
      failure: identity.status === 401
        ? apiError("session-required", "Please sign in first.", "আগে সাইন ইন করুন।", 401)
        : unavailable(),
    };
  }
  const retryAfter = limiter.checkUser(identity.profile.user_id);
  if (retryAfter) return { db: null, userId: null, failure: rateLimited(retryAfter) };
  return { db, userId: identity.profile.user_id, failure: null };
}

/**
 * Own claims for any signed-in account, plus the pending review queue when
 * the database lists this account as a reviewer. `reviewQueue` says which:
 * "ready" (reviewer, list included), "not-reviewer", or "unavailable".
 */
export async function GET(request: Request) {
  try {
    const session = await signedIn(request, readLimiter);
    if (!session.db) return session.failure ?? unavailable();
    const mine = await session.db.rpc("poth_my_facility_claims");
    if (mine.error) return rpcFailure(mine.error);
    const myRows = z.array(claimRowSchema).safeParse(mine.data);
    if (!myRows.success) return unavailable();

    const pending = await session.db.rpc("poth_pending_facility_claims");
    if (pending.error) {
      if (pending.error.code === "42501") {
        return jsonNoStore({
          claims: myRows.data.map(publicClaim), pendingClaims: [], reviewQueue: "not-reviewer",
        }, 200);
      }
      if (isMissingSchema(pending.error)) return notSwitchedOn();
      return jsonNoStore({
        claims: myRows.data.map(publicClaim), pendingClaims: [], reviewQueue: "unavailable",
      }, 200);
    }
    const pendingRows = z.array(claimRowSchema).safeParse(pending.data);
    if (!pendingRows.success) return unavailable();
    return jsonNoStore({
      claims: myRows.data.map(publicClaim),
      pendingClaims: pendingRows.data.map(publicClaim),
      reviewQueue: "ready",
    }, 200);
  } catch (error) {
    console.error("Poth facility-claim GET failed", error instanceof Error ? error.name : "unknown");
    return unavailable();
  }
}

/** Create or edit own claim. Editing an approved claim returns it to pending. */
export async function POST(request: Request) {
  try {
    if (!sameOriginRequest(request, siteOrigin(process.env.NEXT_PUBLIC_SITE_URL))) {
      return apiError("request-denied", "Request denied.", "অনুরোধ গ্রহণ করা যায়নি।", 403);
    }
    let input: unknown;
    try { input = await boundedJson(request, MAX_BODY_BYTES); }
    catch { return apiError("payload-too-large", "The details sent were too large.", "পাঠানো তথ্য অনেক বড়।", 413); }
    const parsed = claimSchema.safeParse(input);
    if (!parsed.success) {
      return apiError("invalid-input",
        "Check the facility name and contact details, then try again. Nothing was saved.",
        "সেবাকেন্দ্রের নাম ও যোগাযোগের তথ্য দেখে আবার চেষ্টা করুন। কিছু রাখা হয়নি।", 400);
    }
    // Same Bangladesh phone rule as the directory: Bangla digits and a
    // second number are fine; a fake number is never stored.
    const phone = normalizeBdPhones(parsed.data.contactPhone);
    if (!phone) {
      return apiError("invalid-phone",
        "That does not look like a Bangladesh phone number. Check it and try again. Nothing was saved.",
        "এটি বাংলাদেশের ফোন নম্বর মনে হচ্ছে না। দেখে আবার চেষ্টা করুন। কিছু রাখা হয়নি।", 400);
    }
    const session = await signedIn(request, writeLimiter);
    if (!session.db) return session.failure ?? unavailable();
    const result = await session.db.rpc("poth_claim_facility", {
      p_facility_id: parsed.data.facilityId,
      p_facility_name: parsed.data.facilityName,
      p_contact_phone: phone,
      p_contact_email: parsed.data.contactEmail || null,
      p_opening_hours: parsed.data.openingHours || null,
      p_accessibility_note: parsed.data.accessibilityNote || null,
    });
    if (result.error?.code === "23505") {
      return apiError("claim-conflict",
        "A live claim for this facility already exists, so this was not saved twice. Reload to see its status.",
        "এই সেবাকেন্দ্রের সক্রিয় দাবি ইতিমধ্যে আছে, তাই এটি দুবার রাখা হয়নি। অবস্থা দেখতে পাতা আবার লোড করুন।", 409);
    }
    if (result.error) return rpcFailure(result.error);
    const claimId = z.uuid().safeParse(result.data);
    if (!claimId.success) return unavailable();
    return jsonNoStore({
      saved: true,
      claimId: claimId.data,
      status: "pending",
      message: {
        en: "Saved as pending. A reviewer must approve it before it counts as the facility's claim.",
        bn: "অপেক্ষমাণ হিসেবে রাখা হয়েছে। যাচাইকারী অনুমোদন করলেই এটি সেবাকেন্দ্রের দাবি হিসেবে গণ্য হবে।",
      },
    }, 200);
  } catch (error) {
    console.error("Poth facility-claim POST failed", error instanceof Error ? error.name : "unknown");
    return unavailable();
  }
}

/** Withdraw own claim, or (reviewers) approve/reject a pending claim. */
export async function PATCH(request: Request) {
  try {
    if (!sameOriginRequest(request, siteOrigin(process.env.NEXT_PUBLIC_SITE_URL))) {
      return apiError("request-denied", "Request denied.", "অনুরোধ গ্রহণ করা যায়নি।", 403);
    }
    let input: unknown;
    try { input = await boundedJson(request, MAX_BODY_BYTES); }
    catch { return apiError("payload-too-large", "The details sent were too large.", "পাঠানো তথ্য অনেক বড়।", 413); }
    const parsed = patchSchema.safeParse(input);
    if (!parsed.success) {
      return apiError("invalid-input", "That request was not understood. Nothing was changed.",
        "অনুরোধটি বোঝা যায়নি। কিছু বদলায়নি।", 400);
    }
    const session = await signedIn(request, writeLimiter);
    if (!session.db) return session.failure ?? unavailable();

    if (parsed.data.action === "withdraw") {
      const result = await session.db.rpc("poth_withdraw_facility_claim", {
        p_facility_id: parsed.data.facilityId,
      });
      if (result.error) return rpcFailure(result.error);
      const withdrawn = result.data === true;
      return jsonNoStore({
        withdrawn,
        message: withdrawn
          ? { en: "Your claim has been withdrawn.", bn: "আপনার দাবি প্রত্যাহার করা হয়েছে।" }
          : { en: "There was no live claim for this facility to withdraw.", bn: "এই সেবাকেন্দ্রের জন্য প্রত্যাহার করার মতো সক্রিয় দাবি ছিল না।" },
      }, 200);
    }

    const result = await session.db.rpc("poth_review_facility_claim", {
      p_claim_id: parsed.data.claimId,
      p_decision: parsed.data.decision,
      p_note: parsed.data.note || null,
    });
    if (result.error) return rpcFailure(result.error);
    return jsonNoStore({
      reviewed: true,
      status: parsed.data.decision,
      message: parsed.data.decision === "approved"
        ? { en: "Claim approved.", bn: "দাবি অনুমোদন করা হয়েছে।" }
        : { en: "Claim rejected.", bn: "দাবি প্রত্যাখ্যান করা হয়েছে।" },
    }, 200);
  } catch (error) {
    console.error("Poth facility-claim PATCH failed", error instanceof Error ? error.name : "unknown");
    return unavailable();
  }
}
