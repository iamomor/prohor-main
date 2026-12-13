import { ShusthotaOverview } from "@/features/shusthota/ShusthotaOverview";
import { requireWorkspace } from "@/lib/auth/require-workspace";

export default async function ShusthotaPage() {
  const profile = await requireWorkspace("mother");
  const demoAccount = ["test.mother@prohor.demo", "mother@prohor.local"].includes(profile.email?.toLowerCase() ?? "");
  return <ShusthotaOverview demoAccount={demoAccount} renderedAt={Date.now()} />;
}
