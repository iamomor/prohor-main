"use client";

import { AuthShell } from "@/features/auth/AuthShell";
import { AccountRecords } from "@/features/jibonrekha/AccountRecords";

export function ShellFixture({ connected = false }: { connected?: boolean }) {
  return <AuthShell nav="mother" userName="আমার অ্যাকাউন্ট" previewPath="/app/jibonrekha">
    <AccountRecords accountId="synthetic" userName="আমার অ্যাকাউন্ট" connectedWellbeing={connected ? { automatic: false } : undefined} />
  </AuthShell>;
}
