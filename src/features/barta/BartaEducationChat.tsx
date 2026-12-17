import {
  ArrowRight,
  ArrowUp,
  ArrowUpRight,
  BookOpen,
  ArrowDown,
  ChevronDown,
  HeartHandshake,
  Images,
  Languages,
  Lock,
  Mic,
  PenLine,
  ShieldCheck,
  Volume2,
  VolumeX,
} from "lucide-react";

import { ModuleFeatureOverview } from "@/components/product/ModuleFeatureOverview";
import { useAdaptPreferences, VoiceDictationButton } from "@/features/adapt";
import {
  saveVisitQuestion,
  visitQuestionsHref,
} from "@/features/shared/visit-questions";
import type { BartaAnswer } from "@/lib/contracts/barta";
import { useHydrated } from "@/lib/use-hydrated";
import Link from "next/link";
import {
  memo,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
  type RefObject,
} from "react";
import { createPortal } from "react-dom";
import { educationCopy, type Language } from "./barta-education-copy";
import styles from "./barta-education.module.css";
import { buildBartaSpeechText, getBartaSpokenGuide } from "./barta-spoken-text";
import { BartaAudioFile } from "./BartaAudioFile";
import { BartaLearningResources } from "./BartaLearningResources";
import { UrgentHelpers } from "@/features/shonket/FirstDayWatch";
import { BartaActionLinks } from "./BartaActionLinks";
import { BartaCareSteps, BartaNightNote, useBartaNight } from "./BartaCareSteps";
import { useWallet } from "@/features/adapt/hooks/useWallet";
import { hiddenTopicsFor } from "@/features/adapt/lib/context-wallet";
import { detectBartaLanguage } from "./chat-language";
import { educationTopics, type EducationTopic } from "./education-topics";
import { useBartaAudio } from "./use-barta-audio";
import { useBartaReplyAudio } from "./use-barta-reply-audio";

type Turn = {
  question: string;
  questionLanguage?: string;
  result: BartaAnswer;
  language: Language;
};
type Reply = { result: BartaAnswer; language: Language };

const topicGroups = [
  { name: "pregnancy", topics: ["anc", "ancVisits", "nutrition"] },
  { name: "afterBirth", topics: ["postnatal", "breastfeeding", "newborn"] },
] as const satisfies readonly {
  name: "pregnancy" | "afterBirth";
  topics: readonly EducationTopic[];
}[];

const starterTopics = [
  "anc",
  "breastfeeding",
  "newborn",
] as const satisfies readonly EducationTopic[];

/** Suggestions for the stage she shared; with nothing shared, the general three. */
const stageStarters: Partial<Record<string, readonly EducationTopic[]>> = {
  pregnant: ["anc", "balancedMeals", "warningSigns"],
  after_birth: ["postnatal", "breastfeeding", "newborn"],
  baby_in_hospital: ["newborn", "breastfeeding", "mentalWellbeing"],
};

const additionalTopics = [
  "pregnancyBasics",
  "balancedMeals",
  "warningSigns",
  "maternalHealth",
  "mentalWellbeing",
  "birthPlan",
  "firstCheckup",
  "ultrasound",
  "foodSafety",
  "morningSickness",
  "pregnancyTest",
  "ironFolate",
  "fetalMovement",
  "ancCard",
  "bloodPressureCheck",
  "exercise",
  "birthCompanion",
  "breastfeedingPosition",
  "milkSupply",
  "glucoseCheck",
  "babySleep",
  "babyBath",
  "cordCare",
  "diaper",
  "solidFood",
  "babyPlay",
  "homeSafety",
  "babyWater",
  "feedingAtWork",
  "babyCrying",
  "postnatalVisits",
  "everydayWellbeing",
  "babyHygiene",
  "pregnancySleep",
  "pregnancyHeartburn",
  "pregnancyBackache",
  "pregnancyTravel",
  "pregnancyConstipation",
] as const satisfies readonly EducationTopic[];

const QuestionOption = memo(function QuestionOption({
  prompt,
  onSelect,
  disabled,
}: {
  prompt: string;
  onSelect: (question: string) => void;
  disabled: boolean;
}) {
  return (
    <button
      type="button"
      className={styles.option}
      disabled={disabled}
      onClick={() => onSelect(prompt)}
    >
      <span>{prompt}</span>
      <ArrowRight size={17} aria-hidden="true" />
    </button>
  );
});

function shortPublisher(publisher: string, locale: Language): string {
  switch (publisher) {
    case "World Health Organization":
      return locale === "bn" ? "বিশ্ব স্বাস্থ্য সংস্থা" : "WHO";
    case "Directorate General of Health Services, Bangladesh":
      return locale === "bn" ? "স্বাস্থ্য অধিদপ্তর" : "DGHS Bangladesh";
    default:
      return publisher;
  }
}

function SpeakerSwitch({
  enabled,
  locale,
  disabled,
  onToggle,
  cue = false,
}: {
  enabled: boolean;
  locale: Language;
  disabled: boolean;
  onToggle: () => void;
  cue?: boolean;
}) {
  const copy = educationCopy[locale];
  return (
    <button
      type="button"
      role="switch"
      aria-checked={enabled}
      className={styles.read}
      data-cue={cue || undefined}
      lang={locale}
      disabled={disabled}
      onClick={onToggle}
    >
      {enabled ? (
        <Volume2 size={16} aria-hidden="true" />
      ) : (
        <VolumeX size={16} aria-hidden="true" />
      )}
      {copy.speaker}{" "}
      <span aria-hidden="true">
        {enabled ? copy.speakerOn : copy.speakerOff}
      </span>
    </button>
  );
}

