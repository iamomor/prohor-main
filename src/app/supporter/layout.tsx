import { requireWorkspace } from "@/lib/auth/require-workspace";
import { AuthShell } from "@/features/auth/AuthShell";
import { InitialLanguage } from "@/i18n/initial-language";
export const dynamic = "force-dynamic";
export default async function SupporterLayout({ children }: { children: React.ReactNode }) {
  const profile = await requireWorkspace("supporter");
  return <InitialLanguage><AuthShell nav="supporter" userName={profile.display_name} userEmail={profile.email} roleLabel={{ en: "Supporter", bn: "সহায়তাকারী" }} multiRole={(profile.roles?.length ?? 1) > 1}>{children}</AuthShell></InitialLanguage>;
}
