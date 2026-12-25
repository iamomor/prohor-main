import { requireWorkspace } from "@/lib/auth/require-workspace";
import { createServerSupabase } from "@/lib/supabase/server";
import { ReportLibraryView } from "@/features/bujhi/ReportLibraryView";

export default async function ReportLibrary({ searchParams }: { searchParams: Promise<{ tab?: string; page?: string }> }) {
  const profile = await requireWorkspace("mother");
  const db = await createServerSupabase();
  const params = await searchParams;
  const tab = params.tab === "pending" || params.tab === "rejected" ? params.tab : "saved";
  const page = Math.max(1, Math.min(100000, Number.parseInt(params.page ?? "1", 10) || 1));
  const size = 20;
  const base = db?.from("bujhi_field_decisions").select("review_id,field_id,reviewed_value,reviewed_unit,observed_on,raw_label", { count: "exact" }).eq("owner_user_id", profile.user_id);
  const query = tab === "saved" ? base?.not("observation_id", "is", null) : tab === "rejected" ? base?.eq("decision", "rejected") : base?.is("observation_id", null).neq("decision", "rejected");
  const [result, saved, rejected, pending, savedKeys] = await Promise.all([
    query?.order("created_at", { ascending: false }).order("review_id").range((page - 1) * size, page * size - 1),
    db?.from("bujhi_field_decisions").select("review_id", {head:true,count:"exact"}).eq("owner_user_id",profile.user_id).not("observation_id","is",null),
    db?.from("bujhi_field_decisions").select("review_id", {head:true,count:"exact"}).eq("owner_user_id",profile.user_id).eq("decision","rejected"),
    db?.from("bujhi_field_decisions").select("review_id", {head:true,count:"exact"}).eq("owner_user_id",profile.user_id).is("observation_id",null).neq("decision","rejected"),
    db?.from("bujhi_field_decisions").select("raw_label,reviewed_value,reviewed_unit,observed_on").eq("owner_user_id",profile.user_id).not("observation_id","is",null).limit(1000),
  ]);
  // The saved count matches what she sees: duplicate saves of the same
  // field + value + date count once (same rule as the library view).
  const savedCount = savedKeys?.data
    ? new Set(savedKeys.data.map(row => [(row.raw_label ?? "").trim().toLowerCase().replace(/\s+/g, " "), row.reviewed_value.trim(), row.reviewed_unit.trim().toLowerCase(), row.observed_on].join("|"))).size
    : saved?.count ?? 0;
  return <ReportLibraryView tab={tab} page={page} rows={result?.data ?? []}
    failed={!result || !!result.error || !!saved?.error || !!rejected?.error || !!pending?.error}
    counts={{saved:savedCount,rejected:rejected?.count ?? 0,pending:pending?.count ?? 0}}
 />;
}
