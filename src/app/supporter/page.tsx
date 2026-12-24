import type { Metadata } from "next";
import { SupportTasksPanel } from "@/features/bondhon/SupportTasksPanel";
import { ShowcaseAccount } from "@/features/shusthota/demo/ShowcaseAccount";
export const metadata: Metadata = { title: "সহায়তার কাজ | প্রহর · Support tasks | PROHOR" };
export default function SupporterPage() {
  // Tasks are the supporter's main job. Account and sign-out live in the
  // shell sidebar (same as every role), not duplicated on this page.
  return <><ShowcaseAccount /><SupportTasksPanel role="supporter" /></>;
}
