"use client";

import { useCallback, useState, useSyncExternalStore, type ReactNode } from "react";
import Link from "next/link";
import { ArrowLeft, BookOpen, Bookmark, ChevronRight, History, Info, MapPin, MessageCircle, Share2, Stethoscope, Trash2 } from "lucide-react";
import { useLanguage } from "@/i18n/use-language";
import { useWallet } from "@/features/adapt/hooks/useWallet";
import { lifeStageNames } from "@/features/adapt/components/ContextWalletPanel";
import {
  parseVisitQuestions,
  readVisitQuestionSnapshot,
  removeVisitQuestion,
  subscribeToVisitQuestions,
  visitQuestionsHrefFor,
} from "@/features/shared/visit-questions";
import { BartaChatStarter } from "./BartaChatStarter";
import { educationTopicIds } from "./education-topics";
import { hiddenTopicsFor } from "@/features/adapt/lib/context-wallet";
import { motherhoodStageBadgeText, useMotherhoodStage } from "@/features/jibonrekha/use-motherhood-stage";
import styles from "./barta-workspace.module.css";

type Tab = "chat" | "topics" | "visit" | "history" | "how";

type Props = {
  /** Signed-in account id; enables saved history. Omit on the public page. */
  account?: string;
  initialQuestion?: string;
  /** Server-rendered "help without chat" card for the rail. */
  help: ReactNode;
};

const copy = {
  en: {
    eyebrow: "Barta",
    eyebrowNote: "answers from named, source-reviewed passages · clinician review of answers pending",
    title: "Ask PROHOR",
    lede: "Ask about pregnancy, birth or newborn care in your own words. Educational answers include sources.",
    languages: "Bangla & English",
    ways: "type, speak or use pictures",
    topics: "known topics",
    historyOn: "Saving to history",
    historyOff: "This session only",
    historyNone: "History is not kept",
    notice: "Educational, not a diagnosis.",
    noticeBody: "Barta cannot diagnose, prescribe or contact a clinician.",
    needHelp: "Need help now? →",
    tabs: { chat: "Chat", topics: "Topics", visit: "Questions for my doctor", history: "Past conversations", how: "How it works" },
    sections: "Barta sections",
    visitTitle: "Questions to ask your doctor",
    visitBody: "Questions saved from chat are kept in your visit list here and in Poth. Take them to your next visit with",
    visitEmpty: "No questions saved yet. Choose “Save question for my doctor” under an answer.",
    visitOpen: "Poth",
    historyTitle: "Past conversations",
    howTitle: "How Barta works",
    howSteps: ["Ask a question by typing, speaking or using pictures.", "Barta looks for an answer in named health sources — the sources are reviewed as sources; clinician review of the answers is still pending.", "Sources appear below the answer. For recognized warning signs, Barta shows urgent help."],
    howScope: "Barta provides general information. Speak to a health worker for diagnosis or personal care.",
    historyBody: "Conversations saved with “Save to history” appear here.",
    help: "Help without chat",
    guide: "How to use Barta",
    stageOn: "Sorted for:",
    stageOff: "Share your stage for questions that fit",
    stageChange: "Change",
    stageShare: "Share",
  },
  bn: {
    eyebrow: "বার্তা",
    eyebrowNote: "নামসহ, সূত্র হিসেবে যাচাই করা অংশ থেকে উত্তর · উত্তরের চিকিৎসকীয় পর্যালোচনা বাকি",
    title: "প্রহরকে জিজ্ঞাসা করুন",
    lede: "গর্ভাবস্থা, প্রসব আর নবজাতকের যত্ন নিয়ে যেকোনো প্রশ্ন করুন। তথ্যভিত্তিক উত্তরের সঙ্গে সূত্র দেখুন।",
    languages: "বাংলা ও English",
    ways: "লিখে, বলে বা ছবি দিয়ে",
    topics: "পরিচিত বিষয়",
    historyOn: "ইতিহাস সংরক্ষণ চালু",
    historyOff: "শুধু এই সেশনে",
    historyNone: "ইতিহাস রাখা হয় না",
    notice: "শিক্ষামূলক তথ্য, রোগনির্ণয় নয়।",
    noticeBody: "বার্তা রোগ নির্ণয়, ওষুধ লেখা বা চিকিৎসকের সঙ্গে যোগাযোগ করে না।",
    needHelp: "এখনই সাহায্য দরকার? →",
    tabs: { chat: "কথা বলুন", topics: "বিষয়সমূহ", visit: "ডাক্তারকে জিজ্ঞাসা", history: "আগের কথোপকথন", how: "কীভাবে কাজ করে" },
    sections: "বার্তার অংশ",
    visitTitle: "ডাক্তারকে জিজ্ঞেস করবেন",
    visitBody: "চ্যাট থেকে রাখা প্রশ্নগুলো এখানে ও পথের ভিজিট তালিকায় থাকে। পরের ভিজিটে নিয়ে যান",
    visitEmpty: "এখনো কোনো প্রশ্ন রাখা হয়নি। উত্তরের নিচে “চিকিৎসককে জিজ্ঞাসার জন্য রাখুন” চাপুন।",
    visitOpen: "পথ-এ",
    historyTitle: "আগের কথোপকথন",
    howTitle: "বার্তা কীভাবে কাজ করে",
    howSteps: ["আপনি প্রশ্ন করেন — লিখে, বলে বা ছবি দিয়ে", "বার্তা নামসহ স্বাস্থ্য-উৎস থেকে উত্তর খোঁজে — সূত্রগুলো সূত্র হিসেবে যাচাই করা; উত্তরের চিকিৎসকীয় পর্যালোচনা এখনো বাকি", "উত্তরের নিচে উৎস দেখায়, জরুরি লক্ষণ শনাক্ত হলে সাহায্যের পথ দেখায়"],
    howScope: "বার্তা সাধারণ তথ্য দেয়। রোগ নির্ণয় বা নিজের চিকিৎসার জন্য স্বাস্থ্যকর্মীর সঙ্গে কথা বলুন।",
    historyBody: "“ইতিহাস রাখুন” চালু থাকলে কথোপকথন এখানে জমা হয়।",
    help: "চ্যাট ছাড়াই সাহায্য নিন",
    guide: "বার্তা কীভাবে ব্যবহার করবেন",
    stageOn: "সাজানো:",
    stageOff: "ধাপ শেয়ার করলে প্রশ্ন মানানসই হবে",
    stageChange: "বদলান",
    stageShare: "শেয়ার",
  },
} as const;

