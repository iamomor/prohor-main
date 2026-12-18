import type { Metadata } from "next";
import { CareHub } from "@/features/shonket/CareHub";
import { requireWorkspace } from "@/lib/auth/require-workspace";

export const metadata: Metadata = {
  title: "Care & support | Shonket",
  description: "Reach a person, manage who can see your information and find reviewed safety information.",
};

export default async function CareHubPage() {
  const profile = await requireWorkspace("mother");
  return <CareHub account={profile.user_id} name={profile.display_name ?? ""} />;
}
