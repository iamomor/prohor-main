"use client";

import Link from "next/link";
import { useState, useSyncExternalStore } from "react";
import { saveVisitQuestion, visitQuestionsHrefFor } from "./visit-questions";

/**
 * One tap adds reviewed questions to her visit list. Nothing is sent to a
 * care provider. When she is signed in the questions are saved under her
 * account's namespace (the same list Poth reads), so they actually arrive in
 * her signed-in Poth; as a guest they stay on this device and are adopted into
 * her account when she signs in and opens Poth.
 */
export function SaveVisitQuestions({ questions, language }: { questions: string[]; language: "bn" | "en" }) {
  const [status, setStatus] = useState<ReturnType<typeof saveVisitQuestion>>();
  const [account, setAccount] = useState<string | undefined>();
  const [accountHref, setAccountHref] = useState<string | null>(null);
  const pathname = useSyncExternalStore(
    () => () => {},
    () => window.location.pathname,
    () => null,
  );
  const href = accountHref ?? visitQuestionsHrefFor(pathname);
  const w = (bn: string, en: string) => (language === "bn" ? bn : en);

  const save = async () => {
    let namespace = account;
    if (!namespace) {
      try {
        const response = await fetch("/api/module-drafts", { credentials: "same-origin" });
        if (response.ok) {
          const data = await response.json() as { userId?: unknown };
          if (typeof data.userId === "string" && data.userId) {
            namespace = data.userId;
            setAccount(namespace);
            // Signed in: her questions live in the account Poth, not the
            // public guest page. /app/poth redirects non-mother roles to
            // /account/poth, so this reaches every signed-in role.
            setAccountHref(window.location.pathname.startsWith("/account/")
              ? visitQuestionsHrefFor("/account/poth")
              : visitQuestionsHrefFor("/app/poth"));
          }
        }
      } catch { /* guest or offline: fall back to the tab list below */ }
    }
    let result: ReturnType<typeof saveVisitQuestion> = "saved";
    for (const question of questions) { result = saveVisitQuestion(question, namespace); if (result !== "saved") break; }
    setStatus(result);
  };

  return <div className="flex flex-wrap items-center gap-2" data-save-visit-questions>
    <button type="button" className="min-h-11 rounded-pill border border-pro-control-border bg-pro-elevated px-4 font-semibold text-pro-primary" onClick={() => void save()}>{questions.length > 1 ? w("প্রশ্নগুলো ভিজিটের তালিকায় রাখুন", "Save these to my visit questions") : w("ভিজিটের প্রশ্নে রাখুন", "Save to my visit questions")}</button>
    {status === "saved" && <Link href={href} className="inline-flex min-h-11 items-center font-semibold text-pro-primary underline">{w("প্রশ্নগুলো দেখুন", "See my questions")}</Link>}
    <p role="status" className="w-full text-sm">{status === "saved"
      ? account
        ? w("আপনার অ্যাকাউন্টের নামে রাখা হয়েছে — পথের প্রস্তুতিতে দেখতে পাবেন।", "Saved under your account — you will see them in Poth preparation.")
        : w("এই ডিভাইসে রাখা হয়েছে। সাইন ইন করে পথ খুললে প্রশ্নগুলো আপনার অ্যাকাউন্টে চলে আসবে।", "Saved on this device. Sign in and open Poth and they will move into your account.")
      : status === "full" ? w("তালিকা ভরে গেছে। আগে একটি সরান।", "Your list is full. Remove one first.")
      : status === "unavailable" ? w("রাখা গেল না।", "Could not save.") : ""}</p>
  </div>;
}
