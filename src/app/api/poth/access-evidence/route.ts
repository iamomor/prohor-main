import { z } from "zod";
import { jsonNoStore } from "@/lib/api-response";
import { createTwoTierRateLimiter } from "@/features/poth/nearbyCore";
import { createServerSupabase } from "@/lib/supabase/server";

// Per-instance in-memory limit (not a global quota on serverless).
// Anonymous route, so the high per-IP ceiling applies: a shared hospital or
// carrier NAT must not block innocent neighbours (m14).
const evidenceLimiter = createTwoTierRateLimiter(120, 600, 60_000);

function apiError(code: string, en: string, bn: string, status: number, retryAfter?: number) {
  return jsonNoStore(
    { code, error: en, errorBn: bn, ...(retryAfter ? { retryAfter } : {}) },
    status,
  );
}

export async function GET(request: Request) {
  try {
    const retryAfter = evidenceLimiter.check(request);
    if (retryAfter) {
      return apiError("rate-limited", "Too many requests. Please wait a moment and try again.",
        "অনেক বেশি অনুরোধ হয়েছে। একটু অপেক্ষা করে আবার চেষ্টা করুন।", 429, retryAfter);
    }
    const ids = [...new Set(new URL(request.url).searchParams.getAll("facilityId"))];
    if (!ids.length || ids.length > 20 || ids.some(id => !z.string().regex(/^(dghs\/|(?:node|way|relation)\/)[A-Za-z0-9_-]{1,80}$/).safeParse(id).success)) {
      return apiError("invalid-facility", "Invalid facility.", "জায়গাটির পরিচয় সঠিক নয়।", 400);
    }
    const db = await createServerSupabase();
    if (!db) {
      return apiError("unavailable", "Verified access information is unavailable right now.",
        "যাচাইকৃত প্রবেশ-তথ্য এখন পাওয়া যাচ্ছে না।", 503);
    }
    // Public response never includes who verified a claim (verified_by UUID) or
    // the reviewer's free-text source note, which may contain personal notes.
    // verification_source is returned as null so existing clients keep parsing;
    // the UI then shows its generic "verified evidence" label with the date.
    const result = await db.from("poth_access_evidence")
      .select("facility_id,attribute,value,verification_status,verified_on,updated_at")
      .in("facility_id", ids).eq("verification_status", "verified");
    if (result.error) {
      return apiError("unavailable", "Verified access information is unavailable right now.",
        "যাচাইকৃত প্রবেশ-তথ্য এখন পাওয়া যাচ্ছে না।", 503);
    }
    // Fields are picked explicitly, never spread from the row, so a future
    // column (verified_by, the source note) can never leak by accident.
    // verification_source is always present as null: clients parse the key,
    // and the UI shows its generic "verified evidence" label with the date.
    const claims = result.data.map(claim => ({
      facility_id: claim.facility_id,
      attribute: claim.attribute,
      value: claim.value,
      verification_status: claim.verification_status,
      verified_on: claim.verified_on,
      updated_at: claim.updated_at,
      verification_source: null,
    }));
    return jsonNoStore({ claims, absentClaims: "unknown" }, 200);
  } catch (error) {
    console.error("Poth access-evidence route failed", error instanceof Error ? error.name : "unknown");
    return apiError("unavailable", "Verified access information is unavailable right now.",
      "যাচাইকৃত প্রবেশ-তথ্য এখন পাওয়া যাচ্ছে না।", 503);
  }
}
