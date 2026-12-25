"use client";
import { useCallback, useEffect, useId, useRef, useState, useSyncExternalStore, type FormEvent, type KeyboardEvent } from "react";
import { z } from "zod";
import { Tabs } from "radix-ui";
import { HeldAacText, ReadAloudButton, VoiceDictationButton, mergeAacText } from "@/features/adapt";
import { MessageSymbols } from "./MessageSymbols";
import { useLanguage } from "@/i18n/use-language";
import { careRecipientsSchema, createSupportRequestRequestSchema, supportRequestSchema, type SupportRequest, type CreateSupportRequestRequest } from "@/lib/contracts/bondhon";
import { availableRecordSchema, bondhonTermsVersion, type Accommodation, type CoordinationApproval } from "@/lib/contracts/coordination";
import { shareableRecordSchema } from "@/lib/contracts/sharing";
import { careFetch, CareError } from "./client";
import { DURATIONS, PACKS, countSelection, digits, displayField, expiryAt, formatWhen, packSelection, togglePack } from "./bondhon-view";
import { accommodations, fieldNames, recordNames, replyPermissionWords, words } from "./bondhon-copy";
import { RecordPicker } from "./RecordPicker";
import { NotificationTruth, useNotificationStatus, writtenReplyTruth } from "./notification-truth";
import { composeIssue, consultRecipients, reconcileSelection, recordDescription, selectionDropCount } from "./bondhon-journey";
import { addSentence, hasSentence, removeSentence, type BondhonDraft } from "./bondhon-draft";
import { latestHbCarry, messageHasCarriedQuestion, toggleCarriedQuestion } from "./bondhon-carry";
import { parseVisitQuestions, readVisitQuestionSnapshot, subscribeToVisitQuestions } from "@/features/shared/visit-questions";
import { getBartaSafetyResponse } from "@/features/barta/safety-gate";
import Link from "next/link";
import { Accessibility, Baby, CalendarDays, Lock, MessageSquareText, Bell, Mic, Milk, PenLine, Phone, ShieldCheck, Siren, TriangleAlert } from "lucide-react";
import styles from "./bondhon.module.css";

type RecordOption = z.infer<typeof availableRecordSchema>;
const recordKey = (record: { type: string; id: string }) => `${record.type}/${record.id}`;
type PendingSubmission = { key: string; body: CreateSupportRequestRequest & { coordination: CoordinationApproval } };
/** "Share again" brings back the person, purpose, message, records and
 * settings, so she reviews and edits instead of rewriting from memory. */
export type FormInitial = { recipient: string; purpose: string; method: "text" | "aac" | "call"; hours: number; allowReplies: boolean; needs: Accommodation[];
  message?: string; selection?: Record<string, string[]>; /** Preset leaves method/duration for her to choose. */ presetOnly?: boolean; /** Share again: everything prefilled from the earlier request, for review. */ shareAgain?: boolean;
  fromDoctorInvitation?: boolean };
const purposeChoices = [{ key: "visit", ...words("Prepare for a visit", "সাক্ষাতের প্রস্তুতি"), icon: CalendarDays }, { key: "after_birth", ...words("After the birth", "প্রসবের পরের সেবা"), icon: Baby },
  { key: "feeding", ...words("Feeding my baby", "শিশুকে খাওয়ানো"), icon: Milk }, { key: "access", ...words("Access needs", "প্রবেশ ও সুবিধার চাহিদা"), icon: Accessibility }];
const purposeKeyOf = (purpose?: string) => purposeChoices.find(c => c.en === purpose || c.bn === purpose)?.key ?? "";
const replyMethods = [{ key: "text", icon: MessageSquareText, short: words("Written reply", "লিখিত উত্তর"), note: words("Written reply inside PROHOR", "প্রহরের ভেতরে লিখিত উত্তর") },
  { key: "aac", icon: PenLine, short: words("Talking board", "কথা বলার বোর্ড"), note: undefined },
  { key: "call", icon: Phone, short: words("Phone call", "ফোন কল"), note: words("No call is placed from here", "এখান থেকে কল করা হয় না") }] as const;
const QUESTIONS = [words("What do you need help with?", "কী নিয়ে সাহায্য চান?"), words("Who should get it?", "কে এটি পাবেন?"), words("How should they answer?", "কীভাবে উত্তর দেবেন?"),
  words("What can they see, and for how long?", "তাঁরা কী দেখবেন, আর কতক্ষণ?"), words("Check it, then approve", "দেখে নিন, তারপর অনুমতি দিন")];
