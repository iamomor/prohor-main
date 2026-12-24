import type { Metadata } from "next";
import { ShonketExperience } from "@/features/shonket";

export const metadata: Metadata = { title: "সতর্কতার লক্ষণ ও সাহায্য | সংকেত · Warning signs and help | Shonket" };

/** Same reviewed Shonket content as public /safety, inside the signed-in shell
 * (doctor/CHW/supporter/member keep sidebar, logout and back). The account
 * layout supplies the role shell; signed-out visitors keep public /safety. */
export default function AccountSafetyPage() {
  return <ShonketExperience />;
}
