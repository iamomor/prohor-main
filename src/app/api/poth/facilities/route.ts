import { NextResponse } from "next/server";
import { directoryQuerySchema } from "@/lib/contracts/poth-current";
import {
  normalizeSearch, parseDirectoryQuery, searchDirectory, type AccessFeature,
} from "@/features/poth/directoryCore";
import { getPothDiscovery, getPothPlace } from "@/features/poth/discoveryStore";
import { clientKey, createRateLimiter } from "@/features/poth/nearbyCore";
import { getPothFacilities } from "@/features/poth/pothFacilityStore";
import { createServerSupabase } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

// Per-instance in-memory limits (see createRateLimiter): they slow abuse on
// serverless but are not a global quota. The verified path hits the database,
// so it gets the tighter limit.
const directoryLimiter = createRateLimiter(240, 60_000);
const verifiedLimiter = createRateLimiter(30, 60_000);
// Hard cap on the verified-claim scan so a growing evidence table can never
// turn one request into an unbounded loop. The migration adds a partial index
// for this query; until it is applied the cap still protects the route.
const MAX_VERIFIED_CLAIMS = 20_000;
const CLAIM_PAGE = 500;

function apiError(code: string, en: string, bn: string, status: number, retryAfter?: number) {
  return NextResponse.json({ error: en, errorBn: bn, code }, {
    status,
    headers: {
      "Cache-Control": "no-store",
      ...(retryAfter ? { "Retry-After": String(retryAfter) } : {}),
    },
  });
}

export async function GET(request: Request) {
  try {
    const retryAfter = directoryLimiter.check(clientKey(request));
    if (retryAfter) {
      return apiError("rate-limited", "Too many requests. Please wait a moment and try again.",
        "অনেক বেশি অনুরোধ হয়েছে। একটু অপেক্ষা করে আবার চেষ্টা করুন।", 429, retryAfter);
    }
    const url = new URL(request.url);
    if (url.searchParams.has("view")) {
      if (url.searchParams.getAll("view").length !== 1 || url.searchParams.get("view") !== "discovery") {
        return apiError("invalid-view", "Invalid directory view.", "ডিরেক্টরির এই দৃশ্যটি সঠিক নয়।", 400);
      }
      const params = new URLSearchParams(url.searchParams); params.delete("view");
      if (params.size === 1 && params.has("id")) {
        const place = getPothPlace(params.get("id") ?? "");
        return NextResponse.json({ place }, { status: place ? 200 : 404, headers: { "Cache-Control": "no-store" } });
      }
      const h24 = params.getAll("h24");
      const emergency = params.getAll("emerg");
      const verified = params.getAll("verified");
      if ([h24, emergency, verified].some(values => values.length > 1 || values.some(value => value !== "1"))) {
        return apiError("invalid-filters", "Invalid directory filters.", "খোঁজের ফিল্টার সঠিক নয়।", 400);
      }
      params.delete("h24");
      params.delete("emerg");
      params.delete("verified");
      const query = parseDirectoryQuery(params);
      if (!query) return apiError("invalid-filters", "Invalid directory filters.", "খোঁজের ফিল্টার সঠিক নয়।", 400);
      let records = getPothDiscovery().filter(place =>
        (!h24.length || place.hours?.trim() === "24/7") && (!emergency.length || place.emergencyTagged));
      if (verified.length) {
        const verifiedRetry = verifiedLimiter.check(clientKey(request));
        if (verifiedRetry) {
          return apiError("rate-limited", "Too many verified-access requests. Please wait a moment and try again.",
            "যাচাইকৃত তথ্যের অনেক বেশি অনুরোধ হয়েছে। একটু অপেক্ষা করে আবার চেষ্টা করুন।", 429, verifiedRetry);
        }
        const db = await createServerSupabase();
        if (!db) {
          return apiError("verified-unavailable", "Verified access information is unavailable right now.",
            "যাচাইকৃত প্রবেশ-তথ্য এখন পাওয়া যাচ্ছে না।", 503);
        }
        // verified + access must come from the SAME evidence source: a reviewer
        // claim that this attribute is available. (Previously the access filter
        // re-checked community map tags, so the intersection was always empty.)
        const available = new Set<string>();
        for (let offset = 0; offset < MAX_VERIFIED_CLAIMS; offset += CLAIM_PAGE) {
          let claimQuery = db.from("poth_access_evidence").select("facility_id")
            .eq("verification_status", "verified").eq("value", "reported_available");
          if (query.access) claimQuery = claimQuery.eq("attribute", query.access as AccessFeature);
          const result = await claimQuery.order("facility_id").order("attribute").range(offset, offset + CLAIM_PAGE - 1);
          if (result.error) {
            return apiError("verified-unavailable", "Verified access information is unavailable right now.",
              "যাচাইকৃত প্রবেশ-তথ্য এখন পাওয়া যাচ্ছে না।", 503);
          }
          for (const claim of result.data) available.add(claim.facility_id);
          if (result.data.length < CLAIM_PAGE) break;
        }
        records = records.filter(place => available.has(place.id));
        // The evidence claim already answered the access question; do not let
        // searchDirectory re-filter on community tags. Counts/notice still
        // describe the verified subset honestly via the accessFilter info.
        const result = searchDirectory(records, { ...query, access: "" });
        if (query.access) {
          result.accessFilter = {
            feature: query.access as AccessFeature,
            reportedAvailable: records.length, reportedLimited: 0, reportedUnavailable: 0,
            unknown: Math.max(0, getPothDiscovery().length - records.length),
          };
          if (result.total === 0) {
            result.notice = {
              code: "no-verified-access",
              en: "No place has reviewer-verified information for this access need yet. That does not mean no place has it — please phone the place to confirm.",
              bn: "এই প্রবেশ-সুবিধার জন্য এখনো কোনো জায়গার তথ্য যাচাই করা হয়নি। তার মানে এই নয় যে কোথাও সুবিধাটি নেই — ফোন করে নিশ্চিত করুন।",
            };
          }
        }
        return NextResponse.json(result, { headers: { "Cache-Control": "no-store" } });
      }
      return NextResponse.json(searchDirectory(records, query), { headers: {
        "Cache-Control": "public, max-age=60, stale-while-revalidate=300",
      } });
    }
    const parsed = directoryQuerySchema.safeParse({
      q: url.searchParams.get("q") ?? "",
      district: url.searchParams.get("district") ?? "",
      limit: url.searchParams.get("limit") ?? "50",
    });
    if (!parsed.success) {
      return apiError("invalid-search", "Invalid directory search parameters.", "খোঁজের তথ্য সঠিক নয়।", 400);
    }

    const { q, district, limit } = parsed.data;
    const needle = normalizeSearch(q);
    const facilities = getPothFacilities()
      .filter((facility) =>
        (!district || facility.district === district) &&
        (!needle ||
          normalizeSearch(`${facility.name} ${facility.district} ${facility.address}`).includes(needle)),
      )
      .slice(0, limit);

    return NextResponse.json(
      {
        facilities,
        // Honest source label: an empty reviewed import claims no reviewed data.
        sourceType: facilities.length ? "reviewed-import" : "reviewed-import-empty",
        bookingAvailable: false,
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    console.error("Poth facilities route failed", error instanceof Error ? error.name : "unknown");
    return apiError("unavailable", "The care directory is unavailable right now. Please try again shortly.",
      "সেবার তালিকা এখন পাওয়া যাচ্ছে না। একটু পরে আবার চেষ্টা করুন।", 503);
  }
}
