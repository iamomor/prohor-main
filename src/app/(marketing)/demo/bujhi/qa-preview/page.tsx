import { AuthShell } from "@/features/auth/AuthShell";
import { BujhiTasks } from "@/features/bujhi/BujhiTasks";
import { AccountReportReview } from "@/features/bujhi/AccountReportReview";
import { ReportLibraryView, type LibraryTab } from "@/features/bujhi/ReportLibraryView";
import { KitExperience } from "@/features/bujhi/KitExperience";

export default async function Preview({ searchParams }: { searchParams: Promise<{ kit?: string; library?: string; empty?: string }> }) {
  const { kit, library, empty } = await searchParams;
  const tab: LibraryTab = library === "pending" || library === "rejected" ? library : "saved";
  return <AuthShell nav="mother" previewPath={kit === "1" ? "/app/bujhi/kit" : library ? "/app/bujhi/library" : "/app/bujhi"} userName="Synthetic QA">
    {kit === "1" ? <KitExperience mode="account" /> : library ? <ReportLibraryView tab={tab} counts={empty ? {saved:0,rejected:0,pending:0} : {saved:1,rejected:1,pending:0}} rows={empty || tab === "pending" ? [] : [{review_id:"synthetic-review",field_id:"synthetic-hb",reviewed_value:tab === "saved" ? "11.4" : "11.2",reviewed_unit:"g/dL",observed_on:"2025-01-14"}]} href={next => "?library=" + next + (empty ? "&empty=1" : "")} /> : <BujhiTasks>
      <div id="report-review"><AccountReportReview pregnancies={[{ id: "synthetic-qa", label: "Synthetic QA record" }]} /></div>
    </BujhiTasks>}
  </AuthShell>;
}
