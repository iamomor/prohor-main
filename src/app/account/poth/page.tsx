import { PothDirectoryMvp } from "@/features/poth/PothDirectoryMvp";
import { requireAccount } from "@/lib/auth/require-workspace";
import { loadModuleDraft } from "@/lib/module-drafts";

export const metadata = { title: "My Poth | PROHOR" };

export default async function AccountPothPage() {
  const profile = await requireAccount();
  const draft = await loadModuleDraft(profile.user_id, "poth");
  return <PothDirectoryMvp embedded account={profile.user_id}
    mapKey={process.env.MAP_API_KEY?.trim() ?? ""}
    initialPlan={draft?.module === "poth" ? draft.payload : null} />;
}
