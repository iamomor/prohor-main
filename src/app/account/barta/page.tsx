import { BartaHelpCard } from "@/features/barta/BartaHelpCard";
import { BartaWorkspace } from "@/features/barta/BartaWorkspace";
import { requireAccount } from "@/lib/auth/require-workspace";
import { loadModuleDraft } from "@/lib/module-drafts";

export const metadata = { title: "My Barta | PROHOR" };

export default async function AccountBartaPage() {
  const profile = await requireAccount();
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
