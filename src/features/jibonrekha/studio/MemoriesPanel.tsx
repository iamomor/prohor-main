"use client";

import Link from "next/link";
import { BookHeart, FileSearch, ImageOff } from "lucide-react";
import { ui } from "../jibonrekha-ui";
import { useL } from "../use-l";

/** Private memories. Photo keeping needs owner-only private storage, which PROHOR does not have yet,
 * so only the working private places are linked and photo upload is shown as not yet available. */
export function MemoriesPanel() {
  const t = useL();
  return (
    <section aria-labelledby="memories-title" className={`${ui.card} grid gap-4 sm:p-6`}>
      <div className="grid gap-1">
        <h2 id="memories-title" className="text-2xl font-semibold">{t("My memories", "আমার স্মৃতি")}</h2>
        <p className="text-sm text-pro-muted">{t("Private to you. Your own scans and photos are kept apart from the educational pictures.", "শুধু আপনার জন্য। আপনার নিজের স্ক্যান ও ছবি শিক্ষামূলক চিত্রণ থেকে আলাদা থাকে।")}</p>
      </div>
      <ul className="grid gap-3 md:grid-cols-3">
        <li className="grid content-start gap-2 rounded-field bg-pro-surface p-4">
          <BookHeart className="size-6 text-pro-primary" aria-hidden="true" />
          <p className="font-semibold">{t("Written memories", "লেখা স্মৃতি")}</p>
          <p className="text-sm">{t("Write in your private diary in Shusthota. It is not shared by default.", "সুস্থতার ব্যক্তিগত ডায়েরিতে লিখুন। এটি নিজে থেকে কারও সঙ্গে শেয়ার হয় না।")}</p>
          <Link href="/app/shusthota" className={`${ui.link} w-fit text-sm`}>{t("Open my diary", "আমার ডায়েরি খুলুন")}</Link>
        </li>
        <li className="grid content-start gap-2 rounded-field bg-pro-surface p-4">
          <FileSearch className="size-6 text-pro-primary" aria-hidden="true" />
          <p className="font-semibold">{t("Ultrasound reports", "আল্ট্রাসাউন্ড রিপোর্ট")}</p>
          <p className="text-sm">{t("Read a report's text with Bujhi and save checked values to your record. PROHOR does not interpret scan images.", "বুঝি দিয়ে রিপোর্টের লেখা পড়ুন ও যাচাই করা মান নথিতে রাখুন। প্রহর স্ক্যানের ছবি ব্যাখ্যা করে না।")}</p>
          <Link href="/app/bujhi" className={`${ui.link} w-fit text-sm`}>{t("Open Bujhi", "বুঝি খুলুন")}</Link>
        </li>
        <li className="grid content-start gap-2 rounded-field border border-dashed border-pro-border p-4">
          <ImageOff className="size-6 text-pro-muted" aria-hidden="true" />
          <p className="font-semibold">{t("Scan and bump photos", "স্ক্যান ও পেটের ছবি")}</p>
          <span className={`${ui.limitedTag} w-fit`}>{t("Not available yet", "এখনও চালু নয়")}</span>
          <p className="text-sm">{t("Photo keeping will open once private, owner-only storage is in place.", "শুধু-আপনার ব্যক্তিগত সংরক্ষণ চালু হলে ছবি রাখা যাবে।")}</p>
        </li>
      </ul>
    </section>
  );
}
