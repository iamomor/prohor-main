import type { Metadata } from "next";
import { ConcernForm } from "@/features/shonket/ConcernForm";
import { ShonketCareNavigation } from "@/features/shonket/ShonketPublicFrame";
import { requireWorkspace } from "@/lib/auth/require-workspace";
import { loadModuleDraft } from "@/lib/module-drafts";

export const metadata: Metadata = {
  title: "Prepare a message | Shonket",
  description: "Prepare a message for human support.",
};

export default async function CareRequestPage() {
  const profile = await requireWorkspace("mother");
  const draft = await loadModuleDraft(profile.user_id, "shonket");
  return <><ShonketCareNavigation current="form" /><ConcernForm initialMessage={draft?.module === "shonket" ? draft.payload.message : ""} /></>;
}
