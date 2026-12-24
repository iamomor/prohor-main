"use client";
import { useEffect, useId, useRef, useState, type FormEvent } from "react";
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
import { accommodations, fieldNames, recordNames, words } from "./bondhon-copy";
import { RecordPicker } from "./RecordPicker";
import { composeIssue, consultRecipients, reconcileSelection } from "./bondhon-journey";
import { addSentence, hasSentence, removeSentence, type BondhonDraft } from "./bondhon-draft";
import { getBartaSafetyResponse } from "@/features/barta/safety-gate";
import Link from "next/link";
import { Accessibility, Baby, CalendarDays, Lock, MessageSquareText, Bell, Mic, Milk, PenLine, Phone, ShieldCheck, Siren, TriangleAlert, X } from "lucide-react";
import styles from "./bondhon.module.css";

type RecordOption = z.infer<typeof availableRecordSchema>;
const recordKey = (record: { type: string; id: string }) => `${record.type}/${record.id}`;
type PendingSubmission = { key: string; body: CreateSupportRequestRequest & { coordination: CoordinationApproval } };
/** "Share again" brings back the person, purpose, message, records and
 * settings, so she reviews and edits instead of rewriting from memory. */
export type FormInitial = { recipient: string; purpose: string; method: "text" | "aac" | "call"; hours: number; allowReplies: boolean; needs: Accommodation[];
  message?: string; selection?: Record<string, string[]>; /** Visit shortcut: purpose preset only, method/duration not yet her choice. */ presetOnly?: boolean };
const purposeChoices = [{ key: "visit", ...words("Prepare for a visit", "সাক্ষাতের প্রস্তুতি"), icon: CalendarDays }, { key: "after_birth", ...words("After the birth", "প্রসবের পরের সেবা"), icon: Baby },
  { key: "feeding", ...words("Feeding my baby", "শিশুকে খাওয়ানো"), icon: Milk }, { key: "access", ...words("Access needs", "প্রবেশ ও সুবিধার চাহিদা"), icon: Accessibility }];