const toBn = (n: number) => String(n).replace(/\d/g, (d) => "০১২৩৪৫৬৭৮৯"[Number(d)]);

/** Barta page layout: module header, section tabs, chat with a side rail. All chat logic stays in BartaChatStarter. */
export function BartaWorkspace({ account, initialQuestion = "", help }: Props) {
  const { language } = useLanguage();
  const t = copy[language === "bn" ? "bn" : "en"];
  const num = (n: number) => (language === "bn" ? toBn(n) : String(n));
  const [tab, setTab] = useState<Tab>("chat");

  // Callback refs as state, so the chat re-renders once each portal target exists.
  const [topicsEl, setTopicsEl] = useState<HTMLElement | null>(null);
  const [historyEl, setHistoryEl] = useState<HTMLElement | null>(null);
  const [howEl, setHowEl] = useState<HTMLElement | null>(null);
  const [guideEl, setGuideEl] = useState<HTMLElement | null>(null);
  // Saved questions live under the signed-in account's namespace (guests use
  // the shared key). Reading the un-namespaced key here showed "none saved"
  // in this tab/rail while the question sat in the account's Poth plan.
  const visitSnapshot = useSyncExternalStore(subscribeToVisitQuestions, () => readVisitQuestionSnapshot(account), () => "[]");
  const visitHref = visitQuestionsHrefFor(account ? "/app/ask" : "/ask");
  const visitQuestions = parseVisitQuestions(visitSnapshot);
  const [visitRemoval, setVisitRemoval] = useState<"removed" | "failed">();
  const removeSavedQuestion = (item: string) => setVisitRemoval(removeVisitQuestion(item, account) ? "removed" : "failed");
  const visitRemovalStatus = visitRemoval && (
    <p role="status" className={styles.dim}>{visitRemoval === "removed"
      ? (language === "bn" ? "প্রশ্নটি সরানো হয়েছে — পথের তালিকা থেকেও সরবে।" : "Question removed — it will also leave your Poth list.")
      : (language === "bn" ? "প্রশ্নটি সরানো যায়নি।" : "Could not remove the question.")}</p>
  );
  const showChat = useCallback(() => setTab("chat"), []);
  const showSection = useCallback((section: Tab) => {
    setTab(section);
    requestAnimationFrame(() => {
      const tabButton = document.getElementById(`barta-tab-${section}`);
      if (tabButton?.getClientRects().length) tabButton.focus();
      else document.getElementById("barta-mobile-back")?.focus();
    });
  }, []);
  const wallet = useWallet();
  const stage = wallet.enabled.life_stage ? wallet.lifeStage : null;
  const lang = language === "bn" ? "bn" : "en";
  // Record-derived stage for the signed-in mother (shared fetch with the
  // chat starters, so rail and starters can never disagree). Public Barta
  // has no account and never fetches. The derived five-stage text wins
  // over the wallet's coarse label ("Pregnancy · 38 weeks" beside
  // birth-preparation starters was two stage languages on one screen);
  // a sensitivity mode (after loss / baby in hospital) always wins, and
  // the wallet label remains the fallback while records load or fail.
  const motherhood = useMotherhoodStage(Boolean(account));
  const sensitive = wallet.lifeStage === "after_loss" || wallet.lifeStage === "baby_in_hospital";
  const derivedStageText = !sensitive
    ? motherhoodStageBadgeText(motherhood, lang)
    : null;
  const railWeek = stage === "pregnant" && wallet.enabled.pregnancy_week ? wallet.pregnancyWeek : null;
  const railStage = stage
    ? `${stage === "pregnant" && lang === "bn" ? "গর্ভাবস্থা" : lifeStageNames[stage][lang]}${railWeek !== null ? ` · ${num(railWeek)} ${lang === "bn" ? "সপ্তাহ" : "weeks"}` : ""}`
    : (lang === "bn" ? "এখনও শেয়ার করা হয়নি" : "Not shared yet");

  // Every section carries a picture as well as words, so it can be found without reading.
  const tabs: { id: Tab; label: string; Icon: typeof MessageCircle; count?: number }[] = [
    { id: "chat", label: t.tabs.chat, Icon: MessageCircle },
    { id: "topics", label: t.tabs.topics, Icon: BookOpen, count: educationTopicIds.filter(topic => !hiddenTopicsFor(wallet.lifeStage).has(topic)).length },
    { id: "visit", label: t.tabs.visit, Icon: Stethoscope },
    { id: "history", label: t.tabs.history, Icon: History },
    { id: "how", label: t.tabs.how, Icon: Info },
  ];

  return (
    <div className={styles.workspace} data-barta-section={tab} lang={lang}>
      <header className={styles.header}>
        <div>
          <h1 className={styles.title}>{language === "bn" ? "বার্তা" : "Barta"}</h1>
          <p className={styles.lede}>{t.lede}</p>
        </div>
        <div className={styles.stage}>
          <span>{derivedStageText ? `${t.stageOn} ${derivedStageText}` : stage ? railStage : t.stageOff}</span>
          <Link className={styles.stageButton} href={account ? "/app/accessibility#context-wallet" : "/accessibility#context-wallet"}>{stage ? t.stageChange : t.stageShare}</Link>
        </div>
      </header>

      <nav className={styles.tabs} aria-label={t.sections}>
        {tabs.map(({ id, label, Icon, count }) => (
          <button
            key={id}
            id={`barta-tab-${id}`}
            type="button"
            className={styles.tab}
            aria-current={tab === id ? "page" : undefined}
            aria-controls={`barta-panel-${id}`}
            onClick={() => setTab(id)}
          >
            <Icon size={16} aria-hidden="true" />
            {label}
            {count !== undefined && <span className={styles.count}>{num(count)}</span>}
          </button>
        ))}
      </nav>
      {tab !== "chat" && <button id="barta-mobile-back" type="button" className={styles.mobileBack} onClick={() => {
        showChat();
        requestAnimationFrame(() => document.querySelector<HTMLButtonElement>("[data-barta-settings]")?.focus());
      }}><ArrowLeft size={18} aria-hidden="true" />{lang === "bn" ? `${t.tabs[tab]} থেকে কথোপকথনে ফিরুন` : `Back to chat from ${t.tabs[tab]}`}</button>}

      <div className={styles.grid}>
        <div className={styles.main}>
          {/* Panels stay mounted so the conversation survives tab switches. */}
          <div id="barta-panel-chat" hidden={tab !== "chat"}>
            <BartaChatStarter key={account ?? "guest"}
              mode="education"
              account={account}
              initialQuestion={initialQuestion}
              slots={{ topics: topicsEl, history: historyEl, how: howEl, guide: guideEl }}
              onTopicPicked={showChat}
              onShowTopics={() => showSection("topics")}
              onShowHistory={() => showSection("history")}
              onShowVisit={() => showSection("visit")}
              onShowHow={() => showSection("how")}
            />
          </div>
          <section id="barta-panel-topics" hidden={tab !== "topics"} className={styles.panel} ref={setTopicsEl} aria-labelledby="barta-topics-title" />
          <section id="barta-panel-visit" hidden={tab !== "visit"} className={styles.panel} aria-labelledby="barta-visit-title">
            <h2 id="barta-visit-title">{t.tabs.visit}</h2>
            <p className={styles.panelIntro}>{t.visitBody} <Link href={visitHref}>{t.visitOpen}</Link>{lang === "bn" ? "।" : "."}</p>
            {visitQuestions.length ? (
              <ul className={styles.plainList}>
                {visitQuestions.map((item, index) => (
                  <li key={item}><Bookmark size={16} aria-hidden="true" /><span style={{ flex: "1 1 auto", minWidth: 0 }}>{item}</span>
                    <button type="button" className={styles.removeQuestion} onClick={() => removeSavedQuestion(item)}
                      aria-label={language === "bn" ? `রাখা ${num(index + 1)} নম্বর প্রশ্ন সরান` : `Remove saved question ${index + 1}`}>
                      <Trash2 size={16} aria-hidden="true" />{language === "bn" ? "সরান" : "Remove"}
                    </button></li>
                ))}
              </ul>
            ) : (
              <p className={styles.empty}>{t.visitEmpty}</p>
            )}
            {visitRemovalStatus}
          </section>
          <section id="barta-panel-history" hidden={tab !== "history"} className={styles.panel} aria-labelledby="barta-history-title">
              <h2 id="barta-history-title">{t.historyTitle}</h2>
              {account ? <><p className={styles.panelIntro}>{t.historyBody}</p><div ref={setHistoryEl} /></> : <><p className={styles.panelIntro}>{language === "bn" ? "এই চ্যাটের ইতিহাস সংরক্ষণ করা হয় না। আগের সংরক্ষিত কথোপকথন দেখতে সাইন ইন করুন।" : "This public chat is not saved. Sign in to access saved conversations."}</p><Link className="pro-btn pro-btn-secondary" href="/sign-in">{language === "bn" ? "সাইন ইন করুন" : "Sign in"}</Link></>}
            </section>
          <section id="barta-panel-how" hidden={tab !== "how"} className={styles.panel} aria-labelledby="barta-how-title">
            <h2 id="barta-how-title">{t.howTitle}</h2>
            <ol className={styles.steps} role="list">{t.howSteps.map((step, index) => <li key={step}><span aria-hidden="true">{num(index + 1)}</span>{step}</li>)}</ol>
            <p className={styles.dim}>{t.howScope}</p>
            <div ref={setHowEl} />
          </section>
        </div>

        <aside className={styles.rail} aria-label={t.sections}>
          <section>
            <h2 className={styles.railHead}>{t.visitTitle}</h2>
            {visitQuestions.length ? <ul className={styles.plainList}>{visitQuestions.map((item, index) => <li key={item}><Bookmark size={16} aria-hidden="true" /><span style={{ flex: "1 1 auto", minWidth: 0 }}>{item}</span><button type="button" className={styles.removeQuestion} onClick={() => removeSavedQuestion(item)} aria-label={language === "bn" ? `রাখা ${num(index + 1)} নম্বর প্রশ্ন সরান` : `Remove saved question ${index + 1}`}><Trash2 size={16} aria-hidden="true" />{language === "bn" ? "সরান" : "Remove"}</button></li>)}</ul> : <p className={styles.dim}>{language === "bn" ? "এখনও কোনো প্রশ্ন সংরক্ষণ করা হয়নি।" : "No saved questions yet."}</p>}
            <Link className={styles.railLink} href={visitHref}><span className={styles.helpIcon}><MapPin size={16} aria-hidden="true" /></span><span>{language === "bn" ? "পথ-এ পরের ভিজিটে নিন" : "Take to your next Poth visit"}<small>{language === "bn" ? "তালিকাটি ডাক্তারকে দেখাতে পারবেন" : "Show your list to your doctor"}</small></span><ChevronRight size={16} aria-hidden="true" /></Link>
          </section>
          <section id="barta-help" tabIndex={-1} aria-labelledby="barta-help-title">
            <h2 id="barta-help-title" className={styles.railHead}>{t.help}</h2>
            {help}
          </section>
          <details className={styles.guide}>
            <summary className={styles.guideTitle}>{t.guide}</summary>
            <p>{language === "bn" ? "প্রশ্ন লিখুন, মুখে বলুন বা ছবি বেছে নিন। তথ্যের সূত্র দেখতে উত্তরের নিচে ‘উৎস’ খুলুন।" : "Type, speak or choose pictures to ask a question. Open “Sources” below the answer to see where the information comes from."}</p>
            <div ref={setGuideEl} />
          </details>
          {/* Phones hide the header pill, so this is their only way to share a stage; wider screens never show both. */}
          <section className={styles.stagePhone}>
            <h2 className={styles.railHead}>{lang === "bn" ? "আপনার ধাপ" : "Your stage"}</h2>
            <Link className={styles.railLink} href={account ? "/app/accessibility#context-wallet" : "/accessibility#context-wallet"}><span className={styles.helpIcon}><Share2 size={16} aria-hidden="true" /></span><span>{derivedStageText ? (lang === "bn" ? "আপনার ধাপ অনুযায়ী সাজানো" : "Sorted for your stage") : (lang === "bn" ? "ধাপ জানালে প্রশ্ন মানানসই হয়" : "Share your stage to tailor suggestions")}<small>{stage ? `${lang === "bn" ? "এখন" : "Now"}: ${railStage}` : derivedStageText ?? railStage}</small></span><ChevronRight size={16} aria-hidden="true" /></Link>
          </section>
        </aside>
      </div>
    </div>
  );
}
