import type { Metadata } from "next";
import { AuthShell } from "@/features/auth/AuthShell";
import { GiftOfCarePlanner } from "@/features/gift-of-care/GiftOfCarePlanner";
import { InitialLanguage } from "@/i18n/initial-language";

export const metadata: Metadata = {
  title: "Gift of Care · PROHOR",
  description: "Explore a proposed PROHOR membership sponsorship and personalize a gift proposal.",
};

export default function GiftOfCarePage() {
  return <InitialLanguage><AuthShell entry><GiftOfCarePlanner /></AuthShell></InitialLanguage>;
}
