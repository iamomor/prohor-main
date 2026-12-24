import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { requireAccount } from "@/lib/auth/require-workspace";
import { AccountWorkspace } from "@/features/auth/AccountWorkspace";
import { RoleRedirectNotice } from "@/features/auth/RoleRedirectNotice";
import { DoctorOnboarding } from "@/features/bondhon/DoctorOnboarding";
export const metadata: Metadata = { title: "আমার অ্যাকাউন্ট | প্রহর · My account | PROHOR" };
// Mothers have one account URL inside their signed-in workspace; other roles keep this shell.
// A role-mismatch notice is forwarded, never dropped on the mother redirect.
export default async function AccountPage({ searchParams }: { searchParams: Promise<{ notice?: string }> }) {
  const profile = await requireAccount();
  const { notice } = await searchParams;
  if (profile.role === "mother") redirect(notice ? `/app/account?notice=${encodeURIComponent(notice)}` : "/app/account");
  return <><RoleRedirectNotice notice={notice} role={profile.role} multiRole={(profile.roles?.length ?? 1) > 1} /><AccountWorkspace /><div className="mt-6"><DoctorOnboarding /></div></>;
}
