import type { Metadata } from "next";
import { requireWorkspace } from "@/lib/auth/require-workspace";
import { TemplateLibrary } from "@/features/provider/TemplateLibrary";
import { TemplateAccessNotice } from "@/features/provider/TemplateAccessNotice";

export const metadata: Metadata = { title: "Administrative templates · PROHOR" };

export default async function ProviderTemplatesPage() {
  const profile = await requireWorkspace("provider");
  if (!profile.providerKinds?.includes("doctor")) return <TemplateAccessNotice />;
  return <TemplateLibrary key={profile.user_id} account={profile.user_id} />;
}