const purposeKeyOf = (purpose?: string) => purposeChoices.find(c => c.en === purpose || c.bn === purpose)?.key ?? "";
const replyMethods = [{ key: "text", icon: MessageSquareText, short: words("Text / SMS", "লেখা / এসএমএস"), note: words("Written reply inside PROHOR", "লেখা উত্তর পাঠান") },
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
  const id = useId();
  const [step, setStep] = useState(resumeDraft?.step ?? 0);
  const composeHeading = useRef<HTMLHeadingElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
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
  const [helper, setHelper] = useState<"phrases" | "pictures" | "voice" | null>(initial?.method === "aac" || initialMethod === "aac" ? "pictures" : null);
  // Reuses Barta's existing safety wording; no new triage rules here.
  const gate = message.trim() ? getBartaSafetyResponse(message, language === "en" ? "en" : "bn") : undefined;
  const safety = gate?.status === "abstained" && (gate.reason === "urgent_care" || gate.reason === "crisis_support") ? gate : undefined;
  const submitting = useRef(false);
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
    if (!consult) void careFetch("/api/care-records", z.array(availableRecordSchema).max(100), account, { signal: controller.signal })
      .then(items => {
        if (controller.signal.aborted) return;
        setRecords(items);
        setSelection(previous => reconcileSelection(previous, items));
      })
      .catch(() => { if (!controller.signal.aborted) { setRecordError(true); } })
      .finally(() => { if (!controller.signal.aborted) setRecordsLoading(false); });
    return () => controller.abort();
  }, [account, retryLoad, consult]);
  useEffect(() => {
    function warn(event: BeforeUnloadEvent) {
      if (message || purpose || recipient || needs.length || Object.values(selection).some(fields => fields.length) || uncertain) { event.preventDefault(); }
    }
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [message, purpose, recipient, needs, selection, uncertain]);
  // Preset/initial values are not her writing: only prompt when she
  // actually entered or changed something herself.
  const [initialSnapshot] = useState(() => ({ message: resumeDraft?.message ?? initial?.message ?? initialMessage,
    purposeKey: resumeDraft?.purposeKey ?? purposeKeyOf(initial?.purpose),
    purposeText: resumeDraft?.ownPurpose ? resumeDraft.purpose : purposeKeyOf(initial?.purpose) ? "" : initial?.purpose ?? "",
    recipient: resumeDraft?.recipient ?? initial?.recipient ?? "",
    needs: JSON.stringify(resumeDraft?.needs ?? initial?.needs ?? []),
    selection: JSON.stringify(resumeDraft?.selection ?? initial?.selection ?? {}),
    methodChosen: Boolean(consult || resumeDraft || (initial && !initial.presetOnly)),
    hoursChosen: Boolean(consult || resumeDraft || (initial && !initial.presetOnly)) }));
  // Records loading reconciles the selection (drops stale/empty entries) and
  // consult auto-picks the only doctor: neither is her writing, so neither
  // may make an untouched preset wizard prompt on close.
  const selectionKey = (value: Record<string, string[]>) => JSON.stringify(Object.entries(value)
    .filter(([, fields]) => fields.length).sort(([a], [b]) => a.localeCompare(b)));
  const dirty = Boolean((initial?.message?.trim() && !resumeDraft) || message !== initialSnapshot.message ||
    purposeKey !== initialSnapshot.purposeKey || purposeText !== initialSnapshot.purposeText ||
    (recipient !== initialSnapshot.recipient && !(consult && !initialSnapshot.recipient)) ||
    JSON.stringify(needs) !== initialSnapshot.needs ||
    selectionKey(selection) !== selectionKey(JSON.parse(initialSnapshot.selection) as Record<string, string[]>) ||
    methodChosen !== initialSnapshot.methodChosen || hoursChosen !== initialSnapshot.hoursChosen ||
    review || uncertain);
  function snapshot(): BondhonDraft {
    return { version: 1, savedAt: new Date().toISOString(), step: review ? 3 : step,
      purposeKey, purpose: ownPurpose ? purposeText : purpose, ownPurpose, message, recipient,
      method, hours: Number(hours), allowReplies, needs: [...needs], selection, consult };
  }
  async function saveDraftAndClose() {
    if (onSaveDraft) await onSaveDraft(snapshot());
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
  const canReceiveRecords = !consult && receiver?.canReceiveRecords !== false;
  const selected = (canReceiveRecords ? records : []).filter(item => selection[recordKey(item.record)]?.length);
  function preview(event: FormEvent<HTMLFormElement>, reviewedAt: number) {
    event.preventDefault(); setError(null);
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
    setReview({ key: crypto.randomUUID(), body: { ...parsed.data, coordination: parsed.data.coordination } }); setConfirmed(false);
    window.requestAnimationFrame(() => heading.current?.focus());
  }
  async function send() {
    if (!review || !confirmed || submitting.current || (Date.parse(review.body.coordination.expiresAt) <= Date.now() && !uncertain)) return;
    submitting.current = true; setBusy(true); setError(null); onSubmissionStateChange?.("sending");
    try {
      const result = await careFetch("/api/care-requests", supportRequestSchema, account, { post: true, key: review.key, body: review.body });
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
  const summary = review ? [receiver?.displayName, review.body.purpose, review.body.message,
    t(words("Permission expires", "অনুমতির মেয়াদ শেষ")), formatWhen(review.body.coordination.expiresAt, language, clock),
    ...selected.flatMap(item => Object.entries(item.record.fields).filter(([key]) => selection[recordKey(item.record)]?.includes(key))
      .map(([key, value]) => `${t(fieldNames[key] ?? words(key, key))} ${displayField(key, value, language)}`))].join(". ") : "";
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
  const reachedSharing = shownStep >= 3;
  const live: Array<[{ en: string; bn: string }, string]> = [
    [words("To", "প্রাপক"), chosenTo ?? notYet],
    [words("About", "বিষয়"), purpose || notYet],
    [words("Message", "বার্তা"), message.trim() || t(words("Not written yet", "এখনও লেখা হয়নি"))],
    [words("Answer by", "উত্তরের উপায়"), !methodChosen ? notYet : chosenMethod ? `${t(chosenMethod.short)}${method === "call" ? ` · ${t(words("no call is placed from here", "এখান থেকে কল করা হয় না"))}` : method === "text" ? ` · ${t(words("inside PROHOR; no SMS is sent", "প্রহরের ভেতরে; এসএমএস পাঠানো হয় না"))}` : ""}` : notYet],
    [words("Asks for", "চাওয়া সুবিধা"), shownStep < 2 ? notYet : needs.length ? needs.map(item => t(accommodations[item])).join(", ") : t(words("Nothing extra", "বাড়তি কিছু নয়"))],
    [words("Records", "রেকর্ড"), consult ? t(words("None — question only", "কিছু নয় — শুধু প্রশ্ন")) : !reachedSharing ? notYet : shown.fields ? t(words(`${shown.fields} ${shown.fields === 1 ? "item" : "items"} from ${shown.records} ${shown.records === 1 ? "record" : "records"}`, `${digits(shown.records, "bn")}টি রেকর্ড থেকে ${digits(shown.fields, "bn")}টি তথ্য`)) : t(words("None — message only", "কিছু নয় — শুধু বার্তা"))],
    [words("Until", "যতক্ষণ"), review ? `${until} · ${t(words("Bangladesh time", "বাংলাদেশ সময়"))}` : !hoursChosen ? notYet : t(words(`${hours} ${hours === "1" ? "hour" : "hours"} from when you approve`, `অনুমোদনের পর ${digits(hours, "bn")} ঘণ্টা`))],
    [words("They can", "তিনি পারবেন"), !reachedSharing ? notYet : t(allowReplies ? words("View, and reply about this request after they accept it", "দেখা, এবং গ্রহণ করার পর এই অনুরোধ নিয়ে উত্তর দেওয়া") : words("View only — no replies", "শুধু দেখা — উত্তর নয়"))],
  ];
  const head = <>
    {sheet ? <div className={styles.wzHead}>
      <span className={styles.meta} role="status">{t(words(`New request · step ${shownStep + 1} of 5 · ${stepNames[shownStep].en}`, `নতুন অনুরোধ · ধাপ ${digits(shownStep + 1, "bn")} / ৫ · ${stepNames[shownStep].bn}`))}</span>
      <span className={styles.wzHeadActions}>
        <button type="button" className="pro-btn pro-btn-secondary" disabled={closeDisabled || busy} onClick={() => void saveDraftAndClose()}>{t(words("Save draft and close", "খসড়া রেখে বন্ধ করুন"))}</button>
        <button type="button" className={styles.closeX} disabled={closeDisabled || busy} aria-label={t(words("Close", "বন্ধ করুন"))} onClick={requestClose}><X size={20} aria-hidden="true" /></button>
      </span>
    </div> : <p role="status" className={styles.eyebrow}>{t(words("Step", "ধাপ"))} {digits(shownStep + 1, language)}/{digits(stepNames.length, language)} · {t(stepNames[shownStep])}</p>}
    <ol className={styles.stepNames} aria-hidden="true">{stepNames.map((name, index) =>
      <li key={name.en} data-current={index === shownStep ? "true" : undefined}>{digits(index + 1, language)}. {t(name)}</li>)}</ol>
    <ol className={styles.progress} aria-label={t(words("Request steps", "অনুরোধের ধাপ"))}>{stepNames.map((name, index) => <li key={name.en} data-done={index <= shownStep ? "true" : undefined} aria-current={index === shownStep ? "step" : undefined}><span className="sr-only">{digits(index + 1, language)}. {t(name)}</span></li>)}</ol>
  </>;
  const aside = <aside className={styles.livePreview} aria-label={t(words("What they will get", "তিনি যা পাবেন"))}>
    <h3>{t(words("What they will get", "তিনি যা পাবেন"))}</h3>
    <p>{review ? t(words("This is exactly what will be sent. Nothing else is included.", "ঠিক এটুকুই পাঠানো হবে। এর বাইরে কিছু নয়।")) : t(words("Fills in as you answer. “Not chosen yet” means you have not decided it.", "উত্তর দিতে দিতে ভরে ওঠে। “এখনও বাছা হয়নি” মানে আপনি এখনও ঠিক করেননি।"))}</p>
    <dl>{live.map(([label, value]) => <div key={label.en}><dt>{t(label)}</dt><dd className={label.en === "Message" ? styles.previewMessage : undefined}>{value}</dd></div>)}</dl>
    <p className={styles.liveNever}><Lock size={16} aria-hidden="true" /> {t(words("Never included: diary, AI conversations, raw files.", "কখনও যায় না: ডায়েরি, এআই কথোপকথন, মূল ফাইল।"))}</p>
  </aside>;
  if (review) return <div className={styles.wizard}><section className={`${styles.panel} ${styles.formPanel}`} aria-labelledby={`${id}-review`}>
    {head}
    {closeAsk && <div ref={closeAskRef} tabIndex={-1} className={styles.closeAsk} role="alertdialog" aria-labelledby={`${id}-close-title`} aria-describedby={`${id}-close-body`}
      onKeyDown={event => { if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); setCloseAsk(false); } }}>
      <h3 id={`${id}-close-title`}>{t(words("Close without sending?", "না পাঠিয়ে বন্ধ করবেন?"))}</h3>
      <p id={`${id}-close-body`}>{t(words("Your writing is not sent yet. Keep it as a draft to finish later, or throw it away.", "আপনার লেখা এখনও পাঠানো হয়নি। পরে শেষ করতে খসড়া হিসেবে রাখুন, অথবা বাদ দিন।"))}</p>
      <div className={styles.actions}>
        <button type="button" className="pro-btn pro-btn-primary" onClick={() => void saveDraftAndClose()}>{t(words("Keep draft and close", "খসড়া রেখে বন্ধ করুন"))}</button>
        <button type="button" className="pro-btn pro-btn-secondary" onClick={() => setCloseAsk(false)}>{t(words("Keep writing", "লেখা চালিয়ে যান"))}</button>
        <button type="button" className={`pro-btn pro-btn-secondary ${styles.danger}`} onClick={() => { setCloseAsk(false); (onDiscard ?? onClose)?.(); }}>{t(words("Throw away my writing", "আমার লেখা বাদ দিন"))}</button>
      </div>
    </div>}
    <h2 id={`${id}-review`} ref={heading} tabIndex={-1} className={styles.q1}>{t(QUESTIONS[4])}</h2>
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
    <div className={styles.noteBox}><ShieldCheck size={22} aria-hidden="true" /><span>{t(words("You can stop sharing later. What was already seen or copied cannot be taken back. Your diary, AI chats and files are never included. The receipt and history stay after you stop.", "পরে শেয়ার বন্ধ করতে পারবেন। যা আগে দেখা বা কপি হয়েছে তা ফেরানো যায় না। ডায়েরি, এআই কথোপকথন ও ফাইল কখনও যায় না। বন্ধ করার পরও রসিদ ও ইতিহাস থাকে।"))}</span></div>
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
  return <div className={styles.wizard}><form onSubmit={event => preview(event, Date.now())} className={`${styles.panel} ${styles.formPanel}`} aria-labelledby={`${id}-compose`}>
    {head}
    {closeAsk && <div ref={closeAskRef} tabIndex={-1} className={styles.closeAsk} role="alertdialog" aria-labelledby={`${id}-close-title`} aria-describedby={`${id}-close-body`}
      onKeyDown={event => { if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); setCloseAsk(false); } }}>
      <h3 id={`${id}-close-title`}>{t(words("Close without sending?", "না পাঠিয়ে বন্ধ করবেন?"))}</h3>
      <p id={`${id}-close-body`}>{t(words("Your writing is not sent yet. Keep it as a draft to finish later, or throw it away.", "আপনার লেখা এখনও পাঠানো হয়নি। পরে শেষ করতে খসড়া হিসেবে রাখুন, অথবা বাদ দিন।"))}</p>
      <div className={styles.actions}>
        <button type="button" className="pro-btn pro-btn-primary" onClick={() => void saveDraftAndClose()}>{t(words("Keep draft and close", "খসড়া রেখে বন্ধ করুন"))}</button>
        <button type="button" className="pro-btn pro-btn-secondary" onClick={() => setCloseAsk(false)}>{t(words("Keep writing", "লেখা চালিয়ে যান"))}</button>
        <button type="button" className={`pro-btn pro-btn-secondary ${styles.danger}`} onClick={() => { setCloseAsk(false); (onDiscard ?? onClose)?.(); }}>{t(words("Throw away my writing", "আমার লেখা বাদ দিন"))}</button>
      </div>
    </div>}
    <h2 id={`${id}-compose`} ref={composeHeading} tabIndex={-1} className={styles.q1}>{t(QUESTIONS[step])}</h2>
    {<p className={styles.meta}>{t(words("Nothing is sent until you review and approve. Replies wait inside PROHOR — no SMS, push or phone call alerts them, so this is never for emergencies. With a demo account, use sample information only.", "পর্যালোচনা ও অনুমতি ছাড়া কিছু পাঠানো হয় না। উত্তর প্রহরের ভেতরেই থাকে — এসএমএস, পুশ বা ফোন কলে কাউকে জানানো হয় না, তাই জরুরি অবস্থায় এটি নয়। ডেমো অ্যাকাউন্ট হলে শুধু নমুনা তথ্য ব্যবহার করুন।"))}</p>}
    {loading && <p role="status" className={styles.meta}>{t(words("Loading approved recipients…", "অনুমোদিত প্রাপক আসছে…"))}</p>}
    {failed && <div className={styles.notice}>
      <p role="alert">{t(words("The recipient directory is unavailable. Check your connection and account configuration.", "প্রাপকের তালিকা পাওয়া যাচ্ছে না। সংযোগ ও অ্যাকাউন্টের সেটিং দেখুন।"))}</p>
      <button type="button" className="pro-btn pro-btn-secondary" onClick={retry}>{t(words("Retry loading", "আবার আনুন"))}</button>
    </div>}
    {!loading && !failed && !shownRecipients.length && <p className={styles.notice}>{consult ? t(words("No approved doctor is available. Nothing was sent.", "অনুমোদিত ডাক্তার নেই। কিছু পাঠানো হয়নি।")) : t(words("No approved recipient is available. An administrator must approve a doctor or health worker account before you can send.", "অনুমোদিত প্রাপক নেই। পাঠানোর আগে প্রশাসককে একজন ডাক্তার বা স্বাস্থ্যকর্মীর অ্যাকাউন্ট অনুমোদন করতে হবে।"))}</p>}
    {step === 0 && <>
    <div className={`${styles.noteBox} ${styles.noteDanger}`}><Siren size={22} aria-hidden="true" /><span><strong>{t(words("Something wrong right now?", "এখনই সমস্যা হচ্ছে?"))}</strong> {t(words("Bleeding, severe pain, fits or less baby movement: use Urgent help at the top.", "রক্তপাত, তীব্র ব্যথা, খিঁচুনি বা শিশুর নড়াচড়া কম: ওপরের জরুরি সাহায্য ব্যবহার করুন।"))}</span></div>
    {consult ? <p className={styles.meta}>{purpose} · {t(words("Only your question will be shared after review. No records or chat history.", "পর্যালোচনা ও অনুমতির পরে শুধু এই প্রশ্নটি যাবে। রেকর্ড বা চ্যাটের ইতিহাস যাবে না।"))}</p> : <fieldset className={styles.choices}>
      <legend className="sr-only">{t(QUESTIONS[0])}</legend>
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
            const text = t(phrase), added = hasSentence(message, text);
            return <button key={phrase.en} type="button" aria-pressed={added} onClick={() => {
              if (added) { setMessage(removeSentence(message, text)); setPhraseNote(""); return; }
              const result = addSentence(message, text);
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
      <legend className="sr-only">{t(QUESTIONS[1])}</legend>
      {shownRecipients.map(item => <label key={item.id} className={styles.personCard}>
        <input type="radio" name="recipient" value={item.id} checked={recipient === item.id} onChange={() => setRecipient(item.id)} disabled={loading || failed} />
        <span aria-hidden="true" className={styles.av}>{[...item.displayName][0]?.toUpperCase() ?? "?"}</span>
        <span><strong>{item.displayName}</strong><br /><small className={styles.meta}>{t(consult ? words("Doctor", "ডাক্তার") : words("Approved recipient", "অনুমোদিত প্রাপক"))}</small></span>
      </label>)}
    </fieldset>
    <p className={styles.meta}>{t(words("Only approved recipients are listed — doctors and health workers approved by PROHOR, and demo accounts used for testing. Nobody is alerted live; replies wait inside PROHOR. They see only what you choose next.", "শুধু অনুমোদিত প্রাপক দেখানো হয় — প্রহরের অনুমোদিত ডাক্তার ও স্বাস্থ্যকর্মী, আর পরীক্ষার জন্য ডেমো অ্যাকাউন্ট। কাউকে সরাসরি জানানো হয় না; উত্তর প্রহরের ভেতরেই থাকে। পরের ধাপে আপনি যা বাছবেন, তাঁরা শুধু সেটুকু দেখবেন।"))}</p>
    </>}
    {step === 2 && <>
    <fieldset className={styles.choices}>
      <legend className="sr-only">{t(QUESTIONS[2])}</legend>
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
    <p className={styles.meta}>{t(words("These are requests. The clinic must confirm them. Bringing someone does not give them your account.", "এগুলো অনুরোধ। ক্লিনিককে নিশ্চিত করতে হবে। কাউকে সঙ্গে আনলে তিনি আপনার অ্যাকাউন্ট পান না।"))}</p>
    </>}
    {step === 3 && <>
    {canReceiveRecords ? <><p className={styles.meta}>{t(words("Nothing is ticked for you. Pick only what helps, or send just your message.", "আপনার হয়ে কিছু টিক দেওয়া নেই। যা কাজে লাগে শুধু সেটুকু বাছুন, অথবা শুধু বার্তা পাঠান।"))}</p>
    <p role="status" className={styles.meta}>{shown.fields ? t(words(`${shown.fields} ${shown.fields === 1 ? "item" : "items"} chosen from ${shown.records} ${shown.records === 1 ? "record" : "records"}.`, `${digits(shown.records, "bn")}টি রেকর্ড থেকে ${digits(shown.fields, "bn")}টি তথ্য বাছা হয়েছে।`)) : ""}</p>
    {recordError && <div className={styles.notice}><p role="status">{t(words("Records could not be loaded. You can send a message-only request, or retry without losing your text.", "রেকর্ড আনা যায়নি। শুধু বার্তার অনুরোধ পাঠাতে পারেন, অথবা লেখা না হারিয়ে আবার চেষ্টা করুন।"))}</p><button type="button" className="pro-btn pro-btn-secondary" disabled={loading} onClick={retry}>{t(words("Retry records", "রেকর্ড আবার আনুন"))}</button></div>}
    <RecordPicker records={records} selection={selection} onChange={setSelection} />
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
    <p className={styles.meta}>{t(words("Up to 100 available synthetic records are listed. Selected fields from at most 20 records can be included in one request.", "উপলব্ধ সর্বোচ্চ ১০০টি নমুনা রেকর্ড দেখানো হয়। এক অনুরোধে সর্বোচ্চ ২০টি রেকর্ডের বাছা তথ্য যোগ করা যায়।"))}</p></> : <p className={styles.meta}>{t(words("This recipient can receive messages only.", "এই প্রাপক শুধু বার্তা পেতে পারেন।"))}</p>}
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
