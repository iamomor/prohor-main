import { AccountRecords } from "@/features/jibonrekha/AccountRecords";
import { notFound } from "next/navigation";
import { RoleFixture } from "./RoleFixture";
import { ShellFixture } from "./ShellFixture";

export default async function Page({ searchParams }: { searchParams: Promise<{ mode?: string }> }) {
  if (process.env.NODE_ENV !== "development") notFound();
  const { mode } = await searchParams;
  if (mode === "shell") return <ShellFixture />;
  if (mode === "supporter" || mode === "provider" || mode === "provider-queue") return <RoleFixture mode={mode} />;
  return <AccountRecords accountId="synthetic" connectedWellbeing={mode === "connected" ? { automatic: false } : undefined} />;
}
