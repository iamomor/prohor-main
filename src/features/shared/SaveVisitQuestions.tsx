"use client";

import Link from "next/link";
import { useState } from "react";
import { saveVisitQuestion, visitQuestionsHref } from "./visit-questions";

/** One tap adds reviewed questions to her visit list (this tab only). Nothing is sent. */
export function SaveVisitQuestions({ questions, language }: { questions: string[]; language: "bn" | "en" }) {
  const [status, setStatus] = useState<ReturnType<typeof saveVisitQuestion>>();
  const w = (bn: string, en: string) => (language === "bn" ? bn : en);
  const save = () => {
    let result: ReturnType<typeof saveVisitQuestion> = "saved";
    for (const question of questions) { result = saveVisitQuestion(question); if (result !== "saved") break; }
    setStatus(result);
  };
  return <div className="flex flex-wrap items-center gap-2" data-save-visit-questions>
    <button type="button" className="min-h-11 rounded-pill border border-pro-control-border bg-pro-elevated px-4 font-semibold text-pro-primary" onClick={save}>{questions.length > 1 ? w("প্রশ্নগুলো ভিজিটের তালিকায় রাখুন", "Save these to my visit questions") : w("ভিজিটের প্রশ্নে রাখুন", "Save to my visit questions")}</button>
    {status === "saved" && <Link href={visitQuestionsHref} className="inline-flex min-h-11 items-center font-semibold text-pro-primary underline">{w("প্রশ্নগুলো দেখুন", "See my questions")}</Link>}
    <p role="status" className="w-full text-sm">{status === "saved" ? w("এই ট্যাবে রাখা হয়েছে।", "Saved in this tab.") : status === "full" ? w("তালিকা ভরে গেছে। আগে একটি সরান।", "Your list is full. Remove one first.") : status === "unavailable" ? w("রাখা গেল না।", "Could not save.") : ""}</p>
  </div>;
}
