"use client";

import { useCallback, useRef, useState, useSyncExternalStore } from "react";
import { MessageCircleQuestion, Trash2 } from "lucide-react";
import { useLanguage } from "@/i18n/use-language";
import {
  parseVisitQuestions,
  readVisitQuestionSnapshot,
  removeVisitQuestion,
  subscribeToVisitQuestions,
  visitQuestionsSnapshotBroken,
} from "@/features/shared/visit-questions";
import styles from "./poth.module.css";

const emptySnapshot = () => "[]";

export function PothSavedVisitQuestions({ account, language: languageProp, hasOtherQuestions = false, onRemoveQuestion }: {
  account?: string; language?: "en" | "bn"; hasOtherQuestions?: boolean;
  onRemoveQuestion?: (question: string) => void;
} = {}) {
  const { language: uiLanguage } = useLanguage();
  const language = languageProp ?? uiLanguage;
  const t = (en: string, bn: string) => language === "bn" ? bn : en;
  const readSnapshot = useCallback(() => readVisitQuestionSnapshot(account), [account]);
  const snapshot = useSyncExternalStore(subscribeToVisitQuestions, readSnapshot, emptySnapshot);
  const questions = parseVisitQuestions(snapshot);
  const broken = visitQuestionsSnapshotBroken(snapshot);
  const heading = useRef<HTMLHeadingElement>(null);
  const [removal, setRemoval] = useState<"removed" | "failed">();

  return (
    <section aria-labelledby="poth-visit-questions" className={styles.savedQuestions} lang={language}>
      <h3 id="poth-visit-questions" ref={heading} tabIndex={-1} className={styles.line}>
        <MessageCircleQuestion size={20} aria-hidden="true" />
        <span>{t("Saved visit questions", "সাক্ষাতের রাখা প্রশ্ন")}</span>
      </h3>
      {snapshot === null || broken ? (
        <p>{snapshot === null
          ? t("Saved questions are unavailable in this browser.", "এই ব্রাউজারে রাখা প্রশ্ন দেখা যাচ্ছে না।")
          : t("Your saved questions could not be read in this browser, so they are not shown. They have not been overwritten.", "এই ব্রাউজারে রাখা প্রশ্ন পড়া যায়নি, তাই দেখানো হচ্ছে না। সেগুলোর ওপর নতুন কিছু লেখা হয়নি।")}</p>
      ) : (
        <>
          <p className={styles.meta}>{account
            ? t("Questions saved from Barta or Bujhi are brought into your account plan here.", "বার্তা বা বুঝি থেকে রাখা প্রশ্ন এখানে আপনার অ্যাকাউন্টের পরিকল্পনায় আনা হয়।")
            : t("Questions saved from Barta or Bujhi stay on this device. Sign in and open Poth and they will move into your account.", "বার্তা বা বুঝি থেকে রাখা প্রশ্ন এই ডিভাইসে থাকবে। সাইন ইন করে পথ খুললে প্রশ্নগুলো আপনার অ্যাকাউন্টে চলে আসবে।")}</p>
          {questions.length === 0 ? (
            <p>{hasOtherQuestions
              ? t("No questions saved from Barta or Bujhi yet — your own questions are listed below.", "বার্তা বা বুঝি থেকে এখনো কোনো প্রশ্ন রাখা হয়নি — আপনার নিজের প্রশ্ন নিচে আছে।")
              : t("No questions saved yet. Ask Barta, then save a question to bring it to your visit.", "এখনো কোনো প্রশ্ন রাখা হয়নি। বার্তাকে জিজ্ঞেস করে প্রশ্নটি রাখলে সাক্ষাতে নিয়ে যেতে পারবেন।")}</p>
          ) : (
            <ul>
              {questions.map((question, index) => (
                <li key={`${index}-${question}`}>
                  <p dir="auto" lang={/[ঀ-৿]/u.test(question) ? "bn" : "en"}
                    style={{ flex: "1 1 12rem", minWidth: 0 }}>{question}</p>
                  <button type="button" className={styles.textButton}
                    aria-label={t(`Remove saved question ${index + 1}`, `রাখা ${index + 1} নম্বর প্রশ্ন সরান`)}
                    onClick={() => {
                      const removed = removeVisitQuestion(question, account);
                      if (removed) { onRemoveQuestion?.(question); heading.current?.focus(); }
                      setRemoval(removed ? "removed" : "failed");
                    }}>
                    <Trash2 size={16} aria-hidden="true" />{t("Remove", "সরান")}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
      <p role="status">
        {removal === "removed" && t("Question removed.", "প্রশ্নটি সরানো হয়েছে।")}
        {removal === "failed" && t("Could not remove the question.", "প্রশ্নটি সরানো যায়নি।")}
      </p>
    </section>
  );
}
