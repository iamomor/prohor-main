import { AccountWorkspace } from "@/features/auth/AccountWorkspace";
import { SupportTasksPanel } from "@/features/bondhon/SupportTasksPanel";
import { ShowcaseAccount } from "@/features/shusthota/demo/ShowcaseAccount";
export default function SupporterPage() {
  // Tasks are the supporter's main job: fetch them in parallel with the
  // account instead of waiting behind it (slow reload fix). Sign-out lives
  // once, pinned in the sidebar (drawer on phones) — not repeated here.
  return <><ShowcaseAccount /><div className="mb-8"><SupportTasksPanel role="supporter" /></div><AccountWorkspace supporter hideSupportTasks /></>;
}
