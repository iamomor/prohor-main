import { AccountWorkspace } from "@/features/auth/AccountWorkspace";
import { SignOutButton } from "@/features/auth/SignOutButton";
import { SupportTasksPanel } from "@/features/bondhon/SupportTasksPanel";
import { ShowcaseAccount } from "@/features/shusthota/demo/ShowcaseAccount";
export default function SupporterPage() {
  // Tasks are the supporter's main job: fetch them in parallel with the
  // account instead of waiting behind it (slow reload fix). Sign-out stays
  // visible here; supporters should not have to hunt through Account.
  return <><ShowcaseAccount /><div className="mb-4 flex justify-end"><SignOutButton className="pro-btn pro-btn-secondary" /></div><div className="mb-8"><SupportTasksPanel role="supporter" /></div><AccountWorkspace supporter hideSupportTasks /></>;
}
