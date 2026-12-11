import type { Metadata } from "next";
import { PothDirectoryMvp } from "@/features/poth/PothDirectoryMvp";

export const metadata: Metadata = {
  title: "Poth | Find Care",
  description: "PROHOR Poth accessible healthcare directory preview.",
};

export default function PothPage() {
  return <>
    <a className="sr-only focus:not-sr-only focus:inline-flex focus:min-h-11 focus:items-center focus:p-3" href="#poth-main">Skip to Poth · মূল অংশে যান</a>
    <main id="poth-main" tabIndex={-1}><PothDirectoryMvp mapKey={process.env.MAP_API_KEY?.trim() ?? ""} /></main>
  </>;
}
