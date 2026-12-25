import type { Metadata } from "next";
import Link from "next/link";
import { AssistiveDeviceHelpPage } from "@/features/adapt/components/AssistiveDeviceHelp";

export const metadata: Metadata = {
  title: "ডিভাইস ব্যবহারের সাহায্য | Device help",
  description:
    "জুম, পয়েন্টার, স্ক্রিন রিডার, ব্রেইল, আই কন্ট্রোল, কিবোর্ড ও সুইচ সেটআপের সাহায্য — অ্যাকাউন্ট বা সেটআপ ছাড়াই। Help with zoom, pointer, screen reader, Braille, eye control, keyboard and switch setup — no account or setup needed.",
};

/**
 * Public device Help page (/help). Reachable without an account or any
 * device setup, so urgent-help and setup guidance is never gated.
 * Signed-in mothers get the same content inside their shell at /app/help.
 */
export default function HelpPage() {
  return (
    <div className="pro-shell grid grid-cols-[minmax(0,1fr)] gap-2 py-4">
      <nav aria-label="Help navigation" className="flex flex-wrap gap-x-5 gap-y-2">
        <Link href="/" className="inline-flex min-h-11 items-center text-pro-primary underline">Home · <span lang="bn">প্রথম পাতা</span></Link>
        <Link href="/accessibility" className="inline-flex min-h-11 items-center text-pro-primary underline">Adjust how you use PROHOR · <span lang="bn">প্রহর কীভাবে ব্যবহার করবেন</span></Link>
        <Link href="/safety" className="inline-flex min-h-11 items-center text-pro-primary underline">Safety and urgent help · <span lang="bn">নিরাপত্তা ও জরুরি সাহায্য</span></Link>
        <Link href="/app" className="inline-flex min-h-11 items-center text-pro-primary underline">My PROHOR · <span lang="bn">আমার প্রহর</span></Link>
      </nav>
      <AssistiveDeviceHelpPage variant="public" />
    </div>
  );
}
