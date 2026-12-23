"use client";
// "Tell a person": one question per screen, six steps. Saves a coordinated request (recipient, purpose,
// permission window, records, replies), so the chosen doctor or health worker can acknowledge and reply.
import { useEffect, useId, useMemo, useRef, useState } from "react";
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
import { composePurpose } from "./care-data";
import { readFlowDraft, saveFlowDraft, type CareFlowDraft } from "./care-flow-draft";

type Method = "text" | "aac" | "call";
type Concern = (typeof shonketConcernTypes)[number];
type Onset = (typeof shonketOnsetValues)[number];
type RecordOption = z.infer<typeof availableRecordSchema>;
const copy = translations.shonket.values;
const METHODS: { key: Method; icon: IconName; title: { en: string; bn: string }; sub: { en: string; bn: string } }[] = [
  { key: "text", icon: "pen", title: w("I'll write it", "লিখে জানাব"), sub: w("Easiest. Writing always works.", "সবচেয়ে সহজ। লেখা সবসময় কাজ করে।") },
  { key: "aac", icon: "img", title: w("Talking board", "কথা বলার বোর্ড"), sub: w("Picture and sentence board — when speaking or writing is hard.", "ছবি ও বাক্য দিয়ে কথা বলুন — কথা বলা বা লেখা কঠিন হলে।") },
  { key: "call", icon: "phone", title: w("I'd like them to call me", "আমাকে ফোন করুক, এটা চাই"), sub: w("Only your preference is shared. This demo places no calls.", "শুধু পছন্দ জানানো হবে। এই ডেমো কল করে না।") },
];
const SHORTCUTS = [w("I need help.", "আমার সাহায্য দরকার।"), w("I can't talk right now.", "আমি এখন কথা বলতে পারছি না।"), w("Please contact me.", "দয়া করে আমার সঙ্গে যোগাযোগ করুন।")];
const PURPOSES = [w("Prepare for a visit", "সাক্ষাতের প্রস্তুতি"), w("After the birth", "প্রসবের পরের সেবা"), w("Feeding my baby", "শিশুকে খাওয়ানো"), w("Access needs", "প্রবেশ ও সুবিধার চাহিদা")];
const STEPS = [w("How", "কীভাবে"), w("What to say", "কী বলবেন"), w("A little detail", "একটু বিস্তারিত"), w("To whom", "কাকে"), w("What is shared", "কী শেয়ার"), w("Check and send", "দেখে পাঠান")];
const NEVER = w("diary, conversations with Barta, reports and documents, letters for the baby", "ডায়েরি, বার্তার সঙ্গে কথোপকথন, রিপোর্ট ও নথি, বাবুর জন্য চিঠি");

