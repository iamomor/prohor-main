import type { Metadata } from "next";
import { PothDirectoryMvp } from "@/features/poth/PothDirectoryMvp";
import { requireWorkspace } from "@/lib/auth/require-workspace";
import { createServerSupabase } from "@/lib/supabase/server";
import { loadModuleDraft } from "@/lib/module-drafts";

export const metadata: Metadata = {
  title: "Find care | Poth",
  description: "Search maternal care facilities and prepare for a visit.",
};

/** Poth inside the signed-in shell. The public /poth page stays available without sign-in. */
export default async function AppPothPage() {
  const profile = await requireWorkspace("mother");
  const db = await createServerSupabase();
  const visit = await db?.from("jr_visits").select("occurred_at,place_note")
    .eq("owner_user_id", profile.user_id).eq("subject", "mother")
    .order("occurred_at", { ascending: false }).limit(1).maybeSingle();
  const previousVisit = visit?.data
    ? { occurredAt: visit.data.occurred_at, place: visit.data.place_note }
    : null;
  const draft = await loadModuleDraft(profile.user_id, "poth");
  // MAP_API_KEY is a public MapTiler browser key; restrict its allowed origins in the MapTiler dashboard.
  return <PothDirectoryMvp embedded mapKey={process.env.MAP_API_KEY?.trim() ?? ""} previousVisit={previousVisit}
    account={profile.user_id} initialPlan={draft?.module === "poth" ? draft.payload : null} />;
}
