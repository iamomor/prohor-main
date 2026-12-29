import type { Metadata } from "next";
import { PothDirectoryMvp } from "@/features/poth/PothDirectoryMvp";
import { loadPothPreviousVisit } from "@/features/poth/discoveryStore";
import { requireWorkspace } from "@/lib/auth/require-workspace";
import { loadModuleDraft } from "@/lib/module-drafts";

export const metadata: Metadata = {
  title: "সেবা খুঁজুন | পথ · Find care | Poth",
  description: "মাতৃসেবার জায়গা খুঁজুন ও সাক্ষাতের প্রস্তুতি নিন। তথ্যের উৎস দেখানো হয়; যাওয়ার আগে ফোন করে নিশ্চিত করুন। · Search maternal care facilities and prepare for a visit. Sources are shown; phone to confirm before you go.",
};

/**
 * Poth inside the signed-in mother shell (/app requires the mother role).
 * The public /poth page stays available without sign-in, and /account/poth
 * serves signed-in supporter/provider (including CHW) accounts.
 */
export default async function AppPothPage() {
  const profile = await requireWorkspace("mother");
  const [previousVisit, draft] = await Promise.all([
    loadPothPreviousVisit(profile.user_id),
    loadModuleDraft(profile.user_id, "poth"),
  ]);
  // MAP_API_KEY is a public MapTiler browser key; restrict its allowed origins in the MapTiler dashboard.
  return <PothDirectoryMvp embedded viewerRole="mother" mapKey={process.env.MAP_API_KEY?.trim() ?? ""} previousVisit={previousVisit}
    account={profile.user_id} initialPlan={draft?.module === "poth" ? draft.payload : null} />;
}
