"use client";
import { useLanguage } from "@/i18n/use-language";
import type { OwnProfile } from "@/lib/auth/access";
import { providerKindLabel } from "./shell-nav";

export function Workspace({ profile, children }: { profile: OwnProfile; children?: React.ReactNode }) {
  const { t } = useLanguage();

  // Mother workspace: the AuthShell sidebar owns account + sign-out; MotherDashboard owns the page header.
  if (profile.role === "mother") return <div className="w-full">{children}</div>;

  return (
    <div className="grid gap-8">
      <header className="flex flex-wrap items-center justify-between gap-4 border-b border-pro-border pb-4">
        <div className="grid gap-1">
          <p className="w-fit rounded-pill border border-pro-border bg-pro-surface px-2.5 py-0.5 text-sm font-semibold text-pro-primary">
            {profile.role === "supporter"
              ? t({ en: "Demo supporter portal (synthetic data)", bn: "ডেমো সহায়ক পোর্টাল" })
              : profile.providerKinds?.includes("chw") && !profile.providerKinds.includes("doctor")
                ? t({ en: "Demo CHW portal — community health worker (synthetic data)", bn: "ডেমো স্বাস্থ্যকর্মী পোর্টাল" })
                : t({ en: `Demo ${providerKindLabel(profile.providerKinds).en} portal (synthetic data)`, bn: `ডেমো ${providerKindLabel(profile.providerKinds).bn} পোর্টাল` })}
          </p>
          <h1 className="pro-editorial text-2xl font-bold text-pro-text sm:text-3xl">
            {t({ en: "Care request queue", bn: "সহায়তা অনুরোধের তালিকা" })}
          </h1>
          {profile.display_name && (
            <p className="text-pro-muted">{t({ en: "Signed in as", bn: "সাইন ইন করেছেন" })} {profile.display_name}</p>
          )}
        </div>
        {/* Poth + Bondhon live once in the role sidebar / mobile bottom nav;
            repeating them as header buttons was the duplicate-nav fault. */}
      </header>
      {children}
    </div>
  );
}
