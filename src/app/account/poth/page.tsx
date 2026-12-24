import type { Metadata } from "next";
import { PothDirectoryMvp } from "@/features/poth/PothDirectoryMvp";
import { loadPothPreviousVisit } from "@/features/poth/discoveryStore";
import { requireAccount } from "@/lib/auth/require-workspace";
import { loadModuleDraft } from "@/lib/module-drafts";

export const metadata: Metadata = {
  title: "আমার পথ | প্রহর · My Poth | PROHOR",
  description: "মাতৃসেবার জায়গা খুঁজুন ও সাক্ষাতের প্রস্তুতি নিন। · Search maternal care facilities and prepare for a visit.",
};

/**
 * Poth for any signed-in account (mother, supporter, provider/CHW, member).
 * The previous-visit banner behaves the same as on /app/poth: it only ever
 * reads the signed-in user's own recorded visits.
 */
export default async function AccountPothPage() {
  const profile = await requireAccount();
  const previousVisit = await loadPothPreviousVisit(profile.user_id);
  const draft = await loadModuleDraft(profile.user_id, "poth");
  return <PothDirectoryMvp embedded viewerRole={profile.role === "provider" ? (profile.providerKinds?.includes("chw") && !profile.providerKinds?.includes("doctor") ? "chw" : "provider") : profile.role} account={profile.user_id} previousVisit={previousVisit}
    mapKey={process.env.MAP_API_KEY?.trim() ?? ""}
    initialPlan={draft?.module === "poth" ? draft.payload : null} />;
}
