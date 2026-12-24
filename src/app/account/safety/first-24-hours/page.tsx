import type { Metadata } from "next";
import { FirstDayWatch } from "@/features/shonket/FirstDayWatch";

export const metadata: Metadata = { title: "প্রথম ২৪ ঘণ্টা | সংকেত · The first 24 hours | Shonket" };

export default function AccountFirstDayPage() {
  return <FirstDayWatch />;
}