export function CareRequestForm({ consult = false, account, onCreated, onClose, onDiscard, closeDisabled = false, initial, initialMessage = "", initialMethod = "text", onDraftChange, onSubmissionStateChange, resumeDraft, onSaveDraft, closeSignal = 0 }: {
  consult?: boolean;
  account: string; onCreated: (request: SupportRequest) => void; initial?: FormInitial;
  /** Bondhon sheet: header with "Save draft and close" and ×. Shonket leaves it out. */ onClose?: () => void; closeDisabled?: boolean;
  /** "Throw away my writing": parent clears composer + saved draft too, not only this sheet. */ onDiscard?: () => void;
  initialMessage?: string; initialMethod?: "text" | "aac" | "call";
  onSubmissionStateChange?: (state: "idle" | "sending" | "unconfirmed") => void;
  onDraftChange?: (draft: { message: string; method: "text" | "aac" | "call" }) => void;
  /** A saved draft she chose to resume: every wizard choice comes back. */
  resumeDraft?: BondhonDraft | null;
  /** Persist the draft (device + account when available); resolves true when the account copy saved too. */
  onSaveDraft?: (draft: BondhonDraft) => Promise<boolean>;
  /** Incremented by the sheet on Escape/backdrop: unsaved writing asks first. */
  closeSignal?: number;
}) {
  const { language, t } = useLanguage();
  const notifyStatus = useNotificationStatus();
  const id = useId();
  const [step, setStep] = useState(resumeDraft?.step ?? 0);
  // Furthest step she has actually reached (share-again arrives with
  // every choice already made). The live preview reads this, not the
  // current step, so going back to edit never resets a made choice to
  // "Not chosen yet".
  const [furthestStep, setFurthestStep] = useState(initial?.shareAgain ? 3 : resumeDraft?.step ?? 0);
  // Who opened the wizard, captured before the heading takes focus, so
  // closing can return focus there even if the dialog wrapper's own
  // return target has unmounted (share-again opens from a detail sheet).
  const [opener] = useState<HTMLElement | null>(() =>
    typeof document !== "undefined" && document.activeElement instanceof HTMLElement
      && document.activeElement !== document.body ? document.activeElement : null);
  useEffect(() => () => {
    // Only when focus was lost with the wizard (body), never steal it
    // from whatever opened next.
    if (opener?.isConnected && (document.activeElement === document.body || !document.activeElement))
      opener.focus({ preventScroll: true });
  }, [opener]);
  const composeHeading = useRef<HTMLElement>(null);
  const heading = useRef<HTMLElement>(null);
  const wizardRef = useRef<HTMLDivElement>(null);
  const messageInput = useRef<HTMLTextAreaElement>(null);
  const [recipients, setRecipients] = useState<z.infer<typeof careRecipientsSchema>>([]);
  const [records, setRecords] = useState<RecordOption[]>([]);
  const [recordsLoading, setRecordsLoading] = useState(!consult);
  const [recipient, setRecipient] = useState(resumeDraft?.recipient ?? initial?.recipient ?? "");
  const [purposeKey, setPurposeKey] = useState(resumeDraft?.purposeKey ?? purposeKeyOf(initial?.purpose));
  const [purposeText, setPurposeText] = useState(resumeDraft?.ownPurpose ? resumeDraft.purpose : purposeKeyOf(initial?.purpose) ? "" : initial?.purpose ?? "");
  const purposeChoice = purposeChoices.find(c => c.key === purposeKey);
  const purpose = consult ? t(words("Question for a doctor", "ডাক্তারের কাছে প্রশ্ন")) : purposeChoice ? t(purposeChoice) : purposeText;
  const [message, setMessage] = useState(resumeDraft?.message ?? initial?.message ?? initialMessage);
  const [method, setMethod] = useState<"text" | "aac" | "call">(resumeDraft?.method ?? initial?.method ?? initialMethod);
  // A default is not her decision: the preview and radios only show a
  // method/duration once she (or a resumed draft / share-again) chose it.
  const [methodChosen, setMethodChosen] = useState(Boolean(consult || resumeDraft || (initial && !initial.presetOnly)));
  const [hoursChosen, setHoursChosen] = useState(Boolean(consult || resumeDraft || (initial && !initial.presetOnly)));
  // An unsupported initial duration must never reach expiryAt (it throws
  // in render and dead-ends the whole form); fall back to 24 hours.
  const [hours, setHours] = useState(String(resumeDraft?.hours ?? (DURATIONS.some(option => option.hours === initial?.hours) ? initial!.hours : 24)));
  const [allowReplies, setAllowReplies] = useState(resumeDraft?.allowReplies ?? initial?.allowReplies ?? consult);
  const [needs, setNeeds] = useState<Accommodation[]>((resumeDraft?.needs ?? initial?.needs ?? []) as Accommodation[]);
  const [clock, setClock] = useState(Number.NaN); // NaN until mounted: formatWhen then simply omits the year
  const purposeInput = useRef<HTMLInputElement>(null);
  const [selection, setSelection] = useState<Record<string, string[]>>(resumeDraft?.selection ?? initial?.selection ?? {});
  const [review, setReview] = useState<PendingSubmission | null>(null);
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [recordError, setRecordError] = useState(false);
  const [retryLoad, setRetryLoad] = useState(0);
  const [uncertain, setUncertain] = useState(false);
  const [error, setError] = useState<{ en: string; bn: string } | null>(null);
  const [incoming, setIncoming] = useState("");
  const [speechChoice, setSpeechChoice] = useState<{ ui: string; lang: "bn" | "en" } | null>(null);
  const speechLanguage = speechChoice?.ui === language ? speechChoice.lang : language === "en" ? "en" : "bn";
  const setSpeechLanguage = (lang: "bn" | "en") => setSpeechChoice({ ui: language, lang });
  const [ownPurpose, setOwnPurpose] = useState(() => resumeDraft ? resumeDraft.ownPurpose : Boolean(initial?.purpose) && !purposeKeyOf(initial?.purpose));
  const [closeAsk, setCloseAsk] = useState(false);
  const closeAskRef = useRef<HTMLDivElement>(null);
  useEffect(() => { if (closeAsk) closeAskRef.current?.focus(); }, [closeAsk]);
  const [cutNote, setCutNote] = useState("");
  const [phraseNote, setPhraseNote] = useState("");
  const [helper, setHelper] = useState<"phrases" | "pictures" | "voice">(initial?.method === "aac" || initialMethod === "aac" ? "pictures" : "phrases");
  const [previewExpanded, setPreviewExpanded] = useState(false);
  const [recordsTotal, setRecordsTotal] = useState(0);
  const [droppedSelection, setDroppedSelection] = useState<{ records: number; fields: number } | null>(null);
  // Cross-module carry: saved visit questions (Barta → Poth) offered on
  // step 0, latest Hb (Bujhi → Jibonrekha) pre-ticked on the records
  // step. Both removable; nothing sends without review + approval.
  const readQuestions = useCallback(() => {
    const mine = parseVisitQuestions(readVisitQuestionSnapshot(account));
    return JSON.stringify(mine.length ? mine : parseVisitQuestions(readVisitQuestionSnapshot()));
  }, [account]);
  const savedQuestionsSnapshot = useSyncExternalStore(subscribeToVisitQuestions, readQuestions, () => "[]");
  const savedQuestions = parseVisitQuestions(savedQuestionsSnapshot);
  const [carriedHb, setCarriedHb] = useState<string | null>(null);
  const selectionRef = useRef(selection);
  useEffect(() => { selectionRef.current = selection; }, [selection]);
  // Reuses Barta's existing safety wording; no new triage rules here.
  // Her own purpose words count too: an urgent purpose with a calm
  // message must still surface the urgent-help alert.
  const gateText = [ownPurpose ? purposeText : "", message].join("\n").trim();
  const gate = gateText ? getBartaSafetyResponse(gateText, language === "en" ? "en" : "bn") : undefined;
  const safety = gate?.status === "abstained" && (gate.reason === "urgent_care" || gate.reason === "crisis_support") ? gate : undefined;
  const submitting = useRef(false);
  const advancing = useRef(false);
  const sentKey = useRef<string | null>(null);
  const draftListener = useRef(onDraftChange);
  useEffect(() => { draftListener.current = onDraftChange; }, [onDraftChange]);
  useEffect(() => { draftListener.current?.({ message, method }); }, [message, method]);
  useEffect(() => {
    const tick = () => setClock(Date.now());
    const first = window.setTimeout(tick, 0), every = window.setInterval(tick, 30_000);
    return () => { window.clearTimeout(first); window.clearInterval(every); };
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    // Recipients load on their own: a slow records call must never leave
    // the recipient list waiting behind it.
    void careFetch(consult ? "/api/care-recipients?workflow=barta" : "/api/care-recipients", careRecipientsSchema, account, { signal: controller.signal })
      .then(people => {
        if (controller.signal.aborted) return;
        setRecipients(people);
        setRecipient(previous => previous && !people.some(person => person.id === previous) ? "" : previous);
        if (consult) {
          const doctors = consultRecipients(people);
          if (doctors.length === 1) setRecipient(previous => previous || doctors[0].id);
        }
      })
      .catch(() => { if (!controller.signal.aborted) setFailed(true); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    // No .max(100) here: more than 100 records must not fail the whole
    // load. The first 100 are listed and the cap is stated honestly.
    if (!consult) void careFetch("/api/care-records", z.array(availableRecordSchema), account, { signal: controller.signal })
      .then(items => {
        if (controller.signal.aborted) return;
        const listed = items.slice(0, 100);
        setRecordsTotal(items.length);
        setRecords(listed);
        const reconciled = reconcileSelection(selectionRef.current, listed);
        const dropped = selectionDropCount(selectionRef.current, reconciled);
        // Chosen records that are no longer available (or beyond the
        // 100 listed) are never dropped silently.
        if (dropped.fields > 0) setDroppedSelection(dropped);
        // Pre-tick the latest Hb only on a fresh form (never over a
        // resumed draft / share-again choice she already made).
        const carry = !consult && !resumeDraft && !initial?.shareAgain && !initial?.fromDoctorInvitation
          && !Object.values(reconciled).some(fields => fields.length)
          ? latestHbCarry(listed) : null;
        if (carry) { setCarriedHb(carry.key); setSelection({ [carry.key]: carry.fields }); }
        else setSelection(reconciled);
      })
      .catch(() => { if (!controller.signal.aborted) { setRecordError(true); } })
      .finally(() => { if (!controller.signal.aborted) setRecordsLoading(false); });
    return () => controller.abort();
  }, [account, retryLoad, consult, resumeDraft, initial?.shareAgain, initial?.fromDoctorInvitation]);
  // Preset/initial values are not her writing: only prompt when she
  // actually entered or changed something herself.
  const [initialSnapshot] = useState(() => ({ message: resumeDraft?.message ?? initial?.message ?? initialMessage,
    purposeKey: resumeDraft?.purposeKey ?? purposeKeyOf(initial?.purpose),
    purposeText: resumeDraft?.ownPurpose ? resumeDraft.purpose : purposeKeyOf(initial?.purpose) ? "" : initial?.purpose ?? "",
    recipient: resumeDraft?.recipient ?? initial?.recipient ?? "",
    needs: JSON.stringify(resumeDraft?.needs ?? initial?.needs ?? []),
    selection: JSON.stringify(resumeDraft?.selection ?? initial?.selection ?? {}),
    methodChosen: Boolean(consult || resumeDraft || (initial && !initial.presetOnly)),
    hoursChosen: Boolean(consult || resumeDraft || (initial && !initial.presetOnly)),
    method: resumeDraft?.method ?? initial?.method ?? initialMethod,
    hours: String(resumeDraft?.hours ?? (DURATIONS.some(option => option.hours === initial?.hours) ? initial!.hours : 24)),
    allowReplies: resumeDraft?.allowReplies ?? initial?.allowReplies ?? consult,
    ownPurpose: resumeDraft ? resumeDraft.ownPurpose : Boolean(initial?.purpose) && !purposeKeyOf(initial?.purpose),
    step: resumeDraft?.step ?? 0 }));
  // Records loading reconciles the selection (drops stale/empty entries) and
  // consult auto-picks the only doctor: neither is her writing, so neither
  // may make an untouched preset wizard prompt on close.
  const selectionKey = (value: Record<string, string[]>) => JSON.stringify(Object.entries(value)
    .filter(([, fields]) => fields.length).sort(([a], [b]) => a.localeCompare(b)));
  // Every wizard choice counts, not only the text: changing the reply
  // method, duration or allow-replies on a resumed/share-again form, or
  // holding AAC words that did not fit yet, is work she can lose.
  const dirty = Boolean((initial?.message?.trim() && !resumeDraft) || message !== initialSnapshot.message ||
    purposeKey !== initialSnapshot.purposeKey || purposeText !== initialSnapshot.purposeText ||
    ownPurpose !== initialSnapshot.ownPurpose || step !== initialSnapshot.step ||
    (recipient !== initialSnapshot.recipient && !(consult && !initialSnapshot.recipient)) ||
    JSON.stringify(needs) !== initialSnapshot.needs ||
    selectionKey(selection) !== selectionKey(JSON.parse(initialSnapshot.selection) as Record<string, string[]>) ||
    methodChosen !== initialSnapshot.methodChosen || hoursChosen !== initialSnapshot.hoursChosen ||
    method !== initialSnapshot.method || hours !== initialSnapshot.hours ||
    allowReplies !== initialSnapshot.allowReplies || incoming.trim() ||
    review || uncertain);
  useEffect(() => {
    function warn(event: BeforeUnloadEvent) {
      if (dirty) { event.preventDefault(); }
    }
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);
  function snapshot(): BondhonDraft {
    return { version: 1, savedAt: new Date().toISOString(), step: review ? 3 : step,
      purposeKey, purpose: ownPurpose ? purposeText : purpose, ownPurpose, message, recipient,
      method, hours: Number(hours), allowReplies, needs: [...needs], selection, consult };
  }
  const [savingDraft, setSavingDraft] = useState(false);
  const [saveDraftError, setSaveDraftError] = useState(false);
  async function saveDraftAndClose() {
    if (savingDraft) return;
    // Instant feedback: the button says Saving… at once, even on a slow
    // account save, instead of looking blank/dead until the sheet closes.
    setSavingDraft(true); setSaveDraftError(false);
    try {
      if (onSaveDraft) await onSaveDraft(snapshot());
    } catch {
      // A failed save must not close over her writing: stay, say so, and
      // let her retry or keep writing.
      setSaveDraftError(true); setCloseAsk(true);
      return;
    } finally { setSavingDraft(false); }
    setCloseAsk(false); onClose?.();
  }
  function requestClose() {
    if (closeDisabled || busy) return;
    if (dirty && onSaveDraft) setCloseAsk(true); else onClose?.();
  }
  const closeSeen = useRef(closeSignal);
  useEffect(() => {
    if (closeSignal === closeSeen.current) return;
    closeSeen.current = closeSignal;
    // Signal from the parent sheet (Escape/backdrop/quick action):
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (onClose) requestClose();
    // requestClose reads current form state; only the signal should retrigger.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [closeSignal]);
  useEffect(() => {
    const timer = window.setTimeout(() => composeHeading.current?.focus(), 0);
    return () => window.clearTimeout(timer);
  }, []);
  const shownRecipients = consult ? consultRecipients(recipients) : recipients;
  const receiver = recipients.find(item => item.id === recipient);
  // Only an explicit yes may receive records. An undefined flag (legacy
  // recipient) is not a yes: the request stays message-only and says so.
  const canReceiveRecords = !consult && receiver?.canReceiveRecords === true;
  const selected = (canReceiveRecords ? records : []).filter(item => selection[recordKey(item.record)]?.length);
  function preview(event: FormEvent<HTMLFormElement>, reviewedAt: number) {
    event.preventDefault();
    // A double submit (double tap / Enter) must not advance two steps
    // or mint two review keys: one submit per frame.
    if (advancing.current || submitting.current) return;
    advancing.current = true;
    window.requestAnimationFrame(() => { advancing.current = false; });
    setError(null);
    const issue = composeIssue(step, { purpose, message, recipient }, shownRecipients);
    if (issue) {
      setError(issue === "message" ? words("Write a purpose and message using your own words or the starting phrases.", "নিজের ভাষায় বা শুরুর বাক্য দিয়ে উদ্দেশ্য ও বার্তা লিখুন।") : words("Choose an available approved recipient before continuing.", "এগোনোর আগে উপলব্ধ অনুমোদিত প্রাপক বাছুন।"));
      window.requestAnimationFrame(() => document.getElementById(`${id}-error`)?.focus());
      return;
    }
    if (step === 2 && !methodChosen) {
      setError(words("Choose how they should answer before continuing.", "এগোনোর আগে উত্তর পাওয়ার উপায় বাছুন।"));
      window.requestAnimationFrame(() => document.getElementById(`${id}-error`)?.focus());
      return;
    }
    if (step < 3) {
      setFurthestStep(value => Math.max(value, step + 1));
      setStep(value => value + 1);
      window.requestAnimationFrame(() => composeHeading.current?.focus());
      return;
    }
    if (!hoursChosen) {
      setError(words("Choose how long they can see it before continuing.", "এগোনোর আগে কতক্ষণ দেখতে পারবেন তা বাছুন।"));
      window.requestAnimationFrame(() => document.getElementById(`${id}-error`)?.focus());
      return;
    }
    if (selected.length > 20) {
      setError(words("Choose fields from at most 20 records for one request.", "একটি অনুরোধে সর্বোচ্চ ২০টি রেকর্ডের তথ্য বাছুন।"));
      window.requestAnimationFrame(() => document.getElementById(`${id}-error`)?.focus());
      return;
    }
    const chosen = selected.map(item =>
      shareableRecordSchema.parse({ type: item.record.type, id: item.record.id, fields: selection[recordKey(item.record)] }));
    const parsed = createSupportRequestRequestSchema.safeParse({ recipientUserId: recipient, purpose, message, method,
      consentGrantIds: [], reviewConfirmed: true,
      coordination: { termsVersion: bondhonTermsVersion, expiresAt: expiryAt(Number(hours), reviewedAt),
        allowReplies, language, accommodations: needs, records: chosen, ...(consult ? { consult: true as const } : {}) } });
    if (!parsed.success || !parsed.data.coordination) {
      setError(words("Choose a recipient and enter a purpose and message before reviewing.", "পর্যালোচনার আগে প্রাপক বাছুন এবং উদ্দেশ্য ও বার্তা লিখুন।"));
      window.requestAnimationFrame(() => document.getElementById(`${id}-error`)?.focus());
      return;
    }
    setFurthestStep(4);
    setReview({ key: crypto.randomUUID(), body: { ...parsed.data, coordination: parsed.data.coordination } }); setConfirmed(false);
    window.requestAnimationFrame(() => heading.current?.focus());
  }
  async function send() {
    if (!review || !confirmed || submitting.current || sentKey.current === review.key
      || (Date.parse(review.body.coordination.expiresAt) <= Date.now() && !uncertain)) return;
    submitting.current = true; setBusy(true); setError(null); onSubmissionStateChange?.("sending");
    try {
      const result = await careFetch("/api/care-requests", supportRequestSchema, account, { post: true, key: review.key, body: review.body });
      sentKey.current = review.key;
      setUncertain(false); setMessage(""); onSubmissionStateChange?.("idle"); onCreated(result);
    } catch (cause) {
      const ambiguous = !(cause instanceof CareError) || cause.status >= 500;
      setUncertain(ambiguous); onSubmissionStateChange?.(ambiguous ? "unconfirmed" : "idle");
      if (!ambiguous) setConfirmed(false);
      if (cause instanceof CareError && cause.status === 409) {
        setReview(null); setStep(0); setConfirmed(false);
        setLoading(true); setFailed(false); setRecordError(false); setRetryLoad(value => value + 1);
        window.requestAnimationFrame(() => composeHeading.current?.focus());
      }
      setError(ambiguous ? words("Submission unconfirmed. Keep this page open and retry the same reviewed request. Your retry key is preserved.", "জমা দেওয়া নিশ্চিত হয়নি। এই পাতা খোলা রাখুন এবং একই পর্যালোচিত অনুরোধ আবার পাঠান। একই পুনঃচেষ্টার চাবি রাখা হয়েছে।") :
        cause instanceof CareError && cause.status === 401 ? words("Your session expired. Sign in again in another tab, then retry here.", "সেশনের মেয়াদ শেষ। অন্য ট্যাবে আবার সাইন ইন করে এখানে চেষ্টা করুন।") :
        words("This attempt was rejected. Review your account, recipient and expiry. Your text is kept here.", "এই চেষ্টা গ্রহণ করা হয়নি। অ্যাকাউন্ট, প্রাপক ও মেয়াদ দেখুন। আপনার লেখা এখানে রাখা আছে।"));
    } finally { submitting.current = false; setBusy(false); window.requestAnimationFrame(() => document.getElementById(`${id}-error`)?.focus()); }
  }
  const reviewExpired = !!review && Number.isFinite(clock) && Date.parse(review.body.coordination.expiresAt) <= clock;
  const shown = countSelection(canReceiveRecords ? selection : {});
  // Read-aloud must cover everything she is approving, not only the
  // message and record values: recipient, purpose, reply method, help
  // asked for, records with their values, expiry and reply permission.
  const summary = review ? [
    `${t(words("To", "প্রাপক"))}: ${receiver?.displayName ?? ""}`,
    `${t(words("About", "বিষয়"))}: ${review.body.purpose}`,
    `${t(words("Message", "বার্তা"))}: ${review.body.message}`,
    `${t(words("Answer by", "উত্তরের উপায়"))}: ${t(replyMethods.find(item => item.key === review.body.method)?.short ?? words(review.body.method, review.body.method))}`,
    `${t(words("Asks for", "চাওয়া সুবিধা"))}: ${needs.length ? needs.map(item => t(accommodations[item])).join(", ") : t(words("Nothing extra", "বাড়তি কিছু নয়"))}`,
    selected.length
      ? `${t(words("Records", "রেকর্ড"))}: ${selected.map(item => `${recordDescription(item.record, language) ?? t(recordNames[item.record.type])}, ${formatWhen(item.recordedAt, language, clock)}: ${Object.entries(item.record.fields).filter(([key]) => selection[recordKey(item.record)]?.includes(key))
          .map(([key, value]) => `${t(fieldNames[key] ?? words(key, key))} ${displayField(key, value, language)}`).join(", ")}`).join("; ")}`
      : t(words("No health-record fields selected. Only your message, purpose, how to answer and the help you asked for are shared.", "স্বাস্থ্য রেকর্ডের কোনো তথ্য বাছা হয়নি। শুধু বার্তা, উদ্দেশ্য, উত্তরের উপায় ও চাওয়া সুবিধা শেয়ার হবে।")),
    `${t(words("Permission expires", "অনুমতির মেয়াদ শেষ"))}: ${formatWhen(review.body.coordination.expiresAt, language, clock)}, ${t(words("Bangladesh time", "বাংলাদেশ সময়"))}`,
    t(replyPermissionWords(method, allowReplies)),
    t(words("You can stop sharing later. What was already seen or copied cannot be taken back. Your diary, AI chats and original files are never included; wellbeing entries go only if you ticked them above.", "পরে শেয়ার বন্ধ করতে পারবেন। যা আগে দেখা বা কপি হয়েছে তা ফেরানো যায় না। ডায়েরি, এআই কথোপকথন ও মূল ফাইল কখনও যায় না; ভালো থাকার নোট শুধু ওপরে টিক দিলেই যায়।")),
  ].join(". ") : "";
  const stepNames = [words("What you need", "কী সহায়তা চান"), words("Who", "কার কাছে"), words("Reply and access", "উত্তর ও সুবিধা"), words("Information and time", "তথ্য ও সময়"), words("Review and approve", "পর্যালোচনা ও অনুমতি")];
  const quickRequests = [
    words("I would like help preparing for a routine pregnancy visit.", "গর্ভকালীন সাধারণ সাক্ষাতের প্রস্তুতিতে সহায়তা চাই।"),
    words("I would like to discuss care after childbirth.", "প্রসবের পরের সেবা নিয়ে আলোচনা করতে চাই।"),
    words("I would like help preparing questions about feeding my baby.", "শিশুকে খাওয়ানো নিয়ে প্রশ্ন প্রস্তুত করতে সহায়তা চাই।"),
    words("Please communicate with me in writing.", "আমার সঙ্গে লিখিতভাবে যোগাযোগ করুন।"),
    words("Please explain things in plain language and give me time to respond.", "সহজ ভাষায় ব্যাখ্যা করুন এবং উত্তর দেওয়ার সময় দিন।"),
    words("I would like to discuss access arrangements before my visit.", "সাক্ষাতের আগে প্রবেশ ও ব্যবহারের সুবিধা নিয়ে আলোচনা করতে চাই।"),
  ];
  const sheet = !!onClose;
  const shownStep = review ? 4 : step;
  const chosenTo = recipients.find(item => item.id === recipient)?.displayName;
  const chosenMethod = replyMethods.find(item => item.key === method);
  const until = review ? formatWhen(review.body.coordination.expiresAt, language, clock) : Number.isFinite(clock) ? formatWhen(expiryAt(Number(hours), clock), language, clock) : "";
  const notYet = t(words("Not chosen yet", "এখনও বাছা হয়নি"));
  const reachedSharing = shownStep >= 3 || furthestStep >= 3;
  const reachedAccess = shownStep >= 2 || furthestStep >= 2;
  const chosenSelection = countSelection(selection);
  const live: Array<[{ en: string; bn: string }, string]> = [
    [words("To", "প্রাপক"), chosenTo ?? (recipient
      ? t(loading ? words("Chosen — name loading…", "বাছা হয়েছে — নাম আসছে…")
        : words("Chosen — name could not be loaded", "বাছা হয়েছে — নাম আনা যায়নি"))
      : notYet)],
    [words("About", "বিষয়"), purpose || notYet],
    [words("Message", "বার্তা"), message.trim() || t(words("Not written yet", "এখনও লেখা হয়নি"))],
    [words("Answer by", "উত্তরের উপায়"), !methodChosen ? notYet : chosenMethod ? `${t(chosenMethod.short)}${method === "call" ? ` · ${t(words("no call is placed from here", "এখান থেকে কল করা হয় না"))}` : method === "text" ? ` · ${t(writtenReplyTruth(notifyStatus))}` : ""}` : notYet],
    [words("Asks for", "চাওয়া সুবিধা"), !reachedAccess && !needs.length ? notYet : needs.length ? needs.map(item => t(accommodations[item])).join(", ") : t(words("Nothing extra", "বাড়তি কিছু নয়"))],
    [words("Records", "রেকর্ড"), consult ? t(words("None — question only", "কিছু নয় — শুধু প্রশ্ন"))
      : shown.fields ? t(words(`${shown.fields} ${shown.fields === 1 ? "item" : "items"} from ${shown.records} ${shown.records === 1 ? "record" : "records"}`, `${digits(shown.records, "bn")}টি রেকর্ড থেকে ${digits(shown.fields, "bn")}টি তথ্য`))
      : chosenSelection.fields && receiver && !canReceiveRecords ? t(words("None for this recipient — records you ticked will not be sent to them", "এই প্রাপকের জন্য কিছু নয় — টিক দেওয়া রেকর্ড তাঁর কাছে যাবে না"))
      : chosenSelection.fields ? t(words(`${chosenSelection.fields} ${chosenSelection.fields === 1 ? "item" : "items"} from ${chosenSelection.records} ${chosenSelection.records === 1 ? "record" : "records"} chosen`, `${digits(chosenSelection.records, "bn")}টি রেকর্ড থেকে ${digits(chosenSelection.fields, "bn")}টি তথ্য বাছা হয়েছে`))
      : reachedSharing ? t(words("None — message only", "কিছু নয় — শুধু বার্তা")) : notYet],
    [words("Until", "যতক্ষণ"), review ? `${until} · ${t(words("Bangladesh time", "বাংলাদেশ সময়"))}` : !hoursChosen ? notYet : t(words(`${hours} ${hours === "1" ? "hour" : "hours"} from when you approve`, `অনুমোদনের পর ${digits(hours, "bn")} ঘণ্টা`))],
    [words("They can", "তিনি পারবেন"), !reachedSharing ? notYet : t(replyPermissionWords(method, allowReplies))],
  ];
  const head = <>
    {sheet ? <div className={styles.wzHead}>
      <span className={styles.meta} role="status">{t(initial?.shareAgain
        ? words(`Share again · step ${shownStep + 1} of 5 · ${stepNames[shownStep].en}`, `আবার শেয়ার · ধাপ ${digits(shownStep + 1, "bn")} / ৫ · ${stepNames[shownStep].bn}`)
        : words(`New request · step ${shownStep + 1} of 5 · ${stepNames[shownStep].en}`, `নতুন অনুরোধ · ধাপ ${digits(shownStep + 1, "bn")} / ৫ · ${stepNames[shownStep].bn}`))}</span>
      <button type="button" className="pro-btn pro-btn-secondary" disabled={closeDisabled || busy || savingDraft} aria-busy={savingDraft} onClick={() => void saveDraftAndClose()}>{t(savingDraft ? words("Saving draft…", "খসড়া রাখা হচ্ছে…") : words("Save draft and close", "খসড়া রেখে বন্ধ করুন"))}</button>
    </div> : <p role="status" className={styles.eyebrow}>{t(words("Step", "ধাপ"))} {digits(shownStep + 1, language)}/{digits(stepNames.length, language)} · {t(stepNames[shownStep])}</p>}
    <ol className={styles.progress} aria-label={t(words("Request steps", "অনুরোধের ধাপ"))}>{stepNames.map((name, index) => <li key={name.en} data-done={index <= shownStep ? "true" : undefined} aria-current={index === shownStep ? "step" : undefined}><span className="sr-only">{digits(index + 1, language)}. {t(name)}</span></li>)}</ol>
  </>;
  const aside = <aside className={styles.livePreview} aria-labelledby={`${id}-preview-title`}>
    <h3 id={`${id}-preview-title`}>{t(words("What they will get", "তিনি যা পাবেন"))}</h3>
    <p>{review ? t(words("This is exactly what will be sent. Nothing else is included.", "ঠিক এটুকুই পাঠানো হবে। এর বাইরে কিছু নয়।")) : t(words("Fills in as you answer. “Not chosen yet” means you have not decided it.", "উত্তর দিতে দিতে ভরে ওঠে। “এখনও বাছা হয়নি” মানে আপনি এখনও ঠিক করেননি।"))}</p>
    <dl>{live.map(([label, value]) => <div key={label.en}><dt>{t(label)}</dt>
      {/* At review the message is never clamped: she approves exactly
          what she can see. Earlier, a long message can be expanded. */}
      <dd className={label.en === "Message" && !review && !previewExpanded ? styles.previewMessage : undefined}>{value}
        {label.en === "Message" && !review && message.trim().length > 280 && <><br />
          <button type="button" className={styles.textLink} aria-expanded={previewExpanded}
            onClick={() => setPreviewExpanded(value => !value)}>{t(previewExpanded ? words("Show less of my message", "বার্তা কম দেখান") : words("Show my full message", "পুরো বার্তা দেখান"))}</button></>}
      </dd></div>)}</dl>
    {selected.length > 0 && <div>
      <p>{t(words("Records included:", "যে রেকর্ড যাবে:"))}</p>
      <ul>{selected.map(item => <li key={recordKey(item.record)}>
        <strong>{recordDescription(item.record, language) ?? t(recordNames[item.record.type])}</strong>
        {" · "}{formatWhen(item.recordedAt, language, clock)}
        <br />{Object.entries(item.record.fields).filter(([key]) => selection[recordKey(item.record)]?.includes(key))
          .map(([key, value]) => `${t(fieldNames[key] ?? words(key, key))}: ${displayField(key, value, language)}`).join(" · ")}
      </li>)}</ul>
    </div>}
    <p className={styles.liveNever}><Lock size={16} aria-hidden="true" /> {t(words("Never included: diary, AI conversations, original files. Wellbeing entries go only if you tick them yourself.", "কখনও যায় না: ডায়েরি, এআই কথোপকথন, মূল ফাইল। ভালো থাকার নোট শুধু নিজে টিক দিলেই যায়।"))}</p>
  </aside>;
  const closeDialog = closeAsk && <div ref={closeAskRef} tabIndex={-1} className={styles.dangerPanel} role="alertdialog" aria-labelledby={`${id}-close-title`} aria-describedby={`${id}-close-body`}
    onKeyDown={event => { if (event.key === "Escape" && !savingDraft) { event.preventDefault(); event.stopPropagation(); setCloseAsk(false); } }}>
    <h3 id={`${id}-close-title`}>{t(words("Close without sending?", "না পাঠিয়ে বন্ধ করবেন?"))}</h3>
    <p id={`${id}-close-body`}>{t(words("Your writing is not sent yet. Keep it as a draft to finish later, or throw it away.", "আপনার লেখা এখনও পাঠানো হয়নি। পরে শেষ করতে খসড়া হিসেবে রাখুন, অথবা বাদ দিন।"))}</p>
    {saveDraftError && <p role="alert" className={styles.error}>{t(words("The draft could not be saved, so nothing was closed and your writing is still here. Try again, or keep writing.", "খসড়া রাখা যায়নি, তাই কিছু বন্ধ হয়নি এবং আপনার লেখা এখানেই আছে। আবার চেষ্টা করুন, অথবা লেখা চালিয়ে যান।"))}</p>}
    <div className={styles.actions}>
      <button type="button" className="pro-btn pro-btn-primary" disabled={savingDraft} aria-busy={savingDraft} onClick={() => void saveDraftAndClose()}>{t(savingDraft ? words("Saving draft…", "খসড়া রাখা হচ্ছে…") : words("Keep draft and close", "খসড়া রেখে বন্ধ করুন"))}</button>
      <button type="button" className="pro-btn pro-btn-secondary" disabled={savingDraft} onClick={() => setCloseAsk(false)}>{t(words("Keep writing", "লেখা চালিয়ে যান"))}</button>
      <button type="button" className={`pro-btn pro-btn-secondary ${styles.danger}`} disabled={savingDraft} onClick={() => { setCloseAsk(false); (onDiscard ?? onClose)?.(); }}>{t(words("Throw away my writing", "আমার লেখা বাদ দিন"))}</button>
    </div>
  </div>;
  // Full keyboard cycle inside the wizard: Tab/Shift+Tab wrap within
  // the sheet (or within the close confirmation while it is open),
  // including when focus starts on the step heading (tabIndex -1).
  // A nested dialog keeps its own cycle.
  function trapTab(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key !== "Tab" || !wizardRef.current) return;
    const target = event.target instanceof Element ? event.target : null;
    const ownDialog = wizardRef.current.closest("dialog");
    if (target && ownDialog && target.closest("dialog") !== ownDialog) return;
    // Standalone (no dialog sheet) Tab must be free to leave the form;
    // only the close confirmation traps there.
    if (!ownDialog && !closeAsk) return;
    const root = closeAsk && closeAskRef.current ? closeAskRef.current : wizardRef.current;
    const focusable = Array.from(root.querySelectorAll<HTMLElement>(
      'a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),summary,[tabindex]:not([tabindex="-1"])'))
      .filter(element => !element.closest("[inert]") && element.getClientRects().length > 0)
      // Radio groups are one Tab stop (the checked radio, or the first
      // when none is checked), exactly as native keyboard behaviour.
      .filter((element, _index, all) => !(element instanceof HTMLInputElement) || element.type !== "radio"
        || element.checked || (!all.some(other => other instanceof HTMLInputElement
          && other.type === "radio" && other.name === element.name && other.checked)
          && all.find(other => other instanceof HTMLInputElement && other.type === "radio" && other.name === element.name) === element));
    if (!focusable.length) return;
    const active = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const index = active ? focusable.indexOf(active) : -1;
    let next: HTMLElement | undefined;
    if (index >= 0) next = focusable[(index + (event.shiftKey ? -1 : 1) + focusable.length) % focusable.length];
    else if (active && root.contains(active)) {
      // Heading/error (tabIndex -1): move to the nearest focusable in
      // document order, wrapping at the ends.
      const after = focusable.filter(element =>
        Boolean(active.compareDocumentPosition(element) & Node.DOCUMENT_POSITION_FOLLOWING));
      next = event.shiftKey ? (after.length < focusable.length ? focusable[focusable.length - after.length - 1] : focusable[focusable.length - 1])
        : (after[0] ?? focusable[0]);
    } else next = event.shiftKey ? focusable[focusable.length - 1] : focusable[0];
    if (next && next !== active) { event.preventDefault(); next.focus(); }
  }
  // Share-again banner must claim only what is actually filled in:
  // records carried over, none in the earlier request, records that
  // could not be kept, or a message-only recipient they cannot go to.
  const shareAgainBanner = !initial?.shareAgain ? null
    : receiver && !canReceiveRecords && chosenSelection.fields
      ? words("Share again: the person, purpose and message from your earlier request are already filled in. This recipient can receive messages only, so the records from the earlier request will not be sent to them. Choose a doctor at the next step if you want to share records. Nothing is sent until you review and approve at the end.",
        "আবার শেয়ার: আগের অনুরোধের ব্যক্তি, উদ্দেশ্য ও বার্তা ভরা আছে। এই প্রাপক শুধু বার্তা পেতে পারেন, তাই আগের অনুরোধের রেকর্ড তাঁর কাছে যাবে না। রেকর্ড শেয়ার করতে চাইলে পরের ধাপে ডাক্তার বাছুন। শেষে পর্যালোচনা ও অনুমতি না দেওয়া পর্যন্ত কিছু পাঠানো হয় না।")
      : chosenSelection.fields
        ? words(`Share again: the person, purpose, message and records (${chosenSelection.fields} ${chosenSelection.fields === 1 ? "item" : "items"}) from your earlier request are already filled in. Nothing is sent until you review and approve at the end.`,
          `আবার শেয়ার: আগের অনুরোধের ব্যক্তি, উদ্দেশ্য, বার্তা ও রেকর্ড (${digits(chosenSelection.fields, "bn")}টি তথ্য) ভরা আছে। শেষে পর্যালোচনা ও অনুমতি না দেওয়া পর্যন্ত কিছু পাঠানো হয় না।`)
        : droppedSelection
          ? words("Share again: the person, purpose and message from your earlier request are already filled in. The records from the earlier request could not be kept, so none are filled in — choose records again at the records step if you want to share any. Nothing is sent until you review and approve at the end.",
            "আবার শেয়ার: আগের অনুরোধের ব্যক্তি, উদ্দেশ্য ও বার্তা ভরা আছে। আগের অনুরোধের রেকর্ড রাখা যায়নি, তাই কোনো রেকর্ড ভরা নেই — শেয়ার করতে চাইলে রেকর্ডের ধাপে আবার বাছুন। শেষে পর্যালোচনা ও অনুমতি না দেওয়া পর্যন্ত কিছু পাঠানো হয় না।")
          : words("Share again: the person, purpose and message from your earlier request are already filled in. No records are filled in — choose records at the records step if you want to share any. Nothing is sent until you review and approve at the end.",
            "আবার শেয়ার: আগের অনুরোধের ব্যক্তি, উদ্দেশ্য ও বার্তা ভরা আছে। কোনো রেকর্ড ভরা নেই — শেয়ার করতে চাইলে রেকর্ডের ধাপে বাছুন। শেষে পর্যালোচনা ও অনুমতি না দেওয়া পর্যন্ত কিছু পাঠানো হয় না।");
  if (review) return <div className={styles.wizard} ref={wizardRef} onKeyDown={trapTab}><section className={`${styles.panel} ${styles.formPanel}`} aria-labelledby={`${id}-review`}>
    {head}
    {closeDialog}
    {sheet
      ? <p id={`${id}-review`} ref={node => { heading.current = node; }} tabIndex={-1} className={styles.q1}>{t(initial?.shareAgain
        ? words("Check it all, then approve this new share", "সব দেখে নিন, তারপর এই নতুন শেয়ারে অনুমতি দিন")
        : QUESTIONS[4])}</p>
      : <h2 id={`${id}-review`} ref={node => { heading.current = node; }} tabIndex={-1} className={styles.q1}>{t(initial?.shareAgain
        ? words("Check it all, then approve this new share", "সব দেখে নিন, তারপর এই নতুন শেয়ারে অনুমতি দিন")
        : QUESTIONS[4])}</h2>}
    {initial?.shareAgain && <p className={styles.meta} role="status">{t(words("Share again makes a new request with a new permission time. It does not extend the earlier sharing.", "আবার শেয়ার করলে নতুন অনুমতির সময়সহ নতুন অনুরোধ হয়। আগের শেয়ারের মেয়াদ বাড়ে না।"))}</p>}
    <p className={styles.meta}>{t(words(`The “What they will get” panel is exactly what ${receiver?.displayName ?? "they"} will get.`, `“তিনি যা পাবেন” অংশে ঠিক যা আছে, ${receiver?.displayName ?? "তিনি"} সেটুকুই পাবেন।`))}</p>
    {selected.length > 0 ? <details className={styles.softDetails} open>
      <summary>{t(words("Exact values from your records", "আপনার রেকর্ড থেকে ঠিক যে মান যাবে"))}</summary>
      {selected.map(item => <div className={styles.record} key={item.record.id}>
        <h3>{t(recordNames[item.record.type])}</h3>
        <dl className={styles.values}>{Object.entries(item.record.fields).filter(([key]) => selection[recordKey(item.record)]?.includes(key)).map(([key, value]) =>
          <div key={key}><dt>{t(fieldNames[key] ?? words(key, key))}</dt><dd>{displayField(key, value, language)}</dd></div>)}</dl>
      </div>)}
    </details> : <p className={styles.meta}>{t(words("No health-record fields selected. Only your message, purpose, how to answer and the help you asked for are shared.", "স্বাস্থ্য রেকর্ডের কোনো তথ্য বাছা হয়নি। শুধু বার্তা, উদ্দেশ্য, উত্তরের উপায় ও চাওয়া সুবিধা শেয়ার হবে।"))}</p>}
    <div className={styles.readRow}><ReadAloudButton uiLanguage={language} text={summary} language={language} label={t(words("Read it to me", "আমাকে পড়ে শোনান"))} /></div>
    <div className={styles.noteBox}><ShieldCheck size={22} aria-hidden="true" /><span>{t(words("You can stop sharing later. What was already seen or copied cannot be taken back. Your diary, AI chats and original files are never included; wellbeing entries go only if you ticked them above. The receipt and history stay after you stop.", "পরে শেয়ার বন্ধ করতে পারবেন। যা আগে দেখা বা কপি হয়েছে তা ফেরানো যায় না। ডায়েরি, এআই কথোপকথন ও মূল ফাইল কখনও যায় না; ভালো থাকার নোট শুধু ওপরে টিক দিলেই যায়। বন্ধ করার পরও রসিদ ও ইতিহাস থাকে।"))}</span></div>
    {reviewExpired && <p role="alert" className={styles.error}>{t(words("The reviewed permission time has ended. Return to edit and review a new end time before sending. If submission was unconfirmed, retry the same request to reconcile its saved result.", "পর্যালোচিত অনুমতির সময় শেষ হয়েছে। সম্পাদনায় ফিরে নতুন শেষ সময় পর্যালোচনা করুন। জমা নিশ্চিত না হলে একই অনুরোধ আবার চেষ্টা করে সংরক্ষিত ফল যাচাই করুন।"))}</p>}
    <label className={`${styles.check} ${styles.approve}`}>
      <input type="checkbox" checked={confirmed} disabled={busy || uncertain} onChange={event => setConfirmed(event.target.checked)} />
      <span>{t(words("I approve sharing exactly this until the time shown.", "দেখানো সময় পর্যন্ত ঠিক এটুকু শেয়ারে আমি অনুমতি দিচ্ছি।"))}</span>
    </label>
    <div className={styles.wzFoot}>
      <button type="button" className="pro-btn pro-btn-secondary" disabled={busy || uncertain} onClick={() => { setReview(null); setConfirmed(false); setStep(0); setError(null); window.requestAnimationFrame(() => composeHeading.current?.focus()); }}>{t(words("Back to edit", "সম্পাদনায় ফিরুন"))}</button>
      <button type="button" className="pro-btn pro-btn-primary" disabled={!confirmed || busy || (reviewExpired && !uncertain)} onClick={() => void send()}>{t(busy ? words("Confirming submission…", "জমা নিশ্চিত হচ্ছে…") : uncertain ? words("Retry the same request", "একই অনুরোধ আবার পাঠান") : words("Approve and send", "অনুমতি দিয়ে পাঠান"))}</button>
    </div>
    {error && <p id={`${id}-error`} tabIndex={-1} role="alert" className={styles.error}>{t(error)}</p>}
  </section>{aside}</div>;
  const retry = () => { setLoading(true); setFailed(false); setRecordError(false); setRetryLoad(value => value + 1); };
  const composeTitle = t(initial?.shareAgain && step === 0
    ? words("Check what is filled in — change anything", "ভরা তথ্য দেখে নিন — চাইলে বদলান")
    : initial?.shareAgain && step === 1
      ? words("Same person as last time — or choose another", "আগের বার যাঁকে পাঠিয়েছিলেন — অথবা অন্যজন বাছুন")
      : initial?.shareAgain && step === 2
        ? words("Same reply way and help as last time — or change", "আগের বারের উত্তরের উপায় ও সুবিধা — অথবা বদলান")
        : initial?.shareAgain && step === 3
          ? words("Check the records and time — change anything", "রেকর্ড ও সময় দেখে নিন — চাইলে বদলান")
          : QUESTIONS[step]);
  return <div className={styles.wizard} ref={wizardRef} onKeyDown={trapTab}><form onSubmit={event => preview(event, Date.now())} className={`${styles.panel} ${styles.formPanel}`} aria-labelledby={`${id}-compose`}>
    {head}
    {closeDialog}
    {sheet
      ? <p id={`${id}-compose`} ref={node => { composeHeading.current = node; }} tabIndex={-1} className={styles.q1}>{composeTitle}</p>
      : <h2 id={`${id}-compose`} ref={node => { composeHeading.current = node; }} tabIndex={-1} className={styles.q1}>{composeTitle}</h2>}
    {initial?.shareAgain && step === 0 && shareAgainBanner && <p className={styles.meta} role="status">{t(shareAgainBanner)}</p>}
    {initial?.shareAgain && step > 0 && <p className={styles.meta} role="status">{t(words("Share again: this is filled in from your earlier request. Change anything that is no longer right; nothing is sent until you review and approve.", "আবার শেয়ার: এটি আগের অনুরোধ থেকে ভরা। যা এখন ঠিক নয় তা বদলান; পর্যালোচনা ও অনুমতি ছাড়া কিছু পাঠানো হয় না।"))}</p>}
    {<p className={styles.meta}>{t(words("Nothing is sent until you review and approve. ", "পর্যালোচনা ও অনুমতি ছাড়া কিছু পাঠানো হয় না। "))}<NotificationTruth /> {t(words("This is never for emergencies. With a demo account, use sample information only.", "জরুরি অবস্থায় এটি নয়। ডেমো অ্যাকাউন্ট হলে শুধু নমুনা তথ্য ব্যবহার করুন।"))}</p>}
    {loading && <p role="status" className={styles.meta}>{t(words("Loading approved recipients…", "অনুমোদিত প্রাপক আসছে…"))}</p>}
    {failed && <div className={styles.notice}>
      <p role="alert">{t(words("The recipient directory is unavailable. Check your connection and account configuration.", "প্রাপকের তালিকা পাওয়া যাচ্ছে না। সংযোগ ও অ্যাকাউন্টের সেটিং দেখুন।"))}</p>
      <button type="button" className="pro-btn pro-btn-secondary" onClick={retry}>{t(words("Retry loading", "আবার আনুন"))}</button>
    </div>}
    {!loading && !failed && !shownRecipients.length && <p className={styles.notice}>{consult ? t(words("No approved doctor is available. Nothing was sent.", "অনুমোদিত ডাক্তার নেই। কিছু পাঠানো হয়নি।")) : t(words("No approved recipient is available. An administrator must approve a doctor or health worker account before you can send.", "অনুমোদিত প্রাপক নেই। পাঠানোর আগে প্রশাসককে একজন ডাক্তার বা স্বাস্থ্যকর্মীর অ্যাকাউন্ট অনুমোদন করতে হবে।"))}</p>}
    {step === 0 && <>
    <div className={`${styles.noteBox} ${styles.noteDanger}`}><Siren size={22} aria-hidden="true" /><span><strong>{t(words("Something wrong right now?", "এখনই সমস্যা হচ্ছে?"))}</strong> {t(words("Bleeding, severe pain, fits or less baby movement: use Urgent help at the top.", "রক্তপাত, তীব্র ব্যথা, খিঁচুনি বা শিশুর নড়াচড়া কম: ওপরের জরুরি সাহায্য ব্যবহার করুন।"))}</span></div>
    {consult ? <p className={styles.meta}>{purpose} · {t(words("Only your question will be shared after review. No records or chat history.", "পর্যালোচনা ও অনুমতির পরে শুধু এই প্রশ্নটি যাবে। রেকর্ড বা চ্যাটের ইতিহাস যাবে না।"))}</p> : <fieldset className={styles.choices}>
      <legend className="sr-only">{t(words("Purpose", "উদ্দেশ্য"))}</legend>
      <div className={styles.purposeGrid}>{purposeChoices.map(({ icon: Icon, key, ...choice }) => <label key={key} className={styles.purposeCard}>
        <input type="radio" name="purpose-choice" checked={!ownPurpose && purposeKey === key} onChange={() => { setPurposeKey(key); setOwnPurpose(false); }} />
        <Icon size={22} aria-hidden="true" /><span>{t(choice)}</span>
      </label>)}
        <label className={styles.purposeCard}>
          <input type="radio" name="purpose-choice" checked={ownPurpose} onChange={() => { setOwnPurpose(true); setPurposeKey(""); window.requestAnimationFrame(() => purposeInput.current?.focus()); }} />
          <PenLine size={22} aria-hidden="true" /><span>{t(words("Something else", "অন্য কিছু"))}</span>
        </label>
      </div>
    </fieldset>}
    {!consult && ownPurpose && <label className={styles.field}>
      <span className={styles.fieldLabel}>{t(words("What is it about?", "বিষয়টি কী?"))}</span>
      <input ref={purposeInput} className="pro-input" maxLength={300} value={purposeText}
        onPaste={event => { if (purposeText.length + event.clipboardData.getData("text").length > 300) setCutNote(t(words("That was longer than 300 characters, so the end was not added. Shorten it and check.", "লেখাটি ৩০০ অক্ষরের বেশি ছিল, তাই শেষের অংশ যোগ হয়নি। ছোট করে দেখে নিন।"))); }}
        onChange={event => setPurposeText(event.target.value)} placeholder={t(words("In a few words", "কয়েক শব্দে"))} />
      <span className={styles.meta}>{digits(purposeText.length, language)}/{digits(300, language)}</span>
    </label>}
    {!consult && savedQuestions.length > 0 && <div className={styles.noteBox}>
      <span><strong>{t(words("Your saved visit question — no retyping", "আপনার রাখা সাক্ষাতের প্রশ্ন — আবার লিখতে হবে না"))}</strong>
      <br /><span className={styles.meta}>{t(words("Barta → Poth → Bondhon. Include it in your message, or leave it out — you decide.", "বার্তা → পথ → বন্ধন। বার্তায় যোগ করুন, অথবা বাদ রাখুন — সিদ্ধান্ত আপনার।"))}</span>
      {savedQuestions.slice(0, 3).map(question => {
        const included = messageHasCarriedQuestion(message, question)
          && (message.includes("Barta → Poth → Bondhon") || message.includes("বার্তা → পথ → বন্ধন"));
        return <span key={question} className={styles.actions}>
          <span dir="auto">{question}</span>
          <button type="button" className="pro-btn pro-btn-secondary" aria-pressed={included}
            onClick={() => { const r = toggleCarriedQuestion(message, question, language === "bn" ? "bn" : "en");
              if (r.tooLong) setCutNote(t(words("That question does not fit in 1,000 characters with your message. Shorten the message first.", "বার্তার সঙ্গে এই প্রশ্ন ১,০০০ অক্ষরে ধরছে না। আগে বার্তা ছোট করুন।")));
              else setMessage(r.text); }}>
            {t(included ? words("Remove from message", "বার্তা থেকে সরান") : words("Include in message", "বার্তায় যোগ করুন"))}
          </button>
        </span>;
      })}</span>
    </div>}
    <div className={styles.messageBlock}>
      <div className={styles.labelRow}><label className={styles.fieldLabel} htmlFor={`${id}-message`}>{t(words("Your message", "আপনার বার্তা"))}</label><span className={styles.meta}>{digits(message.length, language)}/{digits(1000, language)}</span></div>
      <textarea id={`${id}-message`} ref={messageInput} rows={4} className="pro-input" maxLength={1000} value={message}
        onPaste={event => { if (message.length + event.clipboardData.getData("text").length > 1000) setCutNote(t(words("That was longer than 1,000 characters, so the end was not added. Shorten it and check nothing important is missing.", "লেখাটি ১,০০০ অক্ষরের বেশি ছিল, তাই শেষের অংশ যোগ হয়নি। ছোট করুন এবং জরুরি কিছু বাদ পড়ল কি না দেখুন।"))); }}
        onChange={event => setMessage(event.target.value)} aria-describedby={`${id}-privacy`}
        placeholder={t(words("Write in your own words.", "নিজের ভাষায় লিখুন।"))} />
      {message.length >= 1000 && <p role="status" className={styles.meta}>{t(words("You reached 1,000 characters. More writing will not be added.", "১,০০০ অক্ষর হয়ে গেছে। এর বেশি লেখা যোগ হবে না।"))}</p>}
      {cutNote && <p role="alert" className={styles.error}>{cutNote}</p>}
      {safety && <div role="alert" className={styles.urgentAlert}>
        <TriangleAlert size={20} aria-hidden="true" />
        <div><p><strong>{t(words("This may need care now", "এর জন্য এখনই চিকিৎসা লাগতে পারে"))}</strong></p><p>{safety.message}</p>
          <span className={styles.actions}><a className="pro-btn pro-btn-primary" href="tel:999"><Phone size={16} aria-hidden="true" />{t(words("Call 999", "৯৯৯-এ কল করুন"))}</a><Link className="pro-btn pro-btn-secondary" href="/app/safety">{t(words("Open warning signs", "সতর্কতার লক্ষণ দেখুন"))}</Link></span>
          <p className={styles.meta}>{t(words("You can still send this routine request, but nobody will answer it as an emergency.", "চাইলে সাধারণ অনুরোধটি পাঠাতে পারেন, তবে কেউ এটিকে জরুরি হিসেবে উত্তর দেবেন না।"))}</p></div>
      </div>}
      <Tabs.Root className={styles.ways} value={helper ?? ""} onValueChange={value => { if (value === "phrases" || value === "pictures" || value === "voice") setHelper(value); }}>
        <Tabs.List className={styles.composerTabs} aria-label={t(words("Other ways to write", "লেখার অন্য উপায়"))}>
          {([["phrases", MessageSquareText, words("Sentences", "শুরুর বাক্য"), words("Tap to add", "চাপলে যোগ হয়")], ["pictures", PenLine, words("Talking board", "কথা বলার বোর্ড"), words("Build with pictures", "ছবি ও বাক্য দিয়ে কথা বলুন")], ["voice", Mic, words("Speak", "বলে লিখুন"), words("Voice to text", "কণ্ঠ থেকে লেখা")]] as const).map(([key, Icon, label, hint]) =>
            <Tabs.Trigger key={key} value={key}><Icon size={20} aria-hidden="true" /><span>{t(label)}</span><small>{t(hint)}</small></Tabs.Trigger>)}
        </Tabs.List>
        <Tabs.Content value="phrases" className={styles.tray}>
          <div className={styles.starters}>{quickRequests.map(phrase => {
            // Both language forms count as the same sentence, so switching
            // language cannot add it a second time in the other language.
            const text = t(phrase), forms = [text, phrase.en, phrase.bn], added = hasSentence(message, forms);
            return <button key={phrase.en} type="button" aria-pressed={added} onClick={() => {
              if (added) { setMessage(removeSentence(message, forms)); setPhraseNote(""); return; }
              const result = addSentence(message, forms);
              if (result.added) { setMessage(result.text); setIncoming(""); setPhraseNote(""); }
              else if (result.tooLong) setIncoming(text);
            }}><MessageSquareText size={18} aria-hidden="true" />{added ? "✓ " : ""}{text}</button>;
          })}</div>
            <p className={styles.meta}>{t(words("Tap to add a sentence. Tap again to take it out. You can edit it in your message.", "চাপলে বাক্য যোগ হয়। আবার চাপলে বাদ যায়। বার্তায় পরে বদলাতে পারবেন।"))}</p>
            {phraseNote && <p role="status" className={styles.meta}>{phraseNote}</p>}
        </Tabs.Content>
        <Tabs.Content value="pictures" forceMount className={styles.tray}>
          <MessageSymbols onInsert={text => { const next = mergeAacText(message, text); if (next.length > 1000) setIncoming(text); else { setMessage(next); setIncoming(""); messageInput.current?.focus(); } }} />
        </Tabs.Content>
        <Tabs.Content value="voice" className={styles.tray}>
          <div className={styles.speechPanel}>
            <div className={styles.speechLanguages} role="group" aria-label={t(words("Spoken language", "বলার ভাষা"))}>{(["bn", "en"] as const).map(lang => <button type="button" key={lang} aria-pressed={speechLanguage === lang} onClick={() => setSpeechLanguage(lang)}>{lang === "bn" ? "বাংলা" : "English"}</button>)}</div>
            <VoiceDictationButton compact iconOnlyStart hideCounter hideLanguageSelect language={speechLanguage} uiLanguage={language === "en" ? "en" : "bn"} className={styles.speechControl} value={message} maxLength={1000} onChange={setMessage} focusTargetRef={messageInput} />
            <p className={styles.meta}>{t(words("Words appear in your message. Typing always works too.", "কথাগুলো আপনার বার্তায় লেখা হবে। চাইলে লিখতেও পারবেন।"))}</p>
          </div>
        </Tabs.Content>
      </Tabs.Root>
      {incoming && <HeldAacText text={incoming} value={message} maxLength={1000} lang={language === "bn" ? "bn" : "en"} onDismiss={() => setIncoming("")} onAdd={next => { setMessage(next); setIncoming(""); messageInput.current?.focus(); }} />}
      <p className={styles.warnLine}><Bell size={16} aria-hidden="true" /> <Link href="/app/safety">{t(words("Warning signs", "সতর্কতার লক্ষণ"))}</Link> · {t(words("Emergency?", "জরুরি?"))} <a href="tel:999">{t(words("Call 999", "৯৯৯-এ কল করুন"))}</a></p>
      <p id={`${id}-privacy`} className="sr-only">{t(words("Only you see this until you review and approve. Write only what is needed for this purpose.", "পর্যালোচনা ও অনুমতি না দেওয়া পর্যন্ত এটি শুধু আপনি দেখেন। এই উদ্দেশ্যে যা দরকার, শুধু সেটুকু লিখুন।"))}</p>
    </div>
    </>}
    {step === 1 && <>
    <fieldset className={styles.choices}>
      <legend className="sr-only">{t(words("Recipient", "প্রাপক"))}</legend>
      {shownRecipients.map(item => <label key={item.id} className={styles.personCard}>
        <input type="radio" name="recipient" value={item.id} checked={recipient === item.id} onChange={() => setRecipient(item.id)} disabled={loading || failed} />
        <span aria-hidden="true" className={styles.av}>{[...item.displayName][0]?.toUpperCase() ?? "?"}</span>
        <span><strong>{item.displayName}</strong><br /><small className={styles.meta}>{t(consult || item.canReceiveRecords === true
          ? words("Doctor — can receive the records you choose", "ডাক্তার — আপনার বাছা রেকর্ড পেতে পারেন")
          : item.canReceiveRecords === false
            ? words("Community health worker — messages only, no health records", "স্বাস্থ্যকর্মী — শুধু বার্তা, স্বাস্থ্য রেকর্ড নয়")
            : words("Approved recipient — record sharing not confirmed, so messages only here", "অনুমোদিত প্রাপক — রেকর্ড শেয়ার নিশ্চিত নয়, তাই এখানে শুধু বার্তা"))}</small></span>
      </label>)}
    </fieldset>
    <p className={styles.meta}>{t(words("Only approved recipients are listed — doctors and community health workers approved by PROHOR, and demo accounts used for testing. A doctor can receive the records you choose; a health worker receives messages only, never your health records. If record sharing is not confirmed for someone, this request to them is message-only. ", "শুধু অনুমোদিত প্রাপক দেখানো হয় — প্রহরের অনুমোদিত ডাক্তার ও স্বাস্থ্যকর্মী, আর পরীক্ষার জন্য ডেমো অ্যাকাউন্ট। ডাক্তার আপনার বাছা রেকর্ড পেতে পারেন; স্বাস্থ্যকর্মী শুধু বার্তা পান, স্বাস্থ্য রেকর্ড কখনও নয়। কারও ক্ষেত্রে রেকর্ড শেয়ার নিশ্চিত না হলে তাঁর কাছে এই অনুরোধ শুধু বার্তার। "))}<NotificationTruth /> {t(words("They see only what you choose next.", "পরের ধাপে আপনি যা বাছবেন, তাঁরা শুধু সেটুকু দেখবেন।"))}</p>
    </>}
    {step === 2 && <>
    <fieldset className={styles.choices}>
      <legend className="sr-only">{t(words("Reply method", "উত্তরের উপায়"))}</legend>
      <div className={styles.purposeGrid}>{replyMethods.map(({ key, icon: Icon, short, note }) => <label key={key} className={styles.purposeCard}>
        <input type="radio" name="reply-method" checked={methodChosen && method === key} onChange={() => { setMethod(key); setMethodChosen(true); }} />
        <Icon size={22} aria-hidden="true" /><span>{t(short)}{note && <small className={styles.meta}><br />{t(note)}</small>}</span>
      </label>)}</div>
    </fieldset>
    <fieldset className={styles.choices}>
      <legend className={styles.subQ}>{t(words("Anything that would make it easier?", "কিছু হলে সহজ হবে?"))} <span className={styles.meta}>{t(words("Optional", "ঐচ্ছিক"))}</span></legend>
      <div className={styles.pillRow}>{Object.entries(accommodations).map(([key, label]) => {
        const on = needs.includes(key as Accommodation);
        return <button key={key} type="button" className={styles.togglePill} aria-pressed={on} onClick={() => setNeeds(previous => on ? previous.filter(item => item !== key) : [...previous, key as Accommodation])}>{on ? "✓ " : ""}{t(label)}</button>;
      })}</div>
    </fieldset>
    <p className={styles.meta}>{t(words("These are requests to the person you chose, not confirmed arrangements. They count as agreed only if that person confirms them. Bringing someone does not give them your account.", "এগুলো আপনার বাছা ব্যক্তির কাছে অনুরোধ, নিশ্চিত ব্যবস্থা নয়। তিনি নিশ্চিত করলেই কেবল সম্মত বলে ধরা হবে। কাউকে সঙ্গে আনলে তিনি আপনার অ্যাকাউন্ট পান না।"))}</p>
    </>}
    {step === 3 && <>
    {canReceiveRecords ? <><p className={styles.meta}>{t(shown.fields
      ? words("Records ticked below will be included. Untick anything you do not want to share, or send just your message.", "নিচে টিক দেওয়া রেকর্ড যাবে। যা শেয়ার করতে চান না তার টিক তুলুন, অথবা শুধু বার্তা পাঠান।")
      : words("Nothing is ticked yet. Pick only what helps, or send just your message.", "এখনও কিছুতে টিক দেওয়া নেই। যা কাজে লাগে শুধু সেটুকু বাছুন, অথবা শুধু বার্তা পাঠান।"))}</p>
    {droppedSelection && <p role="alert" className={styles.notice}>{t(words(
      `${droppedSelection.fields} previously chosen ${droppedSelection.fields === 1 ? "item" : "items"}${droppedSelection.records ? ` from ${droppedSelection.records} ${droppedSelection.records === 1 ? "record" : "records"}` : ""} could not be kept — ${droppedSelection.fields === 1 ? "it is" : "they are"} no longer available or beyond the first 100 records listed, so ${droppedSelection.fields === 1 ? "it will" : "they will"} not be sent. Check your choices below.`,
      `আগে বাছা ${digits(droppedSelection.fields, "bn")}টি তথ্য রাখা যায়নি — সেগুলো আর উপলব্ধ নেই অথবা প্রথম ১০০টি রেকর্ডের বাইরে, তাই পাঠানো হবে না। নিচের বাছাই দেখে নিন।`))}</p>}
    <p role="status" className={styles.meta}>{shown.fields ? t(words(`${shown.fields} ${shown.fields === 1 ? "item" : "items"} chosen from ${shown.records} ${shown.records === 1 ? "record" : "records"}.`, `${digits(shown.records, "bn")}টি রেকর্ড থেকে ${digits(shown.fields, "bn")}টি তথ্য বাছা হয়েছে।`)) : ""}</p>
    {recordError && <div className={styles.notice}><p role="status">{t(words("Records could not be loaded. You can send a message-only request, or retry without losing your text.", "রেকর্ড আনা যায়নি। শুধু বার্তার অনুরোধ পাঠাতে পারেন, অথবা লেখা না হারিয়ে আবার চেষ্টা করুন।"))}</p><button type="button" className="pro-btn pro-btn-secondary" disabled={loading} onClick={retry}>{t(words("Retry records", "রেকর্ড আবার আনুন"))}</button></div>}
    {carriedHb && selection[carriedHb]?.length ? <p className={styles.notice} role="status">
      {t(words("Your latest haemoglobin (Bujhi → Jibonrekha → Bondhon) is ticked for you. Untick it below if you do not want to share it.", "আপনার সর্বশেষ হিমোগ্লোবিন (বুঝি → জীবনরেখা → বন্ধন) টিক দেওয়া আছে। শেয়ার করতে না চাইলে নিচে টিক তুলুন।"))}
      {" "}<button type="button" className={styles.textLink} onClick={() => { setSelection(prev => ({ ...prev, [carriedHb]: [] })); setCarriedHb(null); }}>{t(words("Remove it", "সরিয়ে দিন"))}</button>
    </p> : null}
    <RecordPicker records={records} selection={selection} onChange={next => { setSelection(next); setDroppedSelection(null); }} />
    <details className={styles.softDetails}>
      <summary>{t(words("Optional record shortcuts", "রেকর্ড বাছার ঐচ্ছিক শর্টকাট"))}</summary>
      <p>{t(words("Each button adds only what it says. Symptom notes, recorded conditions and wellbeing entries are never added by a quick button; pick those yourself above.", "প্রতিটি বোতাম শুধু যা লেখা আছে তাই যোগ করে। উপসর্গের নোট, লিপিবদ্ধ অবস্থা ও ভালো থাকার নোট কখনও দ্রুত বোতামে যোগ হয় না; চাইলে ওপরে নিজে বাছুন।"))}</p>
      {PACKS.map(pack => {
        const add = packSelection(pack, records), count = Object.values(add).reduce((sum, fields) => sum + fields.length, 0);
        const on = count > 0 && Object.entries(add).every(([key, fields]) => fields.every(field => selection[key]?.includes(field)));
        return <div key={pack.id} className={`${styles.pack} ${on ? styles.packOn : ""}`}>
          <div><strong>{t(pack.title)}</strong><p className={styles.meta}>{t(pack.blurb)} · {digits(count, language)} {t(words(count === 1 ? "item" : "items", "টি তথ্য"))}</p></div>
          <button type="button" className="pro-btn pro-btn-secondary" disabled={count === 0} aria-label={`${t(on ? words("Remove", "সরান") : words("Add", "যোগ করুন"))}: ${t(pack.title)}`}
            onClick={() => setSelection(togglePack(selection, add))}>{count === 0 ? t(words("None to add", "যোগ করার মতো নেই")) : t(on ? words("Remove", "সরান") : words("Add", "যোগ করুন"))}</button>
        </div>;
      })}
    </details>
    <p className={styles.meta}>{t(recordError
      ? words("Records could not be loaded, so none are listed here. Selected fields from at most 20 records can be included in one request.", "রেকর্ড আনা যায়নি, তাই এখানে কোনোটি দেখানো হচ্ছে না। এক অনুরোধে সর্বোচ্চ ২০টি রেকর্ডের বাছা তথ্য যোগ করা যায়।")
      : recordsTotal > records.length
      ? words(`You have ${recordsTotal} available synthetic records; only the first ${records.length} are listed here, so records beyond them cannot be chosen in this request. Selected fields from at most 20 records can be included in one request.`, `আপনার ${digits(recordsTotal, "bn")}টি নমুনা রেকর্ড আছে; এখানে প্রথম ${digits(records.length, "bn")}টি দেখানো হচ্ছে, তাই এর বাইরের রেকর্ড এই অনুরোধে বাছা যাবে না। এক অনুরোধে সর্বোচ্চ ২০টি রেকর্ডের বাছা তথ্য যোগ করা যায়।`)
      : words(`${records.length} available synthetic ${records.length === 1 ? "record is" : "records are"} listed. Selected fields from at most 20 records can be included in one request.`, `${digits(records.length, "bn")}টি নমুনা রেকর্ড দেখানো হচ্ছে। এক অনুরোধে সর্বোচ্চ ২০টি রেকর্ডের বাছা তথ্য যোগ করা যায়।`))}</p></> : <div>
      <p className={styles.meta}>{t(receiver?.canReceiveRecords === false
        ? words("This recipient can receive messages only, so no records are included in this request.", "এই প্রাপক শুধু বার্তা পেতে পারেন, তাই এই অনুরোধে কোনো রেকর্ড যাবে না।")
        : words("Record sharing is not confirmed for this recipient, so no records are included in this request.", "এই প্রাপকের ক্ষেত্রে রেকর্ড শেয়ার নিশ্চিত নয়, তাই এই অনুরোধে কোনো রেকর্ড যাবে না।"))}</p>
      {countSelection(selection).fields > 0 && <p role="alert" className={styles.notice}>{t(words(
        `You had ticked records earlier (${countSelection(selection).fields} ${countSelection(selection).fields === 1 ? "item" : "items"}). They will not be sent to this recipient. Go back and choose a doctor if you want to share records.`,
        `আপনি আগে রেকর্ডে টিক দিয়েছিলেন (${digits(countSelection(selection).fields, "bn")}টি তথ্য)। সেগুলো এই প্রাপকের কাছে যাবে না। রেকর্ড শেয়ার করতে চাইলে ফিরে গিয়ে ডাক্তার বাছুন।`))}</p>}
    </div>}
    <fieldset className={styles.choices}>
      <legend className={styles.subQ}>{t(words("For how long?", "কতক্ষণের জন্য?"))}</legend>
      <div className={styles.pillRow}>{DURATIONS.map(option => <label key={option.hours} className={styles.pill}>
        <input type="radio" name="duration" checked={hoursChosen && hours === String(option.hours)} onChange={() => { setHours(String(option.hours)); setHoursChosen(true); }} />{t(option.label)}
      </label>)}</div>
      {hoursChosen && Number.isFinite(clock) && <p className={styles.meta}>{t(words("Ends", "শেষ হবে"))} <strong>{formatWhen(expiryAt(Number(hours), clock), language, clock)}</strong> · {t(words("Bangladesh time", "বাংলাদেশ সময়"))}</p>}
    </fieldset>
    <label className={styles.check}>
      <input type="checkbox" checked={allowReplies} onChange={event => setAllowReplies(event.target.checked)} />
      <span>{t(words("Let them reply and send follow-ups about this same thing", "এই একই বিষয়ে তাঁদের উত্তর ও পরের বার্তা পাঠাতে দিন"))}<br /><small className={styles.meta}>{t(words("This gives no access to more records. To share more, make a new request.", "এতে বাড়তি রেকর্ড দেখার অনুমতি হয় না। আরও শেয়ার করতে নতুন অনুরোধ করুন।"))}</small></span>
    </label>
    </>}
    <div className={styles.wzFoot}>
      {step > 0 && <button type="button" className="pro-btn pro-btn-secondary" onClick={() => { setStep(value => value - 1); setError(null); window.requestAnimationFrame(() => composeHeading.current?.focus()); }}>{t(words("Back", "ফিরে যান"))}</button>}
      <span className={styles.meta} role="status">{t(step === 0 && !purpose.trim() && !message.trim() ? words("Choose a topic and write your message to continue.", "এগোতে বিষয় বাছুন ও বার্তা লিখুন।") : step === 0 && !purpose.trim() ? words("Choose a topic to continue.", "এগোতে বিষয় বাছুন।") : step === 0 && !message.trim() ? words("Write your message to continue.", "এগোতে বার্তা লিখুন।") : step === 1 && !shownRecipients.some(item => item.id === recipient) ? words("Choose who should get it to continue.", "এগোতে কে পাবেন তা বাছুন।") : step === 2 && !methodChosen ? words("Choose how they should answer to continue.", "এগোতে উত্তর পাওয়ার উপায় বাছুন।") : step === 3 && recordsLoading ? words("Loading your records…", "আপনার রেকর্ড আনা হচ্ছে…") : step === 3 && !hoursChosen ? words("Choose how long they can see it to continue.", "এগোতে কতক্ষণ দেখতে পারবেন তা বাছুন।") : step === 3 && selected.length > 20 ? words("Choose fields from at most 20 records.", "সর্বোচ্চ ২০টি রেকর্ডের তথ্য বাছুন।") : words("", ""))}</span>
      <button className="pro-btn pro-btn-primary" disabled={step === 0 ? !purpose.trim() || !message.trim() : step === 1 ? loading || failed || !shownRecipients.some(item => item.id === recipient) : step === 2 ? !methodChosen : loading || failed || recordsLoading || !hoursChosen || selected.length > 20 || !shownRecipients.some(item => item.id === recipient)}>{t(step === 3 ? words("Review before sending", "পাঠানোর আগে দেখুন") : words("Continue", "এগিয়ে যান"))}</button>
    </div>
    {error && <p id={`${id}-error`} tabIndex={-1} role="alert" className={styles.error}>{t(error)}</p>}
  </form>
  {aside}</div>;
}
