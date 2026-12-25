import { requireWorkspace } from "@/lib/auth/require-workspace";
import { AuthShell } from "@/features/auth/AuthShell";
import { InitialLanguage } from "@/i18n/initial-language";
export const dynamic = "force-dynamic";
export default async function MotherLayout({ children }: { children: React.ReactNode }) {
  const profile = await requireWorkspace("mother");
  return <InitialLanguage><AuthShell nav="mother" userName={profile.display_name} userEmail={profile.email} roleLabel={{ en: "Mother", bn: "মা" }} multiRole={(profile.roles?.length ?? 1) > 1}>{children}</AuthShell></InitialLanguage>;
}
