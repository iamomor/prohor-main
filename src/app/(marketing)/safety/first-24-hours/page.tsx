import type { Metadata } from "next";
import { ShonketPublicFrame } from "@/features/shonket";
import { FirstDayWatch } from "@/features/shonket/FirstDayWatch";

export const metadata: Metadata = {
  title: "The first 24 hours | Shonket",
  description: "Signs to watch after birth, where to go, who drives, who gives blood, and Call 999. Stays on this phone.",
};

export default function FirstDayPage() {
  return <ShonketPublicFrame><FirstDayWatch /></ShonketPublicFrame>;
}
