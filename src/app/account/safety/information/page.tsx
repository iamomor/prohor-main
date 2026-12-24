import type { Metadata } from "next";
import { WarningSigns } from "@/features/shonket";

export const metadata: Metadata = { title: "নিরাপত্তা তথ্য | সংকেত · Safety information | Shonket" };

export default function AccountSafetyInformationPage() {
  return <WarningSigns />;
}
