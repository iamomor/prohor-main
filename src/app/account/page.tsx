import { redirect } from "next/navigation";
import { requireAccount } from "@/lib/auth/require-workspace";
import { AccountWorkspace } from "@/features/auth/AccountWorkspace";
import { RoleRedirectNotice } from "@/features/auth/RoleRedirectNotice";
import { DoctorOnboarding } from "@/features/bondhon/DoctorOnboarding";
// Mothers have one account URL inside their signed-in workspace; other roles keep this shell.
export default async function AccountPage({ searchParams }: { searchParams: Promise<{ notice?: string }> }) {
  const profile = await requireAccount();
  if (profile.role === "mother") redirect("/app/account");
  const { notice } = await searchParams;
  return <><RoleRedirectNotice notice={notice} role={profile.role} /><AccountWorkspace /><div className="mt-6"><DoctorOnboarding /></div></>;
}
