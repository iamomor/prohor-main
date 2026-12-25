import {
  ArrowRight,
  ArrowUp,
  ArrowUpRight,
  BookOpen,
  ArrowDown,
  ChevronDown,
  ChevronRight,
  Ellipsis,
  Globe,
  Info,
  LayoutGrid,
  Mic,
  Phone,
  X,
  HeartHandshake,
  Lock,
  Moon,
  Plus,
  SlidersHorizontal,
  History,
  Stethoscope,
  Apple,
  Baby,
  Droplet,
  Hand,
  ShieldCheck,
  Volume2,
  VolumeX,
} from "lucide-react";

import { ModuleFeatureOverview } from "@/components/product/ModuleFeatureOverview";
import { AppDialog } from "@/components/ui/AppDialog";
import { useAdaptPreferences, VoiceDictationButton } from "@/features/adapt";
import {
  parseVisitQuestions,
  readVisitQuestionSnapshot,
  saveVisitQuestion,
  subscribeToVisitQuestions,
  visitQuestionsHrefFor,
} from "@/features/shared/visit-questions";
import type { BartaAnswer } from "@/lib/contracts/barta";
import { useHydrated } from "@/lib/use-hydrated";
import Link from "next/link";
import {
  memo,
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type FormEvent,
  type ReactNode,
  type RefObject,
} from "react";
import { createPortal } from "react-dom";
import { educationCopy, type Language } from "./barta-education-copy";
import styles from "./barta-education.module.css";
import { handleBartaQuestionKeyDown } from "./barta-composer";
import { BartaLogo } from "./BartaLogo";
import { buildBartaSpeechText, getBartaSpokenGuide } from "./barta-spoken-text";
import { isOutsideSectorQuestion } from "./conversation-layer";
import { BartaAudioFile } from "./BartaAudioFile";
import { BartaLearningResources } from "./BartaLearningResources";
import { UrgentHelpers } from "@/features/shonket/FirstDayWatch";
import { BartaActionLinks } from "./BartaActionLinks";
import { BartaCareSteps, BartaNightNote, useBartaNight } from "./BartaCareSteps";
import { useWallet } from "@/features/adapt/hooks/useWallet";
import { lifeStageNames } from "@/features/adapt/components/ContextWalletPanel";
import { hiddenTopicsFor } from "@/features/adapt/lib/context-wallet";
import { detectBartaLanguage } from "./chat-language";
import { educationTopicIds, educationTopics, stageMoreTopics, starterTopicLabels, type EducationTopic } from "./education-topics";
import type { MotherhoodStage } from "@/features/jibonrekha/motherhood-stage";
import { useMotherhoodStage } from "@/features/jibonrekha/use-motherhood-stage";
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
  { en: "Antenatal checkups", bn: "গর্ভকালীন চেকআপ", topics: ["anc", "ancVisits", "pregnancyBasics", "firstCheckup", "ultrasound", "pregnancyTest", "ancCard", "bloodPressureCheck", "glucoseCheck"] },
  { en: "Food and nutrition", bn: "খাবার ও পুষ্টি", topics: ["nutrition", "balancedMeals", "foodSafety", "morningSickness", "ironFolate", "pregnancyHeartburn", "pregnancyConstipation", "looseStools"] },
  { en: "Warning signs", bn: "সতর্কতার লক্ষণ", topics: ["warningSigns", "fetalMovement", "maternalHealth"] },
  { en: "Preparing for birth", bn: "প্রসবের প্রস্তুতি", topics: ["birthPlan", "birthCompanion", "exercise", "pregnancyTravel", "pregnancyBackache", "postnatal", "postnatalVisits"] },
  { en: "Breastfeeding", bn: "বুকের দুধ", topics: ["breastfeeding", "breastfeedingPosition", "milkSupply", "feedingAtWork"] },
  { en: "Newborn care", bn: "নবজাতকের যত্ন", topics: ["newborn", "babySleep", "babyBath", "cordCare", "diaper", "solidFood", "babyPlay", "homeSafety", "babyWater", "babyCrying", "babyHygiene"] },
  { en: "Emotional wellbeing", bn: "মন ভালো রাখা", topics: ["mentalWellbeing", "everydayWellbeing", "pregnancySleep"] },
  { en: "Period care", bn: "মাসিকের যত্ন", topics: ["periodCare"] },
] as const satisfies readonly {
  en: string;
  bn: string;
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

/**
 * Welcome starters by record-derived five-stage value (motherhood-stage.ts),
 * used when her own records show a stage — including when wallet sharing is
 * off. Every id already exists in education-topics.ts; S2 keeps the current
 * pregnant set exactly. After-loss never reaches this map: its starters and
 * hidden topics stay exactly as before.
 */
const derivedStageStarters: Record<MotherhoodStage, readonly EducationTopic[]> = {
  early_pregnancy: ["firstCheckup", "pregnancyTest", "anc"],
  pregnancy_continuity: ["anc", "balancedMeals", "warningSigns"],
  birth_preparation: ["birthPlan", "birthCompanion", "warningSigns"],
  postpartum_recovery: ["postnatal", "postnatalVisits", "breastfeeding"],
  early_motherhood: ["newborn", "babySleep", "babyPlay"],
};

/** "আরও প্রশ্ন" order by derived stage, same existing topics only. */
const derivedStageMoreTopics: Record<MotherhoodStage, readonly EducationTopic[]> = {
  early_pregnancy: ["ancVisits", "ironFolate", "morningSickness", "nutrition", "ultrasound", "pregnancyBasics", "foodSafety", "ancCard"],
  pregnancy_continuity: stageMoreTopics.pregnant ?? [],
  birth_preparation: ["warningSigns", "birthPlan", "birthCompanion", "fetalMovement", "accessBirthPlan", "postnatal", "postnatalVisits", "pregnancySleep"],
  postpartum_recovery: stageMoreTopics.after_birth ?? [],
  early_motherhood: ["babyCrying", "babySleep", "milkSupply", "breastfeedingPosition", "babyPlay", "homeSafety", "mentalWellbeing", "everydayWellbeing"],
};

const accessTopics = educationTopicIds.filter((topic) => topic.startsWith("access"));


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
  const [tipPosition, setTipPosition] = useState<{ left: number; top?: number; bottom?: number } | null>(null);
  const tipId = useId();

  function showTip(button: HTMLButtonElement) {
    const bounds = button.getBoundingClientRect();
    const width = Math.min(264, window.innerWidth - 24);
    const left = Math.max(12, Math.min(bounds.left, window.innerWidth - width - 12));
    const verticalPosition = bounds.bottom + 180 < window.innerHeight
      ? { top: bounds.bottom + 12 }
      : { bottom: window.innerHeight - bounds.top + 12 };
    setTipPosition({ left, ...verticalPosition });
  }

  return (
    <>
      <button
        type="button"
        role="switch"
        aria-checked={enabled}
        aria-label={copy.speaker}
        aria-describedby={tipId}
        className={styles.read}
        data-cue={cue || undefined}
        lang={locale}
        disabled={disabled}
        onClick={onToggle}
        onMouseEnter={(event) => showTip(event.currentTarget)}
        onMouseLeave={() => setTipPosition(null)}
        onFocus={(event) => {
          if (!event.currentTarget.matches(":focus-visible")) return;
          showTip(event.currentTarget);
        }}
        onBlur={() => setTipPosition(null)}
      >
        {enabled ? (
          <Volume2 size={16} aria-hidden="true" />
        ) : (
          <VolumeX size={16} aria-hidden="true" />
        )}
        <span aria-hidden="true">{locale === "bn" ? (enabled ? "শব্দ চালু" : "শব্দ বন্ধ") : (enabled ? "Sound on" : "Sound off")}</span>
      </button>
      <span id={tipId} className="sr-only" lang={locale}>{copy.speakerPress}</span>
      {tipPosition && createPortal(
        <div className={styles.speakerTip} lang={locale} aria-hidden="true" style={tipPosition}>
          <span className={styles.speakerTipIcon}><Volume2 size={20} aria-hidden="true" /></span>
          <span><strong>{copy.readAloud}</strong><span>{copy.speakerPress}</span></span>
        </div>,
        document.body,
      )}
    </>
  );
}

