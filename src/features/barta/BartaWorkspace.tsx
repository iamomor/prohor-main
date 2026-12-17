"use client";

import { useCallback, useState, useSyncExternalStore, type ReactNode } from "react";
import Link from "next/link";
import { BookOpen, History, Info, MessageCircle, Stethoscope } from "lucide-react";
import { useLanguage } from "@/i18n/use-language";
import { useWallet } from "@/features/adapt/hooks/useWallet";
import { lifeStageNames } from "@/features/adapt/components/ContextWalletPanel";
import {
  parseVisitQuestions,
  readVisitQuestionSnapshot,
  subscribeToVisitQuestions,
  visitQuestionsHref,
} from "@/features/shared/visit-questions";
import { BartaChatStarter } from "./BartaChatStarter";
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
    eyebrowNote: "answers from reviewed sources",
    title: "Ask PROHOR",
    lede: "Ask about pregnancy, birth or newborn care in your own words. Every answer shows where it comes from.",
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
    visitBody: "Questions you saved from answers. They stay in this tab only — review them in Poth visit prep.",
    visitEmpty: "No questions saved yet. Choose “Save question for my doctor” under an answer.",
    visitOpen: "Open in Poth →",
    historyTitle: "Past conversations",
    howTitle: "What Barta can and can’t do",
    help: "Help without chat",
    guide: "Barta guide",
    stageOn: "Sorted for:",
    stageOff: "Share your stage for questions that fit",
    stageChange: "Change",
    stageShare: "Share",
  },
  bn: {
    eyebrow: "বার্তা",
    eyebrowNote: "যাচাই করা উৎস থেকে উত্তর",
    title: "প্রহরকে জিজ্ঞাসা করুন",
    lede: "গর্ভাবস্থা, প্রসব আর নবজাতকের যত্ন নিয়ে নিজের ভাষায় প্রশ্ন করুন। প্রতিটি উত্তরের সঙ্গে দেখবেন কোথা থেকে এসেছে।",
    languages: "বাংলা ও English",
    ways: "লিখে, বলে বা ছবি দিয়ে",
    topics: "পরিচিত বিষয়",
    historyOn: "ইতিহাস সংরক্ষণ চালু",
    historyOff: "শুধু এই সেশনে",
    historyNone: "ইতিহাস রাখা হয় না",
    notice: "শিক্ষামূলক তথ্য, রোগনির্ণয় নয়।",
    noticeBody: "বার্তা রোগ নির্ণয়, ওষুধ লেখা বা চিকিৎসকের সঙ্গে যোগাযোগ করে না।",
    needHelp: "এখনই সাহায্য দরকার? →",
    tabs: { chat: "কথা বলুন", topics: "বিষয়সমূহ", visit: "চিকিৎসককে প্রশ্ন", history: "আগের কথোপকথন", how: "কীভাবে কাজ করে" },
    sections: "বার্তার অংশ",
    visitTitle: "চিকিৎসককে যা জিজ্ঞেস করবেন",
    visitBody: "উত্তর থেকে রাখা প্রশ্ন। এগুলো শুধু এই ট্যাবে থাকে — পথে ভিজিটের প্রস্তুতিতে দেখতে পাবেন।",
    visitEmpty: "এখনো কোনো প্রশ্ন রাখা হয়নি। উত্তরের নিচে “চিকিৎসককে জিজ্ঞাসার জন্য রাখুন” চাপুন।",
    visitOpen: "পথে দেখুন →",
    historyTitle: "আগের কথোপকথন",
    howTitle: "বার্তা কী পারে, কী পারে না",
    help: "চ্যাট ছাড়া সাহায্য",
    guide: "বার্তা ব্যবহারের গাইড",
    stageOn: "সাজানো:",
    stageOff: "ধাপ শেয়ার করলে প্রশ্ন মানানসই হবে",
    stageChange: "বদলান",
    stageShare: "শেয়ার",
  },
} as const;

const TOPIC_COUNT = 58;
const toBn = (n: number) => String(n).replace(/\d/g, (d) => "০১২৩৪৫৬৭৮৯"[Number(d)]);

