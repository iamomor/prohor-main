import { requireWorkspace } from "@/lib/auth/require-workspace";
import { AuthShell } from "@/features/auth/AuthShell";
import { providerKindLabel } from "@/features/auth/shell-nav";
export const dynamic = "force-dynamic";
export default async function ProviderLayout({ children }: { children: React.ReactNode }) {
  const profile = await requireWorkspace("provider");
  return <AuthShell nav="provider" userName={profile.display_name} roleLabel={providerKindLabel(profile.providerKinds)} multiRole={(profile.roles?.length ?? 1) > 1}>{children}</AuthShell>;
}
