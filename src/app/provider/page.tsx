import type { Metadata } from "next";
import { requireWorkspace } from "@/lib/auth/require-workspace";
import { Workspace } from "@/features/auth/Workspace";
import { ProviderInbox } from "@/features/shonket/care/ProviderInbox";
import { ShowcaseAccount } from "@/features/shusthota/demo/ShowcaseAccount";
import { TemplateLibraryLink } from "@/features/provider/TemplateAccessNotice";
export const metadata: Metadata = { title: "সহায়তা অনুরোধ · Care requests" };
export default async function Provider() {
  const profile = await requireWorkspace("provider");
  return <Workspace profile={profile}><ShowcaseAccount />
    {profile.providerKinds?.includes("doctor") && <TemplateLibraryLink />}
    <ProviderInbox account={profile.user_id} role={profile.providerKinds?.includes("doctor") && profile.providerKinds.includes("chw") ? "doctor_health_worker" : profile.providerKinds?.includes("doctor") ? "doctor" : profile.providerKinds?.includes("chw") ? "health_worker" : "provider"} />
  </Workspace>;
}
