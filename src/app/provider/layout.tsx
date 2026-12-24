import { requireWorkspace } from "@/lib/auth/require-workspace";
import { AuthShell } from "@/features/auth/AuthShell";
import { providerKindLabel } from "@/features/auth/shell-nav";
export const dynamic = "force-dynamic";
export default async function ProviderLayout({ children }: { children: React.ReactNode }) {
  const profile = await requireWorkspace("provider");
  // Doctor and স্বাস্থ্যকর্মী share the provider workspace; name the kind(s)
  // the account actually holds, with a plain fallback before approval data.
  return <AuthShell nav="provider" userName={profile.display_name} roleLabel={providerKindLabel(profile.providerKinds)}>{children}</AuthShell>;
}
