import type { Metadata } from "next";
import { BartaHelpCard } from "@/features/barta/BartaHelpCard";
import { BartaWorkspace } from "@/features/barta/BartaWorkspace";
import { requireWorkspace } from "@/lib/auth/require-workspace";

export const metadata: Metadata = {
  title: "Ask PROHOR | Barta",
  description:
    "Ask a maternal-health education question in Bangla or English and see the sources.",
};

/** Barta inside the signed-in shell. The public /ask page stays available without sign-in. */
export default async function AppAskPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string | string[] }>;
}) {
  const { q } = await searchParams;
  const profile = await requireWorkspace("mother");
  // The composer starts empty. A stored/seeded module draft once pre-filled
  // it with somebody else's question on every visit; only an explicit ?q=
  // handoff she tapped may pre-fill, and it is never sent by itself.
  const initialQuestion = typeof q === "string" ? q.slice(0, 1200) : "";
  return (
    <BartaWorkspace
      key={profile.user_id}
      account={profile.user_id}
      initialQuestion={initialQuestion}
      help={<BartaHelpCard variant="app" />}
    />
  );
}
