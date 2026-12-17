import type { Metadata } from "next";
import { CalmPage } from "@/features/shusthota/FiveMinutes";

export const metadata: Metadata = { title: "A quiet moment | PROHOR" };

export default function AppSafetyCalmPage() {
  return <CalmPage />;
}
