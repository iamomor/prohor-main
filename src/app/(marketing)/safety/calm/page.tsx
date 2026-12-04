import type { Metadata } from "next";
import { ShonketPublicFrame } from "@/features/shonket";
import { CalmPage } from "@/features/shusthota/FiveMinutes";

export const metadata: Metadata = {
  title: "A quiet moment | PROHOR",
  description: "Five minutes for yourself, and someone to talk to. No sign-in, no AI.",
};

export default function SafetyCalmPage() {
  return <ShonketPublicFrame><CalmPage /></ShonketPublicFrame>;
}
