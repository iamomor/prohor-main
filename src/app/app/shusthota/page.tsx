import { ShusthotaOverview } from "@/features/shusthota/ShusthotaOverview";
import { requireWorkspace } from "@/lib/auth/require-workspace";
import { isDemoAccount } from "@/lib/demo-accounts";

export default async function ShusthotaPage() {
  const profile = await requireWorkspace("mother");
  const showcaseAccount = isDemoAccount(profile.user_id);
  // eslint-disable-next-line react-hooks/purity -- Use one request timestamp for server render and hydration.
  return <ShusthotaOverview demoAccount={showcaseAccount} showcaseAccount={showcaseAccount} renderedAt={Date.now()} />;
}
