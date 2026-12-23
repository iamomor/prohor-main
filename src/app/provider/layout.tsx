import { requireWorkspace } from "@/lib/auth/require-workspace";
import { AuthShell } from "@/features/auth/AuthShell";
export const dynamic = "force-dynamic";
export default async function ProviderLayout({ children }: { children: React.ReactNode }) {
  const profile = await requireWorkspace("provider");
  return <AuthShell nav="provider" userName={profile.display_name}>{children}</AuthShell>;
}
