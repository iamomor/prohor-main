import type { Metadata } from "next";
import { PothDirectoryMvp } from "@/features/poth/PothDirectoryMvp";

export const metadata: Metadata = {
  title: "পথ | সেবা খুঁজুন · Poth | Find Care",
  description: "প্রহর পথ: উৎসসহ মাতৃসেবার জায়গার তালিকা। যাচাই করা তথ্য যেখানে আছে সেখানে চিহ্নিত, বাকি community তথ্য — যাওয়ার আগে ফোন করে নিশ্চিত করুন। · PROHOR Poth care directory with sources shown; phone to confirm before you go.",
};

export default function PothPage() {
  return <>
    <a className="sr-only focus:not-sr-only focus:inline-flex focus:min-h-11 focus:items-center focus:p-3" href="#poth-main">Skip to Poth · মূল অংশে যান</a>
    <main id="poth-main" tabIndex={-1}><PothDirectoryMvp mapKey={process.env.MAP_API_KEY?.trim() ?? ""} /></main>
  </>;
}
