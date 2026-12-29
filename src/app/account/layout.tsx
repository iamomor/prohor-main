import { requireAccount } from "@/lib/auth/require-workspace";
import { AuthShell } from "@/features/auth/AuthShell";
import { InitialLanguage } from "@/i18n/initial-language";
export const dynamic = "force-dynamic";
export default async function AccountLayout({ children }: { children: React.ReactNode }) {
  const profile = await requireAccount();
  // /account (and /account/poth) serves every role, so the label follows the
  // signed-in role instead of assuming one.
  const kinds = profile.providerKinds ?? [];
  const roleLabel = profile.isAdmin
    ? { en: "Admin", bn: "অ্যাডমিন" }
    : profile.role === "mother"
    ? { en: "Mother", bn: "মা" }
    : profile.role === "supporter"
      ? { en: "Supporter", bn: "সহায়তাকারী" }
      : profile.role === "provider"
        ? kinds.includes("doctor") && kinds.includes("chw")
          ? { en: "Doctor & community health worker", bn: "ডাক্তার ও স্বাস্থ্যকর্মী" }
          : kinds.includes("doctor")
            ? { en: "Doctor", bn: "ডাক্তার" }
            : kinds.includes("chw")
              ? { en: "Community health worker", bn: "স্বাস্থ্যকর্মী" }
              : { en: "Care provider", bn: "সেবাদাতা" }
        : { en: "Member", bn: "সদস্য" };
  return <InitialLanguage><AuthShell nav={profile.isAdmin ? "admin" : profile.role} userName={profile.display_name} userEmail={profile.email} roleLabel={roleLabel} multiRole={(profile.roles?.length ?? 1) > 1}>{children}</AuthShell></InitialLanguage>;
}