function isUrgent(result: BartaAnswer) {
  return (
    result.status === "abstained" &&
    (result.reason === "urgent_care" || result.reason === "crisis_support")
  );
}

const Answer = memo(function Answer({
  result,
  locale,
  question,
  turnId,
  showOptions,
  onSelect,
  busy,
  speakerEnabled,
  speakerDisabled,
  onToggleSpeaker,
  allowAudio,
  night = false,
}: {
  result: BartaAnswer;
  locale: Language;
  question?: string;
  turnId: string;
  showOptions: boolean;
  onSelect: (question: string) => void;
  busy: boolean;
  speakerEnabled: boolean;
  speakerDisabled: boolean;
  onToggleSpeaker: () => void;
  allowAudio: boolean;
  night?: boolean;
}) {
  const ready = useHydrated();
  const [fullAnswer, setFullAnswer] = useState(false);
  const copy = educationCopy[locale];
  const [saveStatus, setSaveStatus] =
    useState<ReturnType<typeof saveVisitQuestion>>();
  const urgent = isUrgent(result);
  // Never empty-handed: every non-urgent "I can't answer" still ends in care and a saved question.
  const careHandoff = urgent || result.status === "abstained";
  const extras = result.status === "grounded" || result.status === "abstained" || result.status === "clarification" ? result : undefined;
  // Night companion keeps answers to three sentences until she asks for the rest.
  const shownClaims = result.status === "grounded" && result.claims
    ? result.claims.slice(0, night && !fullAnswer ? 3 : undefined) : undefined;
  const allMatched = result.status === "grounded" && shownClaims
    ? result.claims!.every((claim) => result.citations.some((citation) => citation.chunkId === claim.chunkId)) : false;
  const n = (value: number) => value.toLocaleString(locale === "bn" ? "bn-BD" : "en");
  const optionHeading =
    result.status === "grounded" ? copy.followUp : copy.clarify;
  const options = showOptions
    ? result.status === "clarification" || result.status === "abstained"
      ? (result.suggestions ?? [])
      : result.status === "grounded" && result.followUp
        ? [result.followUp]
        : []
    : [];

  return (
    <div
      className={styles.answer}
      lang={locale}
      data-urgent={urgent || undefined}
    >
      <header className={styles.answerHeading}>
        <span className={styles.mark}>
          <HeartHandshake size={18} aria-hidden="true" />
        </span>
        <strong lang={locale === "bn" ? "bn" : "en"}>
          {locale === "bn" ? "বার্তা" : "Barta"}
        </strong>
        {urgent && (
          <strong className={styles.urgentLabel}>{copy.urgent}</strong>
        )}
        {allowAudio && (
          <SpeakerSwitch
            enabled={speakerEnabled}
            locale={locale}
            disabled={speakerDisabled}
            onToggle={onToggleSpeaker}
          />
        )}
      </header>
      {extras?.opener && !urgent && (
        <>
          <p className={styles.opener} data-warm-opener>{extras.opener}</p>
          <p className="mb-3 text-sm">
            <Link href="/safety/calm" className="font-semibold underline">
              {locale === "bn" ? "পাঁচ মিনিট নিজের জন্য, আর কারো সাথে কথা বলার পথ" : "Five minutes for you, and someone to talk to"}
            </Link>
          </p>
        </>
      )}
      {result.status === "grounded" ? (
        <>
          {shownClaims ? (
            result.citations.map((citation, index) => {
              const claims = shownClaims.filter(
                (claim) => claim.chunkId === citation.chunkId,
              );
              if (!claims?.length) return null;
              const number = index + 1;
              return (
                <div key={citation.chunkId} className={styles.answerBody}>
                  {claims.map((claim, claimIndex) => (
                    <p key={claimIndex} className={styles.answerText}>
                      {claim.text}{" "}
                      {claimIndex === claims.length - 1 && (
                        <a
                          className={styles.marker}
                          href={`#${turnId}-source-${number}`}
                          aria-label={`${copy.source} ${number}`}
                        >
                          [{number}]
                        </a>
                      )}
                    </p>
                  ))}
                </div>
              );
            })
          ) : (
            <p className={styles.answerText}>{result.answer}</p>
          )}
          {shownClaims && result.claims && shownClaims.length < result.claims.length && (
            <button type="button" className={styles.read} onClick={() => setFullAnswer(true)}>
              {locale === "bn" ? "পুরো উত্তর দেখুন" : "Show the full answer"}
            </button>
          )}
          {/* Evidence sits under the answer in a quieter, smaller voice: the answer leads, the proof is one tap away. */}
          <div className={styles.evidence}>
          {allMatched && result.claims && (
            <p className={styles.trace} data-answer-trace>
              <ShieldCheck size={14} aria-hidden="true" />
              {locale === "bn"
                ? `নিরাপত্তা যাচাই হয়েছে → ${n(result.citations.length)}টি সূত্র → ${n(result.claims.length)}টি বাক্য, সবগুলো সূত্রে মিলেছে${result.careLinks?.links ? ` → ${n(result.careLinks.links)}টি যুক্ত পরামর্শ` : ""}`
                : `Safety check passed → ${n(result.citations.length)} ${result.citations.length === 1 ? "source" : "sources"} → ${n(result.claims.length)} ${result.claims.length === 1 ? "sentence" : "sentences"}, each matched to a source${result.careLinks?.links ? ` → ${n(result.careLinks.links)} linked ${result.careLinks.links === 1 ? "step" : "steps"}` : ""}`}
            </p>
          )}
          <details className={styles.sources}>
            <summary>
              <BookOpen size={16} aria-hidden="true" /> {copy.sources} ({n(result.citations.length)})
            </summary>
            <ul>
              {result.citations.map((citation, index) => (
                <li key={citation.chunkId} id={`${turnId}-source-${index + 1}`}>
                  <a
                    className={styles.sourceLink}
                    href={citation.url}
                    aria-describedby={`${turnId}-source-${index + 1}-title`}
                  >
                    <span className={styles.sourceNumber} aria-hidden="true">
                      {index + 1}
                    </span>
                    <span>
                      {shortPublisher(citation.publisher, locale)}
                      {citation.publicationYear
                        ? ` · ${citation.publicationYear}`
                        : ""}
                    </span>
                    <ArrowUpRight size={15} aria-hidden="true" />
                  </a>
                  <details className={styles.citationDetails}>
                    <summary>{copy.referenceDetails}</summary>
                    <p lang="en" id={`${turnId}-source-${index + 1}-title`}>
                      {citation.title}
                    </p>
                    <p>
                      {citation.locator}
                      {citation.page ? ` · ${copy.page} ${citation.page}` : ""}
                    </p>
                    <p>
                      {copy.sourceVersion} <bdi>{citation.sourceVersion}</bdi>
                    </p>
                  </details>
                </li>
              ))}
            </ul>
          </details>
          <BartaLearningResources
            citations={result.citations}
            locale={locale}
          />
          <p className={styles.trace} data-context-trace>
            <Lock size={14} aria-hidden="true" />
            <span>
            {locale === "bn"
              ? "এই উত্তরে আপনার কোনো ব্যক্তিগত তথ্য ব্যবহার হয়নি, শুধু আপনার বেছে নেওয়া উত্তরের ভাষা। "
              : "This answer used none of your personal information, only the answer language you chose. "}
            <a href="/accessibility#context-wallet" className="underline">
              {locale === "bn" ? "আমার তথ্য" : "My information"}
            </a>
            </span>
          </p>
          </div>
        </>
      ) : (
        <p
          className={styles.answerText}
          role={urgent && showOptions ? "alert" : undefined}
        >
          {result.message}
        </p>
      )}
      {extras?.careLinks && !urgent && <BartaCareSteps links={extras.careLinks} locale={locale} />}
      {!urgent && result.status !== "not_connected" && <BartaActionLinks ids={result.actions} locale={locale} />}
      {careHandoff && (
        <div className="mt-3 flex flex-wrap gap-2">
          {urgent && (
            <a href="tel:999" className={styles.read}>
              {copy.callEmergency}
            </a>
          )}
          {urgent && <UrgentHelpers />}
          <Link href="/find-care" className={styles.read}>
            {copy.findCare}
          </Link>
        </div>
      )}
      {(result.status === "grounded" || (!urgent && (result.status === "abstained" || result.status === "clarification"))) && question && (
        <div className={styles.visitSave}>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className={styles.read}
              disabled={!ready}
              aria-describedby={`${turnId}-visit-privacy`}
              onClick={() => setSaveStatus(saveVisitQuestion(question))}
            >
              {copy.saveVisitQuestion}
            </button>
            {(saveStatus === "saved" || saveStatus === "full") && (
              <Link href={visitQuestionsHref} className={styles.read}>
                {copy.reviewVisitQuestions}
              </Link>
            )}
          </div>
          <p id={`${turnId}-visit-privacy`} className={styles.visitPrivacy}>{copy.visitQuestionPrivacy}</p>
          <p role="status">
            {saveStatus && copy.visitQuestionStatus[saveStatus]}
          </p>
        </div>
      )}
      {options.length > 0 && (
        <section className={styles.next} aria-label={optionHeading}>
          <h3>{optionHeading}</h3>
          <ul>
            {options.map((prompt) => (
              <li key={prompt}>
                <QuestionOption
                  prompt={prompt}
                  onSelect={onSelect}
                  disabled={!ready || busy}
                />
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
});

/** DOM targets the Barta workspace provides; when set, side panels render there instead of beside the chat. */
export type BartaSlots = {
  topics?: HTMLElement | null;
  guide?: HTMLElement | null;
  how?: HTMLElement | null;
};

export function BartaEducationChat({
  slots,
  languageChoice,
  formLanguage,
  question,
  questionInput,
  turns,
  reply,
  pendingQuestion,
  error,
  busy,
  hasPrefill,
  onLanguage,
  onQuestion,
  symbolPanel,
  symbolToggle,
  symbolsOpen = false,
  onOpenSymbols,
  headerActions,
  onShowTopics,
  onSelect,
  onClear,
  onSubmit,
}: {
  languageChoice: Language | "auto";
  formLanguage: Language;
  hasPrefill: boolean;
  question: string;
  questionInput: RefObject<HTMLTextAreaElement | null>;
  turns: Turn[];
  reply?: Reply;
  /** The question that was just sent and is still waiting for its answer. */
  pendingQuestion?: string;
  error?: { message: string; language: Language };
  busy: boolean;
  onLanguage: (language: Language | "auto") => void;
  onQuestion: (question: string) => void;
  /** The AAC symbol builder, shown inside the composer card. */
  symbolPanel?: ReactNode;
  /** Opens the picture tray; sits beside the microphone in the composer. */
  symbolToggle?: ReactNode;
  /** The picture board is open: it takes the conversation area until she closes it or adds the sentence. */
  symbolsOpen?: boolean;
  onOpenSymbols?: () => void;
  /** Extra chat-header controls, such as saving history for an account. */
  headerActions?: ReactNode;
  /** Shows the full topic list (the Topics tab). */
  onShowTopics?: () => void;
  onSelect: (question: string) => void;
  onClear: () => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  slots?: BartaSlots;
}) {
  const ready = useHydrated();
  const copy = educationCopy[formLanguage];
  // Adapt life-stage mode: topics that would hurt are hidden, never asked about.
  const { lifeStage, enabled } = useWallet();
  // Only a stage she chose to share in Adapt's Context Wallet shapes the suggestions; nothing is fetched or sent.
  const sharedStage = enabled.life_stage ? lifeStage : null;
  const hiddenTopics = hiddenTopicsFor(lifeStage);
  const shownStarters = lifeStage === "after_loss"
    ? (["postnatal", "mentalWellbeing", "warningSigns"] as const)
    : (stageStarters[sharedStage ?? "none"] ?? starterTopics).filter((topic) => !hiddenTopics.has(topic));
  const shownGroups = topicGroups
    .map((group) => ({ ...group, topics: group.topics.filter((topic) => !hiddenTopics.has(topic)) }))
    .filter((group) => group.topics.length > 0);
  const shownAdditional = additionalTopics.filter((topic) => !hiddenTopics.has(topic));
  const audio = useBartaAudio();
  const { play: playAudio, stopSpeaking } = audio;
  const {
    start: startReplyAudio,
    stop: stopReplyAudio,
    blocked,
    retry,
  } = useBartaReplyAudio();
  const { prefs: adaptPrefs } = useAdaptPreferences();
  const { night, turnOff: turnOffNight } = useBartaNight();
  // Explicit "off" in Adapt hides Barta's speaker switch and keeps replies text-only.
  const audioAllowed = adaptPrefs.readAloud !== false;
  const [speakerOn, setSpeakerEnabled] = useState(false);
  const [voiceListening, setVoiceListening] = useState(false);
  const speakerEnabled = speakerOn && audioAllowed;
  const delivered = useRef<BartaAnswer | string | undefined>(undefined);
  const spokenGuide = useMemo(
    () => getBartaSpokenGuide(formLanguage),
    [formLanguage],
  );
  const [voiceLanguage, setVoiceLanguage] = useState<Language | "auto">("auto");
  const micLanguage =
    voiceLanguage === "auto"
      ? (detectBartaLanguage(question) ?? "en")
      : voiceLanguage;
  const voiceHint =
    voiceLanguage === "auto" ? (
      <>
        {copy.voiceAutoHint}{" "}
        <span lang={micLanguage}>
          {micLanguage === "bn" ? "বাংলা" : "English"}
        </span>
        .
      </>
    ) : (
      copy.voicePrivacy
    );
  const layout = useRef<HTMLDivElement>(null);
  const transient =
    reply && reply.result !== turns.at(-1)?.result ? reply : undefined;
  const latest = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const playbackMessage = (id: string) =>
    audio.notice?.replyId === id
      ? educationCopy[audio.notice.language][audio.notice.kind]
      : undefined;
  const hasThread = turns.length > 0 || reply || busy || error;

  // The page never jumps: only the conversation box scrolls. A new answer starts at its top so it reads from the beginning.
  // Measured against the box itself (offsetTop pointed at an outer ancestor, so answers landed in the wrong place).
  const [awayFromLatest, setAwayFromLatest] = useState(false);
  const scrollToLatest = useCallback((toEnd: boolean) => {
    const box = stage.current;
    if (!box) return;
    const smooth =
      !window.matchMedia("(prefers-reduced-motion: reduce)").matches &&
      document.documentElement.dataset.motion !== "reduce";
    const target = latest.current;
    const top =
      toEnd || !target
        ? box.scrollHeight
        : box.scrollTop + target.getBoundingClientRect().top - box.getBoundingClientRect().top - 12;
    box.scrollTo({ top: Math.max(0, top), behavior: smooth ? "smooth" : "auto" });
  }, []);
  useEffect(() => {
    scrollToLatest(busy);
  }, [reply, error, busy, pendingQuestion, scrollToLatest]);

  const pauseAudio = useCallback((except?: HTMLAudioElement) => {
    [layout.current, slots?.guide].forEach((root) =>
      root?.querySelectorAll("audio").forEach((player) => {
        if (player !== except && !player.paused) player.pause();
      }),
    );
  }, [slots?.guide]);

  const readAnswer = useCallback(
    (id: string, text: string, language: Language) => {
      pauseAudio();
      playAudio(id, text, language);
    },
    [playAudio, pauseAudio],
  );

  const readReply = useCallback(
    ({ result, language }: Reply) => {
      const text =
        (result.status === "not_connected" ? undefined : result.audioText) ??
        buildBartaSpeechText(result, language);
      const ticket =
        result.status === "not_connected" ? undefined : result.audioTicket;
      const clipUrl =
        result.status === "not_connected" ? undefined : result.audioClipUrl;
      pauseAudio();
      stopSpeaking();
      if (ticket || clipUrl) {
        startReplyAudio({ text, language, ticket, clipUrl }, () =>
          playAudio("barta-reply", text, language),
        );
      } else {
        stopReplyAudio();
        playAudio("barta-reply", text, language);
      }
    },
    [pauseAudio, stopSpeaking, startReplyAudio, stopReplyAudio, playAudio],
  );

  useEffect(() => {
    if (!speakerEnabled || audio.listening) return;
    const next = reply?.result ?? error?.message;
    if (!next || delivered.current === next) return;
    if (
      audio.speaking === "barta-question" &&
      !(reply && isUrgent(reply.result))
    )
      return;
    delivered.current = next;
    if (reply) readReply(reply);
    else if (error) playAudio("barta-reply", error.message, error.language);
  }, [
    speakerEnabled,
    audio.listening,
    audio.speaking,
    reply,
    error,
    readReply,
    playAudio,
  ]);

  function toggleSpeaker(
    selected = busy ? undefined : (reply ?? turns.at(-1)),
  ) {
    setSpeakerEnabled(!speakerEnabled);
    if (speakerEnabled) {
      stopReplyAudio();
      stopSpeaking();
      pauseAudio();
    } else if (selected) {
      delivered.current = reply?.result ?? error?.message;
      readReply(selected);
    } else if (error) {
      delivered.current = error.message;
      playAudio("barta-reply", error.message, error.language);
    }
  }

  const topicPanel = (
        <div className={styles.topicPanel}>
          <h2>
            <BookOpen size={20} aria-hidden="true" /> {copy.topics}
          </h2>
          {shownGroups.map((group) => (
            <section key={group.name} className={styles.topicGroup}>
              <h3>{copy[group.name]}</h3>
              <ul>
                {group.topics.map((topic) => (
                  <li key={topic}>
                    <QuestionOption
                      prompt={educationTopics[topic][formLanguage]}
                      onSelect={onSelect}
                      disabled={!ready || busy || audio.listening}
                    />
                  </li>
                ))}
              </ul>
            </section>
          ))}
          <details className={styles.moreTopics}>
            <summary>
              {formLanguage === "bn"
                ? "মাতৃসেবায় প্রবেশগম্যতা ও সহায়তা"
                : "Accessible maternity care"}
              <ChevronDown size={16} aria-hidden="true" />
            </summary>
            <ul>
              {(
                [
                  "accessVisit",
                  "accessWheelchair",
                  "accessHearing",
                  "accessVision",
                  "accessEasyRead",
                  "accessCommunication",
                  "accessSensory",
                  "accessBirthPlan",
                  "accessConsent",
                  "accessAfterBirth",
                  "accessSupportPerson",
                  "accessFollowUp",
                ] as const
              ).map((topic) => (
                <li key={topic}>
                  <QuestionOption
                    prompt={educationTopics[topic][formLanguage]}
                    onSelect={onSelect}
                    disabled={!ready || busy || audio.listening}
                  />
                </li>
              ))}
            </ul>
            <button
              type="button"
              className={`${styles.read} ${styles.collapseTopics}`}
              onClick={(event) => {
                const details = event.currentTarget.closest("details");
                if (!details) return;
                details.open = false;
                details.querySelector("summary")?.focus();
              }}
            >
              {formLanguage === "bn"
                ? "সহায়তার তালিকা গুটিয়ে নিন"
                : "Collapse accessibility questions"}
            </button>
          </details>
          <details className={styles.moreTopics}>
            <summary>
              {copy.moreTopics}
              <ChevronDown size={16} aria-hidden="true" />
            </summary>
            <ul>
              {shownAdditional.map((topic) => (
                <li key={topic}>
                  <QuestionOption
                    prompt={educationTopics[topic][formLanguage]}
                    onSelect={onSelect}
                    disabled={!ready || busy || audio.listening}
                  />
                </li>
              ))}
            </ul>
            <button
              type="button"
              className={`${styles.read} ${styles.collapseTopics}`}
              onClick={(event) => {
                const details = event.currentTarget.closest("details");
                if (!details) return;
                details.open = false;
                details.querySelector("summary")?.focus();
              }}
            >
              {formLanguage === "bn"
                ? "প্রশ্নের তালিকা গুটিয়ে নিন"
                : "Collapse questions"}
            </button>
          </details>
        </div>
  );
  const sideNote = (
        <div className={styles.sideNote}>
          {audioAllowed && (
            <BartaAudioFile
              key={formLanguage}
              guideLabel={copy.readGuide}
              text={spokenGuide}
              language={formLanguage}
              disabled={!ready || busy || audio.listening}
              browserReading={audio.speaking === "barta-guide"}
              browserFailed={audio.notice?.replyId === "barta-guide"}
              onBrowserRead={() => {
                stopReplyAudio();
                readAnswer("barta-guide", spokenGuide, formLanguage);
              }}
            />
          )}
          {playbackMessage("barta-guide") && (
            <p role="status" className={styles.playbackNotice}>
              {playbackMessage("barta-guide")}
            </p>
          )}
          <p className={styles.scope}>
            <ShieldCheck size={19} aria-hidden="true" />
            <span>{copy.scope}</span>
          </p>
        </div>
  );
  const overview = <ModuleFeatureOverview module="barta" language={formLanguage} />;

  return (
    <div
      ref={layout}
      className={slots ? `${styles.layout} ${styles.single}` : styles.layout}
      onPlayCapture={(event) => {
        if (!(event.target instanceof HTMLAudioElement)) return;
        stopReplyAudio();
        stopSpeaking();
        pauseAudio(event.target);
      }}
    >
      <section
        className={styles.wChat}
        aria-label={
          formLanguage === "bn" ? "বার্তার কথোপকথন" : "Barta conversation"
        }
      >
        <div className={styles.wHead} lang={formLanguage}>
          <div className={styles.wWho}>
            <span className={styles.wAva} aria-hidden="true">
              {formLanguage === "bn" ? "ব" : "B"}
            </span>
            <div>
              <b>{formLanguage === "bn" ? "বার্তা" : "Barta"}</b>
              <small>
                {formLanguage === "bn"
                  ? "শিক্ষামূলক · উৎসসহ উত্তর"
                  : "Educational · answers with sources"}
              </small>
            </div>
          </div>
          <div className={styles.wActions}>
            {audioAllowed && (
              <SpeakerSwitch
                enabled={speakerEnabled}
                locale={formLanguage}
                cue={!speakerEnabled && !hasThread}
                disabled={!ready || (!speakerEnabled && audio.listening)}
                onToggle={() => toggleSpeaker()}
              />
            )}
            {headerActions}
            {(turns.length > 0 || reply || error) && (
              <button
                type="button"
                className={styles.wToggle}
                disabled={!ready || busy}
                onClick={() => {
                  audio.resetAudio();
                  onClear();
                }}
              >
                {copy.clear}
              </button>
            )}
          </div>
        </div>

        {symbolPanel}

        <div
          ref={stage}
          className={styles.wThread}
          data-empty={hasThread ? undefined : ""}
          hidden={symbolsOpen}
          onScroll={(event) => {
            const box = event.currentTarget;
            setAwayFromLatest(box.scrollHeight - box.scrollTop - box.clientHeight > 240);
          }}
          tabIndex={0}
          role="region"
          aria-label={
            formLanguage === "bn"
              ? "কথোপকথন, স্ক্রল করে আগের বার্তা দেখুন"
              : "Conversation, scroll to see earlier messages"
          }
        >
          {night && <BartaNightNote locale={formLanguage} onTurnOff={turnOffNight} />}
          {hasThread ? (
            <div className={styles.thread}>
              {turns.map((turn, index) => (
                <div
                  key={index}
                  className={styles.turn}
                  ref={
                    !transient && !error && index === turns.length - 1
                      ? latest
                      : undefined
                  }
                >
                  <div className={styles.question} lang={turn.language}>
                    <span>{educationCopy[turn.language].you}</span>
                    <p lang={turn.questionLanguage}>{turn.question}</p>
                  </div>
                  <Answer
                    result={turn.result}
                    locale={turn.language}
                    question={turn.question}
                    turnId={`barta-turn-${index}`}
                    showOptions={reply?.result === turn.result}
                    onSelect={onSelect}
                    busy={busy || audio.listening}
                    allowAudio={audioAllowed}
                    night={night}
                    speakerEnabled={speakerEnabled}
                    speakerDisabled={
                      !ready || (!speakerEnabled && (busy || audio.listening))
                    }
                    onToggleSpeaker={() => toggleSpeaker(turn)}
                  />
                </div>
              ))}
              {transient && (
                <div ref={latest}>
                  <Answer
                    result={transient.result}
                    locale={transient.language}
                    turnId="barta-current"
                    showOptions
                    onSelect={onSelect}
                    busy={busy || audio.listening}
                    allowAudio={audioAllowed}
                    night={night}
                    speakerEnabled={speakerEnabled}
                    speakerDisabled={
                      !ready || (!speakerEnabled && (busy || audio.listening))
                    }
                    onToggleSpeaker={() => toggleSpeaker(transient)}
                  />
                </div>
              )}
              {speakerEnabled && blocked && (
                <div className={styles.playbackNotice} lang={blocked}>
                  <p role="status">{educationCopy[blocked].speakerBlocked}</p>
                  <button type="button" className={styles.read} onClick={retry}>
                    {educationCopy[blocked].playAudio}
                  </button>
                </div>
              )}
              {speakerEnabled && audio.notice?.replyId === "barta-question" && (
                <p
                  role="status"
                  className={styles.playbackNotice}
                  lang={audio.notice.language}
                >
                  {
                    educationCopy[audio.notice.language]
                      .questionVoiceUnavailable
                  }
                </p>
              )}
              {speakerEnabled && playbackMessage("barta-reply") && (
                <p
                  role="status"
                  className={styles.playbackNotice}
                  lang={audio.notice?.language}
                >
                  {playbackMessage("barta-reply")}
                </p>
              )}
              {busy && pendingQuestion && (
                <div
                  className={styles.question}
                  lang={detectBartaLanguage(pendingQuestion) ?? formLanguage}
                >
                  <span>{copy.you}</span>
                  <p>{pendingQuestion}</p>
                </div>
              )}
              {busy && (
                <p className={styles.typing} lang={formLanguage}>
                  <span className={styles.typingDots} aria-hidden="true">
                    <i />
                    <i />
                    <i />
                  </span>
                  {copy.checking}
                </p>
              )}
              {error && (
                <div ref={latest}>
                  <p
                    className={styles.notice}
                    lang={error.language}
                    role="alert"
                  >
                    {error.message}
                  </p>
                  <button type="submit" form="barta-form" className={styles.read} disabled={busy || !question.trim()}>
                    {error.language === "bn" ? "আবার পাঠান" : "Try again"}
                  </button>
                </div>
              )}
              {awayFromLatest && (
                <button type="button" className={styles.wLatest} onClick={() => scrollToLatest(true)}>
                  <ArrowDown size={16} aria-hidden="true" />
                  {formLanguage === "bn" ? "সর্বশেষ উত্তরে যান" : "Go to the latest answer"}
                </button>
              )}
            </div>
          ) : (
            <div className={styles.wWelcome} lang={formLanguage}>
              <h2>
                {formLanguage === "bn"
                  ? "আমি বার্তা। কী জানতে চান?"
                  : "I’m Barta. What would you like to know?"}
              </h2>
              <p>
                {formLanguage === "bn"
                  ? "নিজের ভাষায় জিজ্ঞাসা করুন। প্রতিটি উত্তর দেখাবে কোথা থেকে এসেছে।"
                  : "Ask in your own words. Every answer shows where it comes from."}
              </p>
              <div
                className={styles.wWays}
                role="group"
                aria-label={formLanguage === "bn" ? "যেভাবে জিজ্ঞেস করতে পারেন" : "Ways to ask"}
              >
                <button
                  type="button"
                  className={styles.wWay}
                  disabled={!ready || busy}
                  onClick={() => {
                    questionInput.current?.focus();
                    questionInput.current?.scrollIntoView({ block: "nearest" });
                  }}
                >
                  <span aria-hidden="true"><PenLine size={22} /></span>
                  <b>{formLanguage === "bn" ? "লিখে" : "Type"}</b>
                  <small>{formLanguage === "bn" ? "নিচের ঘরে প্রশ্ন লিখুন" : "Write in the box below"}</small>
                </button>
                <button
                  type="button"
                  className={styles.wWay}
                  disabled={!ready || busy}
                  onClick={() => {
                    const mic = layout.current?.querySelector<HTMLButtonElement>("#barta-form [data-dictation-controls] > button");
                    mic?.focus();
                    mic?.click();
                  }}
                >
                  <span aria-hidden="true"><Mic size={22} /></span>
                  <b>{formLanguage === "bn" ? "বলে" : "Speak"}</b>
                  <small>{formLanguage === "bn" ? "চাপ দিয়ে কথা বলুন, লেখা হয়ে যাবে" : "Tap and talk; we write it down"}</small>
                </button>
                {onOpenSymbols && (
                  <button type="button" className={styles.wWay} disabled={!ready || busy} onClick={onOpenSymbols}>
                    <span aria-hidden="true"><Images size={22} /></span>
                    <b>{formLanguage === "bn" ? "ছবি দিয়ে" : "With pictures"}</b>
                    <small>{formLanguage === "bn" ? "ছবি বাছুন, বাক্য বানিয়ে দেব" : "Pick pictures; we make the sentence"}</small>
                  </button>
                )}
              </div>
              <div
                className={styles.wGroup}
                role="group"
                aria-label={
                  formLanguage === "bn" ? "শুরু করার প্রশ্ন" : "Ways to start"
                }
              >
                <h3>
                  {sharedStage
                    ? formLanguage === "bn" ? "আপনার ধাপের জন্য" : "For your stage"
                    : formLanguage === "bn" ? "শুরু করতে পারেন" : "Try one of these"}
                </h3>
                <ul className={styles.wChips}>
                  {shownStarters.map((topic) => (
                    <li key={topic}>
                      <button
                        type="button"
                        className={styles.wChip}
                        disabled={!ready || busy}
                        onClick={() =>
                          onSelect(educationTopics[topic][formLanguage])
                        }
                      >
                        {educationTopics[topic][formLanguage]}
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
              <div className={styles.wGroup} role="group" aria-label={formLanguage === "bn" ? "প্রবেশগম্য সেবা" : "Accessible care"}>
                <h3>{formLanguage === "bn" ? "প্রবেশগম্য সেবা" : "Accessible care"}</h3>
                <ul className={styles.wChips}>
                  {(["accessVisit", "accessCommunication"] as const).map((topic) => (
                    <li key={topic}>
                      <button
                        type="button"
                        className={styles.wChip}
                        disabled={!ready || busy}
                        onClick={() => onSelect(educationTopics[topic][formLanguage])}
                      >
                        {educationTopics[topic][formLanguage]}
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
              <p className={styles.wTrace}>
                {sharedStage
                  ? (formLanguage === "bn" ? "ⓘ Adapt-এ শেয়ার করা ধাপ অনুযায়ী সাজানো · " : "ⓘ Sorted by the stage you shared in Adapt · ")
                  : (formLanguage === "bn" ? "ⓘ Adapt-এ নিজের ধাপ শেয়ার করলে প্রশ্ন মানানসই হবে · " : "ⓘ Share your stage in Adapt for suggestions that fit · ")}
                <a href="/accessibility#context-wallet">{formLanguage === "bn" ? "বদলান" : "Change"}</a>
              </p>
              {onShowTopics && (
                <p className={styles.wAll}>
                  <button type="button" className={styles.wLink} onClick={onShowTopics}>
                    {formLanguage === "bn" ? "সব ৫৮টি বিষয় দেখুন →" : "See all 58 topics →"}
                  </button>
                </p>
              )}
            </div>
          )}
        </div>

        <p
          className={styles.announce}
          role="status"
          lang={reply?.language ?? formLanguage}
        >
          {busy
            ? copy.checking
            : reply &&
                (reply.result.status !== "abstained" ||
                  !["urgent_care", "crisis_support"].includes(
                    reply.result.reason,
                  ))
              ? educationCopy[reply.language].replyReady
              : ""}
        </p>

        <div className={styles.wComposer}>
          <form
            id="barta-form"
            className={styles.wForm}
            lang={formLanguage}
            onSubmit={(event) => {
              if (audio.listening || voiceListening) {
                event.preventDefault();
                return;
              }
              if (speakerEnabled && !busy && question.trim()) {
                delivered.current = undefined;
                stopReplyAudio();
                pauseAudio();
                const submittedText = question.trim();
                const language = /[ঀ-৿]/u.test(submittedText)
                  ? "bn"
                  : "en";
                playAudio("barta-question", submittedText, language, true);
              }
              onSubmit(event);
            }}
          >
            {hasPrefill && (
              <p className={styles.wPrefill} role="status">
                {copy.prefillExplanation}
              </p>
            )}
            <div className={styles.wField}>
              <label htmlFor="barta-question" className="sr-only">
                {copy.question}
              </label>
              <textarea
                id="barta-question"
                data-voice-target="barta"
                ref={questionInput}
                value={question}
                placeholder={copy.placeholder}
                aria-describedby="barta-privacy"
                onChange={(event) => onQuestion(event.currentTarget.value)}
                readOnly={!ready || busy}
                maxLength={1200}
                aria-required="true"
                rows={2}
              />
              <p id="barta-voice-hint" className="sr-only">
                {voiceHint}
              </p>
              <div className={styles.wBar}>
                <div className={styles.wTools}>
                  <div className={styles.wMic}>
                    <VoiceDictationButton
                      compact
                      explicitStop
                      mixedLanguage={voiceLanguage === "auto"}
                      language={
                        voiceLanguage === "auto" ? micLanguage : voiceLanguage
                      }
                      uiLanguage={formLanguage}
                      helpLabel={copy.voiceHelp}
                      hideCounter
                      hideLanguageSelect
                      disabled={!ready || busy}
                      value={question}
                      maxLength={1200}
                      onChange={onQuestion}
                      onListeningChange={setVoiceListening}
                      focusTargetRef={questionInput}
                      helpContent={
                        <>
                          <p className="font-semibold">{copy.voiceSteps}</p>
                          <p>{voiceHint}</p>
                          <p>
                            {copy.voicePrivacy} {copy.voicePermission}
                          </p>
                        </>
                      }
                    />
                  </div>
                  {symbolToggle}
                </div>
                <div className={styles.wSendGroup}>
                  <span
                    className={styles.wCounter}
                    data-near={question.length > 1100 || undefined}
                  >
                    <bdi>{question.length}</bdi>/1200
                  </span>
                  <button
                    type="submit"
                    className={styles.wSend}
                    disabled={
                      !ready ||
                      busy ||
                      audio.listening ||
                      voiceListening ||
                      !question.trim()
                    }
                  >
                    <span>{copy.submit}</span>
                    <ArrowUp size={20} aria-hidden="true" />
                  </button>
                </div>
              </div>
            </div>
            <div className={styles.wUnder}>
              <p id="barta-privacy">
                <Lock size={14} aria-hidden="true" />
                <span>{copy.privacy}</span>
              </p>
              <div className={styles.wSelects}>
                <Languages size={15} aria-hidden="true" />
                <label>
                  <span>{copy.voiceLanguage}</span>
                  <select
                    value={voiceLanguage}
                    disabled={!ready || busy || audio.listening}
                    aria-describedby="barta-voice-hint"
                    onChange={(event) => {
                      const value = event.currentTarget.value;
                      if (value === "auto" || value === "bn" || value === "en")
                        setVoiceLanguage(value);
                    }}
                  >
                    <option value="auto">{copy.voiceAuto}</option>
                    <option value="bn" lang="bn">
                      বাংলা
                    </option>
                    <option value="en" lang="en">
                      English
                    </option>
                  </select>
                </label>
                <label>
                  <span>{copy.answerLanguage}</span>
                  <select
                    value={languageChoice}
                    disabled={!ready || busy || audio.listening}
                    onChange={(event) => {
                      const selected = event.currentTarget.value;
                      onLanguage(
                        selected === "en" || selected === "auto"
                          ? selected
                          : "bn",
                      );
                    }}
                  >
                    <option value="auto">
                      {formLanguage === "bn" ? "স্বয়ংক্রিয়" : "Auto"}
                    </option>
                    <option value="bn" lang="bn">
                      বাংলা
                    </option>
                    <option value="en">English</option>
                  </select>
                </label>
              </div>
            </div>
            <p
              role="status"
              lang={audio.notice?.language ?? formLanguage}
              className={styles.audioStatus}
            >
              {audio.notice && !audio.notice.replyId
                ? educationCopy[audio.notice.language][audio.notice.kind]
                : audio.listening
                  ? copy.listening
                  : ""}
            </p>
          </form>
        </div>
      </section>

      {slots ? (
        <>
          {slots.topics && createPortal(<div className={styles.layout} lang={formLanguage}>{topicPanel}</div>, slots.topics)}
          {slots.guide && createPortal(<div className={styles.layout} lang={formLanguage}>{sideNote}</div>, slots.guide)}
          {slots.how && createPortal(<div className={styles.layout}>{overview}</div>, slots.how)}
        </>
      ) : (
        <>
          <aside className={styles.sidebar} lang={formLanguage}>
            {topicPanel}
            {sideNote}
          </aside>
          {overview}
        </>
      )}
    </div>
  );
}
