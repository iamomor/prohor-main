"use client";
import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { z } from "zod";
import { AACComposer, HeldAacText, ReadAloudButton, VoiceDictationButton, mergeAacText } from "@/features/adapt";
import { useLanguage } from "@/i18n/use-language";
import { careRecipientsSchema, createSupportRequestRequestSchema, supportRequestSchema, type SupportRequest, type CreateSupportRequestRequest } from "@/lib/contracts/bondhon";
import { availableRecordSchema, bondhonTermsVersion, type Accommodation, type CoordinationApproval } from "@/lib/contracts/coordination";
import { shareableRecordSchema } from "@/lib/contracts/sharing";
import { careFetch, CareError } from "./client";
import { DURATIONS, PACKS, countSelection, digits, displayField, expiryAt, formatWhen, packSelection, togglePack } from "./bondhon-view";
import { accommodations, fieldNames, recordNames, words } from "./bondhon-copy";
import { RecordPicker } from "./RecordPicker";
import { composeIssue, reconcileSelection } from "./bondhon-journey";
import { getBartaSafetyResponse } from "@/features/barta/safety-gate";
import Link from "next/link";
import { Accessibility, Baby, ClipboardList, Images, Lock, MessageSquareText, Mic, Milk, PenLine, Phone, Plus, Siren, TriangleAlert } from "lucide-react";
import styles from "./bondhon.module.css";

type RecordOption = z.infer<typeof availableRecordSchema>;
const recordKey = (record: { type: string; id: string }) => `${record.type}/${record.id}`;
type PendingSubmission = { key: string; body: CreateSupportRequestRequest & { coordination: CoordinationApproval } };
/** "Share again": person, purpose and settings come back; the message and the records never do, so the mother chooses them afresh. */
export type FormInitial = { recipient: string; purpose: string; method: "text" | "aac" | "call"; hours: number; allowReplies: boolean; needs: Accommodation[] };
const purposeChoices = [{ ...words("Prepare for a visit", "সাক্ষাতের প্রস্তুতি"), icon: ClipboardList }, { ...words("After the birth", "প্রসবের পরের সেবা"), icon: Baby },
  { ...words("Feeding my baby", "শিশুকে খাওয়ানো"), icon: Milk }, { ...words("Access needs", "প্রবেশ ও সুবিধার চাহিদা"), icon: Accessibility }];
const replyMethods = [{ key: "text", icon: MessageSquareText, label: words("Text / SMS", "লেখা / এসএমএস") },
  { key: "aac", icon: Images, label: words("Pictures and text", "ছবি ও লেখা") },
  { key: "call", icon: Phone, label: words("Phone call (this demo places no calls)", "ফোন কল (এই ডেমো কল করে না)") }] as const;
const QUESTIONS = [words("What do you need help with?", "কী নিয়ে সাহায্য চান?"), words("Who should get it?", "কে এটি পাবেন?"), words("How should they answer?", "কীভাবে উত্তর দেবেন?"),
  words("What can they see, and for how long?", "তাঁরা কী দেখবেন, আর কতক্ষণ?"), words("Check it, then approve", "দেখে নিন, তারপর অনুমতি দিন")];
