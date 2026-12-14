import { requireWorkspace } from "@/lib/auth/require-workspace";
import { Workspace } from "@/features/auth/Workspace";
import { BondhonWorkspace } from "@/features/bondhon/BondhonWorkspace";
import { ProviderQueue } from "@/features/shonket/ProviderQueue";
import { ShowcaseAccount } from "@/features/shusthota/demo/ShowcaseAccount";
export default async function Provider() {
  const profile = await requireWorkspace("provider");
  return <Workspace profile={profile}><ShowcaseAccount /><ProviderQueue /><BondhonWorkspace profile={profile} embedded /></Workspace>;
}
