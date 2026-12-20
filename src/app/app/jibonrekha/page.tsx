import { requireWorkspace } from "@/lib/auth/require-workspace";
import { AccountRecords } from "@/features/jibonrekha/AccountRecords";
import { googleHealthConfig } from "@/features/jibonrekha/google-health/server";
import { backgroundSyncConfigured } from "@/features/jibonrekha/google-health/scheduler-auth";

export default async function RecordsPage({ searchParams }: { searchParams: Promise<{ googleHealth?: string | string[] }> }) {
  const profile = await requireWorkspace("mother");
  const { googleHealth } = await searchParams;
  const result = typeof googleHealth === "string" ? googleHealth : undefined;
  const configured = Boolean(googleHealthConfig());
  return <AccountRecords key={profile.user_id} accountId={profile.user_id} userName={profile.display_name ?? undefined}
    phoneSyncEnabled={process.env.PROHOR_WEARABLE_ENABLED === "true"} connectedWellbeing={configured
    ? { initialResult: result, automatic: backgroundSyncConfigured(process.env) }
    : undefined} />;
}
