import { NextResponse } from "next/server";
import { directoryQuerySchema } from "@/lib/contracts/poth-current";
import {
  accessFeaturesOf, matchesDirectoryQuery, normalizeSearch, parseDirectoryQuery,
  queryMentionsSpecialty, searchDirectory, type AccessFeature, type DirectoryPlace,
  type ReportedAccess,
} from "@/features/poth/directoryCore";
import { getPothDiscovery, getPothPlace } from "@/features/poth/discoveryStore";
import { createTwoTierRateLimiter } from "@/features/poth/nearbyCore";
import { getPothFacilities } from "@/features/poth/pothFacilityStore";
import { createServerSupabase } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

// Per-instance in-memory limits (see nearbyCore): they slow abuse on
// serverless but are not a global quota. This route is anonymous, so the
// high per-IP ceiling is what applies: one hospital/carrier NAT address
// shared by many mothers must not run out because of a neighbour (m14).
// The verified path hits the database, so its ceiling stays tighter.
const directoryLimiter = createTwoTierRateLimiter(240, 1200, 60_000);
const verifiedLimiter = createTwoTierRateLimiter(30, 120, 60_000);
// Hard cap on the verified-claim scan so a growing evidence table can never
// turn one request into an unbounded loop. Hitting the cap is reported to
// the client as `truncated`, never silently dropped.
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

type ClaimMap = Map<string, Partial<Record<AccessFeature, ReportedAccess>>>;

/**
 * Reviewer-verified claims for the requested attributes, across the whole
 * directory (never just the loaded page). A claim attached to a merged-away
 * source id counts for the one card that carries it as an alias.
 */
async function loadVerifiedClaims(
  attributes: AccessFeature[],
): Promise<{ claims: ClaimMap; truncated: boolean } | null> {
  const db = await createServerSupabase();
  if (!db) return null;
  const claims: ClaimMap = new Map();
  let truncated = false;
  for (let offset = 0; offset < MAX_VERIFIED_CLAIMS; offset += CLAIM_PAGE) {
    let claimQuery = db.from("poth_access_evidence")
      .select("facility_id,attribute,value")
      .eq("verification_status", "verified");
    if (attributes.length) claimQuery = claimQuery.in("attribute", attributes);
    const result = await claimQuery.order("facility_id").order("attribute")
      .range(offset, offset + CLAIM_PAGE - 1);
    if (result.error) return null;
    for (const claim of result.data) {
      const entry = claims.get(claim.facility_id) ?? {};
      entry[claim.attribute as AccessFeature] = claim.value as ReportedAccess;
      claims.set(claim.facility_id, entry);
    }
    if (result.data.length < CLAIM_PAGE) break;
    if (offset + CLAIM_PAGE >= MAX_VERIFIED_CLAIMS) truncated = true;
  }
  return { claims, truncated };
}

/** Verified claims for a place, including claims on its merged alias ids. */
function claimsFor(place: DirectoryPlace, claims: ClaimMap) {
  const merged: Partial<Record<AccessFeature, ReportedAccess>> = {};
  for (const id of [place.id, ...(place.aliasIds ?? [])]) {
    Object.assign(merged, claims.get(id));
  }
  return merged;
}

