import type { Metadata } from "next";
import { AccountWorkspace } from "@/features/auth/AccountWorkspace";
import { RoleRedirectNotice } from "@/features/auth/RoleRedirectNotice";
import { ShowcaseAccount } from "@/features/shusthota/demo/ShowcaseAccount";
import { DoctorOnboarding } from "@/features/bondhon/DoctorOnboarding";
import { requireWorkspace } from "@/lib/auth/require-workspace";
export const metadata: Metadata = { title: "আমার অ্যাকাউন্ট | প্রহর · My account | PROHOR" };
export default async function MotherAccountPage({ searchParams }: { searchParams: Promise<{ notice?: string }> }) {
  const profile = await requireWorkspace("mother");
  const { notice } = await searchParams;
  return <><ShowcaseAccount /><RoleRedirectNotice notice={notice} role="mother" multiRole={(profile.roles?.length ?? 1) > 1} /><AccountWorkspace /><div className="mt-6"><DoctorOnboarding /></div></>;
}
