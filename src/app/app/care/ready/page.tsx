import type { Metadata } from "next";
import { GetReady } from "@/features/shonket/care/CareGuides";
import { requireWorkspace } from "@/lib/auth/require-workspace";

export const metadata: Metadata = { title: "Be ready | Shonket" };

export default async function CareReadyPage() {
  const profile = await requireWorkspace("mother");
  return <GetReady account={profile.user_id} name={profile.display_name ?? ""} />;
}
