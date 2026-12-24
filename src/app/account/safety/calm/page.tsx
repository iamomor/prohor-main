import type { Metadata } from "next";
import { CalmPage } from "@/features/shusthota/FiveMinutes";

export const metadata: Metadata = { title: "একটু শান্ত সময় · A quiet moment" };

export default function AccountSafetyCalmPage() {
  return <CalmPage />;
}
