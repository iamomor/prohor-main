import type { Metadata } from "next";
import { requireWorkspace } from "@/lib/auth/require-workspace";
import { Workspace } from "@/features/auth/Workspace";
import { ProviderInbox } from "@/features/shonket/care/ProviderInbox";
import { ShowcaseAccount } from "@/features/shusthota/demo/ShowcaseAccount";
export const metadata: Metadata = { title: "সহায়তা অনুরোধ | প্রহর · Care requests | PROHOR" };
export default async function Provider() {
  const profile = await requireWorkspace("provider");
  return <Workspace profile={profile}><ShowcaseAccount /><ProviderInbox account={profile.user_id} role={profile.providerKinds?.includes("doctor") && profile.providerKinds.includes("chw") ? "doctor_health_worker" : profile.providerKinds?.includes("doctor") ? "doctor" : profile.providerKinds?.includes("chw") ? "health_worker" : "provider"} /></Workspace>;
}
