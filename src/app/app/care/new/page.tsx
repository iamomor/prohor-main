import type { Metadata } from "next";
import { CareFlow } from "@/features/shonket/care/CareFlow";
import { isSeededSample } from "@/features/shonket/care/care-flow-logic";
import { requireWorkspace } from "@/lib/auth/require-workspace";
import { loadModuleDraft } from "@/lib/module-drafts";

export const metadata: Metadata = {
  title: "Tell a person · একজন মানুষকে জানান | Shonket · সংকেত",
  description: "Prepare a message for human support, choose who gets it and what is shared, then send.",
};

export default async function CareRequestPage() {
  const profile = await requireWorkspace("mother");
  const draft = await loadModuleDraft(profile.user_id, "shonket");
  const saved = draft?.module === "shonket" ? draft.payload.message : "";
  // The demo seed used to plant a sample sentence as her own draft. It is
  // never shown as her words: the client clears that account draft instead.
  const sampleDraft = isSeededSample(saved);
  return <CareFlow key={profile.user_id} account={profile.user_id}
    initialMessage={sampleDraft ? "" : saved} sampleDraft={sampleDraft} />;
}
