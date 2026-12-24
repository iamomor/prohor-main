import type { Metadata } from "next";
import { FirstDayWatch } from "@/features/shonket/FirstDayWatch";

export const metadata: Metadata = { title: "The first 24 hours · প্রথম ২৪ ঘণ্টা | Shonket · সংকেত" };

export default function AppFirstDayPage() {
  return <FirstDayWatch />;
}
