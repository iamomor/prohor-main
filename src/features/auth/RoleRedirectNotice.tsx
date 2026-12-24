"use client";
import Link from "next/link";
import { ShieldCheck } from "lucide-react";
import { useLanguage } from "@/i18n/use-language";

/**
 * Shown on /account when a signed-in role opened a page meant for another
 * role (e.g. a doctor opening mother-only Shusthota). The redirect used to
 * be silent, landing on an account page with no explanation or navigation.
 */
export function RoleRedirectNotice({ notice, role, multiRole = false }: { notice?: string; role: string; multiRole?: boolean }) {
  const { t } = useLanguage();
  if (!notice || notice === role) return null;
  const home = role === "mother" ? "/app" : role === "provider" ? "/provider" : role === "supporter" ? "/supporter" : "/account";
  return (
    <div
      role="status"
      className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-card border border-pro-border bg-pro-surface px-4 py-3"
    >
      <p className="flex min-w-0 items-start gap-2 text-sm leading-relaxed text-pro-text">
        <ShieldCheck size={18} aria-hidden="true" className="mt-0.5 shrink-0 text-pro-primary" />
        <span>
          {notice === "mother"
            ? t({
                en: "That page is only for mothers, so it cannot open from your account. Your own work is in the menu.",
                bn: "ওই পাতাটি শুধু মায়েদের জন্য, তাই আপনার অ্যাকাউন্ট থেকে খোলা যাবে না। আপনার কাজ মেনুতে আছে।",
              })
            : t({
                en: "That page belongs to another role, so it cannot open from your account. Your own work is in the menu.",
                bn: "ওই পাতাটি অন্য পরিচয়ের জন্য, তাই আপনার অ্যাকাউন্ট থেকে খোলা যাবে না। আপনার কাজ মেনুতে আছে।",
              })}
          {multiRole && <> {t({ en: "You have more than one role — see them all in Account below.", bn: "আপনার একাধিক পরিচয় আছে — নিচে অ্যাকাউন্টে সবগুলো দেখুন।" })}</>}
        </span>
      </p>
      <Link href={home} className="pro-btn pro-btn-secondary shrink-0">
        {t({ en: "Go to my home", bn: "আমার প্রথম পাতায় যান" })}
      </Link>
    </div>
  );
}
