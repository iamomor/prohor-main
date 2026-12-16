import { AccountRecords } from "@/features/jibonrekha/AccountRecords";
import { notFound } from "next/navigation";
import { RoleFixture } from "./RoleFixture";
import { ShellFixture } from "./ShellFixture";

export default async function Page({ searchParams }: { searchParams: Promise<{ mode?: string; googleHealth?: string | string[] }> }) {
  if (process.env.NODE_ENV !== "development") notFound();
  const { mode, googleHealth } = await searchParams;
  if (mode === "shell" || mode === "shell-connected") return <ShellFixture connected={mode === "shell-connected"} />;
  if (mode === "supporter" || mode === "provider" || mode === "provider-queue") return <RoleFixture mode={mode} />;
  return <AccountRecords accountId="synthetic" connectedWellbeing={mode === "connected" ? {
    automatic: false, initialResult: typeof googleHealth === "string" ? googleHealth : undefined,
  } : undefined} />;
}