/** Barta page layout: module header, section tabs, chat with a side rail. All chat logic stays in BartaChatStarter. */
export function BartaWorkspace({ account, initialQuestion = "", help }: Props) {
  const { language } = useLanguage();
  const t = copy[language === "bn" ? "bn" : "en"];
  const num = (n: number) => (language === "bn" ? toBn(n) : String(n));
  const [tab, setTab] = useState<Tab>("chat");
  const [saving, setSaving] = useState(false);
  // Callback refs as state, so the chat re-renders once each portal target exists.
  const [topicsEl, setTopicsEl] = useState<HTMLElement | null>(null);
  const [historyEl, setHistoryEl] = useState<HTMLElement | null>(null);
  const [howEl, setHowEl] = useState<HTMLElement | null>(null);
  const [guideEl, setGuideEl] = useState<HTMLElement | null>(null);
  const visitSnapshot = useSyncExternalStore(subscribeToVisitQuestions, readVisitQuestionSnapshot, () => "[]");
  const visitQuestions = parseVisitQuestions(visitSnapshot);
  const showChat = useCallback(() => setTab("chat"), []);
  const showTopics = useCallback(() => setTab("topics"), []);
  const wallet = useWallet();
  const stage = wallet.enabled.life_stage ? wallet.lifeStage : null;
  const lang = language === "bn" ? "bn" : "en";

  // Every section carries a picture as well as words, so it can be found without reading.
  const tabs: { id: Tab; label: string; Icon: typeof MessageCircle; count?: number }[] = [
    { id: "chat", label: t.tabs.chat, Icon: MessageCircle },
    { id: "topics", label: t.tabs.topics, Icon: BookOpen, count: TOPIC_COUNT },
    { id: "visit", label: t.tabs.visit, Icon: Stethoscope, count: visitQuestions.length },
    ...(account ? [{ id: "history" as const, label: t.tabs.history, Icon: History }] : []),
    { id: "how", label: t.tabs.how, Icon: Info },
  ];
  const historyTag = !account ? t.historyNone : saving ? t.historyOn : t.historyOff;

  return (
    <div className={styles.workspace}>
      <header className={styles.header}>
        <p className={styles.eyebrow}>
          BARTA · {t.eyebrow} <span>· {t.eyebrowNote}</span>
        </p>
        <h1 className={styles.title}>{t.title}</h1>
        <p className={styles.lede}>{t.lede}</p>
        <div className={styles.meta}>
          <span>
            <b>{t.languages}</b> <span className={styles.dim}>· {t.ways}</span>
          </span>
          <span>
            <b>{num(TOPIC_COUNT)}</b> <span className={styles.dim}>{t.topics}</span>
          </span>
          <span className={`${styles.tag} ${saving ? styles.tagOk : ""}`}>{historyTag}</span>
        </div>
        <div className={styles.notice} role="note">
          <span>
            <strong>{t.notice}</strong> {t.noticeBody}
          </span>
          <a className={styles.link} href="#barta-help">
            {t.needHelp}
          </a>
        </div>
      </header>

      <nav className={styles.tabs} aria-label={t.sections}>
        {tabs.map(({ id, label, Icon, count }) => (
          <button
            key={id}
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

      <div className={styles.grid}>
        <div className={styles.main}>
          {/* Panels stay mounted so the conversation survives tab switches. */}
          <div id="barta-panel-chat" hidden={tab !== "chat"}>
            <BartaChatStarter
              mode="education"
              account={account}
              initialQuestion={initialQuestion}
              slots={{ topics: topicsEl, history: historyEl, how: howEl, guide: guideEl }}
              onTopicPicked={showChat}
              onShowTopics={showTopics}
              onHistoryChange={setSaving}
            />
          </div>
          <section id="barta-panel-topics" hidden={tab !== "topics"} className={styles.panel} ref={setTopicsEl} />
          <section id="barta-panel-visit" hidden={tab !== "visit"} className={styles.panel} aria-labelledby="barta-visit-title">
            <div className={styles.panelHead}>
              <div>
                <h2 id="barta-visit-title">{t.visitTitle}</h2>
                <p className={styles.dim}>{t.visitBody}</p>
              </div>
              <Link className="pro-btn pro-btn-secondary" href={visitQuestionsHref}>
                {t.visitOpen}
              </Link>
            </div>
            {visitQuestions.length ? (
              <ul className={styles.plainList}>
                {visitQuestions.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            ) : (
              <p className={styles.empty}>{t.visitEmpty}</p>
            )}
          </section>
          {account && (
            <section id="barta-panel-history" hidden={tab !== "history"} className={styles.panel} aria-labelledby="barta-history-title">
              <h2 id="barta-history-title">{t.historyTitle}</h2>
              <div ref={setHistoryEl} />
            </section>
          )}
          <section id="barta-panel-how" hidden={tab !== "how"} className={styles.panel} aria-labelledby="barta-how-title">
            <h2 id="barta-how-title">{t.howTitle}</h2>
            <div ref={setHowEl} />
          </section>
        </div>

        <aside className={styles.rail} aria-label={t.sections}>
          <section id="barta-help" tabIndex={-1} aria-labelledby="barta-help-title">
            <h2 id="barta-help-title" className={styles.railHead}>{t.help}</h2>
            {help}
          </section>
          {account && (
            <div className={styles.stage}>
              <span>
                {stage ? (
                  <>
                    {t.stageOn} <b>{lifeStageNames[stage][lang]}</b>
                  </>
                ) : (
                  t.stageOff
                )}
              </span>
              <a className={styles.link} href="/accessibility#context-wallet">
                {stage ? t.stageChange : t.stageShare}
              </a>
            </div>
          )}
          <div>
            <h2 className={styles.railHead}>{t.guide}</h2>
            <div ref={setGuideEl} />
          </div>
        </aside>
      </div>
    </div>
  );
}
