import { requireAccount } from "@/lib/auth/require-workspace";
import { AuthShell } from "@/features/auth/AuthShell";
import { providerKindLabel } from "@/features/auth/shell-nav";
export const dynamic = "force-dynamic";
export default async function AccountLayout({ children }: { children: React.ReactNode }) {
  const profile = await requireAccount();
  return <AuthShell nav={profile.role} userName={profile.display_name} roleLabel={profile.role === "provider" ? providerKindLabel(profile.providerKinds) : null} multiRole={(profile.roles?.length ?? 1) > 1}>{children}</AuthShell>;
}
