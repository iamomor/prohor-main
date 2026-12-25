import type { Metadata } from "next";
import { AccountWorkspace } from "@/features/auth/AccountWorkspace";
import { RoleRedirectNotice } from "@/features/auth/RoleRedirectNotice";
import { ShowcaseAccount } from "@/features/shusthota/demo/ShowcaseAccount";
import { DoctorOnboarding } from "@/features/bondhon/DoctorOnboarding";
import { DoctorInviteReturn } from "@/features/bondhon/DoctorInvitationLanding";
import { requireWorkspace } from "@/lib/auth/require-workspace";
import { MembershipPanel } from "@/features/auth/account/MembershipPanel";
import { AppointmentsPanel } from "@/features/jibonrekha/AppointmentsPanel";
import { demoPlan, type PricingAudience } from "@/lib/membership/catalog";
export const metadata: Metadata = { title: "আমার অ্যাকাউন্ট · My account" };
export default async function MotherAccountPage({ searchParams }: { searchParams: Promise<{ notice?: string; membership?: string; doctorInvite?: string }> }) {
  const profile = await requireWorkspace("mother");
  const { notice, membership, doctorInvite } = await searchParams;
  const plan = demoPlan(membership);
  const audiences: PricingAudience[] = ["mother"];
  if (profile.providerKinds?.includes("doctor")) audiences.push("doctor");
  return <><ShowcaseAccount /><RoleRedirectNotice notice={notice} role="mother" multiRole={(profile.roles?.length ?? 1) > 1} /><AccountWorkspace />
    <AppointmentsPanel />
    <MembershipPanel account={profile.user_id} audiences={audiences} selection={plan?.id} />
    <div className="mt-6 space-y-4">{doctorInvite === "1" && <DoctorInviteReturn />}<DoctorOnboarding /></div></>;
}
