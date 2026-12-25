import type { Metadata } from "next";
import { Fraunces, JetBrains_Mono, Manrope, Noto_Sans_Bengali, Noto_Serif_Bengali } from "next/font/google";
import { PlansPage } from "@/components/marketing/PlansPage";
import { homepagePreferenceBootstrap } from "@/components/marketing/preference-bootstrap";
import { homepageAssetRecovery } from "@/components/marketing/asset-recovery";
import "@/components/marketing/homepage.css";
import "@/components/marketing/homepage-story.css";
import "@/components/marketing/homepage-upgrade.css";
import "@/components/marketing/homepage-refinement.css";
import "@/components/marketing/homepage-polish.css";
import "@/components/marketing/homepage-hero.css";
import "@/components/marketing/homepage-navigation.css";
import "@/components/marketing/homepage-care.css";
import "@/components/marketing/homepage-inclusive.css";
import "@/components/marketing/homepage-modules.css";
import "@/components/marketing/homepage-animation.css";

const displayFont = Fraunces({ weight: ["500", "600"], style: ["normal", "italic"], subsets: ["latin"], display: "swap", variable: "--font-prohor-fraunces" });
const bodyFont = Manrope({ subsets: ["latin"], display: "swap", variable: "--font-prohor-manrope" });
const tagFont = JetBrains_Mono({ weight: "500", subsets: ["latin"], display: "swap", variable: "--font-prohor-jetbrains" });
const banglaSans = Noto_Sans_Bengali({ subsets: ["bengali"], display: "swap", variable: "--font-prohor-bangla-sans" });
const banglaSerif = Noto_Serif_Bengali({ subsets: ["bengali"], display: "swap", variable: "--font-prohor-bangla-serif" });

export const metadata: Metadata = {
  title: "Plans · PROHOR",
  description:
    "Compare PROHOR Mother Free, Mother Plus, Care Pass, Motherhood Pass, Doctor Free and Doctor Pro. Proposed prices; no payment is taken today and essential care stays free.",
};

export default function PlansRoutePage() {
  return (
    <>
      <script dangerouslySetInnerHTML={{ __html: homepagePreferenceBootstrap }} />
      <script dangerouslySetInnerHTML={{ __html: homepageAssetRecovery }} />
      <PlansPage fontVariables={`${displayFont.variable} ${bodyFont.variable} ${tagFont.variable} ${banglaSans.variable} ${banglaSerif.variable}`} />
    </>
  );
}
