import { requireWorkspace } from "@/lib/auth/require-workspace";
import { BondhonWorkspace } from "@/features/bondhon/BondhonWorkspace";
export default async function BondhonPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const params = await searchParams;
  // Allowlisted entry only; anything else is ignored. The question itself
  // never travels in the URL.
  const consultEntry = params.entry === "barta-consult";
  return <BondhonWorkspace profile={await requireWorkspace("mother")} consultEntry={consultEntry} />;
}
