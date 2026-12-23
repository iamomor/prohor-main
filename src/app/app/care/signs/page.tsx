import type { Metadata } from "next";
import { DangerSigns } from "@/features/shonket/care/CareGuides";
import { requireWorkspace } from "@/lib/auth/require-workspace";

export const metadata: Metadata = { title: "Danger signs · বিপদচিহ্ন | Shonket · সংকেত" };

export default async function CareSignsPage({ searchParams }: { searchParams: Promise<{ topic?: string }> }) {
  const profile = await requireWorkspace("mother");
  const { topic } = await searchParams;
  return <DangerSigns account={profile.user_id} name={profile.display_name ?? ""} initialTopic={typeof topic === "string" ? topic : undefined} />;
}