function isUrgent(result: BartaAnswer) {
  return (
    result.status === "abstained" &&
    (result.reason === "urgent_care" || result.reason === "crisis_support")
  );
}

const Answer = memo(function Answer({
  account,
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
  account?: string;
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
  // The saved list can change elsewhere (visit tab, Poth): subscribe so a
  // removed question never keeps showing "saved" here.
  const visitSnapshot = useSyncExternalStore(
    subscribeToVisitQuestions,
    () => readVisitQuestionSnapshot(account),
    () => "[]",
  );
  const questionSaved = Boolean(question)
    && parseVisitQuestions(visitSnapshot).includes(question!.trim());
  const shownSaveStatus = saveStatus === "saved" && !questionSaved
    ? undefined
    : saveStatus;
  const urgent = isUrgent(result);
  // Consult-first safety cluster (headache+vision): doctor first, and a
  // quiet 999 button as an option — present, never dominant, never the
  // repeated push she asked us to stop.
  const consultFirst = result.status === "clarification"
    && /বন্ধনে আপনার ডাক্তারকে এখনই|tell your doctor in Bondhon below right now/u.test(result.message);
  // Never empty-handed: every non-urgent "I can't answer" still ends in care and a saved question.
  const careHandoff = urgent || result.status === "abstained";
  const extras = result.status === "grounded" || result.status === "abstained" || result.status === "clarification" ? result : undefined;
  // Night companion keeps answers to three sentences until she asks for
  // the rest — but an urgent claim (call 999, go to hospital now…) is
  // never among the hidden ones, however far down the answer it sits.
  const urgentClaim = (text: string) =>
    /999|৯৯৯|জরুরি|এখনই|হাসপাতাল|urgent|emergency|immediately|hospital/iu.test(text);
  const shownClaims = result.status === "grounded" && result.claims
    ? night && !fullAnswer
      ? result.claims.filter((claim, index) => index < 3 || urgentClaim(claim.text))
      : result.claims
    : undefined;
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
        </>
      )}
      {result.status === "grounded" ? (
        <>
          {result.origin === "web" && (
            <p className={styles.trace} data-web-answer>
              <Globe size={14} aria-hidden="true" />
              {result.limitations[0]}
            </p>
          )}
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
              {locale === "bn"
                ? `পুরো উত্তর দেখুন · আরও ${n(result.claims.length - shownClaims.length)}টি বাক্য`
                : `Show the full answer · ${n(result.claims.length - shownClaims.length)} more ${result.claims.length - shownClaims.length === 1 ? "sentence" : "sentences"}`}
            </button>
          )}
          {/* Evidence sits under the answer in a quieter, smaller voice: the answer leads, the proof is one tap away. */}
          <div className={styles.evidence}>
          {allMatched && result.claims && result.origin !== "web" && (
            <p className={styles.trace} data-answer-trace>
              <ShieldCheck size={14} aria-hidden="true" />
              {locale === "bn"
                ? `নামসহ উৎস থেকে নেওয়া → ${n(result.citations.length)}টি সূত্র → ${n(result.claims.length)}টি বাক্য সূত্রের সঙ্গে মেলানো হয়েছে; চিকিৎসকের যাচাই এখনো বাকি${result.careLinks?.links ? ` → ${n(result.careLinks.links)}টি যুক্ত পরামর্শ` : ""}`
                : `From named sources → ${n(result.citations.length)} ${result.citations.length === 1 ? "source" : "sources"} → ${n(result.claims.length)} ${result.claims.length === 1 ? "sentence" : "sentences"} matched to a source; clinician review still pending${result.careLinks?.links ? ` → ${n(result.careLinks.links)} linked ${result.careLinks.links === 1 ? "step" : "steps"}` : ""}`}
            </p>
          )}
          {result.limitations?.length ? (
            <ul className={styles.trace} data-answer-limitations>
              {result.limitations.map((limitation) => <li key={limitation}>{limitation}</li>)}
            </ul>
          ) : null}
          <details className={styles.sources} data-barta-sources>
            <summary>
              <BookOpen size={16} aria-hidden="true" /> {result.origin === "web" ? copy.webSources : copy.sources} ({n(result.citations.length)})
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
              ? "এই চ্যাটে আপনার লেখা ও বেছে নেওয়া ভাষা উত্তর দিতে ব্যবহার হতে পারে। "
              : "Your messages in this chat and chosen language may inform this answer. "}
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
      {/* Order is triage: on an urgent reply 999/find-care comes before
          the consult card, so nothing pulls her attention toward waiting
          for a doctor's reply. Her answer chips come before the consult
          box — she answers the symptom question first ("পেট ব্যথা" chips
          were buried under the consult card live), then decides. */}
      {urgent && careHandoff && showOptions && (
        <div className="mt-3 flex flex-wrap gap-2">
          <a href="tel:999" className={styles.read}>
            {copy.callEmergency}
          </a>
          <UrgentHelpers />
          <Link href="/find-care" className={styles.read}>
            {copy.findCare}
          </Link>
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
      {(!urgent || showOptions) && result.status !== "not_connected" && <BartaActionLinks account={account} ids={result.actions} locale={locale} question={question} secondary={urgent} />}
      {showOptions && consultFirst && (
        <div className="mt-3">
          <a href="tel:999" className={styles.read}>
            {locale === "bn" ? "খুব খারাপ লাগলে ৯৯৯-এ কল করুন" : "If you feel very unwell, call 999"}
          </a>
        </div>
      )}
      {extras?.careLinks && !urgent && <BartaCareSteps links={extras.careLinks} locale={locale} account={account} />}
      {!urgent && careHandoff && (
        <div className="mt-3 flex flex-wrap gap-2">
          <Link href="/find-care" className={styles.read}>
            {copy.findCare}
          </Link>
        </div>
      )}
      {(result.status === "grounded" || (!urgent && (result.status === "clarification"
        || (result.status === "abstained" && result.reason !== "outside_education_scope"
          && result.reason !== "crisis_support" && result.reason !== "urgent_care"))))
        && question && !isOutsideSectorQuestion(question) && (
        <div className={styles.visitSave}>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className={styles.read}
              disabled={!ready}
              aria-describedby={`${turnId}-visit-privacy`}
              onClick={() => setSaveStatus(saveVisitQuestion(question, account))}
            >
              {copy.saveVisitQuestion}
            </button>
            {((shownSaveStatus === "saved" && questionSaved) || shownSaveStatus === "full") && (
              <Link href={visitQuestionsHrefFor(account ? "/app/ask" : "/ask")} className={styles.read}>
                {copy.reviewVisitQuestions}
              </Link>
            )}
          </div>
          <p id={`${turnId}-visit-privacy`} className={styles.visitPrivacy}>{copy.visitQuestionPrivacy}</p>
          <p role="status">
            {shownSaveStatus && copy.visitQuestionStatus[shownSaveStatus]}
          </p>
        </div>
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
  account,
  slots,
  languageChoice,
  formLanguage,
  siteLanguage,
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
  phone = false,
  onOpenPictures,
  symbolsOpen = false,
  headerActions,
  onShowTopics,
  onShowHistory,
  onShowVisit,
  onShowHow,
  onSelect,
  onClear,
  onSubmit,
}: {
  languageChoice: Language | "auto";
  formLanguage: Language;
  /** Site language: in auto mode the composer placeholder stays in it,
   *  even after an English turn flips the conversation shell. */
  siteLanguage?: Language;
  account?: string;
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
  phone?: boolean;
  onOpenPictures?: (opener: HTMLButtonElement) => void;
  /** The picture board is open: it takes the conversation area until she closes it or adds the sentence. */
  symbolsOpen?: boolean;
  /** Extra chat-header controls, such as saving history for an account. */
  headerActions?: ReactNode;
  /** Shows the full topic list (the Topics tab). */
  onShowTopics?: () => void;
  onShowHistory?: () => void;
  onShowVisit?: () => void;
  onShowHow?: () => void;
  onSelect: (question: string) => void;
  onClear: () => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  slots?: BartaSlots;
}) {
  const ready = useHydrated();
  const copy = educationCopy[formLanguage];
  // Adapt life-stage mode: topics that would hurt are hidden, never asked about.
  const { lifeStage, pregnancyWeek, enabled } = useWallet();
  // Record-derived stage for signed-in mothers (shared shell fetch, silent
  // fallback). Public chat has no account and never fetches records.
  const derivedStage = useMotherhoodStage(Boolean(account))?.stage ?? null;
  // A stage she chose to share in Adapt's Context Wallet shapes the suggestions when her records show none.
  const sharedStage = enabled.life_stage ? lifeStage : null;
  const phoneStage = sharedStage && [
    lifeStageNames[sharedStage][formLanguage],
    sharedStage === "pregnant" && enabled.pregnancy_week && pregnancyWeek !== null
      ? `${pregnancyWeek.toLocaleString(formLanguage === "bn" ? "bn-BD" : "en")} ${formLanguage === "bn" ? "সপ্তাহ" : "weeks"}`
      : null,
  ].filter(Boolean).join(" · ");
  const hiddenTopics = hiddenTopicsFor(lifeStage);
  const shownStarters = lifeStage === "after_loss"
    ? (["postnatal", "mentalWellbeing", "warningSigns"] as const)
    : (stageStarters[sharedStage ?? "none"] ?? starterTopics).filter((topic) => !hiddenTopics.has(topic));
  const shownGroups = topicGroups
    .map((group) => ({ ...group, topics: group.topics.filter((topic) => !hiddenTopics.has(topic)) }))
    .filter((group) => group.topics.length > 0);
  const shownAccessTopics = accessTopics.filter((topic) => !hiddenTopics.has(topic));
  const topicCount = shownGroups.reduce((count, group) => count + group.topics.length, shownAccessTopics.length);
  const formatCount = (count: number) => count.toLocaleString(formLanguage === "bn" ? "bn-BD" : "en");
  const audio = useBartaAudio();
  const { play: playAudio, stopSpeaking } = audio;
  const {
    start: startReplyAudio,
    stop: stopReplyAudio,
    blocked,
    retry,
  } = useBartaReplyAudio();
  const { prefs: adaptPrefs } = useAdaptPreferences();
  const reviewTitle = useId();
  const reviewTextId = useId();
  const [review, setReview] = useState<{ text: string; opener: HTMLElement | null } | null>(null);
  const [reviewSending, setReviewSending] = useState(false);
  // The exact text she confirmed in the review dialog; the composer submit
  // that follows is the one send, every other submit opens review first.
  const confirmedSend = useRef<string | null>(null);
  const sendGuard = useRef(false);
  function closeReview() {
    if (audio.speaking === "barta-question") stopSpeaking();
    setReview(null);
  }
  // Cancel/Escape/backdrop: nothing is sent, and any edit she made inside
  // the review goes back into her draft so no words are lost.
  function cancelReview() {
    if (review && review.text.trim() !== question.trim()) onQuestion(review.text);
    closeReview();
  }
  useEffect(() => {
    if (!busy) sendGuard.current = false;
  }, [busy]);
  const reviewSendDisabled = busy || (reviewSending && busy);
  const { night, turnOff: turnOffNight, toggle: toggleNight } = useBartaNight();
  // Explicit "off" in Adapt hides Barta's speaker switch and keeps replies text-only.
  const audioAllowed = adaptPrefs.readAloud !== false;
  const [speakerOn, setSpeakerEnabled] = useState(false);
  const [voiceListening, setVoiceListening] = useState(false);
  // Quiet mode: PROHOR never speaks on its own, even if the speaker was left on.
  const speakerEnabled = speakerOn && audioAllowed && !adaptPrefs.quietMode;
  const spokenGuide = useMemo(
    () => getBartaSpokenGuide(formLanguage),
    [formLanguage],
  );
  const [moreQuestions, setMoreQuestions] = useState(false);
  const [pasteWarning, setPasteWarning] = useState(false);
  // A cleared thread returns the welcome row to its first state.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- reset welcome on clear
    if (turns.length === 0 && !reply && !busy) setMoreQuestions(false);
  }, [turns.length, reply, busy]);
  // Remounts the composer mic on "নতুন কথা" so a stale dictation
  // error/status (e.g. mic blocked) never leaks into the fresh chat.
  const [chatEpoch, setChatEpoch] = useState(0);
  const [voiceLanguage, setVoiceLanguage] = useState<Language | "auto">("auto");
  const micLanguage =
    voiceLanguage === "auto"
      ? (detectBartaLanguage(question) ?? formLanguage)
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
  const settings = useRef<HTMLDivElement>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  useEffect(() => {
    if (!settingsOpen || phone) return;
    const closeOutside = (event: PointerEvent) => {
      if (event.target instanceof Node && !settings.current?.contains(event.target)) setSettingsOpen(false);
    };
    document.addEventListener("pointerdown", closeOutside);
    return () => document.removeEventListener("pointerdown", closeOutside);
  }, [settingsOpen, phone]);
  // Labels live in education-topics so the knowledge index can alias them:
  // typing the label she sees reaches the same answer as tapping the chip.
  const starterIcons: Partial<Record<EducationTopic, typeof Stethoscope>> = {
    anc: Stethoscope, balancedMeals: Apple, fetalMovement: Baby, breastfeeding: Droplet,
  };
  const starterLabels: Partial<Record<EducationTopic, { bn: string; en: string; Icon: typeof Stethoscope }>> =
    Object.fromEntries(Object.entries(starterTopicLabels).map(([topic, label]) => [
      topic, { ...label, Icon: starterIcons[topic as EducationTopic] ?? BookOpen },
    ]));
  const defaultTopics: EducationTopic[] = ["anc", "balancedMeals", "fetalMovement", "breastfeeding"];
  // After-loss starters stay exactly as before, whatever her records show.
  // Otherwise her record-derived stage wins (it is more specific than the
  // wallet's three values and works with sharing off); with no derived
  // stage, the shared wallet stage, then the general starters, as before.
  const welcomeTopics: readonly EducationTopic[] = lifeStage === "after_loss"
    ? shownStarters
    : derivedStage
      ? derivedStageStarters[derivedStage].filter(topic => !hiddenTopics.has(topic))
      : sharedStage
        ? shownStarters
        : defaultTopics.filter(topic => !hiddenTopics.has(topic));
  // "আরও প্রশ্ন": the first four topics relevant to her derived stage, else
  // her shared stage (general order when neither), never ones already shown
  // as welcome chips or hidden for her stage. Sensitive wallet modes keep
  // their exact previous ordering.
  const sensitiveStage = lifeStage === "after_loss" || lifeStage === "baby_in_hospital";
  const moreTopics = [...new Set<EducationTopic>([
    ...(derivedStage && !sensitiveStage
      ? derivedStageMoreTopics[derivedStage]
      : stageMoreTopics[sharedStage ?? lifeStage ?? ""] ?? []),
    ...shownGroups.flatMap(group => group.topics),
    "accessVisit", "accessCommunication",
  ])].filter(topic => !hiddenTopics.has(topic) && !welcomeTopics.includes(topic)).slice(0, 4);

  const transient =
    reply && reply.result !== turns.at(-1)?.result ? reply : undefined;
  const latest = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  // Status text follows the interface language, never the answer language.
  const playbackMessage = (id: string) =>
    audio.notice?.replyId === id
      ? educationCopy[formLanguage][audio.notice.kind]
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
    // Anchor the answer top, but if its tail (follow-up chips plus the
    // save-for-doctor button below them) would sit just past the visible
    // bottom, scroll that extra so the whole tail is fully above the
    // composer instead of half-clipped. A much taller answer still
    // starts at its top.
    let top = box.scrollHeight;
    if (!toEnd && target) {
      const boxRect = box.getBoundingClientRect();
      const rect = target.getBoundingClientRect();
      const answerTop = box.scrollTop + rect.top - boxRect.top - 12;
      const overflow = rect.bottom + 24 - boxRect.bottom;
      top = overflow > 0 && overflow <= 288
        ? box.scrollTop + overflow
        : answerTop;
    }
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

  // Audio never starts by itself: a reply or error is read only when she
  // presses the speaker switch (or Speak in review) herself. Leaving the
  // switch on does not make later questions or replies play automatically.
  function toggleSpeaker(
    selected = busy ? undefined : (reply ?? turns.at(-1)),
  ) {
    setSpeakerEnabled(!speakerEnabled);
    if (speakerEnabled) {
      stopReplyAudio();
      stopSpeaking();
      pauseAudio();
    } else if (selected) {
      readReply(selected);
    } else if (error) {
      playAudio("barta-reply", error.message, error.language);
    }
  }

  const topicPanel = (
        <div className={styles.topicPanel}>
          <h2 id="barta-topics-title">{formLanguage === "bn" ? `বিষয়সমূহ · ${formatCount(topicCount)}টি` : `Topics · ${formatCount(topicCount)}`}</h2>
          <div className={styles.topicCards}>
            {shownGroups.map((group) => (
              <details key={group.en} className={styles.topicCard}>
                <summary>
                  {group[formLanguage]}
                  <small>{formatCount(group.topics.length)}{formLanguage === "bn" ? "টি প্রশ্ন" : group.topics.length === 1 ? " question" : " questions"}</small>
                </summary>
                <ul>
                  {group.topics.map((topic) => (
                    <li key={topic}>
                      <QuestionOption prompt={educationTopics[topic][formLanguage]} onSelect={onSelect} disabled={!ready || busy || audio.listening} />
                    </li>
                  ))}
                </ul>
              </details>
            ))}
          </div>
          <details className={styles.moreTopics}>
            <summary>
              {formLanguage === "bn"
                ? "মাতৃসেবায় প্রবেশগম্যতা ও সহায়তা"
                : "Accessible maternity care"}
              <small>{formatCount(shownAccessTopics.length)}{formLanguage === "bn" ? "টি প্রশ্ন" : shownAccessTopics.length === 1 ? " question" : " questions"}</small>
              <ChevronDown size={16} aria-hidden="true" />
            </summary>
            <ul>
              {shownAccessTopics.map((topic) => (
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
          {!slots && <p className={styles.scope}>
            <ShieldCheck size={19} aria-hidden="true" />
            <span>{copy.scope}</span>
          </p>}
        </div>
  );
  const overview = <ModuleFeatureOverview module="barta" language={formLanguage} />;
  const nightControl = (
    <button type="button" role="switch" aria-checked={night} className={styles.settingsRow} onClick={toggleNight}>
      <Moon size={20} aria-hidden="true" />
      <span>{formLanguage === "bn" ? "রাতের শান্ত মোড" : "Quiet night mode"}<small>{formLanguage === "bn" ? "ছোট উত্তর, নরম কণ্ঠ" : "Shorter answers, softer voice"}</small></span>
      <span className={styles.settingsSwitch} aria-hidden="true" />
    </button>
  );
  const settingsContent = (
    <>
      {phone && (
        <div className={styles.mobileMenuLinks}>
          {([
            [BookOpen, formLanguage === "bn" ? "সব বিষয়" : "All topics", onShowTopics, formLanguage === "bn" ? `${formatCount(topicCount)}টি` : `${formatCount(topicCount)} topics`],
            [Stethoscope, formLanguage === "bn" ? "ডাক্তারকে জিজ্ঞাসা" : "Questions for my doctor", onShowVisit, formLanguage === "bn" ? "সংরক্ষিত প্রশ্ন" : "Saved questions"],
            [History, formLanguage === "bn" ? "আগের কথোপকথন" : "Saved conversations", onShowHistory],
            [Info, formLanguage === "bn" ? "বার্তা কীভাবে কাজ করে" : "How Barta works", onShowHow],
          ] as const).map(([Icon, label, action, hint]) => action && (
            <button key={label} type="button" className={styles.settingsRow} onClick={() => { setSettingsOpen(false); action(); }}>
              <Icon size={20} aria-hidden="true" /><span>{label}{hint && <small>{hint}</small>}</span><ChevronRight size={16} aria-hidden="true" />
            </button>
          ))}
        </div>
      )}
      {phone && audioAllowed && (
        <button type="button" role="switch" aria-checked={speakerEnabled} disabled={!ready || (!speakerEnabled && audio.listening)} className={styles.settingsRow} onClick={() => toggleSpeaker()}>
          <Volume2 size={20} aria-hidden="true" /><span>{formLanguage === "bn" ? "সর্বশেষ উত্তর শুনুন" : "Hear the latest answer"}</span><span className={styles.settingsSwitch} aria-hidden="true" />
        </button>
      )}
      {phone && nightControl}
      {headerActions}
      {!phone && onShowHistory && <button type="button" className={styles.wToggle} onClick={() => { setSettingsOpen(false); onShowHistory(); }}><History size={16} aria-hidden="true" />{formLanguage === "bn" ? "সংরক্ষিত কথোপকথন" : "Saved conversations"}</button>}
      <label><span>{phone && <Globe size={20} aria-hidden="true" />}{copy.answerLanguage}</span><select value={languageChoice} disabled={!ready || busy || audio.listening} onChange={event => onLanguage(event.currentTarget.value as Language | "auto")}><option value="auto">{formLanguage === "bn" ? "স্বয়ংক্রিয়" : "Auto"}</option><option value="bn" lang="bn">বাংলা</option><option value="en" lang="en">English</option></select></label>
      <label><span>{phone && <Mic size={20} aria-hidden="true" />}{copy.voiceLanguage}</span><select value={voiceLanguage} disabled={!ready || busy || audio.listening} onChange={event => setVoiceLanguage(event.currentTarget.value as Language | "auto")}><option value="auto">{copy.voiceAuto}</option><option value="bn" lang="bn">বাংলা</option><option value="en" lang="en">English</option></select></label>
      {!phone && nightControl}
      <Link href="/accessibility">{formLanguage === "bn" ? "প্রহর ব্যবহারের পদ্ধতি বদলান" : "Adjust how you use PROHOR"}</Link>
    </>
  );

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
        className={styles.wChat} data-boarding={symbolsOpen || undefined}
        aria-label={
          formLanguage === "bn" ? "বার্তার কথোপকথন" : "Barta conversation"
        }
      >
        <div className={styles.wHead} lang={formLanguage}>
          <div className={styles.wWho}>
            <span className={styles.wAva} aria-hidden="true">
              <BartaLogo />
            </span>
            <div>
              <b>{formLanguage === "bn" ? "বার্তা" : "Barta"}</b>
              <small>
                {phone && phoneStage ? phoneStage : formLanguage === "bn"
                  ? "উৎসসহ উত্তর দেয় · শিক্ষামূলক"
                  : "Educational · answers with sources"}
              </small>
            </div>
          </div>
          <div className={styles.wActions}>
            {phone && <a className={styles.mobileUrgent} href="tel:999"><Phone size={16} aria-hidden="true" />{formLanguage === "bn" ? "জরুরি" : "Urgent"}</a>}
            {!phone && audioAllowed && (
              <SpeakerSwitch
                enabled={speakerEnabled}
                locale={formLanguage}
                disabled={!ready || (!speakerEnabled && audio.listening)}
                onToggle={() => toggleSpeaker()}
              />
            )}
            <button type="button" className={styles.wToggle} disabled={!ready || busy} aria-label={formLanguage === "bn" ? "নতুন কথা" : "New conversation"} onClick={() => {
              audio.resetAudio(); setVoiceListening(false); setChatEpoch(epoch => epoch + 1); setMoreQuestions(false); setPasteWarning(false); onClear();
            }}><Plus size={16} aria-hidden="true" /><span>{formLanguage === "bn" ? "নতুন কথা" : "New conversation"}</span></button>
            <div ref={settings} className={styles.settings} data-open={settingsOpen || undefined} onKeyDown={event => { if (event.key === "Escape" && settingsOpen) { event.preventDefault(); setSettingsOpen(false); settings.current?.querySelector<HTMLButtonElement>("button")?.focus(); } }}>
              <button type="button" data-barta-settings data-ready={ready} disabled={!ready} aria-expanded={settingsOpen} aria-haspopup={phone ? "dialog" : undefined} aria-controls="barta-settings-panel" onClick={() => setSettingsOpen(value => !value)} aria-label={phone ? (formLanguage === "bn" ? "মেনু" : "Menu") : (formLanguage === "bn" ? "সেটিংস" : "Settings")} className={styles.wToggle}>{phone ? <Ellipsis size={20} aria-hidden="true" /> : <SlidersHorizontal size={16} aria-hidden="true" />}<span>{formLanguage === "bn" ? "সেটিংস" : "Settings"}</span></button>
              {phone ? (
                <AppDialog bare open={settingsOpen} onClose={() => setSettingsOpen(false)} labelledBy="barta-menu-title" className={styles.mobileSheet}>
                  <div id="barta-settings-panel" className={styles.mobileMenu} lang={formLanguage}>
                    <div className={styles.sheetHeading}>
                      <h2 id="barta-menu-title">{formLanguage === "bn" ? "মেনু" : "Menu"}</h2>
                      <button type="button" onClick={() => setSettingsOpen(false)} aria-label={formLanguage === "bn" ? "বন্ধ করুন" : "Close"}><X size={20} aria-hidden="true" /></button>
                    </div>
                    {settingsContent}
                  </div>
                </AppDialog>
              ) : <div id="barta-settings-panel" className={styles.settingsMenu} hidden={!settingsOpen}>{settingsContent}</div>}
            </div>
          </div>
        </div>

        {symbolPanel}

        <div
          ref={stage}
          className={styles.wThread}
          data-empty={hasThread ? undefined : ""}
          hidden={symbolsOpen && !phone}
          onScroll={(event) => {
            const box = event.currentTarget;
            setAwayFromLatest(box.scrollHeight - box.scrollTop - box.clientHeight > 640);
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
                  <Answer account={account}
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
                  <Answer account={account}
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
              {blocked && (
                <div className={styles.playbackNotice} lang={formLanguage}>
                  <p role="status">{copy.speakerBlocked}</p>
                  <button type="button" className={styles.read} onClick={retry}>
                    {copy.playAudio}
                  </button>
                </div>
              )}
              {audio.notice?.replyId === "barta-question" && (
                <p
                  role="status"
                  className={styles.playbackNotice}
                  lang={formLanguage}
                >
                  {copy.questionVoiceUnavailable}
                </p>
              )}
              {playbackMessage("barta-reply") && (
                <p
                  role="status"
                  className={styles.playbackNotice}
                  lang={formLanguage}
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
              {awayFromLatest && !busy && (
                <button type="button" className={styles.wLatest} onClick={() => scrollToLatest(true)}>
                  <ArrowDown size={16} aria-hidden="true" />
                  {formLanguage === "bn" ? "সর্বশেষ উত্তরে যান" : "Go to the latest answer"}
                </button>
              )}
            </div>
          ) : (
            <div className={styles.wWelcome} lang={formLanguage}>
              <span className={styles.wAva} aria-hidden="true"><BartaLogo /></span>
              <h2>{phone ? (formLanguage === "bn" ? "আজ কী জানতে চান?" : "What would you like to know today?") : formLanguage === "bn" ? <>আমি <em>বার্তা</em>। আজ কী জানতে চান?</> : <>I’m <em>Barta</em>. What would you like to know today?</>}</h2>
              <p>{formLanguage === "bn" ? "নিজের ভাষায় জিজ্ঞেস করুন — লিখে, বলে, বা ছবি দিয়ে। তথ্যভিত্তিক উত্তরের সঙ্গে সূত্র দেখুন।" : "Ask in your own words — type, speak or use pictures. Educational answers include sources."}</p>
              {phone && onOpenPictures && <button type="button" className={styles.mobilePictures} onClick={event => onOpenPictures(event.currentTarget)} disabled={!ready}><LayoutGrid size={22} aria-hidden="true" /><span>{formLanguage === "bn" ? "ছবি দিয়ে বলুন" : "Say it with pictures"}<small>{formLanguage === "bn" ? "লিখতে বা বলতে অসুবিধা হলে" : "If writing or speaking is difficult"}</small></span><ChevronRight size={16} aria-hidden="true" /></button>}
              <ul className={styles.wChips}>
                {(phone ? welcomeTopics.slice(0, 3) : welcomeTopics).map(topic => { const label = starterLabels[topic]; const Icon = label?.Icon ?? BookOpen; return <li key={topic}><button type="button" className={styles.wChip} disabled={!ready || busy} onClick={() => onSelect(educationTopics[topic][formLanguage])}><Icon size={20} aria-hidden="true" />{label?.[formLanguage] ?? educationTopics[topic][formLanguage]}{phone && <ChevronRight size={16} aria-hidden="true" />}</button></li>; })}
              </ul>
              {phone && onShowTopics ? <button type="button" className={styles.wLink} onClick={onShowTopics}>{formLanguage === "bn" ? "সব বিষয় দেখুন" : "See all topics"}</button> : <button type="button" className={styles.wLink} aria-expanded={moreQuestions} aria-controls="barta-more-starters" onClick={() => setMoreQuestions(value => !value)}>{formLanguage === "bn" ? (moreQuestions ? "কম প্রশ্ন দেখুন" : "আরও প্রশ্ন দেখুন") : (moreQuestions ? "Show fewer questions" : "See more questions")}</button>}
              <ul id="barta-more-starters" className={styles.wChips} hidden={!moreQuestions}>
                {moreTopics.map(topic => <li key={topic}><button type="button" className={styles.wChip} disabled={!ready || busy} onClick={() => onSelect(educationTopics[topic][formLanguage])}><Hand size={20} aria-hidden="true" />{educationTopics[topic][formLanguage]}</button></li>)}
                {onShowTopics && <li><button type="button" className={styles.wChip} onClick={onShowTopics}><BookOpen size={20} aria-hidden="true" />{formLanguage === "bn" ? "সব বিষয়" : "All topics"}</button></li>}
              </ul>
              {/* The header pill is the one place to share or change the stage. */}
              {sharedStage && <p className={styles.wTrace}>{formLanguage === "bn" ? "ⓘ Adapt-এ শেয়ার করা ধাপ অনুযায়ী সাজানো" : "ⓘ Sorted by the stage you shared in Adapt"}</p>}
            </div>
          )}
        </div>

        <p
          className={styles.announce}
          role="status"
          lang={formLanguage}
        >
          {/* Keyed by turn + epoch: the same "reply ready" text for the
              next answer is a fresh node, so it announces again; a new
              conversation clears it back to empty. */}
          <span key={`${chatEpoch}-${turns.length}-${busy ? "checking" : reply ? "ready" : "idle"}`}>
            {busy
              ? copy.checking
              : reply &&
                  (reply.result.status !== "abstained" ||
                    !["urgent_care", "crisis_support"].includes(
                      reply.result.reason,
                    ))
                ? copy.replyReady
                : ""}
          </span>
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
              // Every send is reviewed first, in every mode. Only the
              // submit that carries the exact text she confirmed in the
              // review dialog goes through, and only once.
              if (confirmedSend.current !== null && confirmedSend.current === question.trim()) {
                confirmedSend.current = null;
                onSubmit(event);
                return;
              }
              confirmedSend.current = null;
              event.preventDefault();
              if (!busy && question.trim()) {
                sendGuard.current = false;
                setReviewSending(false);
                setReview({ text: question.trim(), opener: document.activeElement as HTMLElement | null });
              }
            }}
          >
            <div className={styles.wField} data-draft={!!question.trim() && !voiceListening || undefined}>
              {hasPrefill && (
                <p className={styles.wPrefill} role="status">
                  {copy.prefillExplanation}
                </p>
              )}
              <label htmlFor="barta-question" className="sr-only">
                {copy.question}
              </label>
              <textarea
                id="barta-question"
                data-voice-target="barta"
                data-sent={(busy && question.trim() === pendingQuestion) || undefined}
                ref={questionInput}
                value={question}
                placeholder={(() => { const placeholderLanguage = languageChoice === "auto" ? (siteLanguage ?? formLanguage) : formLanguage; return phone ? (placeholderLanguage === "bn" ? "প্রশ্ন লিখুন…" : "Write your question…") : (placeholderLanguage === "bn" ? "এখানে প্রশ্ন লিখুন… যেমন: এই সময়ে কী খাওয়া ভালো?" : "Type your question here… e.g. What is good to eat at this stage?"); })()}
                aria-describedby={pasteWarning ? "barta-privacy barta-paste-warning" : "barta-privacy"}
                onPaste={(event) => {
                  const pasted = event.clipboardData.getData("text");
                  const field = event.currentTarget;
                  const kept = field.value.length
                    - ((field.selectionEnd ?? 0) - (field.selectionStart ?? 0))
                    + pasted.length;
                  // maxLength would silently cut the overflow: say so.
                  setPasteWarning(kept > 1200);
                }}
                onChange={(event) => {
                  if (event.currentTarget.value.length < 1200) setPasteWarning(false);
                  onQuestion(event.currentTarget.value);
                }}
                onKeyDown={handleBartaQuestionKeyDown}
                readOnly={!ready}
                maxLength={1200}
                aria-required="true"
                rows={phone ? 1 : 2}
              />
              {pasteWarning && (
                <p id="barta-paste-warning" role="status" className={styles.wPrefill}>
                  {formLanguage === "bn"
                    ? "লেখাটি অনেক লম্বা ছিল — প্রথম ১২০০ অক্ষর রাখা হয়েছে, বাকিটা বাদ গেছে। পাঠানোর আগে দেখে নিন।"
                    : "That text was too long — only the first 1200 characters were kept and the rest was left out. Please check before sending."}
                </p>
              )}
              <p id="barta-voice-hint" className="sr-only">
                {voiceHint}
              </p>
              <div className={styles.wBar}>
                <div className={styles.wTools}>
                  <div className={styles.wMic}>
                    <VoiceDictationButton
                      key={chatEpoch}
                      compact
                      iconOnlyStart={phone}
                      explicitStop
                      directMic
                      mixedLanguage={voiceLanguage === "auto"}
                      language={
                        voiceLanguage === "auto" ? micLanguage : voiceLanguage
                      }
                      uiLanguage={formLanguage}
                      helpLabel={copy.voiceHelp}
                      helpOnHover={false}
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
                    <bdi>{formLanguage === "bn" ? String(question.length).replace(/\d/g, digit => "০১২৩৪৫৬৭৮৯"[Number(digit)]) : question.length}</bdi>/{formLanguage === "bn" ? "১২০০" : "1200"}
                  </span>
                  <button
                    type="submit"
                    className={styles.wSend}
                    // Keep focus in the textarea through mousedown: blurring
                    // first can shift the composer layout, moving this
                    // button between mousedown and mouseup so the first
                    // click never lands (Enter worked, click did not).
                    onMouseDown={(event) => event.preventDefault()}
                    aria-label={formLanguage === "bn" ? "বার্তায় পাঠানোর আগে দেখুন" : "Review before sending to Barta"}
                    disabled={
                      !ready ||
                      busy ||
                      audio.listening ||
                      voiceListening ||
                      !question.trim()
                    }
                  >
                    <span>{formLanguage === "bn" ? "দেখে নিন" : "Review"}</span>
                    <ArrowUp size={16} aria-hidden="true" />
                  </button>
                </div>
              </div>
            </div>
            <div className={styles.wUnder}>
              <p id="barta-privacy">
                <Lock size={14} aria-hidden="true" />
                <span>{phone ? (formLanguage === "bn" ? "ব্যক্তিগত তথ্য লিখবেন না" : "Leave out personal information") : (formLanguage === "bn" ? "নাম, রিপোর্ট বা ব্যক্তিগত তথ্য লিখবেন না।" : copy.privacy)}</span>
              </p>
              <p><ShieldCheck size={16} aria-hidden="true" />{formLanguage === "bn" ? "বার্তা রোগ নির্ণয় করে না" : "Barta does not diagnose"}</p>

            </div>
            <p
              role="status"
              lang={formLanguage}
              className={styles.audioStatus}
            >
              {audio.notice && !audio.notice.replyId
                ? copy[audio.notice.kind]
                : audio.listening
                  ? copy.listening
                  : ""}
            </p>
          </form>
          {review && <AppDialog open onClose={cancelReview} labelledBy={reviewTitle} returnFocusTo={review.opener}>
            <form lang={formLanguage} className="grid gap-4 p-4 sm:p-6" onSubmit={event => {
              event.preventDefault();
              const text = review.text.trim();
              // One confirmed send only: a second press, Enter repeat or
              // double activation while sending never sends again.
              if (!text || busy || audio.listening || voiceListening || sendGuard.current) return;
              sendGuard.current = true;
              setReviewSending(true);
              confirmedSend.current = text;
              onQuestion(text);
              closeReview();
              requestAnimationFrame(() => questionInput.current?.form?.requestSubmit());
            }} onKeyDown={event => {
              if ((event.ctrlKey || event.metaKey) && event.key === "Enter") {
                event.preventDefault();
                event.currentTarget.requestSubmit();
              }
            }}>
              <h2 id={reviewTitle} className="text-xl font-semibold">{formLanguage === "bn" ? "বার্তায় পাঠানোর আগে দেখে নিন" : "Review your message to Barta"}</h2>
              <p>{formLanguage === "bn"
                ? "প্রাপক: বার্তা — শিক্ষামূলক সহায়ক। এটি কোনো চিকিৎসক বা জরুরি সেবার কাছে যাচ্ছে না।"
                : "Recipient: Barta, the education assistant. This does not go to a clinician or an emergency service."}</p>
              <div className="grid gap-2">
                <label htmlFor={reviewTextId} className="font-semibold">{formLanguage === "bn" ? "আপনার বার্তা — এখানেই বদলাতে পারবেন" : "Your message — you can edit it here"}</label>
                <textarea
                  id={reviewTextId}
                  className="min-h-28 w-full rounded-xl border border-pro-control-border bg-pro-bg p-3 text-pro-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pro-focus"
                  dir="auto"
                  lang={detectBartaLanguage(review.text) ?? formLanguage}
                  defaultValue={review.text}
                  maxLength={1200}
                  rows={4}
                  aria-describedby={`${reviewTextId}-hint`}
                  onChange={event => setReview(current => current ? { ...current, text: event.currentTarget.value } : current)}
                />
                <p id={`${reviewTextId}-hint`} className="text-sm">{formLanguage === "bn"
                  ? "বাতিল করলে কিছুই পাঠানো হবে না, লেখাটি খসড়ায় থেকে যাবে। পাঠাতে Ctrl+Enter চাপতে পারেন।"
                  : "Cancelling sends nothing and keeps this text in your draft. Press Ctrl+Enter to send."}</p>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                {audioAllowed && !adaptPrefs.quietMode && <button type="button" className="pro-btn pro-btn-secondary w-fit" disabled={!review.text.trim()} onClick={() => playAudio("barta-question", review.text.trim(), detectBartaLanguage(review.text) ?? formLanguage, true)}>{formLanguage === "bn" ? "শুনুন" : "Speak"}</button>}
                <a href="tel:999" className="pro-btn pro-btn-secondary w-fit"><Phone size={16} aria-hidden="true" />{formLanguage === "bn" ? "জরুরি হলে ৯৯৯-এ কল করুন" : "Urgent? Call 999"}</a>
                <Link href={account ? "/app/safety" : "/safety"} className="pro-btn pro-btn-secondary w-fit" onClick={() => { if (review.text.trim() !== question.trim()) onQuestion(review.text); }}>{formLanguage === "bn" ? "জরুরি সহায়তা" : "Urgent help"}</Link>
              </div>
              <div className="mt-2 flex flex-wrap items-center justify-between gap-6">
                <button type="button" className="pro-btn pro-btn-secondary" onClick={cancelReview}>{formLanguage === "bn" ? "বাতিল করে লেখায় ফিরুন" : "Cancel and return to draft"}</button>
                <button type="submit" className="pro-btn pro-btn-primary" disabled={reviewSendDisabled || !review.text.trim()}>{formLanguage === "bn" ? "বার্তায় পাঠান" : "Send to Barta"}</button>
              </div>
            </form>
          </AppDialog>}
        </div>
      </section>

      {slots ? (
        <>
          {slots.topics && createPortal(<div className={styles.topicSlot} lang={formLanguage}>{topicPanel}</div>, slots.topics)}
          {slots.guide && createPortal(<div className={`${styles.layout} ${styles.single}`} lang={formLanguage}>{sideNote}</div>, slots.guide)}
          {slots.how && createPortal(<details className={styles.featureDetails} lang={formLanguage}><summary>{formLanguage === "bn" ? "সুবিধা ও সীমাবদ্ধতা" : "Features and limitations"}</summary>{overview}</details>, slots.how)}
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
