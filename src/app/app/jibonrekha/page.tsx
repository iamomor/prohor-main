import { requireWorkspace } from "@/lib/auth/require-workspace";
import { AccountRecords } from "@/features/jibonrekha/AccountRecords";
import { ConnectedWellbeing } from "@/features/jibonrekha/google-health/ConnectedWellbeing";
import { googleHealthConfig } from "@/features/jibonrekha/google-health/server";
import { backgroundSyncConfigured } from "@/features/jibonrekha/google-health/scheduler-auth";

export default async function RecordsPage({ searchParams }: { searchParams: Promise<{ googleHealth?: string | string[] }> }) {
  await requireWorkspace("mother");
  const { googleHealth } = await searchParams;
  const result = typeof googleHealth === "string" ? googleHealth : undefined;
  const configured = Boolean(googleHealthConfig());
  return <AccountRecords showConnectedWellbeing={configured && Boolean(result)} connectedWellbeing={configured
    ? <ConnectedWellbeing initialResult={result} automatic={backgroundSyncConfigured(process.env)} />
    : undefined} />;
}
