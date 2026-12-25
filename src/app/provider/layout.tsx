import { requireWorkspace } from "@/lib/auth/require-workspace";
import { AuthShell } from "@/features/auth/AuthShell";
import { InitialLanguage } from "@/i18n/initial-language";
export const dynamic = "force-dynamic";
export default async function ProviderLayout({ children }: { children: React.ReactNode }) {
  const profile = await requireWorkspace("provider");
  // Doctor and স্বাস্থ্যকর্মী share the provider workspace; name the kind(s)
  // the account actually holds, with a plain fallback before approval data.

  const kinds = profile.providerKinds ?? [];
  const roleLabel = kinds.includes("doctor") && kinds.includes("chw")
    ? { en: "Doctor & community health worker", bn: "ডাক্তার ও স্বাস্থ্যকর্মী" }
    : kinds.includes("doctor")
      ? { en: "Doctor", bn: "ডাক্তার" }
      : kinds.includes("chw")
        ? { en: "Community health worker", bn: "স্বাস্থ্যকর্মী" }
        : { en: "Care provider", bn: "সেবাদাতা" };
  return <InitialLanguage><AuthShell nav="provider" userName={profile.display_name} userEmail={profile.email} roleLabel={roleLabel} multiRole={(profile.roles?.length ?? 1) > 1}>{children}</AuthShell></InitialLanguage>;

}