export function CareFlow({ account, initialMessage = "" }: { account: string; initialMessage?: string }) {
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
  const [recipients, setRecipients] = useState<z.infer<typeof careRecipientsSchema> | null>(null);
  const [recipientsFailed, setRecipientsFailed] = useState(false);
  const [to, setTo] = useState<string | null>(null);
  const [purpose, setPurpose] = useState<string>(PURPOSES[0].en);
  const [own, setOwn] = useState("");
  const [records, setRecords] = useState<RecordOption[]>([]);
  const [selection, setSelection] = useState<Record<string, string[]>>({});
  const [hours, setHours] = useState(24);
  const [replies, setReplies] = useState(true);
  const [needs, setNeeds] = useState<Accommodation[]>([]);
  const [edit, setEdit] = useState<"rec" | "dur" | "need" | null>(null);
  const [ok, setOk] = useState(false);
  const [err, setErr] = useState<"" | "method" | "msg" | "to" | "own" | "ok">("");
  const [send, setSend] = useState<"idle" | "busy" | "unconfirmed" | "rejected" | "offline">("idle");
  const retry = useRef<CareFlowDraft["retry"]>(null);
  const [draftReady, setDraftReady] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const messageInput = useRef<HTMLTextAreaElement>(null);
  const first = useRef(true);

  const draft = useMemo(() => ({ step, method, message, heldAac, concerns, onset, to, purpose, own, selection, hours, replies, needs }),
    [step, method, message, heldAac, concerns, onset, to, purpose, own, selection, hours, replies, needs]);
  useEffect(() => {
    const timer = window.setTimeout(() => {
      const restored = readFlowDraft(account);
      if (restored) {
        setStep(restored.retry ? 6 : restored.step); setMethod(restored.method); setMessage(restored.message);
        setHeldAac(restored.heldAac); setConcerns(restored.concerns); setOnset(restored.onset); setTo(restored.to);
        setPurpose(restored.purpose); setOwn(restored.own); setSelection(restored.selection);
        setHours(restored.hours); setReplies(restored.replies); setNeeds(restored.needs);
        retry.current = restored.retry;
        if (restored.retry) setSend("unconfirmed");
      }
      setDraftReady(true);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [account]);
  useEffect(() => {
    if (draftReady) saveFlowDraft(account, { ...draft, retry: retry.current });
  }, [account, draft, draftReady]);
  useEffect(() => { if (first.current) { first.current = false; return; } window.scrollTo({ top: 0 }); heading.current?.focus({ preventScroll: true }); }, [step]);
  useEffect(() => { updateCareRequestDraft({ message, method: method ?? "text" }); }, [message, method]);
  useEffect(() => {
    const controller = new AbortController();
    careFetch("/api/care-recipients", careRecipientsSchema, account, { signal: controller.signal })
      .then(list => { setRecipients(list); setRecipientsFailed(false); })
      .catch(() => { if (!controller.signal.aborted) setRecipientsFailed(true); });
    careFetch("/api/care-records", z.array(availableRecordSchema).max(100), account, { signal: controller.signal })
      .then(setRecords).catch(() => undefined); // records are optional; the request works without them
    return () => controller.abort();
  }, [account]);

  const purposeLabel = (en: string) => { const found = PURPOSES.find(p => p.en === en); return found ? t(found) : en; };
  const topic = purpose === "own" ? own.trim() : purposeLabel(purpose);
  const person = recipients?.find(r => r.id === to);
  const canReceiveRecords = person?.canReceiveRecords !== false;
  const chosenRecords = (canReceiveRecords ? records : []).filter(item => selection[`${item.record.type}/${item.record.id}`]?.length);
  const durationLabel = t(DURATIONS.find(d => d.hours === hours)?.label ?? DURATIONS[1].label);
  const needWords = needs.map(key => t(accommodations[key]));

  function next(from: number) {
    if (from === 1 && !method) return setErr("method");
    if (from === 2 && !message.trim()) { setErr("msg"); messageInput.current?.focus(); return; }
    if (from === 4) {
      if (!recipients || recipientsFailed) return;
      if (!to) return setErr("to");
      if (purpose === "own" && !own.trim()) return setErr("own");
    }
    setErr(""); setEdit(null); setStep(from + 1);
  }
  function go(target: number) { setErr(""); setEdit(null); setOk(false); setStep(target); }
  function addText(text: string) {
    const merged = `${message.trimEnd()} ${text}`.trim();
    if (merged.length > 1000) { setHeldAac(text); return; }
    setMessage(merged); setErr("");
  }

  async function submit() {
    if (!ok) return setErr("ok");
    if (send === "busy" || !method || !to) return;
    if (!navigator.onLine) return setSend(retry.current ? "unconfirmed" : "offline");
    if (!retry.current) {
      const body = createSupportRequestRequestSchema.safeParse({
        recipientUserId: to, message: message.trim(), method, consentGrantIds: [], reviewConfirmed: true,
        purpose: composePurpose(topic || purposeLabel(PURPOSES[0].en), concerns.map(c => t(copy.concerns[c])), onset ? t(copy.onset[onset]) : null, t(w("Since", "কবে থেকে"))),
        coordination: { termsVersion: bondhonTermsVersion, expiresAt: expiryAt(hours, new Date().getTime()), allowReplies: replies, language, accommodations: needs,
          records: chosenRecords.map(item => shareableRecordSchema.parse({ type: item.record.type, id: item.record.id, fields: selection[`${item.record.type}/${item.record.id}`] })) },
      });
      if (!body.success) { setSend("rejected"); return; }
      retry.current = { key: crypto.randomUUID(), body: body.data };
    }
    saveFlowDraft(account, { ...draft, retry: retry.current });
    setSend("busy");
    try {
      const saved = await careFetch("/api/care-requests", supportRequestSchema, account, { post: true, key: retry.current.key, body: retry.current.body });
      retry.current = null;
      saveFlowDraft(account, null);
      rememberRequestId(saved.id);
      updateCareRequestDraft({ message: "", method: "text" });
      router.push(`/app/care/status?id=${encodeURIComponent(saved.id)}`);
    } catch (cause) {
      // 4xx: the server refused this request, nothing saved. Otherwise we cannot know; keep the same retry key.
      if (cause instanceof CareError && cause.status < 500 && cause.status !== 409) { retry.current = null; saveFlowDraft(account, { ...draft, retry: null }); setOk(false); setSend("rejected"); }
      else setSend("unconfirmed");
    }
  }

  const errLine = (text: { en: string; bn: string }) => <p className="err" role="alert"><Icon name="alert" size="sm" />{t(text)}</p>;
  const nextButton = (from: number, label = w("Next step", "পরের ধাপ")) =>
    <button type="button" className="btn p lg" onClick={() => next(from)}>{t(label)} <Icon name="arrowr" size="sm" /></button>;
  const reviewingSubmission = step === 6 && (send === "busy" || send === "unconfirmed");
  const nav = (primary: React.ReactNode, skip = false) => <>
    <div className="flow-nav">
      {step > 1 ? <button type="button" className="btn g" disabled={reviewingSubmission} onClick={() => go(step - 1)}><Icon name="arrowl" size="sm" />{t(w("Previous step", "আগের ধাপ"))}</button>
        : <button type="button" className="btn g" onClick={() => { saveFlowDraft(account, null); updateCareRequestDraft({ message: "", method: "text" }); router.push("/app/care"); }}>{t(w("Cancel", "বাতিল"))}</button>}
      <div className="row">{skip && <button type="button" className="btn g" onClick={() => go(step + 1)}>{t(w("Skip", "এড়িয়ে যান"))}</button>}{primary}</div>
    </div>
    <p className="safe-line"><Icon name="alert" size="sm" />{t(w("If you feel very unwell, don't wait: ", "খুব খারাপ লাগলে অপেক্ষা করবেন না: "))}<a className="link" href="tel:999">{t(w("Call 999", "৯৯৯-এ কল করুন"))}</a></p>
  </>;
  const choice = (name: string, checked: boolean, onPick: () => void, lead: React.ReactNode, title: string, sub: string, key: string) =>
    <label className="choice" key={key}><input type="radio" name={`${id}-${name}`} checked={checked} onChange={onPick} />{lead}<span><b>{title}</b><small>{sub}</small></span><span className="tick"><Icon name="check" size="sm" /></span></label>;
  const title = (text: { en: string; bn: string }, help: { en: string; bn: string }) => <>
    <h1 className="q-title" id={`${id}-h`} ref={heading} tabIndex={-1}>{t(text)}</h1><p className="q-help">{t(help)}</p></>;

  const screens: Record<number, React.ReactNode> = {
    1: <>{title(w("How do you want to tell them?", "কীভাবে জানাতে চান?"), w("Whatever is easiest for you. You can change it later.", "যেটা আপনার জন্য সহজ। পরে বদলাতে পারবেন।"))}
      <div className="choices" role="radiogroup" aria-labelledby={`${id}-h`}>{METHODS.map(m => choice("m", method === m.key, () => { setMethod(m.key); setErr(""); }, <span className="pi"><Icon name={m.icon} /></span>, t(m.title), t(m.sub), m.key))}</div>
      {err === "method" && errLine(w("Choose one way.", "একটি উপায় বেছে নিন।"))}{nav(nextButton(1))}</>,
    2: <>{title(w("What do you want to say?", "কী বলতে চান?"), w("In your own words, as it comes. Don't worry about spelling.", "নিজের ভাষায়, যেমন মনে আসে। বানান নিয়ে চিন্তা করবেন না।"))}
      {method === "aac" && <div style={{ marginBottom: "1rem" }}><p className="small muted" style={{ marginBottom: ".5rem" }}>{t(w("Tap to add to your message", "চাপলে বার্তায় যোগ হবে"))}</p>
        <div className="chips">{SHORTCUTS.map(s => <button type="button" className="chip" key={s.en} onClick={() => addText(t(s))}><Icon name="plus" size="sm" />{t(s)}</button>)}</div>
        <div style={{ marginTop: ".8rem" }}><AACComposer onInsert={addText} targetLabel={t(w("Insert into message", "বার্তায় যুক্ত করুন"))} /></div></div>}
      {heldAac && <HeldAacText text={heldAac} value={message} maxLength={1000} lang={language === "en" ? "en" : "bn"} onDismiss={() => setHeldAac("")} onAdd={value => { setMessage(value.replace("\n\n", " ")); setHeldAac(""); }} />}
      <div className="composer"><label className="sr" htmlFor={`${id}-msg`}>{t(w("Your message", "আপনার বার্তা"))}</label>
        <textarea ref={messageInput} id={`${id}-msg`} maxLength={1000} value={message} aria-invalid={err === "msg"} aria-describedby={`${id}-count`}
          placeholder={t(w("For example: headache since morning, my vision is blurry.", "যেমন: সকাল থেকে মাথাব্যথা, চোখে ঝাপসা দেখছি।"))}
          onChange={event => { setMessage(event.target.value); if (err === "msg") setErr(""); }} />
        <div className="tools">{method !== "aac" && SHORTCUTS.slice(0, 2).map(s => <button type="button" className="tool" key={s.en} onClick={() => addText(t(s))}><Icon name="plus" size="sm" />{t(s)}</button>)}
          <button type="button" className="tool" aria-pressed={dict} aria-expanded={dict} onClick={() => setDict(v => !v)}><Icon name="mic" size="sm" />{t(w("Speak to write", "বলে লিখুন"))}</button>
          <span className="grow" /><span className="count" id={`${id}-count`}>{n(message.length)}/{n("1,000")}</span></div></div>
      {dict && <div className="dict"><VoiceDictationButton language={language === "en" ? "en" : "bn"} value={message} maxLength={1000} hideCounter onChange={value => { setMessage(value); setErr(""); }} />
        <p className="small muted">{t(w("Speaking is optional. You can always type.", "বলা ঐচ্ছিক। আপনি সবসময় লিখতে পারেন।"))}</p></div>}
      {err === "msg" && errLine(w("Write something between 1 and 1,000 characters.", "১ থেকে ১,০০০ অক্ষরের মধ্যে কিছু লিখুন।"))}{nav(nextButton(2))}</>,
    3: <>{title(w("Can you add a little detail?", "একটু বিস্তারিত বলবেন?"), w("Optional. It helps the provider understand faster. This is not a diagnosis.", "ঐচ্ছিক। এতে সেবাদাতা দ্রুত বুঝতে পারেন। এটা রোগ নির্ণয় নয়।"))}
      <p style={{ fontWeight: 600, marginBottom: ".6rem" }}>{t(w("What worries you?", "কী নিয়ে চিন্তা?"))} <span className="muted small">{t(w(`Choose any · ${concerns.length}/9`, `একাধিক বাছা যায় · ${n(concerns.length)}/৯`))}</span></p>
      <div className="chips">{shonketConcernTypes.map(c => <button type="button" className="chip" key={c} aria-pressed={concerns.includes(c)} onClick={() => setConcerns(list => list.includes(c) ? list.filter(x => x !== c) : [...list, c])}>{t(copy.concerns[c])}</button>)}</div>
      <p style={{ fontWeight: 600, margin: "1.6rem 0 .6rem" }}>{t(w("Since when?", "কবে থেকে?"))} <span className="muted small">{t(w("Not used to judge urgency", "গুরুত্ব বিচারে এটা ব্যবহার হয় না"))}</span></p>
      <div className="chips">{shonketOnsetValues.map(o => <button type="button" className="chip" key={o} aria-pressed={onset === o} onClick={() => setOnset(v => v === o ? null : o)}>{t(copy.onset[o])}</button>)}</div>
      {nav(nextButton(3), true)}</>,
    4: <>{title(w("Who should get it?", "কাকে পাঠাবেন?"), w("Demo providers checked by an admin. Not real clinicians or emergency services.", "অ্যাডমিনের যাচাই করা ডেমো সেবাদাতা। আসল চিকিৎসক বা জরুরি সেবা নন।"))}
      {recipientsFailed ? <p className="note e"><Icon name="alert" size="sm" /><span>{t(w("The list of recipients is not available. Try again a little later. If it is urgent, call 999.", "প্রাপকের তালিকা পাওয়া যাচ্ছে না। একটু পরে আবার চেষ্টা করুন। জরুরি হলে ৯৯৯-এ কল করুন।"))}</span></p>
        : recipients === null ? <p className="muted" role="status">{t(w("Loading recipients…", "প্রাপকের তালিকা আনা হচ্ছে…"))}</p>
        : recipients.length === 0 ? <p className="note w"><Icon name="info" size="sm" /><span>{t(w("No recipient is available right now.", "এই মুহূর্তে কোনো প্রাপক নেই।"))}</span></p>
        : <div className="choices" role="radiogroup" aria-labelledby={`${id}-h`}>{recipients.map(r => choice("to", to === r.id, () => { setTo(r.id); setErr(""); },
          <span className="av">{r.displayName.replace(/^ডা\.\s*|^Dr\.?\s*/u, "").charAt(0)}</span>, r.displayName, t(w("Demo account", "ডেমো অ্যাকাউন্ট")), r.id))}</div>}
      {err === "to" && errLine(w("Choose one person.", "একজনকে বেছে নিন।"))}
      <p style={{ fontWeight: 600, margin: "1.8rem 0 .6rem" }}>{t(w("About what?", "কী বিষয়ে?"))}</p>
      <div className="chips">{PURPOSES.map(p => <button type="button" className="chip" key={p.en} aria-pressed={purpose === p.en} onClick={() => setPurpose(p.en)}>{t(p)}</button>)}
        <button type="button" className="chip" aria-pressed={purpose === "own"} onClick={() => setPurpose("own")}><Icon name="pen" size="sm" />{t(w("I'll write it", "নিজে লিখব"))}</button></div>
      {purpose === "own" && <input className="inp" style={{ marginTop: ".7rem" }} maxLength={200} aria-label={t(w("Write the topic", "বিষয় লিখুন"))} placeholder={t(w("For example: a question about blood pressure", "যেমন: রক্তচাপ নিয়ে প্রশ্ন"))} value={own} onChange={event => { setOwn(event.target.value); setErr(""); }} />}
      {err === "own" && errLine(w("Write the topic in a few words.", "কয়েক শব্দে বিষয়টি লিখুন।"))}
      {nav(nextButton(4))}</>,
    5: <>{title(w("What is shared, and for how long?", "কী শেয়ার হবে, কতক্ষণ?"), w("The safest choices are already set. Change any of them if you want.", "সবচেয়ে নিরাপদটা বেছে রাখা আছে। চাইলে যেকোনোটা বদলান।"))}
      <div className="defaults">
        <div className="drow"><span className="pi"><Icon name="file" /></span><div><b>{t(w("Health records: ", "স্বাস্থ্য নথি: "))}{chosenRecords.length ? t(w(`${chosenRecords.length} chosen`, `${n(chosenRecords.length)}টি বাছা`)) : t(w("none", "কিছুই না"))}</b><small>{t(canReceiveRecords ? w("If you tick nothing, only your message goes", "টিক না দিলে শুধু আপনার বার্তা যায়") : w("This recipient can receive messages only.", "এই প্রাপক শুধু বার্তা পেতে পারেন।"))}</small></div>
          {canReceiveRecords && <button type="button" className="link" aria-expanded={edit === "rec"} onClick={() => setEdit(e => e === "rec" ? null : "rec")}>{t(edit === "rec" ? w("Done", "ঠিক আছে") : w("Change", "বদলান"))}</button>}</div>
        {canReceiveRecords && edit === "rec" && <div className="drow-edit">{records.length ? <RecordPicker records={records} selection={selection} onChange={setSelection} /> : <p className="small muted">{t(w("No shareable records in your account yet.", "আপনার অ্যাকাউন্টে এখনও শেয়ারযোগ্য কোনো নথি নেই।"))}</p>}</div>}
        <div className="drow"><span className="pi"><Icon name="clock" /></span><div><b>{t(w("They can see it for: ", "দেখতে পারবেন: "))}{durationLabel}</b><small>{t(w("You can stop it yourself before then", "তার আগেই আপনি নিজে বন্ধ করতে পারবেন"))}</small></div>
          <button type="button" className="link" aria-expanded={edit === "dur"} onClick={() => setEdit(e => e === "dur" ? null : "dur")}>{t(edit === "dur" ? w("Done", "ঠিক আছে") : w("Change", "বদলান"))}</button></div>
        {edit === "dur" && <div className="drow-edit"><div className="chips">{DURATIONS.map(d => <button type="button" className="chip" key={d.hours} aria-pressed={hours === d.hours} onClick={() => setHours(d.hours)}>{t(d.label)}</button>)}</div></div>}
        <div className="drow"><span className="pi"><Icon name="chat" /></span><div><b>{t(replies ? w("They can reply", "উনি উত্তর দিতে পারবেন") : w("They can only read", "উনি শুধু পড়বেন"))}</b><small>{t(w("Turn off and they can only read", "বন্ধ করলে উনি শুধু পড়তে পারবেন"))}</small></div>
          <label className="switchrow"><span className="sr">{t(w("They can reply", "উত্তর দিতে পারবেন"))}</span><input type="checkbox" checked={replies} onChange={event => setReplies(event.target.checked)} /><span className="sw" /></label></div>
        <div className="drow"><span className="pi"><Icon name="access" /></span><div><b>{t(w("Support needs: ", "বিশেষ সুবিধা: "))}{needWords.length ? needWords.join(", ") : t(w("none asked", "কিছু চাননি"))}</b><small>{t(w("For example written answers, an interpreter, plain language", "যেমন লিখে উত্তর, দোভাষী, সহজ ভাষা"))}</small></div>
          <button type="button" className="link" aria-expanded={edit === "need"} onClick={() => setEdit(e => e === "need" ? null : "need")}>{t(edit === "need" ? w("Done", "ঠিক আছে") : w("Add", "যোগ করুন"))}</button></div>
        {edit === "need" && <div className="drow-edit"><div className="chips">{accommodationKeys.map(k => <button type="button" className="chip" key={k} aria-pressed={needs.includes(k)} onClick={() => setNeeds(list => list.includes(k) ? list.filter(x => x !== k) : [...list, k])}>{t(accommodations[k])}</button>)}</div></div>}
      </div>
      <p className="note q" style={{ marginTop: "1rem" }}><Icon name="lock" size="sm" /><span>{t(w("Never shared: your ", "কখনোই শেয়ার হয় না: আপনার "))}{t(NEVER)}।</span></p>
      {nav(<button type="button" className="btn p lg" onClick={() => go(6)}>{t(w("Check it", "দেখে নিন"))} <Icon name="arrowr" size="sm" /></button>)}</>,
    6: <>{title(w(`What ${person?.displayName ?? "they"} will get`, `${person?.displayName ?? "প্রাপক"} যা পাবেন`), w("Take one look. It can be read aloud.", "একবার দেখে নিন। চাইলে পড়ে শোনানো হবে।"))}
      <div className="bubble-wrap"><div className="bubble-to"><span className="av">{(person?.displayName ?? "•").replace(/^ডা\.\s*|^Dr\.?\s*/u, "").charAt(0)}</span>
        <span>{t(w("To: ", "প্রাপক: "))}<b style={{ color: "var(--ink)" }}>{person?.displayName}</b> · {t(w("Demo account", "ডেমো অ্যাকাউন্ট"))}</span><span className="grow" />
        <ReadAloudButton text={message} language={language === "en" ? "en" : "bn"} compact sensitive /></div>
        <div className="bubble">{message}</div>
        <div className="bubble-meta">{concerns.map(c => <span className="tag n" key={c}>{t(copy.concerns[c])}</span>)}{onset && <span className="tag n"><Icon name="clock" size="sm" />{t(copy.onset[onset])}</span>}</div>
        <dl className="facts"><div><dt>{t(w("About", "বিষয়"))}</dt><dd>{topic}</dd></div><div><dt>{t(w("How to answer", "উত্তরের উপায়"))}</dt><dd>{method && t(METHODS.find(m => m.key === method)!.title)}</dd></div>
          <div><dt>{t(w("Records shared", "শেয়ার করা নথি"))}</dt><dd>{chosenRecords.length ? n(chosenRecords.length) : t(w("None", "নেই"))}</dd></div><div><dt>{t(w("Permission lasts", "অনুমতির মেয়াদ"))}</dt><dd>{durationLabel}</dd></div>
          <div><dt>{t(w("Can reply", "উত্তর দিতে পারবেন"))}</dt><dd>{t(replies ? w("Yes", "হ্যাঁ") : w("No", "না"))}</dd></div><div><dt>{t(w("Support needs", "বিশেষ সুবিধা"))}</dt><dd>{needWords.join(", ") || t(w("None", "নেই"))}</dd></div></dl>
        <div className="row" style={{ marginTop: ".8rem" }}><button type="button" className="link" disabled={reviewingSubmission} onClick={() => go(2)}><Icon name="pen" size="sm" />{t(w("Change message", "বার্তা বদলান"))}</button><button type="button" className="link" disabled={reviewingSubmission} onClick={() => go(5)}>{t(w("Change sharing", "শেয়ার বদলান"))}</button></div></div>
      <label className="confirm"><input type="checkbox" checked={ok} onChange={event => { setOk(event.target.checked); if (event.target.checked) setErr(""); }} />
        <span>{t(w(`I have checked it. Send only this to ${person?.displayName ?? "them"}.`, `আমি দেখে নিয়েছি। শুধু এটুকুই ${person?.displayName ?? "প্রাপক"}-এর কাছে পাঠান।`))}</span></label>
      {err === "ok" && errLine(w("Tick the box above before sending.", "পাঠানোর আগে উপরের বাক্সে টিক দিন।"))}
      {send === "unconfirmed" && <p className="note w" role="status" style={{ marginTop: "1rem" }}><Icon name="alert" size="sm" /><span><b>{t(w("Not confirmed.", "নিশ্চিত হওয়া যায়নি।"))}</b> {t(w("We can't tell if the request was saved. Your draft is still here. Review and retry the same request in this tab to avoid sending it twice.", "অনুরোধ সংরক্ষিত হয়েছে কি না জানা যাচ্ছে না। খসড়া এখানেই আছে। দুবার পাঠানো এড়াতে এই ট্যাবেই দেখে একই অনুরোধ আবার চেষ্টা করুন।"))}</span></p>}
      {send === "offline" && <p className="note w" role="status" style={{ marginTop: "1rem" }}><Icon name="wifix" size="sm" /><span><b>{t(w("Not sent.", "পাঠানো যায়নি।"))}</b> {t(w("No internet. Your text is still here.", "ইন্টারনেট নেই। আপনার লেখা এখানেই আছে।"))}</span></p>}
      {send === "rejected" && <p className="note e" role="alert" style={{ marginTop: "1rem" }}><Icon name="alert" size="sm" /><span><b>{t(w("Not sent.", "পাঠানো হয়নি।"))}</b> {t(w("The request was refused. Check the details and try again.", "অনুরোধটি গ্রহণ করা হয়নি। তথ্য দেখে আবার চেষ্টা করুন।"))}</span></p>}
      {nav(<button type="button" className="btn p lg" aria-disabled={!ok || send === "busy"} onClick={() => void submit()}><Icon name="send" size="sm" />
        {t(send === "busy" ? w("Sending…", "পাঠানো হচ্ছে…") : send === "unconfirmed" ? w("Retry the same request", "একই অনুরোধ আবার চেষ্টা করুন") : w("Send", "পাঠান"))}</button>)}</>,
  };

  return <CareFrame layout="focus">
    <NetworkStatus message={t(translations.shonket.offline.care)} />
    {!draftReady ? <p role="status">{t(w("Opening the form…", "ফর্ম খোলা হচ্ছে…"))}</p> : <>
    <div className="flow-top"><div className="prog" aria-hidden="true">{STEPS.map((s, i) => <i key={s.en} className={i < step ? "on" : ""} />)}</div>
      <span className="stepn">{t(w(`Step ${step}/6 · `, `ধাপ ${n(step)}/৬ · `))}{t(STEPS[step - 1])}</span></div>
    <div key={step} className="area">{screens[step]}</div></>}
  </CareFrame>;
}
