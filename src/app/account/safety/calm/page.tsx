import type { Metadata } from "next";
import { CalmPage } from "@/features/shusthota/FiveMinutes";

export const metadata: Metadata = { title: "একটু শান্ত সময় | প্রহর · A quiet moment | PROHOR" };

/** Same calm content as public /safety/calm, inside the signed-in shell
 * (doctor/CHW/supporter/member keep sidebar + logout). */
export default function AccountSafetyCalmPage() {
  return <CalmPage />;
}