export function CareRequestForm({ account, onCreated, onClose, closeDisabled = false, initial, initialMessage = "", initialMethod = "text", onDraftChange, onSubmissionStateChange }: {
  account: string; onCreated: (request: SupportRequest) => void; initial?: FormInitial;
  /** Bondhon sheet: shows the prototype header with "Save draft and close". Shonket leaves it out. */ onClose?: () => void; closeDisabled?: boolean;
  initialMessage?: string; initialMethod?: "text" | "aac" | "call";
  onSubmissionStateChange?: (state: "idle" | "sending" | "unconfirmed") => void;
  onDraftChange?: (draft: { message: string; method: "text" | "aac" | "call" }) => void;
}) {
  const { language, t } = useLanguage();
  const id = useId();
  const [step, setStep] = useState(0);
  const composeHeading = useRef<HTMLHeadingElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const messageInput = useRef<HTMLTextAreaElement>(null);
  const [recipients, setRecipients] = useState<z.infer<typeof careRecipientsSchema>>([]);
  const [records, setRecords] = useState<RecordOption[]>([]);
  const [recipient, setRecipient] = useState(initial?.recipient ?? "");
  const [purpose, setPurpose] = useState(initial?.purpose ?? "");
  const [message, setMessage] = useState(initialMessage);
  const [method, setMethod] = useState<"text" | "aac" | "call">(initial?.method ?? initialMethod);
  const [hours, setHours] = useState(String(initial?.hours ?? 24));
  const [allowReplies, setAllowReplies] = useState(initial?.allowReplies ?? false);
  const [needs, setNeeds] = useState<Accommodation[]>(initial?.needs ?? []);
  const [clock, setClock] = useState(Number.NaN); // NaN until mounted: formatWhen then simply omits the year
  const purposeInput = useRef<HTMLInputElement>(null);
  const [selection, setSelection] = useState<Record<string, string[]>>({});
  const [review, setReview] = useState<PendingSubmission | null>(null);
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [recordError, setRecordError] = useState(false);
  const [retryLoad, setRetryLoad] = useState(0);
  const [uncertain, setUncertain] = useState(false);
  const [error, setError] = useState("");
  const [incoming, setIncoming] = useState("");
  const [ownPurpose, setOwnPurpose] = useState(() => Boolean(initial?.purpose) && !purposeChoices.some(c => c.en === initial?.purpose || c.bn === initial?.purpose));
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
    void Promise.allSettled([
      careFetch("/api/care-recipients", careRecipientsSchema, account, { signal: controller.signal }),
      careFetch("/api/care-records", z.array(availableRecordSchema).max(100), account, { signal: controller.signal }),
    ]).then(([people, items]) => {
      if (controller.signal.aborted) return;
      if (people.status === "fulfilled") setRecipients(people.value); else setFailed(true);
      if (items.status === "fulfilled") {
        setRecords(items.value);
        setSelection(previous => reconcileSelection(previous, items.value));
      } else { setRecords([]); setSelection({}); setRecordError(true); }
      setLoading(false);
    });
    return () => controller.abort();
  }, [account, retryLoad]);
  useEffect(() => {
    function warn(event: BeforeUnloadEvent) {
      if (message || purpose || recipient || needs.length || Object.values(selection).some(fields => fields.length) || uncertain) { event.preventDefault(); }
    }
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [message, purpose, recipient, needs, selection, uncertain]);
  useEffect(() => {
    const timer = window.setTimeout(() => composeHeading.current?.focus(), 0);
    return () => window.clearTimeout(timer);
  }, []);
  function preview(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError("");
    const issue = composeIssue(step, { purpose, message, recipient }, recipients);
    if (issue) {
      setError(t(issue === "message" ? words("Write a purpose and message using your own words or the starting phrases.", "নিজের ভাষায় বা শুরুর বাক্য দিয়ে উদ্দেশ্য ও বার্তা লিখুন।") : words("Choose an available demo recipient before continuing.", "এগোনোর আগে উপলব্ধ ডেমো প্রাপক বাছুন।")));
      window.requestAnimationFrame(() => document.getElementById(`${id}-error`)?.focus());
      return;
    }
    if (step < 3) {
      setStep(value => value + 1);
      window.requestAnimationFrame(() => composeHeading.current?.focus());
      return;
    }
    if (countSelection(selection).records > 20) {
      setError(t(words("Choose fields from at most 20 records for one request.", "একটি অনুরোধে সর্বোচ্চ ২০টি রেকর্ডের তথ্য বাছুন।")));
      window.requestAnimationFrame(() => document.getElementById(`${id}-error`)?.focus());
      return;
    }
    const chosen = records.filter(item => selection[recordKey(item.record)]?.length).map(item =>
      shareableRecordSchema.parse({ type: item.record.type, id: item.record.id, fields: selection[recordKey(item.record)] }));
    const parsed = createSupportRequestRequestSchema.safeParse({ recipientUserId: recipient, purpose, message, method,
      consentGrantIds: [], reviewConfirmed: true,
      coordination: { termsVersion: bondhonTermsVersion, expiresAt: expiryAt(Number(hours), Date.now()),
        allowReplies, language, accommodations: needs, records: chosen } });
    if (!parsed.success || !parsed.data.coordination) {
      setError(t(words("Choose a recipient and enter a purpose and message before reviewing.", "পর্যালোচনার আগে প্রাপক বাছুন এবং উদ্দেশ্য ও বার্তা লিখুন।")));
      window.requestAnimationFrame(() => document.getElementById(`${id}-error`)?.focus());
      return;
    }
    setReview({ key: crypto.randomUUID(), body: { ...parsed.data, coordination: parsed.data.coordination } }); setConfirmed(false);
    window.requestAnimationFrame(() => heading.current?.focus());
  }
  async function send() {
    if (!review || !confirmed || submitting.current || (Date.parse(review.body.coordination.expiresAt) <= Date.now() && !uncertain)) return;
    submitting.current = true; setBusy(true); setError(""); onSubmissionStateChange?.("sending");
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
      setError(ambiguous ? t(words("Submission unconfirmed. Keep this page open and retry the same reviewed request. Your retry key is preserved.", "জমা দেওয়া নিশ্চিত হয়নি। এই পাতা খোলা রাখুন এবং একই পর্যালোচিত অনুরোধ আবার পাঠান। একই পুনঃচেষ্টার চাবি রাখা হয়েছে।")) :
        cause instanceof CareError && cause.status === 401 ? t(words("Your session expired. Sign in again in another tab, then retry here.", "সেশনের মেয়াদ শেষ। অন্য ট্যাবে আবার সাইন ইন করে এখানে চেষ্টা করুন।")) :
        t(words("This attempt was rejected. Review your account, recipient and expiry. Your text is kept here.", "এই চেষ্টা গ্রহণ করা হয়নি। অ্যাকাউন্ট, প্রাপক ও মেয়াদ দেখুন। আপনার লেখা এখানে রাখা আছে।")));
    } finally { submitting.current = false; setBusy(false); window.requestAnimationFrame(() => document.getElementById(`${id}-error`)?.focus()); }
  }
  const reviewExpired = !!review && Number.isFinite(clock) && Date.parse(review.body.coordination.expiresAt) <= clock;
  const receiver = recipients.find(item => item.id === recipient);
  const shown = countSelection(selection);
  const selected = records.filter(item => selection[recordKey(item.record)]?.length);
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
  if (review) return <section className={`${styles.panel} ${styles.formPanel}`} aria-labelledby={`${id}-review`}>
    <p>{t(words("Step 5 of 5 · Review and approve", "ধাপ ৫/৫ · পর্যালোচনা ও অনুমতি"))}</p>
    <h2 id={`${id}-review`} ref={heading} tabIndex={-1}>{t(words("Review your sharing decision", "তথ্য শেয়ারের সিদ্ধান্ত পর্যালোচনা করুন"))}</h2>
    <p>{t(words("Only the information below will be sent to this named demo recipient.", "শুধু নিচের তথ্য এই নামের ডেমো প্রাপকের কাছে যাবে।"))}</p>
    <dl className={styles.values}>
      <div>
      <dt>{t(words("Recipient", "প্রাপক"))}</dt>
      <dd>{receiver?.displayName} · {t(words("Demo data (synthetic)", "ডেমো তথ্য (কৃত্রিম)"))}</dd>
      </div>
      <div>
      <dt>{t(words("Purpose", "উদ্দেশ্য"))}</dt>
      <dd>{review.body.purpose}</dd>
      </div>
      <div>
      <dt>{t(words("Message", "বার্তা"))}</dt>
      <dd>{review.body.message}</dd>
      </div>
      <div>
      <dt>{t(words("Communication", "যোগাযোগ"))}</dt>
      <dd>{t(method === "aac" ? words("Picture-and-text / AAC", "ছবি ও লেখা / এএসি") : method === "call" ? words("Call preference only; this demo places no calls", "কলে কথা বলার পছন্দ; এই ডেমো কল করে না") : words("Text", "লেখা"))}</dd>
      </div>
      <div>
      <dt>{t(words("Permission ends", "অনুমতির শেষ সময়"))}</dt>
      <dd>{formatWhen(review.body.coordination.expiresAt, language, clock)} · {t(words("Bangladesh time", "বাংলাদেশ সময়"))}</dd>
      </div>
      <div>
      <dt>{t(words("Allowed actions", "অনুমোদিত কাজ"))}</dt>
      <dd>{t(allowReplies ? words("View selected information and exchange messages within this purpose", "বাছাই করা তথ্য দেখা ও এই উদ্দেশ্যে বার্তা বিনিময়") : words("View selected information only", "শুধু বাছাই করা তথ্য দেখা"))}</dd>
      </div>
      <div>
      <dt>{t(words("Requested accommodations", "ব্যবহারের সুবিধার অনুরোধ"))}</dt>
      <dd>{needs.length ? needs.map(item => t(accommodations[item])).join(" · ") : t(words("None selected", "কিছু বাছা হয়নি"))}</dd>
      </div>
    </dl>
    {selected.length > 0 && <h3>{t(words(`What ${receiver?.displayName ?? "they"} will see from your records`, `আপনার রেকর্ড থেকে ${receiver?.displayName ?? "তিনি"} যা দেখবেন`))}</h3>}
    {selected.map(item => <div className={styles.record} key={item.record.id}>
      <h3>{t(recordNames[item.record.type])}</h3>
      <dl className={styles.values}>
      {Object.entries(item.record.fields).filter(([key]) => selection[recordKey(item.record)]?.includes(key)).map(([key, value]) =>
        <div key={key}>
      <dt>{t(fieldNames[key] ?? words(key, key))}</dt>
      <dd>{displayField(key, value, language)}</dd>
      </div>)}
    </dl>
      </div>)}
    {!selected.length && <p>{t(words("No health-record fields selected. Only this message, purpose, communication preference and selected accommodations are shared.", "স্বাস্থ্য রেকর্ডের কোনো তথ্য বাছা হয়নি। শুধু এই বার্তা, উদ্দেশ্য, যোগাযোগের পছন্দ ও বাছাই করা সুবিধার অনুরোধ শেয়ার হবে।"))}</p>}
    <div className={styles.privateBox}><p><strong>{t(words("Not shared", "শেয়ার হবে না"))}</strong><br />{t(words("Everything else: diary, AI conversations, files, other records, and any note you did not tick.", "বাকি সব: ডায়েরি, এআই কথোপকথন, ফাইল, অন্য রেকর্ড এবং আপনার না-বাছা যেকোনো নোট।"))}</p></div>
    <p className={styles.notice}>{t(words("You can stop future access. Information already seen, copied or downloaded cannot be recalled. This prototype keeps consent receipts and history; withdrawal does not erase them. Diary entries, AI conversations and raw files are excluded from this sharing tool.", "ভবিষ্যতের প্রবেশাধিকার বন্ধ করতে পারবেন। আগে দেখা, কপি বা ডাউনলোড করা তথ্য ফিরিয়ে নেওয়া যায় না। এই প্রোটোটাইপে সম্মতির রসিদ ও ইতিহাস থাকে; প্রত্যাহারে তা মুছে যায় না। ডায়েরি, এআই কথোপকথন ও মূল ফাইল এই শেয়ার ব্যবস্থার বাইরে।"))}</p>
    {reviewExpired && <p role="alert" className={styles.error}>{t(words("The reviewed permission time has ended. Return to edit and review a new end time before sending. If submission was unconfirmed, retry the same request to reconcile its saved result.", "পর্যালোচিত অনুমতির সময় শেষ হয়েছে। সম্পাদনায় ফিরে নতুন শেষ সময় পর্যালোচনা করুন। জমা নিশ্চিত না হলে একই অনুরোধ আবার চেষ্টা করে সংরক্ষিত ফল যাচাই করুন।"))}</p>}
    <ReadAloudButton text={summary} language={language} label={t(words("Read my sharing summary", "শেয়ারের সারাংশ পড়ে শোনান"))} />
    <label className={styles.check}>
      <input type="checkbox" checked={confirmed} disabled={busy || uncertain} onChange={event => setConfirmed(event.target.checked)} />
      <span>{t(words("I approve sharing exactly this information with this demo recipient until the stated time.", "উল্লিখিত সময় পর্যন্ত এই ডেমো প্রাপকের সঙ্গে ঠিক এই তথ্য শেয়ারে আমি সম্মত।"))}</span>
      </label>
    <div className={styles.actions}>
      <button type="button" className="pro-btn pro-btn-primary" disabled={!confirmed || busy || (reviewExpired && !uncertain)} onClick={() => void send()}>{t(busy ? words("Confirming submission…", "জমা নিশ্চিত হচ্ছে…") : uncertain ? words("Retry the same request", "একই অনুরোধ আবার পাঠান") : words("Approve and send to demo queue", "অনুমতি দিয়ে ডেমো তালিকায় পাঠান"))}</button>
      <button type="button" className="pro-btn pro-btn-secondary" disabled={busy || uncertain} onClick={() => { setReview(null); setConfirmed(false); setStep(0); setError(""); window.requestAnimationFrame(() => composeHeading.current?.focus()); }}>{t(words("Back to edit", "সম্পাদনায় ফিরুন"))}</button>
    </div>
    {error && <p id={`${id}-error`} tabIndex={-1} role="alert" className={styles.error}>{error}</p>}
  </section>;
  const chosenTo = recipients.find(item => item.id === recipient)?.displayName;
  const chosenMethod = replyMethods.find(item => item.key === method);
  const live: Array<[{ en: string; bn: string }, string]> = [
    [words("To", "প্রাপক"), chosenTo ?? t(words("Not chosen", "বাছা হয়নি"))],
    [words("About", "বিষয়"), purpose || t(words("Not chosen", "বাছা হয়নি"))],
    [words("Message", "বার্তা"), message.trim() || t(words("Empty", "খালি"))],
    [words("Answer by", "উত্তরের উপায়"), chosenMethod ? t(chosenMethod.label) : ""],
    [words("Asks for", "চাওয়া সুবিধা"), needs.length ? needs.map(item => t(accommodations[item])).join(" · ") : t(words("Nothing extra", "বাড়তি কিছু নয়"))],
    [words("Records", "রেকর্ড"), shown.fields ? t(words(`${shown.fields} items from ${shown.records} records`, `${digits(shown.records, "bn")}টি রেকর্ড থেকে ${digits(shown.fields, "bn")}টি তথ্য`)) : t(words("None", "কিছু নয়"))],
    [words("Until", "যতক্ষণ"), Number.isFinite(clock) ? formatWhen(expiryAt(Number(hours), clock), language, clock) : ""],
    [words("They can", "তিনি পারবেন"), t(allowReplies ? words("View and reply", "দেখা ও উত্তর দেওয়া") : words("View only", "শুধু দেখা"))],
  ];
  return <div className={styles.wizard}><form onSubmit={preview} className={`${styles.panel} ${styles.formPanel}`} aria-labelledby={`${id}-compose`}>
    <h2 id={`${id}-compose`} ref={composeHeading} tabIndex={-1}>{t(words("New routine care request", "নতুন সাধারণ সেবার অনুরোধ"))}</h2>
    <p role="status" className={styles.eyebrow}>{t(words("Step", "ধাপ"))} {digits(step + 1, language)}/{digits(5, language)} · {t(stepNames[step])}</p>
    <ol className={styles.progress} aria-label={t(words("Request steps", "অনুরোধের ধাপ"))}>{stepNames.map((name, index) => <li key={name.en} data-done={index <= step ? "true" : undefined} aria-current={index === step ? "step" : undefined}><span className="sr-only">{digits(index + 1, language)}. {t(name)}</span></li>)}</ol>
    <p className={styles.meta}>{t(words("Demo: use sample information only. Nothing is sent until you review and approve.", "ডেমো: শুধু নমুনা তথ্য ব্যবহার করুন। পর্যালোচনা ও অনুমতি ছাড়া কিছু পাঠানো হয় না।"))}</p>
    {loading && <p role="status">{t(words("Loading approved demo recipients…", "অনুমোদিত ডেমো প্রাপক আসছে…"))}</p>}
    {failed && <div className={styles.notice}>
      <p role="alert">{t(words("The recipient directory is unavailable. Check your connection and account configuration.", "প্রাপকের তালিকা পাওয়া যাচ্ছে না। সংযোগ ও অ্যাকাউন্টের সেটিং দেখুন।"))}</p>
      <button type="button" className="pro-btn pro-btn-secondary" onClick={() => { setLoading(true); setFailed(false); setRecordError(false); setRetryLoad(value => value + 1); }}>{t(words("Retry loading", "আবার আনুন"))}</button>
      </div>}
    {!loading && !failed && !recipients.length && <p className={styles.notice}>{t(words("No approved demo provider is available. An administrator must approve a demo provider account before you can send.", "অনুমোদিত ডেমো সেবাদাতা নেই। পাঠানোর আগে প্রশাসককে একটি ডেমো সেবাদাতার অ্যাকাউন্ট অনুমোদন করতে হবে।"))}</p>}
    {step === 0 && <>
    <div className={styles.urgentStrip}>
      <Siren size={20} aria-hidden="true" />
      <p><strong>{t(words("Something wrong right now?", "এখনই সমস্যা হচ্ছে?"))}</strong> {t(words("Bleeding, severe pain, fits or less baby movement: don't wait for a reply here.", "রক্তপাত, তীব্র ব্যথা, খিঁচুনি বা শিশুর নড়াচড়া কম হলে এখানে উত্তরের অপেক্ষা করবেন না।"))}</p>
      <span className={styles.actions}><a className="pro-btn pro-btn-primary" href="tel:999"><Phone size={16} aria-hidden="true" />{t(words("Call 999", "৯৯৯-এ কল করুন"))}</a><Link className="pro-btn pro-btn-secondary" href="/app/safety">{t(words("Warning signs", "সতর্কতার লক্ষণ"))}</Link></span>
    </div>
    <fieldset className={styles.choices}>
      <legend className={styles.legend}>{t(words("1. What do you need help with?", "১. কী নিয়ে সাহায্য চান?"))}</legend>
      <div className={styles.purposeGrid}>{purposeChoices.map(({ icon: Icon, ...choice }) => <label key={choice.en} className={styles.purposeCard}>
        <input type="radio" name="purpose-choice" checked={purpose === t(choice)} onChange={() => { setPurpose(t(choice)); setOwnPurpose(false); }} />
        <Icon size={22} aria-hidden="true" /><span>{t(choice)}</span>
      </label>)}
        <label className={styles.purposeCard}>
          <input type="radio" name="purpose-choice" checked={ownPurpose} onChange={() => { setOwnPurpose(true); setPurpose(""); window.requestAnimationFrame(() => purposeInput.current?.focus()); }} />
          <PenLine size={22} aria-hidden="true" /><span>{t(words("Something else", "অন্য কিছু"))}</span>
        </label>
      </div>
    </fieldset>
    {ownPurpose && <label className={styles.field}>
      <span>{t(words("In a few words, what is it about?", "কয়েক শব্দে, বিষয়টি কী?"))}</span>
      <input ref={purposeInput} className="pro-input" required maxLength={300} value={purpose} onChange={event => setPurpose(event.target.value)} placeholder={t(words("e.g. questions about my blood test", "যেমন রক্ত পরীক্ষা নিয়ে প্রশ্ন"))} />
    </label>}
    <div className={styles.composer}>
      <label className={styles.field} htmlFor={`${id}-message`}><span className={styles.legend}>{t(words("2. Your message", "২. আপনার বার্তা"))}</span></label>
      <textarea id={`${id}-message`} ref={messageInput} required rows={4} className="pro-input" maxLength={1000} value={message} onChange={event => setMessage(event.target.value)} aria-describedby={`${id}-privacy`}
        placeholder={t(words("Write in your own words, or use a starter, pictures or your voice below.", "নিজের ভাষায় লিখুন, অথবা নিচের বাক্য, ছবি বা কণ্ঠ ব্যবহার করুন।"))} />
      <p className={styles.meta}>{digits(message.length, language)}/{digits(1000, language)}</p>
      {safety && <div role="alert" className={styles.urgentAlert}>
        <TriangleAlert size={20} aria-hidden="true" />
        <div><p><strong>{t(words("This may need care now", "এর জন্য এখনই চিকিৎসা লাগতে পারে"))}</strong></p><p>{safety.message}</p>
          <span className={styles.actions}><a className="pro-btn pro-btn-primary" href="tel:999"><Phone size={16} aria-hidden="true" />{t(words("Call 999", "৯৯৯-এ কল করুন"))}</a><Link className="pro-btn pro-btn-secondary" href="/app/safety">{t(words("Open warning signs", "সতর্কতার লক্ষণ দেখুন"))}</Link></span>
          <p className={styles.meta}>{t(words("You can still send this routine request, but nobody will answer it as an emergency.", "চাইলে সাধারণ অনুরোধটি পাঠাতে পারেন, তবে কেউ এটিকে জরুরি হিসেবে উত্তর দেবেন না।"))}</p></div>
      </div>}
      <div className={styles.composerTabs} role="group" aria-label={t(words("Ways to fill your message", "বার্তা লেখার উপায়"))}>
        {([["phrases", MessageSquareText, words("Sentences", "শুরুর বাক্য"), words("Tap to add", "চাপলে যোগ হয়")], ["pictures", Images, words("Symbols", "ছবি দিয়ে বলুন"), words("Build with pictures", "ছবির চিহ্নে বাক্য")], ["voice", Mic, words("Speak", "বলে লিখুন"), words("Voice to text", "কণ্ঠ থেকে লেখা")]] as const).map(([key, Icon, label, hint]) =>
          <button key={key} type="button" aria-pressed={helper === key} onClick={() => setHelper(helper === key ? null : key)}><Icon size={20} aria-hidden="true" /><span>{t(label)}</span><small>{t(hint)}</small></button>)}
      </div>
      {helper === "phrases" && <div className={styles.quickChoices}>{quickRequests.map(phrase => <button key={phrase.en} type="button" className="pro-btn pro-btn-secondary" onClick={() => {
        const incomingText = t(phrase);
        const next = message ? `${message}\n${incomingText}` : incomingText;
        if (next.length <= 1000) { setMessage(next); setIncoming(""); messageInput.current?.focus(); }
        else setIncoming(incomingText);
      }}><Plus size={16} aria-hidden="true" />{t(phrase)}</button>)}</div>}
      {helper === "pictures" && <AACComposer onInsert={text => { const next = mergeAacText(message, text); if (next.length > 1000) setIncoming(text); else { setMessage(next); setIncoming(""); messageInput.current?.focus(); } }} targetLabel={t(words("Add to my message", "আমার বার্তায় যোগ করুন"))} />}
      {helper === "voice" && <VoiceDictationButton language={language === "en" ? "en" : "bn"} value={message} maxLength={1000} onChange={setMessage} />}
      {incoming && <HeldAacText text={incoming} value={message} maxLength={1000} lang={language === "bn" ? "bn" : "en"} onDismiss={() => setIncoming("")} onAdd={next => { setMessage(next); setIncoming(""); messageInput.current?.focus(); }} />}
      <p id={`${id}-privacy`} className={styles.meta}><Lock size={14} aria-hidden="true" /> {t(words("Only you see this until you review and approve. Write only what is needed for this purpose.", "পর্যালোচনা ও অনুমতি না দেওয়া পর্যন্ত এটি শুধু আপনি দেখেন। এই উদ্দেশ্যে যা দরকার, শুধু সেটুকু লিখুন।"))}</p>
    </div>
</>}
    {step === 1 && <>
    <fieldset className={styles.choices}>
      <legend className={styles.legend}>{t(words("Who should receive it?", "কে এটি পাবেন?"))}</legend>
      {recipients.map(item => <label key={item.id} className={styles.personCard}>
        <input type="radio" name="recipient" required value={item.id} checked={recipient === item.id} onChange={() => setRecipient(item.id)} disabled={loading || failed} />
        <span aria-hidden="true" className={styles.avatar}>{[...item.displayName][0]?.toUpperCase() ?? "?"}</span>
        <span><strong>{item.displayName}</strong><br /><span className={`${styles.chip} ${styles.chipSim}`}>{t(words("Demo data (synthetic)", "ডেমো তথ্য (কৃত্রিম)"))}</span></span>
      </label>)}
    </fieldset>
    <p className={styles.meta}>{t(words("Only approved demo accounts are listed. These are demo provider accounts operated for the demo. Approved users can access only what you authorize.", "শুধু অনুমোদিত ডেমো অ্যাকাউন্ট দেখানো হয়। এগুলো ডেমোর ডেমো সেবাদাতা অ্যাকাউন্ট। অনুমোদিত ব্যবহারকারী শুধু আপনার অনুমতি দেওয়া তথ্য দেখতে পারেন।"))}</p>
</>}
    {step === 2 && <>
    <fieldset className={styles.choices}>
      <legend className={styles.legend}>{t(words("How would you like them to reply?", "উত্তর কীভাবে পেতে চান?"))}</legend>
      <div className={styles.purposeGrid}>{replyMethods.map(({ key, icon: Icon, label }) => <label key={key} className={styles.purposeCard}>
        <input type="radio" name="reply-method" checked={method === key} onChange={() => setMethod(key)} />
        <Icon size={22} aria-hidden="true" /><span>{t(label)}</span>
      </label>)}</div>
    </fieldset>
    <fieldset className={styles.choices}>
      <legend className={styles.legend}>{t(words("Optional accommodations", "ব্যবহারের সুবিধার ঐচ্ছিক অনুরোধ"))}</legend>
      <p>{t(words("Requests describe assistance you want. Availability must be confirmed separately.", "এখানে আপনার চাওয়া সহায়তা বাছুন। সুবিধা পাওয়া যাবে কি না আলাদাভাবে নিশ্চিত করতে হবে।"))}</p>
      {Object.entries(accommodations).map(([key, label]) => <label key={key} className={styles.check}>
      <input type="checkbox" checked={needs.includes(key as Accommodation)} onChange={event => setNeeds(previous => event.target.checked ? [...previous, key as Accommodation] : previous.filter(item => item !== key))} />
      <span>{t(label)}</span>
      </label>)}
    </fieldset>
    <p className={styles.meta}>{t(words("Choosing support-person assistance does not give anyone access to your account.", "সহায়ক সঙ্গে নেওয়ার পছন্দ কাউকে আপনার অ্যাকাউন্টে প্রবেশের অনুমতি দেয় না।"))}</p>
</>}
    {step === 3 && <>
    <p role="status" className={styles.notice}>{shown.fields
      ? t(words(`${shown.fields} items chosen from ${shown.records} records.`, `${digits(shown.records, "bn")}টি রেকর্ড থেকে ${digits(shown.fields, "bn")}টি তথ্য বাছা হয়েছে।`))
      : t(words("Nothing chosen yet. Your message, purpose, communication preference and selected access requests will be shared. Add records only if useful.", "এখনও কিছু বাছা হয়নি। বার্তা, উদ্দেশ্য, যোগাযোগের পছন্দ ও বাছা সুবিধার অনুরোধ শেয়ার হবে। দরকার হলে রেকর্ড যোগ করুন।"))}</p>
    {recordError && <div className={styles.notice}><p role="status">{t(words("Records could not be loaded. You can send a message-only request, or retry without losing your text.", "রেকর্ড আনা যায়নি। শুধু বার্তার অনুরোধ পাঠাতে পারেন, অথবা লেখা না হারিয়ে আবার চেষ্টা করুন।"))}</p><button type="button" className="pro-btn pro-btn-secondary" disabled={loading} onClick={() => { setLoading(true); setFailed(false); setRecordError(false); setRetryLoad(value => value + 1); }}>{t(words("Retry records", "রেকর্ড আবার আনুন"))}</button></div>}
    <RecordPicker records={records} selection={selection} onChange={setSelection} />
    <p className={styles.meta}>{t(words("Up to 100 available synthetic records are listed. Selected fields from at most 20 records can be included in one request. Wellbeing entries and notes may be sensitive.", "উপলব্ধ সর্বোচ্চ ১০০টি নমুনা রেকর্ড দেখানো হয়। এক অনুরোধে সর্বোচ্চ ২০টি রেকর্ডের বাছা তথ্য যোগ করা যায়। ভালো থাকার তথ্য ও নোট সংবেদনশীল হতে পারে।"))}</p>
    <details className={styles.softDetails}>
      <summary>{t(words("Optional record shortcuts", "রেকর্ড বাছার ঐচ্ছিক শর্টকাট"))}</summary>
      <p>{t(words("Each button adds only what it says. Symptom notes, recorded conditions and wellbeing entries are never added by a quick button; pick those yourself below.", "প্রতিটি বোতাম শুধু যা লেখা আছে তাই যোগ করে। উপসর্গের নোট, লিপিবদ্ধ অবস্থা ও ভালো থাকার নোট কখনও দ্রুত বোতামে যোগ হয় না; চাইলে নিচে নিজে বাছুন।"))}</p>
      {PACKS.map(pack => {
        const add = packSelection(pack, records), count = Object.values(add).reduce((sum, fields) => sum + fields.length, 0);
        const on = count > 0 && Object.entries(add).every(([key, fields]) => fields.every(field => selection[key]?.includes(field)));
        return <div key={pack.id} className={`${styles.pack} ${on ? styles.packOn : ""}`}>
          <div><strong>{t(pack.title)}</strong><p className={styles.meta}>{t(pack.blurb)} · {digits(count, language)} {t(words("items", "টি তথ্য"))}</p></div>
          <button type="button" className="pro-btn pro-btn-secondary" disabled={count === 0} aria-label={`${t(on ? words("Remove", "সরান") : words("Add", "যোগ করুন"))}: ${t(pack.title)}`}
            onClick={() => setSelection(togglePack(selection, add))}>{count === 0 ? t(words("None to add", "যোগ করার মতো নেই")) : t(on ? words("Remove", "সরান") : words("Add", "যোগ করুন"))}</button>
        </div>;
      })}
    </details>
    <fieldset className={styles.choices}>
      <legend className={styles.legend}>{t(words("For how long?", "কতক্ষণের জন্য?"))}</legend>
      <div className={styles.pillRow}>{DURATIONS.map(option => <label key={option.hours} className={styles.pill}>
        <input type="radio" name="duration" checked={hours === String(option.hours)} onChange={() => setHours(String(option.hours))} />{t(option.label)}
      </label>)}</div>
      {Number.isFinite(clock) && <p>{t(words("Ends", "শেষ হবে"))} <strong>{formatWhen(expiryAt(Number(hours), clock), language, clock)}</strong> · {t(words("Bangladesh time", "বাংলাদেশ সময়"))}</p>}
    </fieldset>
    <label className={styles.check}>
      <input type="checkbox" checked={allowReplies} onChange={event => setAllowReplies(event.target.checked)} />
      <span>{t(words("Allow the demo provider to reply and allow follow-up messages about this same purpose. This gives no access to additional fields. Share additional information only through a new reviewed request.", "ডেমো সেবাদাতার উত্তর ও এই একই উদ্দেশ্যে পরবর্তী বার্তার অনুমতি দিন। এতে বাড়তি তথ্য দেখার অনুমতি হয় না। আরও তথ্য শেয়ার করতে নতুন অনুরোধ পর্যালোচনা করুন।"))}</span>
    </label>
</>}
    <div className={styles.actions}>
      {step > 0 && <button type="button" className="pro-btn pro-btn-secondary" onClick={() => { setStep(value => value - 1); setError(""); window.requestAnimationFrame(() => composeHeading.current?.focus()); }}>{t(words("Previous step", "আগের ধাপ"))}</button>}
      <button className="pro-btn pro-btn-primary" disabled={step > 0 && (loading || failed || !recipients.length)}>{t(step < 3 ? words("Continue", "পরের ধাপ") : words("Review information and permissions", "তথ্য ও অনুমতি পর্যালোচনা করুন"))}</button>
    </div>
    {error && <p id={`${id}-error`} tabIndex={-1} role="alert" className={styles.error}>{error}</p>}
  </form>
  <aside className={styles.livePreview} aria-label={t(words("What they will get", "তিনি যা পাবেন"))}>
    <h3>{t(words("What they will get", "তিনি যা পাবেন"))}</h3>
    <p>{t(words("Fills in as you answer", "উত্তর দিতে দিতে ভরে ওঠে"))}</p>
    <dl>{live.map(([label, value]) => <div key={label.en}><dt>{t(label)}</dt><dd>{value}</dd></div>)}</dl>
    <p className={styles.liveNever}><Lock size={16} aria-hidden="true" /> {t(words("Never included: diary, AI conversations, original files.", "কখনও যায় না: ডায়েরি, এআই কথোপকথন, মূল ফাইল।"))}</p>
  </aside></div>;
}
