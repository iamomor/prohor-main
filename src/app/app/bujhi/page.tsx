import { requireWorkspace } from "@/lib/auth/require-workspace";
import Link from "next/link";
import { BujhiTasks } from "@/features/bujhi/BujhiTasks";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { AccountReportReview } from "@/features/bujhi/AccountReportReview";

import { createServerSupabase } from "@/lib/supabase/server";
import { loadModuleDraft } from "@/lib/module-drafts";
import { isDemoAccount } from "@/lib/demo-accounts";


async function createPregnancy(form: FormData) {
  "use server";
  await requireWorkspace("mother");
  const label = form.get("label");
  if (typeof label !== "string" || !label.trim() || label.length > 100) redirect("/app/bujhi?recordError=1");
  const db = await createServerSupabase();
  if (!db) redirect("/app/bujhi?recordError=1");
  // Via jr_save, not a direct table insert, so the direct PostgREST write
  // grant on pregnancy_records can stay revoked (Jibonrekha M30 lockdown).
  const result = await db.rpc("jr_save", {
    p_action: "pregnancy",
    p_data: { label: label.trim(), due: null, period: null },
    p_key: crypto.randomUUID(),
  });
  if (result.error || !result.data) redirect("/app/bujhi?recordError=1");
  // The client router keeps this page cached; without this the new record stays hidden until a reload.
  revalidatePath("/app/bujhi");
  redirect("/app/bujhi#report-review");
}

export default async function ReportPage({ searchParams }: { searchParams: Promise<{ recordError?: string }> }) {
  const profile = await requireWorkspace("mother");
  const db = await createServerSupabase();
  const [availability, draft, result] = await Promise.all([
    db ? db.from("bujhi_document_reviews").select("id").limit(1) : Promise.resolve(null),
    isDemoAccount(profile.user_id) ? loadModuleDraft(profile.user_id, "bujhi") : Promise.resolve(null),
    db ? db.from("pregnancy_records").select("id, label, owner_user_id")
      .eq("owner_user_id", profile.user_id).order("created_at") : Promise.resolve(null),
  ]);
  if (!availability || availability.error) return <BujhiTasks motherRecords>


    <div id="report-review" tabIndex={-1} className="mx-auto max-w-6xl px-4 py-6 sm:px-6">

      <p className="mb-4 text-pro-text" role="status">Account report saving is unavailable. You can continue with a local review.</p>
      <AccountReportReview pregnancies={[]} savingAvailable={false} />
    </div>
  </BujhiTasks>;
  if (result?.error || !result) return <BujhiTasks motherRecords><div id="report-review" tabIndex={-1} className="mx-auto max-w-6xl p-6"><h2 className="text-2xl">রিপোর্ট যাচাই</h2><p role="alert">Pregnancy records could not be loaded. Saving is unavailable; local explanation remains available.</p><AccountReportReview pregnancies={[]} savingAvailable={false} /></div></BujhiTasks>;
  if (result.data.length) return <BujhiTasks motherRecords hasSample={draft?.module === "bujhi"}><div id="report-review" tabIndex={-1}><AccountReportReview sampleDraft={draft?.module === "bujhi" ? draft.payload : undefined} pregnancies={result.data.map((item) => ({ id: item.id, label: item.label }))} /></div></BujhiTasks>;
  const { recordError } = await searchParams;
  return <BujhiTasks motherRecords openReport={Boolean(recordError)}><div id="report-review" tabIndex={-1} className="mx-auto grid max-w-6xl gap-4 p-6 text-pro-text">

    <AccountReportReview pregnancies={[]} />
    <details><summary className="min-h-12 cursor-pointer font-semibold">Create a record for optional saving</summary>
    <p>Use fictional information in this prototype.</p>
    <form action={createPregnancy} className="grid gap-4 rounded-card border border-pro-border bg-pro-elevated p-5 sm:p-6">
      <label htmlFor="pregnancy-label" className="font-semibold">Pregnancy record name</label>
      <input id="pregnancy-label" name="label" required maxLength={100} className="min-h-12 rounded-field border border-pro-control-border bg-pro-bg px-3 focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-pro-focus" />
      <button className="min-h-12 rounded-field bg-pro-primary px-4 font-semibold text-pro-on-primary focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-pro-focus sm:w-fit">Create record</button>
      {recordError && <p role="alert">The record could not be created. Check the name and try again.</p>}
    </form></details>
    <Link href="/accessibility" className="min-h-12 text-pro-primary underline">Adjust how you use PROHOR</Link>
  </div></BujhiTasks>;
}
