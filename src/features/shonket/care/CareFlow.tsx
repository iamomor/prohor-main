"use client";
// "Tell a person": one question per screen, six steps. Saves a coordinated request (recipient, purpose,
// permission window, records, replies), so the chosen doctor or health worker can acknowledge and reply.
import { useEffect, useId, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { z } from "zod";
import { AACComposer, HeldAacText, ReadAloudButton, VoiceDictationButton } from "@/features/adapt";
import { careFetch, CareError } from "@/features/bondhon/client";
import { RecordPicker } from "@/features/bondhon/RecordPicker";
import { rememberRequestId } from "@/features/bondhon/request-history";
import { accommodations } from "@/features/bondhon/bondhon-copy";
import { DURATIONS, expiryAt } from "@/features/bondhon/bondhon-view";
import { NetworkStatus } from "@/components/pwa/NetworkStatus";
import { useLanguage } from "@/i18n/use-language";
import { translations } from "@/i18n/translations";
import { careRecipientsSchema, createSupportRequestRequestSchema, supportRequestSchema } from "@/lib/contracts/bondhon";
import { accommodationKeys, availableRecordSchema, bondhonTermsVersion, type Accommodation } from "@/lib/contracts/coordination";
import { shareableRecordSchema } from "@/lib/contracts/sharing";
import { shonketConcernTypes, shonketOnsetValues } from "@/lib/contracts/shonket-requests";
import { updateCareRequestDraft } from "../care-request-draft";
import { CareFrame, bnDigits, w } from "./CareFrame";
import { Icon, type IconName } from "./Icon";
import {
  appendOnce, composeWizardPurpose, hasMeaningfulDraft, nextBlockReason, normalizePhone,
  plainRecordTitle, sentencePresent, toggleSentence, type NextBlock,
} from "./care-flow-logic";
import { readFlowDraftStatus, saveFlowDraft, type CallTime, type CareFlowDraft } from "./care-flow-draft";

type Method = "text" | "aac" | "call";
type Concern = (typeof shonketConcernTypes)[number];
type Onset = (typeof shonketOnsetValues)[number];
type RecordOption = z.infer<typeof availableRecordSchema>;
const copy = translations.shonket.values;
const METHODS: { key: Method; icon: IconName; title: { en: string; bn: string }; sub: { en: string; bn: string } }[] = [
  { key: "text", icon: "pen", title: w("I'll write it", "লিখে জানাব"), sub: w("Easiest. Writing always works.", "সবচেয়ে সহজ। লেখা সবসময় কাজ করে।") },
  { key: "aac", icon: "img", title: w("Talking board", "কথা বলার বোর্ড"), sub: w("Picture and sentence board — when speaking or writing is hard.", "ছবি ও বাক্য দিয়ে কথা বলুন — কথা বলা বা লেখা কঠিন হলে।") },
  { key: "call", icon: "phone", title: w("I'd like them to call me", "আমাকে ফোন করুক, এটা চাই"), sub: w("You give your number and a good time. This demo places no real call yet.", "আপনি নম্বর আর সুবিধার সময় দেবেন। এই ডেমো এখনো আসল কল করে না।") },
];
const SHORTCUTS = [w("I need help.", "আমার সাহায্য দরকার।"), w("I can't talk right now.", "আমি এখন কথা বলতে পারছি না।"), w("Please contact me.", "দয়া করে আমার সঙ্গে যোগাযোগ করুন।")];
const PURPOSES = [w("Prepare for a visit", "সাক্ষাতের প্রস্তুতি"), w("After the birth", "প্রসবের পরের সেবা"), w("Feeding my baby", "শিশুকে খাওয়ানো"), w("Access needs", "প্রবেশ ও সুবিধার চাহিদা")];
const CALL_TIMES: { key: CallTime; label: { en: string; bn: string } }[] = [
  { key: "morning", label: w("Morning", "সকালে") }, { key: "midday", label: w("Midday", "দুপুরে") },
  { key: "afternoon", label: w("Afternoon", "বিকেলে") }, { key: "evening", label: w("Evening", "সন্ধ্যায়") },
  { key: "any", label: w("Any time", "যেকোনো সময়") },
];
const STEPS = [w("How", "কীভাবে"), w("What to say", "কী বলবেন"), w("A little detail", "একটু বিস্তারিত"), w("To whom", "কাকে"), w("What is shared", "কী শেয়ার"), w("Check and send", "দেখে পাঠান")];
const NEVER = w("diary, conversations with Barta, reports and documents, letters for the baby", "ডায়েরি, বার্তার সঙ্গে কথোপকথন, রিপোর্ট ও নথি, বাবুর জন্য চিঠি");
const BLOCK_COPY: Record<Exclude<NextBlock, null>, { en: string; bn: string }> = {
  method: w("First choose one way above.", "আগে উপরে একটি উপায় বেছে নিন।"),
  message: w("First write something, or build a sentence with the pictures.", "আগে কিছু লিখুন, বা ছবি দিয়ে বাক্য বানান।"),
  phone: w("Write the mobile number they should call. Bangla digits are fine.", "যে মোবাইল নম্বরে কল করবে, সেটি লিখুন। বাংলা সংখ্যায় লিখলেও চলবে।"),
  "recipients-loading": w("The list of people is still coming. Wait a moment.", "মানুষের তালিকা আসছে। একটু অপেক্ষা করুন।"),
  "recipients-failed": w("The list could not be loaded. Press “Try again” above.", "তালিকা আনা যায়নি। উপরে “আবার চেষ্টা করুন” চাপুন।"),
  recipient: w("First choose one person above.", "আগে উপরে একজনকে বেছে নিন।"),
  "recipient-stale": w("The person you chose before is not in the list now. Choose again.", "আগে বাছা মানুষটি এখন তালিকায় নেই। আবার বাছুন।"),
  "own-purpose": w("Write the topic in a few words first.", "আগে কয়েক শব্দে বিষয়টি লিখুন।"),
  "records-too-many": w("More than 20 records are chosen. One request can include at most 20 — untick some.", "২০টির বেশি নথি বাছা হয়েছে। এক অনুরোধে সর্বোচ্চ ২০টি যায় — কিছু বাদ দিন।"),
};

export function CareFlow({ account, initialMessage = "", sampleDraft = false }:
  { account: string; initialMessage?: string; sampleDraft?: boolean }) {
  const { language, t } = useLanguage();
  const router = useRouter();
  const id = useId();
  const n = (value: number | string) => bnDigits(value, language);
  const [step, setStep] = useState(1);
  const [method, setMethod] = useState<Method | null>(null);
  const [message, setMessage] = useState(initialMessage);
  const [dict, setDict] = useState(false);
  const [heldAac, setHeldAac] = useState("");
  const [concerns, setConcerns] = useState<Concern[]>([]);
  const [onset, setOnset] = useState<Onset | null>(null);
  const [phone, setPhone] = useState("");
  const [callTime, setCallTime] = useState<CallTime | null>(null);
  const [recipients, setRecipients] = useState<z.infer<typeof careRecipientsSchema> | null>(null);
  const [recipientsFailed, setRecipientsFailed] = useState(false);
  const [recipientsLoading, setRecipientsLoading] = useState(true);
  const [to, setTo] = useState<string | null>(null);
  const [staleTo, setStaleTo] = useState(false);
  const [purpose, setPurpose] = useState<string>(PURPOSES[0].en);
  const [own, setOwn] = useState("");
  const [records, setRecords] = useState<RecordOption[]>([]);
  const [recordsState, setRecordsState] = useState<"loading" | "ready" | "failed">("loading");
  const [selection, setSelection] = useState<Record<string, string[]>>({});
  const [hours, setHours] = useState(24);
  const [replies, setReplies] = useState(true);
  const [needs, setNeeds] = useState<Accommodation[]>([]);
  const [edit, setEdit] = useState<"rec" | "dur" | "need" | null>(null);
  const [ok, setOk] = useState(false);
  const [err, setErr] = useState<"" | "ok">("");
  const [notice, setNotice] = useState("");
  const [send, setSend] = useState<"idle" | "busy" | "unconfirmed" | "rejected" | "offline">("idle");
  const [sentId, setSentId] = useState<string | null>(null);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [pendingLeave, setPendingLeave] = useState<string | null>(null);
  const [cancelling, setCancelling] = useState(false);
  const [resumeDraft, setResumeDraft] = useState<CareFlowDraft | null>(null);
  const retry = useRef<CareFlowDraft["retry"]>(null);
  const [frozen, setFrozen] = useState<CareFlowDraft["retry"]>(null); // render-safe mirror of retry
  const submitting = useRef(false);
  const [draftReady, setDraftReady] = useState(false);
  const [draftProblem, setDraftProblem] = useState<"" | "corrupt" | "expired" | "unsaved">("");
  const heading = useRef<HTMLHeadingElement>(null);
  const messageInput = useRef<HTMLTextAreaElement>(null);
  const phoneInput = useRef<HTMLInputElement>(null);
  const first = useRef(true);
  const toRef = useRef<string | null>(null);
  const popped = useRef(false);
  const lastPushedStep = useRef<number | null>(null);
  useEffect(() => { toRef.current = to; }, [to]);

  const draft = useMemo(() => ({
    step, method, message, heldAac, concerns, onset, to, purpose, own, selection, hours, replies, needs,
    phone, callTime, savedAt: null,
  }), [step, method, message, heldAac, concerns, onset, to, purpose, own, selection, hours, replies, needs, phone, callTime]);

  async function clearAccountDraft(): Promise<boolean> {
    // Tombstone: there is no DELETE on /api/module-drafts, an empty message
    // is the cleared state. The response is checked; on failure a device
    // tombstone marker makes the next visit retry, and callers must not
    // claim "deleted from your account" until this returns true.
    const marker = `prohor-shonket-draft-tombstone:${account}`;
    try {
      const response = await fetch("/api/module-drafts", {
        method: "PUT", credentials: "same-origin", cache: "no-store",
        headers: { "Content-Type": "application/json", "X-Prohor-Account": account },
        body: JSON.stringify({ module: "shonket", payload: { message: "" } }),
        signal: AbortSignal.timeout(5000),
      });
      if (!response.ok) throw new Error("tombstone refused");
      try { localStorage.removeItem(marker); } catch { /* private mode */ }
      return true;
    } catch {
      try { localStorage.setItem(marker, String(Date.now())); } catch { /* private mode */ }
      return false;
    }
  }

  useEffect(() => {
    const timer = window.setTimeout(() => {
      if (sampleDraft) void clearAccountDraft();
      else {
        try {
          if (localStorage.getItem(`prohor-shonket-draft-tombstone:${account}`)) void clearAccountDraft();
        } catch { /* private mode */ }
      }
      const read = readFlowDraftStatus(account);
      if (read.corrupt) setDraftProblem("corrupt");
      else if (read.expired) setDraftProblem("expired");
      if (read.draft) setResumeDraft(read.draft);
      setDraftReady(true);
    }, 0);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [account]);
  useEffect(() => {
    if (!draftReady || resumeDraft || sentId || cancelling) return;
    const full = { ...draft, retry: retry.current };
    const kept = saveFlowDraft(account, hasMeaningfulDraft(full) ? full : null);
    setDraftProblem(current => !kept && hasMeaningfulDraft(full) ? "unsaved" : current === "unsaved" ? "" : current);
  }, [account, draft, draftReady, resumeDraft, sentId, cancelling]);
  useEffect(() => { if (first.current) { first.current = false; return; } window.scrollTo({ top: 0 }); heading.current?.focus({ preventScroll: true }); }, [step]);
  useEffect(() => { updateCareRequestDraft({ message, method: method ?? "text" }, account); }, [message, method, account]);

  // Browser Back moves to the previous step, not out of the form.
  useEffect(() => {
    const onPop = (event: PopStateEvent) => {
      const target = (event.state as { skStep?: unknown } | null)?.skStep;
      if (typeof target === "number" && target >= 1 && target <= 6) {
        popped.current = true;
        lastPushedStep.current = target;
        setErr(""); setEdit(null); setConfirmCancel(false);
        setStep(target);
      }
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);
  useEffect(() => {
    if (!draftReady || resumeDraft) return;
    if (popped.current) { popped.current = false; return; }
    if (lastPushedStep.current === step) return;
    if (lastPushedStep.current === null) window.history.replaceState({ skStep: step }, "");
    else window.history.pushState({ skStep: step }, "");
    lastPushedStep.current = step;
  }, [step, draftReady, resumeDraft]);

  // Any meaningful draft (method, concerns, recipient, phone, own topic —
  // not only typed words) asks before leaving. An empty draft never prompts.
  // The draft is also kept on this device, so nothing is silently lost.
  const meaningful = hasMeaningfulDraft({ ...draft, retry: frozen });
  useEffect(() => {
    if (!meaningful || sentId || cancelling) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ""; };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [meaningful, sentId, cancelling]);
  // In-app links (hub, sidebar, rail) ask first too. Emergency tel:/sms:
  // links and external links are never blocked.
  useEffect(() => {
    if (!meaningful || sentId || cancelling) return;
    const intercept = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const anchor = (event.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!anchor || anchor.target === "_blank" || anchor.hasAttribute("download")) return;
      const url = new URL(anchor.href, window.location.href);
      if (url.origin !== window.location.origin) return;
      if (url.pathname === window.location.pathname && url.search === window.location.search) return;
      event.preventDefault();
      event.stopPropagation();
      setPendingLeave(`${url.pathname}${url.search}${url.hash}`);
    };
    document.addEventListener("click", intercept, true);
    return () => document.removeEventListener("click", intercept, true);
  }, [meaningful, sentId, cancelling]);
  // The global communication-tools panel (AAC board etc.) is keyed by route,
  // so it stayed expanded across wizard steps and pushed each new step down.
  // Collapse it on step change; she can reopen it in one tap, and focus
  // already moves to the new step heading.
  useEffect(() => {
    if (first.current) return;
    setDict(false);
    const panel = document.querySelector('section[aria-label="Communication and access"], section[aria-label="যোগাযোগ ও প্রবেশগম্যতা"]');
    const toggle = [...(panel?.querySelectorAll<HTMLButtonElement>('button[aria-expanded="true"]') ?? [])]
      .find(button => /communication tools|যোগাযোগের সহায়ক টুল/.test(button.textContent ?? ""));
    toggle?.click();
  }, [step]);

  const loadSeq = useRef(0);
  function loadRecipients() {
    const seq = ++loadSeq.current;
    setRecipientsLoading(true);
    careFetch("/api/care-recipients", careRecipientsSchema, account)
      .then(list => {
        if (seq !== loadSeq.current) return; // a newer account/load superseded this
        setRecipients(list); setRecipientsFailed(false);
        if (toRef.current && !list.some(r => r.id === toRef.current)) {
          setTo(null); setStaleTo(true); setOk(false);
        }
      })
      .catch(() => { if (seq === loadSeq.current) setRecipientsFailed(true); })
      .finally(() => { if (seq === loadSeq.current) setRecipientsLoading(false); });
  }
  const recordsSeq = useRef(0);
  function loadRecords() {
    const seq = ++recordsSeq.current;
    setRecordsState("loading");
    careFetch("/api/care-records", z.array(availableRecordSchema).max(100), account)
      .then(list => {
        if (seq !== recordsSeq.current) return;
        setRecords(list); setRecordsState("ready");
        const keys = new Set(list.map(item => `${item.record.type}/${item.record.id}`));
        setSelection(current => Object.fromEntries(
          Object.entries(current).filter(([key, fields]) => keys.has(key) && fields.length)));
      })
      .catch(() => { if (seq === recordsSeq.current) setRecordsState("failed"); });
  }
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- initial load of recipients/records
    loadRecipients(); loadRecords();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [account]);

  const purposeLabel = (value: string) => { const found = PURPOSES.find(p => p.en === value || p.bn === value); return found ? t(found) : value; };
  const topic = purpose === "own" ? own.trim() : purposeLabel(purpose);
  const person = recipients?.find(r => r.id === to);
  const recipientsState = recipientsFailed ? "failed" : recipientsLoading || recipients === null ? "loading" : "ready";
  const canReceiveRecords = person?.canReceiveRecords !== false;
  const chosenCount = Object.values(selection).filter(fields => fields.length).length;
  const chosenRecords = (canReceiveRecords ? records : []).filter(item => selection[`${item.record.type}/${item.record.id}`]?.length);
  const durationLabel = t(DURATIONS.find(d => d.hours === hours)?.label ?? DURATIONS[1].label);
  const needWords = needs.map(key => t(accommodations[key]));
  const phoneResult = normalizePhone(phone);
  const callTimeLabel = callTime ? t(CALL_TIMES.find(c => c.key === callTime)!.label) : null;
  // The exact purpose string that will be submitted — shown in review as-is.
  // A frozen retry keeps its own purpose, so review always matches the send.
  const exactPurpose = frozen?.body.purpose ?? composeWizardPurpose({
    topic: topic || purposeLabel(PURPOSES[0].en),
    concerns: concerns.map(c => t(copy.concerns[c])),
    onsetLabel: onset ? t(copy.onset[onset]) : null,
    sinceLabel: t(w("Since", "কবে থেকে")),
    callback: method === "call" && phoneResult.valid
      ? { phone: phoneResult.canonical, timeLabel: callTimeLabel, label: t(w("Callback", "কলব্যাক")) }
      : null,
  });
  const blockFor = (from: number) => nextBlockReason({
    step: from, method, message, phoneValid: phoneResult.valid, recipientsState,
    to, toStale: staleTo, purpose, own, chosenRecordCount: chosenCount,
  });
  const reviewingSubmission = step === 6 && (send === "busy" || send === "unconfirmed");
  // Review tags must match the exact sent purpose: a concern/onset dropped
  // by the 300-char budget is named as dropped, never shown as included.
  const droppedConcerns = concerns.filter(c => !exactPurpose.includes(t(copy.concerns[c])));
  const droppedOnset = Boolean(onset && !exactPurpose.includes(t(copy.onset[onset])));
  const frozenRecords = frozen?.body.coordination?.records ?? null;

  function next(from: number) {
    const block = blockFor(from);
    if (block) {
      if (block === "message") messageInput.current?.focus();
      if (block === "phone") phoneInput.current?.focus();
      return;
    }
    setErr(""); setEdit(null); setNotice(""); setConfirmCancel(false); setStep(from + 1);
  }
  function go(target: number) { setErr(""); setEdit(null); setOk(false); setNotice(""); setConfirmCancel(false); setStep(target); }
  function addText(text: string) {
    const result = appendOnce(message, text);
    if (result.added) { setMessage(result.message); setNotice(""); return; }
    if (result.reason === "duplicate") {
      setNotice(t(w("That sentence is already in your message.", "এই বাক্যটি আপনার বার্তায় আগেই আছে।")));
      return;
    }
    if (result.reason === "limit") setHeldAac(text);
  }
  function toggleShortcut(text: string) {
    const result = toggleSentence(message, text);
    if (result.added || result.removed) { setMessage(result.message); setNotice(""); return; }
    if (result.reason === "limit") {
      setNotice(t(w("No room left — the message is at 1,000 characters. Shorten it first.",
        "জায়গা নেই — বার্তা ১,০০০ অক্ষর হয়ে গেছে। আগে একটু ছোট করুন।")));
    }
  }

  function resume() {
    if (!resumeDraft) return;
    const restored = resumeDraft;
    setResumeDraft(null);
    const target = restored.retry ? 6 : restored.step;
    window.history.replaceState({ skStep: 1 }, "");
    for (let i = 2; i <= target; i++) window.history.pushState({ skStep: i }, "");
    lastPushedStep.current = target;
    setStep(target); setMethod(restored.method); setMessage(restored.message);
    setHeldAac(restored.heldAac); setConcerns(restored.concerns); setOnset(restored.onset); setTo(restored.to);
    setPurpose(PURPOSES.find(p => p.en === restored.purpose || p.bn === restored.purpose)?.en ?? restored.purpose); setOwn(restored.own); setSelection(restored.selection);
    setHours(restored.hours); setReplies(restored.replies); setNeeds(restored.needs);
    setPhone(restored.phone); setCallTime(restored.callTime);
    retry.current = restored.retry; setFrozen(restored.retry);
    if (restored.retry) setSend("unconfirmed");
    if (restored.to && recipients && !recipients.some(r => r.id === restored.to)) {
      setTo(null); setStaleTo(true);
    }
  }
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  async function discardResume() {
    setResumeDraft(null); setConfirmDiscard(false);
    saveFlowDraft(account, null);
    updateCareRequestDraft({ message: "", method: "text" }, account);
    setMessage(""); setMethod(null); setStep(1);
    if (!await clearAccountDraft())
      setNotice(t(w("Deleted from this device. Deleting from your account could not be confirmed — it will be retried next time you open this page.",
        "এই ডিভাইস থেকে মুছে ফেলা হয়েছে। অ্যাকাউন্ট থেকে মোছা নিশ্চিত করা যায়নি — পরের বার এই পাতা খুললে আবার চেষ্টা করা হবে।")));
  }
  async function cancel() {
    if (cancelling) return;
    setCancelling(true);
    saveFlowDraft(account, null);
    setMessage(""); setMethod(null); setPhone(""); setCallTime(null); setConcerns([]);
    setOnset(null); setTo(null); setOwn(""); setSelection({}); setHeldAac("");
    updateCareRequestDraft({ message: "", method: "text" }, account);
    const accountCleared = await clearAccountDraft();
    if (!accountCleared) {
      // Do not claim device+account deletion; stay and say so honestly.
      setCancelling(false); setConfirmCancel(false);
      setNotice(t(w("Deleted from this device, but deleting from your account could not be confirmed. It will be retried next time you open this page. Nothing was sent.",
        "এই ডিভাইস থেকে মুছে ফেলা হয়েছে, কিন্তু অ্যাকাউন্ট থেকে মোছা নিশ্চিত করা যায়নি। পরের বার এই পাতা খুললে আবার চেষ্টা করা হবে। কিছুই পাঠানো হয়নি।")));
      return;
    }
    router.push("/app/care");
  }
  function askCancel() {
    if (meaningful) { setConfirmCancel(true); return; }
    void cancel();
  }

  async function submit() {
    if (submitting.current || send === "busy") return; // double-tap guard
    if (!ok) return setErr("ok");
    if (!retry.current) {
      if (!method || !to || !person) { setStaleTo(Boolean(to)); go(4); return; }
      if (chosenCount > 20) { go(5); return; }
      if (method === "call" && !phoneResult.valid) { go(2); return; }
    }
    if (!navigator.onLine) return setSend(retry.current ? "unconfirmed" : "offline");
    if (!retry.current) {
      const body = createSupportRequestRequestSchema.safeParse({
        recipientUserId: to, message: message.trim(), method, consentGrantIds: [], reviewConfirmed: true,
        purpose: exactPurpose,
        coordination: { termsVersion: bondhonTermsVersion, expiresAt: expiryAt(hours, new Date().getTime()), allowReplies: replies, language, accommodations: needs,
          records: chosenRecords.map(item => shareableRecordSchema.parse({ type: item.record.type, id: item.record.id, fields: selection[`${item.record.type}/${item.record.id}`] })) },
      });
      if (!body.success) { setSend("rejected"); return; }
      // One idempotency key per attempt: retries reuse it, so a second tap
      // or a retry after a lost connection cannot create a second request.
      retry.current = { key: crypto.randomUUID(), body: body.data }; setFrozen(retry.current);
    }
    saveFlowDraft(account, { ...draft, retry: retry.current });
    submitting.current = true;
    setSend("busy");
    try {
      const saved = await careFetch("/api/care-requests", supportRequestSchema, account, { post: true, key: retry.current.key, body: retry.current.body });
      retry.current = null; setFrozen(null);
      saveFlowDraft(account, null);
      rememberRequestId(saved.id);
      updateCareRequestDraft({ message: "", method: "text" }, account);
      await clearAccountDraft();
      setSentId(saved.id);
      setSend("idle");
    } catch (cause) {
      // 4xx: the server refused this request, nothing saved. Otherwise we cannot know; keep the same retry key.
      if (cause instanceof CareError && cause.status < 500 && cause.status !== 409) { retry.current = null; setFrozen(null); saveFlowDraft(account, { ...draft, retry: null }); setOk(false); setSend("rejected"); }
      else setSend("unconfirmed");
    } finally {
      submitting.current = false;
    }
  }

  const errLine = (text: { en: string; bn: string }) => <p className="err" role="alert"><Icon name="alert" size="sm" />{t(text)}</p>;
  const blockLine = (from: number) => {
    const block = blockFor(from);
    return block ? <p className="small muted" role="status" style={{ marginTop: ".6rem" }}>{t(BLOCK_COPY[block])}</p> : null;
  };
  const nextButton = (from: number, label = w("Next step", "পরের ধাপ")) =>
    <button type="button" className="btn p lg" disabled={Boolean(blockFor(from))} aria-describedby={blockFor(from) ? `${id}-block-${from}` : undefined}
      onClick={() => next(from)}>{t(label)} <Icon name="arrowr" size="sm" /></button>;
  const nav = (primary: React.ReactNode, skip = false) => <>
    {confirmCancel && <div className="note w" role="alertdialog" aria-label={t(w("Cancel this request?", "এই অনুরোধ বাতিল করবেন?"))} style={{ marginTop: "1.4rem" }}>
      <Icon name="alert" size="sm" /><span><b>{t(w("Cancel and delete your writing?", "বাতিল করে লেখাটা মুছে ফেলবেন?"))}</b>{" "}
        {t(w("Your draft on this device and in your account will be deleted. Nothing will be sent.",
          "এই ডিভাইসে ও আপনার অ্যাকাউন্টে রাখা খসড়া মুছে যাবে। কিছুই পাঠানো হবে না।"))}
        <span className="row" style={{ marginTop: ".6rem" }}>
          <button type="button" className="btn dl" disabled={cancelling} onClick={() => void cancel()}>
            {t(cancelling ? w("Cancelling…", "বাতিল করা হচ্ছে…") : w("Yes, cancel and delete", "হ্যাঁ, বাতিল করে মুছুন"))}</button>
          <button type="button" className="btn g" disabled={cancelling} onClick={() => setConfirmCancel(false)}>
            {t(w("No, keep writing", "না, লেখা থাকুক"))}</button>
        </span></span></div>}
    <div className="flow-nav">
      <div className="row">
        {step > 1 && <button type="button" className="btn g" disabled={reviewingSubmission || cancelling} onClick={() => go(step - 1)}><Icon name="arrowl" size="sm" />{t(w("Previous step", "আগের ধাপ"))}</button>}
        <button type="button" className="btn g" disabled={reviewingSubmission || cancelling} onClick={askCancel}>
          {t(cancelling ? w("Cancelling…", "বাতিল করা হচ্ছে…") : w("Cancel", "বাতিল"))}</button>
      </div>
      <div className="row">{skip && <button type="button" className="btn g" onClick={() => go(step + 1)}>{t(w("Skip", "এড়িয়ে যান"))}</button>}{primary}</div>
    </div>
    <p className="safe-line"><Icon name="alert" size="sm" />{t(w("If you feel very unwell, don't wait: ", "খুব খারাপ লাগলে অপেক্ষা করবেন না: "))}<a className="link" href="tel:999">{t(w("Call 999", "৯৯৯-এ কল করুন"))}</a></p>
  </>;
  const choice = (name: string, checked: boolean, onPick: () => void, lead: React.ReactNode, title: string, sub: string, key: string) =>
    <label className="choice" key={key}><input type="radio" name={`${id}-${name}`} checked={checked} onChange={onPick} />{lead}<span><b>{title}</b><small>{sub}</small></span><span className="tick"><Icon name="check" size="sm" /></span></label>;
  const title = (text: { en: string; bn: string }, help: { en: string; bn: string }) => <>
    <h1 className="q-title" id={`${id}-h`} ref={heading} tabIndex={-1}>{t(text)}</h1><p className="q-help">{t(help)}</p></>;
  const demoCallLine = <p className="note w" style={{ marginTop: "1rem" }}><Icon name="phone" size="sm" /><span>
    {t(w("Honest note: this is a demo. No real call is placed yet — your number and preferred time are only shared with the demo recipient. If it is urgent, don't wait for a call: ",
      "সত্যি কথা: এটি ডেমো। এখনো আসল কল করা হয় না — আপনার নম্বর আর সুবিধার সময় শুধু ডেমো প্রাপকের কাছে যাবে। জরুরি হলে কলের অপেক্ষা করবেন না: "))}
    <a className="link" href="tel:999">{t(w("call 999", "৯৯৯-এ কল করুন"))}</a></span></p>;

  const screens: Record<number, React.ReactNode> = {
    1: <>{title(w("How do you want to tell them?", "কীভাবে জানাতে চান?"), w("Whatever is easiest for you. You can change it later.", "যেটা আপনার জন্য সহজ। পরে বদলাতে পারবেন।"))}
      <div className="choices" role="radiogroup" aria-labelledby={`${id}-h`}>{METHODS.map(m => choice("m", method === m.key, () => { setMethod(m.key); }, <span className="pi"><Icon name={m.icon} /></span>, t(m.title), t(m.sub), m.key))}</div>
      {method === "call" && demoCallLine}
      <div id={`${id}-block-1`}>{blockLine(1)}</div>{nav(nextButton(1))}</>,
    2: <>{title(w("What do you want to say?", "কী বলতে চান?"), w("In your own words, as it comes. Don't worry about spelling.", "নিজের ভাষায়, যেমন মনে আসে। বানান নিয়ে চিন্তা করবেন না।"))}
      {method === "aac" && <div className="sk-aac-wrap"><p className="small muted" style={{ marginBottom: ".5rem" }}>{t(w("Tap to add to your message. Tap again to remove.", "চাপলে বার্তায় যোগ হবে। আবার চাপলে বাদ যাবে।"))}</p>
        <div className="chips">{SHORTCUTS.map(s => <button type="button" className="chip" key={s.en} aria-pressed={sentencePresent(message, t(s))} onClick={() => toggleShortcut(t(s))}><Icon name="plus" size="sm" />{t(s)}</button>)}</div>
        <div className="sk-aac" style={{ marginTop: ".8rem" }}>
          <AACComposer bare pictureBoard sentenceFirst initialLanguage={language === "en" ? "en" : "bn"}
            onInsert={addText} targetLabel={t(w("Insert into message", "বার্তায় যুক্ত করুন"))} /></div></div>}
      {heldAac && <HeldAacText text={heldAac} value={message} maxLength={1000} lang={language === "en" ? "en" : "bn"} onDismiss={() => setHeldAac("")} onAdd={value => { setMessage(value.replace("\n\n", " ")); setHeldAac(""); }} />}
      {notice && <p className="note q" role="status" style={{ marginBottom: ".8rem" }}><Icon name="info" size="sm" /><span>{notice}</span></p>}
      <div className="composer"><label className="sr" htmlFor={`${id}-msg`}>{t(w("Your message", "আপনার বার্তা"))}</label>
        <textarea ref={messageInput} id={`${id}-msg`} maxLength={1000} value={message} aria-describedby={`${id}-count`}
          placeholder={t(w("For example: headache since morning, my vision is blurry. (Example only — write your own words.)",
            "যেমন: সকাল থেকে মাথাব্যথা, চোখে ঝাপসা দেখছি। (এটি শুধু উদাহরণ — নিজের কথা লিখুন।)"))}
          onPaste={event => {
            const pasted = event.clipboardData.getData("text");
            if (message.length + pasted.length > 1000) {
              setNotice(t(w("That was longer than 1,000 characters, so only the first part fits. Nothing was sent.",
                "লেখাটি ১,০০০ অক্ষরের বেশি ছিল, তাই প্রথম অংশটুকুই ধরেছে। কিছু পাঠানো হয়নি।")));
            }
          }}
          onChange={event => setMessage(event.target.value)} />
        <div className="tools">{method !== "aac" && SHORTCUTS.slice(0, 2).map(s => <button type="button" className="tool" key={s.en} aria-pressed={sentencePresent(message, t(s))} onClick={() => toggleShortcut(t(s))}><Icon name="plus" size="sm" />{t(s)}</button>)}
          <button type="button" className="tool" aria-pressed={dict} aria-expanded={dict} onClick={() => setDict(v => !v)}><Icon name="mic" size="sm" />{t(w("Speak to write", "বলে লিখুন"))}</button>
          <span className="grow" /><span className="count" id={`${id}-count`}>{n(message.length)}/{n("1,000")}</span></div></div>
      {message.length >= 1000
        ? <p className="err" role="status"><Icon name="alert" size="sm" />{t(w("1,000 characters reached — that is the full limit. Shorten a little to add more.", "১,০০০ অক্ষর হয়ে গেছে — এটাই সর্বোচ্চ। আরও যোগ করতে একটু ছোট করুন।"))}</p>
        : message.length >= 950 && <p className="small muted" role="status" style={{ marginTop: ".5rem" }}>{t(w(`Almost full: ${1000 - message.length} characters left.`, `প্রায় ভরে গেছে: আর ${n(1000 - message.length)} অক্ষর বাকি।`))}</p>}
      {dict && <div className="dict"><VoiceDictationButton language={language === "en" ? "en" : "bn"} value={message} maxLength={1000} hideCounter onChange={value => setMessage(value)} />
        <p className="small muted">{t(w("Speaking is optional. You can always type.", "বলা ঐচ্ছিক। আপনি সবসময় লিখতে পারেন।"))}</p></div>}
      {method === "call" && <div style={{ marginTop: "1.4rem" }}>
        <label className="f" htmlFor={`${id}-phone`}>{t(w("Mobile number to call you on", "যে মোবাইল নম্বরে কল করবে"))}
          <input ref={phoneInput} id={`${id}-phone`} className="inp" type="tel" inputMode="tel" autoComplete="tel" dir="ltr"
            maxLength={24} placeholder={t(w("For example 01XXXXXXXXX or +8801XXXXXXXXX", "যেমন ০১XXXXXXXXX বা +8801XXXXXXXXX"))}
            value={phone} aria-invalid={phone.trim() !== "" && !phoneResult.valid} aria-describedby={`${id}-phone-help`}
            onChange={event => setPhone(event.target.value)}
            onBlur={() => { if (phoneResult.valid) setPhone(phoneResult.canonical); }} /></label>
        <p className="small muted" id={`${id}-phone-help`} style={{ marginTop: ".4rem" }}>
          {phone.trim() && !phoneResult.valid
            ? t(w("This number does not look complete. Check the digits — 11 digits starting 01, or +880 then 10 digits.",
                "নম্বরটি পুরো মনে হচ্ছে না। সংখ্যাগুলো দেখুন — ০১ দিয়ে শুরু ১১ সংখ্যা, বা +880-এর পর ১০ সংখ্যা।"))
            : t(w("Bangla digits (০-৯) are fine. The number is shared only with the person you choose.",
                "বাংলা সংখ্যায় (০-৯) লিখলেও চলবে। নম্বরটি শুধু আপনার বাছা মানুষের কাছেই যাবে।"))}</p>
        <p style={{ fontWeight: 600, margin: "1.1rem 0 .6rem" }}>{t(w("When is a good time to call?", "কখন কল করলে সুবিধা?"))} <span className="muted small">{t(w("Optional", "ঐচ্ছিক"))}</span></p>
        <div className="chips">{CALL_TIMES.map(c => <button type="button" className="chip" key={c.key} aria-pressed={callTime === c.key}
          onClick={() => setCallTime(v => v === c.key ? null : c.key)}>{t(c.label)}</button>)}</div>
        {demoCallLine}
      </div>}
      <p className="small muted" style={{ marginTop: "1rem" }}>{draftProblem === "unsaved"
        ? t(w("This device could not keep your draft (storage may be full or blocked), so do not close this page before sending. It is not sent until you press Send.",
            "এই ডিভাইস খসড়া রাখতে পারেনি (জায়গা ভরা বা বন্ধ থাকতে পারে), তাই পাঠানোর আগে এই পাতা বন্ধ করবেন না। পাঠান না চাপলে কিছুই পাঠানো হয় না।"))
        : t(w("Your draft is kept on this device, under your account, so you can come back to it. It is not sent until you press Send.",
            "আপনার খসড়া এই ডিভাইসে, আপনার অ্যাকাউন্টের জন্য রাখা থাকে — পরে ফিরে আসতে পারবেন। পাঠান না চাপলে কিছুই পাঠানো হয় না।"))}</p>
      <div id={`${id}-block-2`}>{blockLine(2)}</div>{nav(nextButton(2))}</>,
    3: <>{title(w("Can you add a little detail?", "একটু বিস্তারিত বলবেন?"), w("Optional. It helps the provider understand faster. This is not a diagnosis.", "ঐচ্ছিক। এতে সেবাদাতা দ্রুত বুঝতে পারেন। এটা রোগ নির্ণয় নয়।"))}
      <p style={{ fontWeight: 600, marginBottom: ".6rem" }}>{t(w("What worries you?", "কী নিয়ে চিন্তা?"))} <span className="muted small">{t(w(`Choose any · ${concerns.length}/9`, `একাধিক বাছা যায় · ${n(concerns.length)}/৯`))}</span></p>
      <div className="chips">{shonketConcernTypes.map(c => <button type="button" className="chip" key={c} aria-pressed={concerns.includes(c)} onClick={() => setConcerns(list => list.includes(c) ? list.filter(x => x !== c) : [...list, c])}>{t(copy.concerns[c])}</button>)}</div>
      <p style={{ fontWeight: 600, margin: "1.6rem 0 .6rem" }}>{t(w("Since when?", "কবে থেকে?"))} <span className="muted small">{t(w("Not used to judge urgency", "গুরুত্ব বিচারে এটা ব্যবহার হয় না"))}</span></p>
      <div className="chips">{shonketOnsetValues.map(o => <button type="button" className="chip" key={o} aria-pressed={onset === o} onClick={() => setOnset(v => v === o ? null : o)}>{t(copy.onset[o])}</button>)}</div>
      {nav(nextButton(3), true)}</>,
    4: <>{title(w("Who should get it?", "কাকে পাঠাবেন?"), w("Demo providers checked by an admin. Not real clinicians or emergency services.", "অ্যাডমিনের যাচাই করা ডেমো সেবাদাতা। আসল চিকিৎসক বা জরুরি সেবা নন।"))}
      {staleTo && <p className="note w" role="alert" style={{ marginBottom: "1rem" }}><Icon name="alert" size="sm" /><span>
        {t(w("The person you chose before is not available now, so that choice was removed. Please choose again.",
          "আগে বাছা মানুষটি এখন নেই, তাই সেই বাছাই বাদ দেওয়া হয়েছে। আবার বাছুন।"))}</span></p>}
      {recipientsFailed ? <div className="note e"><Icon name="alert" size="sm" /><span>
          {t(w("The list of recipients could not be loaded. Your writing is safe on this device. If it is urgent, call 999.",
            "প্রাপকের তালিকা আনা যায়নি। আপনার লেখা এই ডিভাইসে নিরাপদ আছে। জরুরি হলে ৯৯৯-এ কল করুন।"))}
          <span className="row" style={{ marginTop: ".6rem" }}>
            <button type="button" className="btn s" disabled={recipientsLoading} onClick={loadRecipients}>
              <Icon name="refresh" size="sm" />{t(recipientsLoading ? w("Trying…", "চেষ্টা করা হচ্ছে…") : w("Try again", "আবার চেষ্টা করুন"))}</button></span></span></div>
        : recipients === null ? <p className="muted" role="status">{t(w("Loading recipients…", "প্রাপকের তালিকা আনা হচ্ছে…"))}</p>
        : recipients.length === 0 ? <p className="note w"><Icon name="info" size="sm" /><span>{t(w("No recipient is available right now. Your draft stays on this device — come back later.", "এই মুহূর্তে কোনো প্রাপক নেই। খসড়া এই ডিভাইসেই থাকবে — পরে আবার আসুন।"))}</span></p>
        : <div className="choices" role="radiogroup" aria-labelledby={`${id}-h`}>{recipients.map(r => choice("to", to === r.id, () => { setTo(r.id); setStaleTo(false); },
          <span className="av">{(r.displayName.trim() || "•").replace(/^ডা\.\s*|^Dr\.?\s*/u, "").charAt(0)}</span>,
          /^[0-9a-f-]{36}$/i.test(r.displayName.trim()) || !r.displayName.trim() ? t(w("Demo provider", "ডেমো সেবাদাতা")) : r.displayName,
          t(w("Demo account", "ডেমো অ্যাকাউন্ট")), r.id))}</div>}
      <p style={{ fontWeight: 600, margin: "1.8rem 0 .6rem" }}>{t(w("About what?", "কী বিষয়ে?"))}</p>
      <div className="chips">{PURPOSES.map(p => <button type="button" className="chip" key={p.en} aria-pressed={purpose === p.en} onClick={() => setPurpose(p.en)}>{t(p)}</button>)}
        <button type="button" className="chip" aria-pressed={purpose === "own"} onClick={() => setPurpose("own")}><Icon name="pen" size="sm" />{t(w("I'll write it", "নিজে লিখব"))}</button></div>
      {purpose === "own" && <><input className="inp" style={{ marginTop: ".7rem" }} maxLength={200} aria-label={t(w("Write the topic", "বিষয় লিখুন"))} placeholder={t(w("For example: a question about blood pressure", "যেমন: রক্তচাপ নিয়ে প্রশ্ন"))} value={own} onChange={event => setOwn(event.target.value)} />
        <p className="small muted" role="status" style={{ marginTop: ".4rem" }}>{n(own.length)}/{n(200)}
          {own.length >= 200 && <> · {t(w("Topic is full (200 characters).", "বিষয় ভরে গেছে (২০০ অক্ষর)।"))}</>}</p></>}
      <div id={`${id}-block-4`}>{blockLine(4)}</div>{nav(nextButton(4))}</>,
    5: <>{title(w("What is shared, and for how long?", "কী শেয়ার হবে, কতক্ষণ?"), w("The safest choices are already set. Change any of them if you want.", "সবচেয়ে নিরাপদটা বেছে রাখা আছে। চাইলে যেকোনোটা বদলান।"))}
      <div className="defaults">
        <div className="drow"><span className="pi"><Icon name="file" /></span><div><b>{t(w("Health records: ", "স্বাস্থ্য নথি: "))}{chosenCount ? t(w(`${chosenCount} chosen`, `${n(chosenCount)}টি বাছা`)) : t(w("none", "কিছুই না"))}</b><small>{t(canReceiveRecords ? w("If you tick nothing, only your message goes", "টিক না দিলে শুধু আপনার বার্তা যায়") : w("This recipient can receive messages only.", "এই প্রাপক শুধু বার্তা পেতে পারেন।"))}</small></div>
          {canReceiveRecords && <button type="button" className="link" aria-expanded={edit === "rec"} onClick={() => setEdit(e => e === "rec" ? null : "rec")}>{t(edit === "rec" ? w("Done", "ঠিক আছে") : w("Change", "বদলান"))}</button>}</div>
        {canReceiveRecords && edit === "rec" && <div className="drow-edit">
          {recordsState === "loading" ? <p className="small muted" role="status">{t(w("Loading your records…", "আপনার নথি আনা হচ্ছে…"))}</p>
            : recordsState === "failed" ? <div className="note e"><Icon name="alert" size="sm" /><span>
                {t(w("Your records could not be loaded — this does not mean you have none. You can still send only your message, or try again.",
                  "আপনার নথি আনা যায়নি — তার মানে এই নয় যে নথি নেই। শুধু বার্তা পাঠাতে পারেন, বা আবার চেষ্টা করুন।"))}
                <span className="row" style={{ marginTop: ".6rem" }}>
                  <button type="button" className="btn s" onClick={loadRecords}><Icon name="refresh" size="sm" />{t(w("Try again", "আবার চেষ্টা করুন"))}</button></span></span></div>
            : records.length ? <RecordPicker records={records} selection={selection} onChange={setSelection} />
            : <p className="small muted">{t(w("No shareable records in your account yet.", "আপনার অ্যাকাউন্টে এখনও শেয়ারযোগ্য কোনো নথি নেই।"))}</p>}
        </div>}
        {chosenCount > 20 && <p className="note e" role="alert" style={{ margin: "0 1.2rem 1rem" }}><Icon name="alert" size="sm" /><span>
          {t(w(`You chose ${chosenCount} records. One request can include at most 20 — untick ${chosenCount - 20} or more.`,
            `আপনি ${n(chosenCount)}টি নথি বেছেছেন। এক অনুরোধে সর্বোচ্চ ২০টি যায় — আরও ${n(chosenCount - 20)}টি বা তার বেশি বাদ দিন।`))}</span></p>}
        {recordsState === "failed" && edit !== "rec" && <p className="note w" role="status" style={{ margin: "0 1.2rem 1rem" }}><Icon name="alert" size="sm" /><span>
          {t(w("Records could not be loaded. That does not mean you have none — open “Change” to try again, or send only your message.",
            "নথি আনা যায়নি। তার মানে নথি নেই এমন নয় — “বদলান” খুলে আবার চেষ্টা করুন, বা শুধু বার্তা পাঠান।"))}</span></p>}
        <div className="drow"><span className="pi"><Icon name="clock" /></span><div><b>{t(w("They can see it for: ", "দেখতে পারবেন: "))}{durationLabel}</b><small>{t(w("You can stop it yourself before then", "তার আগেই আপনি নিজে বন্ধ করতে পারবেন"))}</small></div>
          <button type="button" className="link" aria-expanded={edit === "dur"} onClick={() => setEdit(e => e === "dur" ? null : "dur")}>{t(edit === "dur" ? w("Done", "ঠিক আছে") : w("Change", "বদলান"))}</button></div>
        {edit === "dur" && <div className="drow-edit"><div className="chips">{DURATIONS.map(d => <button type="button" className="chip" key={d.hours} aria-pressed={hours === d.hours} onClick={() => setHours(d.hours)}>{t(d.label)}</button>)}</div></div>}
        <div className="drow"><span className="pi"><Icon name="chat" /></span><div><b>{t(replies ? w("They can reply", "উনি উত্তর দিতে পারবেন") : w("They can only read", "উনি শুধু পড়বেন"))}</b><small>{t(w("Turn off and they can only read", "বন্ধ করলে উনি শুধু পড়তে পারবেন"))}</small></div>
          <label className="switchrow"><span className="sr">{t(w("They can reply", "উত্তর দিতে পারবেন"))}</span><input type="checkbox" aria-label={t(w("They can reply", "উত্তর দিতে পারবেন"))} checked={replies} onChange={event => setReplies(event.target.checked)} /><span className="sw" /></label></div>
        <div className="drow"><span className="pi"><Icon name="access" /></span><div><b>{t(w("Support needs: ", "বিশেষ সুবিধা: "))}{needWords.length ? needWords.join(", ") : t(w("none asked", "কিছু চাননি"))}</b><small>{t(w("For example written answers, an interpreter, plain language", "যেমন লিখে উত্তর, দোভাষী, সহজ ভাষা"))}</small></div>
          <button type="button" className="link" aria-expanded={edit === "need"} onClick={() => setEdit(e => e === "need" ? null : "need")}>{t(edit === "need" ? w("Done", "ঠিক আছে") : w("Add", "যোগ করুন"))}</button></div>
        {edit === "need" && <div className="drow-edit"><div className="chips">{accommodationKeys.map(k => <button type="button" className="chip" key={k} aria-pressed={needs.includes(k)} onClick={() => setNeeds(list => list.includes(k) ? list.filter(x => x !== k) : [...list, k])}>{t(accommodations[k])}</button>)}</div></div>}
      </div>
      <p className="note q" style={{ marginTop: "1rem" }}><Icon name="lock" size="sm" /><span>{t(w("Never shared: your ", "কখনোই শেয়ার হয় না: আপনার "))}{t(NEVER)}।</span></p>
      <div id={`${id}-block-5`}>{blockLine(5)}</div>
      {nav(<button type="button" className="btn p lg" disabled={Boolean(blockFor(5))} aria-describedby={blockFor(5) ? `${id}-block-5` : undefined}
        onClick={() => next(5)}>{t(w("Check it", "দেখে নিন"))} <Icon name="arrowr" size="sm" /></button>)}</>,
    6: <>{title(
        person ? w(`What ${person.displayName} will get`, `${person.displayName} যা পাবেন`)
          : w("What your chosen recipient will get", "আপনার বাছা প্রাপক যা পাবেন"),
        w("Take one look. It can be read aloud.", "একবার দেখে নিন। চাইলে পড়ে শোনানো হবে।"))}
      <p className="note e" style={{ marginBottom: "1rem" }}><Icon name="alert" size="sm" /><span>
        {t(w("Don't wait for this reply if you feel very unwell. ", "খুব খারাপ লাগলে এই উত্তরের অপেক্ষা করবেন না। "))}
        <a className="link" href="tel:999">{t(w("Call 999 now", "এখনই ৯৯৯-এ কল করুন"))}</a>
        {t(w(". This is a demo recipient, not a real clinician or emergency service.",
          "। এটি ডেমো প্রাপক, আসল চিকিৎসক বা জরুরি সেবা নন।"))}</span></p>
      {!person && !frozen && <p className="note w" role="alert" style={{ marginBottom: "1rem" }}><Icon name="alert" size="sm" /><span>
        {t(w("No recipient is chosen right now, so this cannot be sent yet. ", "এখন কোনো প্রাপক বাছা নেই, তাই এখন পাঠানো যাবে না। "))}
        <button type="button" className="link" onClick={() => go(4)}>{t(w("Choose a person", "একজনকে বাছুন"))}</button></span></p>}
      <div className="bubble-wrap"><div className="bubble-to"><span className="av">{(person?.displayName ?? "•").replace(/^ডা\.\s*|^Dr\.?\s*/u, "").charAt(0)}</span>
        <span>{t(w("To: ", "প্রাপক: "))}<b style={{ color: "var(--ink)" }}>{person?.displayName ?? t(w("your chosen recipient", "আপনার বাছা প্রাপক"))}</b> · {t(w("Demo account", "ডেমো অ্যাকাউন্ট"))}</span><span className="grow" />
        <ReadAloudButton text={message} language={language === "en" ? "en" : "bn"} compact sensitive /></div>
        <div className="bubble">{message}</div>
        <div className="bubble-meta">{concerns.filter(c => !droppedConcerns.includes(c)).map(c => <span className="tag n" key={c}>{t(copy.concerns[c])}</span>)}{onset && !droppedOnset && <span className="tag n"><Icon name="clock" size="sm" />{t(copy.onset[onset])}</span>}</div>
        {(droppedConcerns.length > 0 || droppedOnset) && <p className="note w" role="status" style={{ marginTop: ".6rem" }}><Icon name="alert" size="sm" /><span>{t(w(
          `The topic line is full, so these will not be sent: ${[...droppedConcerns.map(c => t(copy.concerns[c])), ...(droppedOnset && onset ? [t(copy.onset[onset])] : [])].join(", ")}. Shorten the topic or add them to your message if they matter.`,
          `বিষয়ের লাইন ভরে গেছে, তাই এগুলো পাঠানো হবে না: ${[...droppedConcerns.map(c => t(copy.concerns[c])), ...(droppedOnset && onset ? [t(copy.onset[onset])] : [])].join(", ")}। দরকার হলে বিষয় ছোট করুন, বা বার্তায় লিখে দিন।`))}</span></p>}
        <dl className="facts">
          <div><dt>{t(w("Topic line, exactly as sent", "বিষয়ের লাইন, ঠিক যেভাবে যাবে"))}</dt><dd>{exactPurpose}</dd></div>
          <div><dt>{t(w("How to answer", "উত্তরের উপায়"))}</dt><dd>{method && t(METHODS.find(m => m.key === method)!.title)}</dd></div>
          {method === "call" && <div><dt>{t(w("Callback number", "কলব্যাক নম্বর"))}</dt>
            <dd><span dir="ltr">{phoneResult.valid ? phoneResult.canonical : phone}</span>
              {callTimeLabel && <> · {callTimeLabel}</>}</dd></div>}
          <div><dt>{t(w("Records shared", "শেয়ার করা নথি"))}</dt>
            <dd>{frozenRecords
              ? frozenRecords.length ? t(w(`${frozenRecords.length} record(s) in the exact request being retried`, `আবার চেষ্টা করা অনুরোধে ${n(frozenRecords.length)}টি নথি`)) : t(w("None", "নেই"))
              : !canReceiveRecords && chosenCount
                ? t(w("None will be sent — this recipient can receive messages only, so chosen records are left out.", "কিছুই পাঠানো হবে না — এই প্রাপক শুধু বার্তা পেতে পারেন, তাই বাছা নথি বাদ যাবে।"))
              : recordsState === "loading" && chosenCount
                ? t(w("Still loading your records — the exact list is not known yet.", "নথি এখনও আনা হচ্ছে — ঠিক তালিকা এখনও জানা নেই।"))
              : recordsState === "failed" && chosenCount
                ? t(w("Your records could not be loaded, so chosen records cannot be confirmed here.", "নথি আনা যায়নি, তাই বাছা নথি এখানে নিশ্চিত করা যাচ্ছে না।"))
              : chosenRecords.length
                ? chosenRecords.map(item => plainRecordTitle(item.record, language === "en" ? "en" : "bn")).join(", ")
                : t(w("None", "নেই"))}</dd></div>
          <div><dt>{t(w("Permission lasts", "অনুমতির মেয়াদ"))}</dt><dd>{durationLabel}</dd></div>
          <div><dt>{t(w("Can reply", "উত্তর দিতে পারবেন"))}</dt><dd>{t(replies ? w("Yes", "হ্যাঁ") : w("No", "না"))}</dd></div>
          <div><dt>{t(w("Support needs", "বিশেষ সুবিধা"))}</dt><dd>{needWords.join(", ") || t(w("None", "নেই"))}</dd></div></dl>
        <div className="row" style={{ marginTop: ".8rem" }}><button type="button" className="link" disabled={reviewingSubmission} onClick={() => go(2)}><Icon name="pen" size="sm" />{t(w("Change message", "বার্তা বদলান"))}</button><button type="button" className="link" disabled={reviewingSubmission} onClick={() => go(5)}>{t(w("Change sharing", "শেয়ার বদলান"))}</button></div></div>
      {method === "call" && demoCallLine}
      <p className="note q" style={{ marginTop: "1rem" }}><Icon name="info" size="sm" /><span>
        <b>{t(w("After you send: ", "পাঠানোর পর: "))}</b>
        {t(w("the request goes to the demo recipient's list. When they open it or reply, the status page will show it. A reply is not promised, and this is not emergency care.",
          "অনুরোধটি ডেমো প্রাপকের তালিকায় যাবে। উনি খুললে বা উত্তর দিলে অবস্থার পাতায় তা দেখা যাবে। উত্তরের নিশ্চয়তা নেই, আর এটি জরুরি সেবা নয়।"))}</span></p>
      <label className="confirm"><input type="checkbox" checked={ok} disabled={reviewingSubmission} onChange={event => { setOk(event.target.checked); if (event.target.checked) setErr(""); }} />
        <span>{person
          ? t(w(`I have checked it. Send only this to ${person.displayName}.`, `আমি দেখে নিয়েছি। শুধু এটুকুই ${person.displayName}-এর কাছে পাঠান।`))
          : t(w("I have checked it. Send only this to my chosen recipient.", "আমি দেখে নিয়েছি। শুধু এটুকুই আমার বাছা প্রাপকের কাছে পাঠান।"))}</span></label>
      {err === "ok" && errLine(w("Tick the box above before sending.", "পাঠানোর আগে উপরের বাক্সে টিক দিন।"))}
      {!ok && send !== "busy" && <p className="small muted" role="status" style={{ marginTop: ".6rem" }}>
        {t(w("Tick the box above, then Send will work.", "উপরের বাক্সে টিক দিন, তারপর পাঠান বোতাম কাজ করবে।"))}</p>}
      <div id={`${id}-block-6`}>{blockLine(6)}</div>
      {send === "unconfirmed" && <p className="note w" role="status" style={{ marginTop: "1rem" }}><Icon name="alert" size="sm" /><span><b>{t(w("Not confirmed.", "নিশ্চিত হওয়া যায়নি।"))}</b> {t(w("We can't tell if the request was saved. Your draft is still here. Review and retry the same request in this tab to avoid sending it twice.", "অনুরোধ সংরক্ষিত হয়েছে কি না জানা যাচ্ছে না। খসড়া এখানেই আছে। দুবার পাঠানো এড়াতে এই ট্যাবেই দেখে একই অনুরোধ আবার চেষ্টা করুন।"))}</span></p>}
      {send === "offline" && <p className="note w" role="status" style={{ marginTop: "1rem" }}><Icon name="wifix" size="sm" /><span><b>{t(w("Not sent.", "পাঠানো যায়নি।"))}</b> {t(w("No internet. Your text is still here.", "ইন্টারনেট নেই। আপনার লেখা এখানেই আছে।"))}</span></p>}
      {send === "rejected" && <p className="note e" role="alert" style={{ marginTop: "1rem" }}><Icon name="alert" size="sm" /><span><b>{t(w("Not sent.", "পাঠানো হয়নি।"))}</b> {t(w("The request was refused. Check the details and try again.", "অনুরোধটি গ্রহণ করা হয়নি। তথ্য দেখে আবার চেষ্টা করুন।"))}</span></p>}
      {nav(<button type="button" className="btn p lg"
        disabled={!ok || send === "busy" || Boolean(blockFor(6)) || (!person && !frozen)}
        onClick={() => void submit()}><Icon name="send" size="sm" />
        {t(send === "busy" ? w("Sending…", "পাঠানো হচ্ছে…") : send === "unconfirmed" ? w("Retry the same request", "একই অনুরোধ আবার চেষ্টা করুন") : w("Send", "পাঠান"))}</button>)}</>,
  };

  if (sentId) {
    return <CareFrame layout="focus">
      <NetworkStatus message={t(translations.shonket.offline.care)} />
      <div className="area">
        {title(w("Your request was sent", "আপনার অনুরোধ পাঠানো হয়েছে"),
          w("Here is what happens next, in plain words.", "এরপর যা হবে, সহজ ভাষায়।"))}
        <p className="note q"><Icon name="check" size="sm" /><span>
          {t(w("It went to the demo recipient's list — not to a real clinician, and no real call is placed from this demo. When the recipient opens it or replies, you will see it on the status page. A reply is not promised.",
            "এটি ডেমো প্রাপকের তালিকায় গেছে — আসল চিকিৎসকের কাছে নয়, আর এই ডেমো থেকে আসল কলও করা হয় না। প্রাপক খুললে বা উত্তর দিলে অবস্থার পাতায় তা দেখতে পাবেন। উত্তরের নিশ্চয়তা নেই।"))}</span></p>
        <p className="note e" style={{ marginTop: "1rem" }}><Icon name="alert" size="sm" /><span>
          {t(w("If you feel very unwell, don't wait for a reply. ", "খুব খারাপ লাগলে উত্তরের অপেক্ষা করবেন না। "))}
          <a className="link" href="tel:999">{t(w("Call 999 now", "এখনই ৯৯৯-এ কল করুন"))}</a></span></p>
        <div className="row" style={{ marginTop: "1.6rem" }}>
          <Link className="btn p lg" href={`/app/care/status?id=${encodeURIComponent(sentId)}`}>
            {t(w("See the status", "অবস্থা দেখুন"))} <Icon name="arrowr" size="sm" /></Link>
          <Link className="btn g" href="/app/care">{t(w("Back to Shonket help", "সংকেতের সাহায্যে ফিরুন"))}</Link>
        </div>
      </div>
    </CareFrame>;
  }

  return <CareFrame layout="focus">
    <NetworkStatus message={t(translations.shonket.offline.care)} />
    {!draftReady ? <p role="status">{t(w("Opening the form…", "ফর্ম খোলা হচ্ছে…"))}</p>
      : resumeDraft ? <div className="area">
          {title(w("You have an unfinished draft", "আপনার একটি অসমাপ্ত লেখা আছে"),
            w("It was kept on this device, under your account. Nothing was sent.", "এটি এই ডিভাইসে, আপনার অ্যাকাউন্টের জন্য রাখা ছিল। কিছুই পাঠানো হয়নি।"))}
          {resumeDraft.message.trim() && <div className="bubble-wrap" style={{ marginBottom: "1rem" }}>
            <div className="bubble">{resumeDraft.message}</div></div>}
          <div className="row">
            <button type="button" className="btn p lg" onClick={resume}>{t(w("Continue where I left off", "যেখানে থেমেছিলাম, সেখান থেকে চালাই"))}</button>
            {confirmDiscard
              ? <><span>{t(w("Delete this draft? It cannot be brought back.", "এই খসড়া মুছবেন? আর ফেরানো যাবে না।"))}</span>
                  <button type="button" className="btn dl" onClick={() => void discardResume()}>{t(w("Yes, delete it", "হ্যাঁ, মুছুন"))}</button>
                  <button type="button" className="btn g" onClick={() => setConfirmDiscard(false)}>{t(w("Keep it", "রেখে দিন"))}</button></>
              : <button type="button" className="btn g" onClick={() => setConfirmDiscard(true)}>
                  {t(w("Delete it and start new", "মুছে নতুন করে শুরু করি"))}</button>}
          </div>
          <p className="safe-line"><Icon name="alert" size="sm" />{t(w("If you feel very unwell, don't wait: ", "খুব খারাপ লাগলে অপেক্ষা করবেন না: "))}<a className="link" href="tel:999">{t(w("Call 999", "৯৯৯-এ কল করুন"))}</a></p>
        </div>
      : <>
        {pendingLeave && <div className="note w" role="alertdialog" aria-label={t(w("Leave this form?", "এই ফর্ম ছেড়ে যাবেন?"))} style={{ marginBottom: "1.2rem" }}>
          <Icon name="alert" size="sm" /><span><b>{t(w("Leave before sending?", "পাঠানোর আগেই ছেড়ে যাবেন?"))}</b>{" "}
            {t(w("Nothing has been sent. Your draft stays on this device, under your account, and this page will offer to continue it when you come back.",
              "কিছুই পাঠানো হয়নি। খসড়া এই ডিভাইসে, আপনার অ্যাকাউন্টের জন্য থাকবে — ফিরে এলে এই পাতা সেখান থেকে চালাতে বলবে।"))}
            <span className="row" style={{ marginTop: ".6rem" }}>
              <button type="button" className="btn s" onClick={() => { const target = pendingLeave; setPendingLeave(null); router.push(target); }}>
                {t(w("Leave, keep my draft", "ছেড়ে যাই, খসড়া থাকুক"))}</button>
              <button type="button" className="btn g" onClick={() => setPendingLeave(null)}>
                {t(w("Stay and finish", "থাকি, শেষ করি"))}</button>
            </span></span></div>}
        {(draftProblem === "corrupt" || draftProblem === "expired") && <p className="note w" role="status" style={{ marginBottom: "1.2rem" }}><Icon name="alert" size="sm" /><span>{t(draftProblem === "corrupt"
          ? w("Your earlier saved writing on this device could not be read, so it was set aside (and will be deleted within 7 days). Nothing was sent. Please write it again.",
              "এই ডিভাইসে আগের রাখা লেখা পড়া যায়নি, তাই তা আলাদা করে রাখা হয়েছে (৭ দিনের মধ্যে মুছে যাবে)। কিছুই পাঠানো হয়নি। আবার লিখুন।")
          : w("Your earlier draft on this device was older than 30 days, so it was deleted. Nothing was sent.",
              "এই ডিভাইসে আগের খসড়া ৩০ দিনের বেশি পুরোনো ছিল, তাই মুছে ফেলা হয়েছে। কিছুই পাঠানো হয়নি।"))}</span></p>}
        {notice && step !== 2 && <p className="note q" role="status" style={{ marginBottom: "1.2rem" }}><Icon name="info" size="sm" /><span>{notice}</span></p>}
        <div className="flow-top"><div className="prog" aria-hidden="true">{STEPS.map((s, i) => <i key={s.en} className={i < step ? "on" : ""} />)}</div>
          <span className="stepn">{t(w(`Step ${step}/6 · `, `ধাপ ${n(step)}/৬ · `))}{t(STEPS[step - 1])}</span></div>
        <div key={step} className="area">{screens[step]}</div></>}
  </CareFrame>;
}
