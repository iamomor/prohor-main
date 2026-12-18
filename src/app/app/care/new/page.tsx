import type { Metadata } from "next";
import { CareFlow } from "@/features/shonket/care/CareFlow";
import { requireWorkspace } from "@/lib/auth/require-workspace";
import { loadModuleDraft } from "@/lib/module-drafts";

export const metadata: Metadata = {
  title: "Tell a person | Shonket",
  description: "Prepare a message for human support, choose who gets it and what is shared, then send.",
};

export default async function CareRequestPage() {
  const profile = await requireWorkspace("mother");
  const draft = await loadModuleDraft(profile.user_id, "shonket");
  return <CareFlow key={profile.user_id} account={profile.user_id} initialMessage={draft?.module === "shonket" ? draft.payload.message : ""} />;
}
