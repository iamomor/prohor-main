import type { Metadata } from "next";
import { RequestStatus } from "@/features/shonket/care/CareRequests";
import { requireWorkspace } from "@/lib/auth/require-workspace";

export const metadata: Metadata = {
  title: "Request status · অনুরোধের অবস্থা | Shonket · সংকেত",
  description: "Status of your care request, as saved in PROHOR.",
};

export default async function CareRequestStatusPage({ searchParams }: { searchParams: Promise<{ id?: string }> }) {
  const profile = await requireWorkspace("mother");
  const { id } = await searchParams;
  return <RequestStatus account={profile.user_id} name={profile.display_name ?? ""} requestId={typeof id === "string" ? id : undefined} />;
}
