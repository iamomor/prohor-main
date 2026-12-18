import { requireWorkspace } from "@/lib/auth/require-workspace";
import { Workspace } from "@/features/auth/Workspace";
import { BondhonWorkspace } from "@/features/bondhon/BondhonWorkspace";
import { ProviderInbox } from "@/features/shonket/care/ProviderInbox";
import { ShowcaseAccount } from "@/features/shusthota/demo/ShowcaseAccount";
export default async function Provider() {
  const profile = await requireWorkspace("provider");
  return <Workspace profile={profile}><ShowcaseAccount /><ProviderInbox account={profile.user_id} role={profile.providerKinds?.includes("doctor") ? "doctor" : profile.providerKinds?.includes("chw") ? "health_worker" : "provider"} /><BondhonWorkspace profile={profile} embedded /></Workspace>;
}
