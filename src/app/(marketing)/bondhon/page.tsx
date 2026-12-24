import type { Metadata } from "next";
import { BondhonIntroduction } from "@/features/bondhon/BondhonIntroduction";
export const metadata: Metadata = {
  title: "Bondhon · বন্ধন · PROHOR",
  description: "Bondhon is PROHOR's consent-controlled sharing and supporter space: preview family roles, connect a supporter, and choose exactly what to share — and stop sharing any time.",
};
export default function BondhonIntroductionPage() { return <BondhonIntroduction />; }
