import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { requireAccount } from "@/lib/auth/require-workspace";
import { AccountWorkspace } from "@/features/auth/AccountWorkspace";
import { RoleRedirectNotice } from "@/features/auth/RoleRedirectNotice";
import { DoctorOnboarding } from "@/features/bondhon/DoctorOnboarding";
import { DoctorInviteReturn } from "@/features/bondhon/DoctorInvitationLanding";
import { MembershipPanel } from "@/features/auth/account/MembershipPanel";
import { demoPlan, type PricingAudience } from "@/lib/membership/catalog";
export const metadata: Metadata = { title: "আমার অ্যাকাউন্ট · My account" };
// Mothers have one account URL inside their signed-in workspace; other roles keep this shell.
// A role-mismatch notice is forwarded, never dropped on the mother redirect.
export default async function AccountPage({ searchParams }: { searchParams: Promise<{ notice?: string; membership?: string; doctorInvite?: string }> }) {
  const profile = await requireAccount();
  const { notice, membership, doctorInvite } = await searchParams;
  const plan = demoPlan(membership);
  // Admin is a platform role, not a care role: no mother onboarding, no
  // care workspace — the admin panel is the whole account.
  if (profile.isAdmin) redirect("/account/admin");
  if (profile.role === "mother") {
    const params = new URLSearchParams();
    if (typeof notice === "string") params.set("notice", notice);
    if (doctorInvite === "1") params.set("doctorInvite", "1");
    if (plan) params.set("membership", plan.id);
    redirect(`/app/account${params.size ? `?${params}` : ""}${plan ? "#membership" : ""}`);
  }
  const audiences: PricingAudience[] = [];
  if (profile.providerKinds?.includes("doctor")) audiences.push("doctor");
  if (profile.roles?.includes("mother")) audiences.push("mother");
  return <><RoleRedirectNotice notice={notice} role={profile.role} multiRole={(profile.roles?.length ?? 1) > 1} /><AccountWorkspace />
    <MembershipPanel account={profile.user_id} audiences={audiences} selection={plan?.id} />
    <div className="mt-6 space-y-4">{doctorInvite === "1" && <DoctorInviteReturn />}<DoctorOnboarding /></div></>;
}