export async function GET(request: Request) {
  try {
    const retryAfter = directoryLimiter.check(request);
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
      const features = accessFeaturesOf(query);
      const records = getPothDiscovery().filter(place =>
        (!h24.length || place.hours?.trim().toLowerCase() === "24/7") &&
        // Emergency means general emergency care: a dental/dermatology/
        // rehab-only place with an emergency tag (a "Tooth Fairy" dental
        // surgery) is not where a mother in an emergency should be sent,
        // unless she searched that specialty by name.
        (!emergency.length || (place.emergencyTagged &&
          (!place.specialtyOnly || queryMentionsSpecialty(query.q)))));

      // Access and verified filtering happen here, server-side, across the
      // whole directory before pagination — a verified place on page 9 is
      // found from page 1, and an empty answer really means none matched.
      if (verified.length || features.length) {
        if (verified.length) {
          const verifiedRetry = verifiedLimiter.check(request);
          if (verifiedRetry) {
            return apiError("rate-limited", "Too many verified-access requests. Please wait a moment and try again.",
              "যাচাইকৃত তথ্যের অনেক বেশি অনুরোধ হয়েছে। একটু অপেক্ষা করে আবার চেষ্টা করুন।", 429, verifiedRetry);
          }
        }
        const loaded = await loadVerifiedClaims(features);
        if (!loaded && verified.length) {
          return apiError("verified-unavailable", "Verified access information is unavailable right now.",
            "যাচাইকৃত প্রবেশ-তথ্য এখন পাওয়া যাচ্ছে না।", 503);
        }
        const claims = loaded?.claims ?? new Map();
        const withinOtherFilters = records.filter(place => matchesDirectoryQuery(place, query));
        // Effective access per need: a verified claim overrides the map tag,
        // exactly as the card badge reads it.
        const effective = (place: DirectoryPlace, feature: AccessFeature) =>
          claimsFor(place, claims)[feature] ?? place.accessibility[feature];
        const kept = withinOtherFilters.filter(place => {
          if (verified.length) {
            // "Verified only": verified-available for every ticked need, or
            // (no need ticked) some verified-available access information.
            // Being in the DGHS list alone is not access verification.
            const own = claimsFor(place, claims);
            return features.length
              ? features.every(feature => own[feature] === "reported_available")
              : Object.values(own).some(value => value === "reported_available");
          }
          // Access need ticked: only matches / limited / verified stay.
          // Unknown and reported-unavailable places are removed.
          return features.every(feature =>
            effective(place, feature) === "reported_available" ||
            effective(place, feature) === "reported_limited");
        });
        const result = searchDirectory(kept, { ...query, access: "" });
        // Coverage counts describe the whole directory, not the filtered subset.
        const whole = getPothDiscovery();
        result.registryCount = whole.filter(place => place.source === "registry").length;
        result.communityCount = whole.filter(place => place.source === "community").length;
        result.unmappedDistrictCount = whole.filter(place => !place.district).length;
        if (loaded?.truncated) result.truncated = true;
        if (features.length) {
          // Counts are within her other filters, so an empty district result
          // never sits beside a whole-directory "some exist" number.
          const counts = { feature: features[0], features,
            reportedAvailable: 0, reportedLimited: 0, reportedUnavailable: 0, unknown: 0 };
          for (const place of withinOtherFilters) {
            const values = features.map(feature => effective(place, feature));
            if (values.every(value => value === "reported_available")) counts.reportedAvailable++;
            else if (values.every(value => value === "reported_available" || value === "reported_limited")) counts.reportedLimited++;
            else if (values.some(value => value === "reported_unavailable")) counts.reportedUnavailable++;
            else counts.unknown++;
          }
          result.accessFilter = counts;
          if (result.total === 0) {
            const verifiedSomewhere = records.some(place => {
              const own = claimsFor(place, claims);
              return features.every(feature => own[feature] === "reported_available");
            });
            result.notice = verified.length && !verifiedSomewhere
              ? { code: "no-verified-access",
                  en: "No place has reviewer-verified information for this access need yet, so the list is empty. That does not mean no place has it — remove “verified only” and phone a place to confirm.",
                  bn: "এই প্রবেশ-সুবিধার জন্য এখনো কোনো জায়গার তথ্য যাচাই করা হয়নি, তাই তালিকা খালি। তার মানে এই নয় যে কোথাও সুবিধাটি নেই — “শুধু যাচাইকৃত” তুলে ফোন করে নিশ্চিত করুন।" }
              : verified.length
                ? { code: "verified-access-filter-empty",
                    en: "Verified information for this need exists, but no place with it matches these filters together. Try removing a filter, or widen the area.",
                    bn: "এই প্রয়োজনে যাচাই করা তথ্য আছে, কিন্তু সেই জায়গাগুলোর কোনোটিই এই ফিল্টারগুলোতে একসঙ্গে মেলেনি। একটি ফিল্টার তুলুন, বা এলাকা বড় করুন।" }
                : { code: "access-filter-empty",
                    en: "No place matching these filters is reported or verified to meet this access need yet, so the list is empty. Unknown places were removed by this filter; remove it to see them and phone to confirm.",
                    bn: "এই ফিল্টারে মেলা কোনো জায়গার জন্যই এই প্রবেশ-সুবিধা আছে বলে জানা বা যাচাই করা নেই, তাই তালিকা খালি। অজানা জায়গাগুলো এই ফিল্টারে বাদ গেছে; ফিল্টার তুললে সেগুলো দেখে ফোনে নিশ্চিত করতে পারবেন।" };
          }
        } else if (verified.length && result.total === 0) {
          const verifiedSomewhere = records.some(place =>
            Object.values(claimsFor(place, claims)).some(value => value === "reported_available"));
          result.notice = verifiedSomewhere
            ? { code: "verified-filter-empty",
                en: "Verified access information exists, but no place with it matches these filters together. Try removing a filter, or widen the area.",
                bn: "যাচাই করা প্রবেশ-তথ্য আছে, কিন্তু সেই জায়গাগুলোর কোনোটিই এই ফিল্টারগুলোতে একসঙ্গে মেলেনি। একটি ফিল্টার তুলুন, বা এলাকা বড় করুন।" }
            : { code: "no-verified-access",
                en: "No place has reviewer-verified access information yet, so the list is empty. That does not mean places have no access — remove “verified only” and phone a place to confirm.",
                bn: "এখনো কোনো জায়গার প্রবেশ-তথ্য যাচাই করা হয়নি, তাই তালিকা খালি। তার মানে এই নয় যে কোথাও সুবিধা নেই — “শুধু যাচাইকৃত” তুলে ফোন করে নিশ্চিত করুন।" };
        }
        if (!loaded && features.length && !result.notice) {
          // Access-only search with the evidence store down: map tags still
          // filtered honestly, but say verified claims could not be checked.
          result.notice = { code: "verified-info-unavailable",
            en: "Verified access information could not be checked just now, so this list uses reported map information only. A place with verified information may be missing.",
            bn: "এখন যাচাইকৃত প্রবেশ-তথ্য দেখা যায়নি, তাই এই তালিকায় শুধু মানচিত্রে উল্লেখ করা তথ্য ব্যবহার হয়েছে। যাচাই করা তথ্য আছে এমন জায়গা বাদ পড়তে পারে।" };
        }
        return NextResponse.json(result, { headers: { "Cache-Control": "no-store" } });
      }
      return NextResponse.json(searchDirectory(records, query), { headers: {
        // A ranking centre derived from her location is never publicly
        // cached; the plain directory answer still is.
        "Cache-Control": query.lat !== undefined
          ? "no-store" : "public, max-age=60, stale-while-revalidate=300",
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
    const allFacilities = getPothFacilities();
    const facilities = allFacilities
      .filter((facility) =>
        (!district || facility.district === district) &&
        (!needle ||
          normalizeSearch(`${facility.name} ${facility.district} ${facility.address}`).includes(needle)),
      )
      .slice(0, limit);

    return NextResponse.json(
      {
        facilities,
        // Honest source label, based on the import itself: a no-match search
        // over a full import is not an "empty import".
        sourceType: allFacilities.length ? "reviewed-import" : "reviewed-import-empty",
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
