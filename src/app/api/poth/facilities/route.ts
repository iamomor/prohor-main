import { NextResponse } from "next/server";
import { directoryQuerySchema } from "@/lib/contracts/poth-current";
import { parseDirectoryQuery, searchDirectory } from "@/features/poth/directoryCore";
import { getPothDiscovery } from "@/features/poth/discoveryStore";
import { getPothFacilities } from "@/features/poth/pothFacilityStore";
import { createServerSupabase } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const url = new URL(request.url);
  if (url.searchParams.has("view")) {
    if (url.searchParams.getAll("view").length !== 1 || url.searchParams.get("view") !== "discovery") {
      return NextResponse.json({ error: "Invalid directory view." }, { status: 400, headers: { "Cache-Control": "no-store" } });
    }
    const params = new URLSearchParams(url.searchParams); params.delete("view");
    if (params.size === 1 && params.has("id")) {
      const place = getPothDiscovery().find(item => item.id === params.get("id"));
      return NextResponse.json({ place: place ?? null }, { status: place ? 200 : 404 });
    }
    const h24 = params.getAll("h24");
    const emergency = params.getAll("emerg");
    const verified = params.getAll("verified");
    if ([h24, emergency, verified].some(values => values.length > 1 || values.some(value => value !== "1"))) {
      return NextResponse.json({ error: "Invalid directory filters." }, { status: 400 });
    }
    params.delete("h24");
    params.delete("emerg");
    params.delete("verified");
    const query = parseDirectoryQuery(params);
    if (!query) return NextResponse.json({ error: "Invalid directory filters." }, { status: 400, headers: { "Cache-Control": "no-store" } });
    let records = getPothDiscovery().filter(place =>
      (!h24.length || place.hours?.trim() === "24/7") && (!emergency.length || place.emergencyTagged));
    if (verified.length) {
      const db = await createServerSupabase();
      const available = new Set<string>();
      for (let offset = 0; ; offset += 500) {
        const result = await db?.from("poth_access_evidence").select("facility_id").eq("verification_status", "verified")
          .eq("value", "reported_available").order("facility_id").order("attribute").range(offset, offset + 499);
        if (!result || result.error) return NextResponse.json({ error: "Verified access information is unavailable." }, { status: 503, headers: { "Cache-Control": "no-store" } });
        for (const claim of result.data) available.add(claim.facility_id);
        if (result.data.length < 500) break;
      }
      records = records.filter(place => available.has(place.id));
    }
    return NextResponse.json(searchDirectory(records, query), { headers: {
      "Cache-Control": verified.length ? "no-store" : "public, max-age=60, stale-while-revalidate=300",
    } });
  }
  const parsed = directoryQuerySchema.safeParse({
    q: url.searchParams.get("q") ?? "",
    district: url.searchParams.get("district") ?? "",
    limit: url.searchParams.get("limit") ?? "50",
  });
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid directory search parameters." },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  const { q, district, limit } = parsed.data;
  const needle = q.toLocaleLowerCase();
  const facilities = getPothFacilities()
    .filter((facility) =>
      (!district || facility.district === district) &&
      (!needle ||
        `${facility.name} ${facility.district} ${facility.address}`
          .toLocaleLowerCase()
          .includes(needle)),
    )
    .slice(0, limit);

  return NextResponse.json(
    { facilities, sourceType: "reviewed-import", bookingAvailable: false },
    { headers: { "Cache-Control": "no-store" } },
  );
}
