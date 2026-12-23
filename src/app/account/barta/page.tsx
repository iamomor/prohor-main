import { BartaHelpCard } from "@/features/barta/BartaHelpCard";
import { BartaWorkspace } from "@/features/barta/BartaWorkspace";
import { redirect } from "next/navigation";
import { requireAccount } from "@/lib/auth/require-workspace";
import { loadModuleDraft } from "@/lib/module-drafts";

export const metadata = { title: "আমার বার্তা | প্রহর · My Barta | PROHOR" };

export default async function AccountBartaPage() {
  const profile = await requireAccount();
  // Barta is a mother module: only mother membership opens it here; other
  // roles get the honest redirect notice instead of an orphan workspace.
  const motherMember = profile.roles ? profile.roles.includes("mother") : profile.role === "mother";
  if (!motherMember) redirect("/account?notice=mother");
  const draft = await loadModuleDraft(profile.user_id, "barta");
  return (
    <BartaWorkspace
      key={profile.user_id}
      account={profile.user_id}
      initialQuestion={draft?.module === "barta" ? draft.payload.question : ""}
      help={<BartaHelpCard variant="app" />}
    />
  );
}
