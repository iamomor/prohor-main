"use client";

import { CareRequestDetail } from "@/features/bondhon/CareRequestDetail";
import { SupportTasksPanel } from "@/features/bondhon/SupportTasksPanel";
import { BondhonWorkspace } from "@/features/bondhon/BondhonWorkspace";

export function RoleFixture({ mode }: { mode: "supporter" | "provider" | "provider-queue" }) {
  return <main className="mx-auto max-w-6xl px-4 py-6">
    {mode === "provider-queue" ? <BondhonWorkspace profile={{ user_id: "22222222-2222-4222-a222-222222222222", role: "provider", display_name: "Synthetic provider" }} /> : mode === "supporter" ? <SupportTasksPanel role="supporter" connections={[]} /> : <CareRequestDetail
      account="22222222-2222-4222-a222-222222222222"
      requestId="11111111-1111-4111-a111-111111111111" provider onBack={() => window.history.back()}
    />}
  </main>;
}
