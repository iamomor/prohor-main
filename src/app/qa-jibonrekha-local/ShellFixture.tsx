"use client";

import { AuthShell } from "@/features/auth/AuthShell";
import { AccountRecords } from "@/features/jibonrekha/AccountRecords";

export function ShellFixture() {
  return <AuthShell nav="mother" userName="Synthetic mother" previewPath="/app/jibonrekha">
    <AccountRecords accountId="synthetic" userName="Synthetic mother" />
  </AuthShell>;
}
