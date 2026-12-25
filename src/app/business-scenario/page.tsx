import type { Metadata } from "next";
import { AuthShell } from "@/features/auth/AuthShell";
import { InitialLanguage } from "@/i18n/initial-language";
import { BusinessSimulator } from "@/features/business/BusinessSimulator";

export const metadata: Metadata = { title: "Business scenario simulator · PROHOR", robots: { index: false, follow: false } };

export default function BusinessScenarioPage() {
  return <InitialLanguage><AuthShell entry><BusinessSimulator /></AuthShell></InitialLanguage>;
}
