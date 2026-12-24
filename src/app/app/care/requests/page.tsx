import type { Metadata } from "next";
import { MyRequests } from "@/features/shonket/care/CareRequests";
import { requireWorkspace } from "@/lib/auth/require-workspace";

export const metadata: Metadata = { title: "My requests · আমার অনুরোধ | Shonket · সংকেত" };

export default async function MyRequestsPage() {
  const profile = await requireWorkspace("mother");
  return <MyRequests account={profile.user_id} name={profile.display_name ?? ""} />;
}
