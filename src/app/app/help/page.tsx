import type { Metadata } from "next";
import { requireWorkspace } from "@/lib/auth/require-workspace";
import { AssistiveDeviceHelpPage } from "@/features/adapt/components/AssistiveDeviceHelp";

export const metadata: Metadata = {
  title: "ডিভাইস ব্যবহারের সাহায্য | Device help",
  description:
    "জুম, পয়েন্টার, স্ক্রিন রিডার, ব্রেইল, আই কন্ট্রোল, কিবোর্ড ও সুইচ সেটআপের সাহায্য। Help with zoom, pointer, screen reader, Braille, eye control, keyboard and switch setup.",
};

/**
 * Signed-in device Help page (/app/help), same consolidated content as the
 * public /help page, inside the mother workspace shell.
 */
export default async function AppHelpPage() {
  await requireWorkspace("mother");
  return (
    <div className="w-full">
      <AssistiveDeviceHelpPage variant="app" />
    </div>
  );
}
