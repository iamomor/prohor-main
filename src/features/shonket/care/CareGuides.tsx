"use client";
// "Danger signs" (WHO PCPNC source-linked content, unchanged) and "Get ready" (contact, care circle, plan on this phone).
import { useEffect, useState } from "react";
import Link from "next/link";
import { ReadAloudButton } from "@/features/adapt";
import { NetworkStatus } from "@/components/pwa/NetworkStatus";
import { useLanguage } from "@/i18n/use-language";
import { translations } from "@/i18n/translations";
import { PLAN_DRAFT_KEY, bloodGroups, buildWatchPlan, clearWatchPlan, hasSavedPlan, parsePlanDraft, planFieldsEqual, planFieldsFromWatch, planPrintLines, planWouldErase, saveWatch, serializePlanDraft, validatePlanFields, type PlanFields } from "../first-24h";
import styles from "../shonket.module.css";
import { SOURCE, topicContent, type TopicGroup } from "../topic-content";
import { ContactBlock, CareFrame, MotherRail, bnDigits, w } from "./CareFrame";
import { Icon, type IconName } from "./Icon";
import { motherSheet, useMyRequests, useReadiness } from "./mother-shared";

const TOPICS: { key: keyof typeof topicContent; title: { en: string; bn: string } }[] = [
  { key: "pregnancy", title: w("Pregnancy", "গর্ভাবস্থা") }, { key: "labour-and-childbirth", title: w("Labour", "প্রসব বেদনা") },
  { key: "postpartum", title: w("After birth", "প্রসবের পর") }, { key: "perinatal-mental-health", title: w("Mood", "মনের অবস্থা") },
];
const SEV: Record<TopicGroup["urgency"], { cls: string; icon: IconName }> = { now: { cls: "now", icon: "alert" }, soon: { cls: "soon", icon: "clock" }, plan: { cls: "talk", icon: "chat" } };

export function SignGroups({ groups }: { groups: TopicGroup[] }) {
  const { t } = useLanguage();
  return <>{groups.map(g => <section key={g.id} className={`sev ${SEV[g.urgency].cls}`}><h3><Icon name={SEV[g.urgency].icon} />{t(g.title)}</h3>
    <ul>{g.items.map(item => <li key={item.en}>{t(item)}</li>)}</ul><p className="cite">{t(w("Source: ", "সূত্র: "))}<a className="underline" lang="en" href={SOURCE.url}>{g.cite}</a></p></section>)}</>;
}

export function DangerSigns({ account, name, initialTopic }: { account: string; name: string; initialTopic?: string }) {
  const { language, t } = useLanguage();
  const ready = useReadiness();
  const { items, error: requestsError } = useMyRequests(account);
  const [topic, setTopic] = useState<keyof typeof topicContent>(TOPICS.some(x => x.key === initialTopic) ? initialTopic as keyof typeof topicContent : "pregnancy");
  const content = topicContent[topic];
  const spoken = content.groups.map(g => `${t(g.title)} ${g.items.map(item => t(item)).join("। ")}`).join(" ");
  const sheet = motherSheet(name, items?.length ?? 0, ready.count, language);
  if (items === null) sheet.here[0] = { ...sheet.here[0], sub: requestsError ? w("Could not load", "আনা যায়নি") : w("Loading…", "আনা হচ্ছে…") };
  return <CareFrame rail={<MotherRail open={null} />} sheet={sheet}>
    <NetworkStatus message={t(translations.shonket.offline.care)} />
    <h1 className="h-l" id="h1" tabIndex={-1}>{t(w("What to do for which sign", "কোন লক্ষণে কী করবেন"))}</h1>
    <p className="lead">{t(w("Choose a topic to see the signs and when the source recommends getting help.", "লক্ষণগুলো আর কখন সাহায্য নিতে বলা হয়েছে দেখতে একটি বিষয় বাছুন।"))}</p>
    <div className="topicbar" role="group" aria-label={t(w("Which time", "কোন সময়ের লক্ষণ"))}>
      {TOPICS.map(x => <button type="button" key={x.key} className="chip" aria-pressed={topic === x.key} onClick={() => setTopic(x.key)}>{t(x.title)}</button>)}
      <span className="grow" /><ReadAloudButton text={spoken} language={language === "en" ? "en" : "bn"} compact /></div>
    <p className="muted" style={{ margin: "-.6rem 0 1.2rem" }}>{t(content.intro)}</p>
    <SignGroups groups={content.groups} />
    <div className="trust"><span><Icon name="book" size="sm" /><a href={SOURCE.url} target="_blank" rel="noopener noreferrer">{t(w("From the WHO PCPNC guide", "WHO PCPNC নির্দেশিকা থেকে"))}</a></span>
      <span><Icon name="info" size="sm" />{t(w("Clinical review still pending", "চিকিৎসকীয় যাচাই এখনও বাকি"))}</span>
      <span><Icon name="pen" size="sm" />{t(w("Bangla text is a prototype translation", "বাংলা লেখা প্রোটোটাইপের অনুবাদ"))}</span></div>
    <div className="row" style={{ marginTop: "2rem" }}><a className="btn d lg" href="tel:999"><Icon name="phone" size="sm" />{t(w("Call 999", "৯৯৯-এ কল করুন"))}</a>
      <Link className="btn s lg" href="/app/care/new"><Icon name="chat" size="sm" />{t(w("Ask a person", "একজন মানুষকে জিজ্ঞাসা করুন"))}</Link></div>
  </CareFrame>;
}

function Step({ n, ok, counted = true, title, sub, open, children }: { n: number; ok: boolean; counted?: boolean; title: string; sub: string; open?: boolean; children: React.ReactNode }) {
  const { language } = useLanguage();
  return <details className="step" open={open}><summary><span className={`num${counted && ok ? " ok" : ""}`}>{counted && ok ? <Icon name="check" size="sm" /> : counted ? bnDigits(n, language) : <Icon name="users" size="sm" />}</span>
    <div><b>{title}</b><small>{sub}</small></div><Icon name="chevr" /></summary><div className="inner">{children}</div></details>;
}

export function GetReady({ account, name }: { account: string; name: string }) {
  const { language, t } = useLanguage();
  const { contact, watch, steps, count } = useReadiness();
  const { items, error: requestsError } = useMyRequests(account);
  // Draft-null pattern (like FirstDayWatch): fields hydrate from the saved watch once it
  // loads, instead of capturing the empty server snapshot in useState initializers.
  const [draft, setDraft] = useState<PlanFields | null>(null);
  const [note, setNote] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const savedFields = planFieldsFromWatch(watch);
  const fields = draft ?? savedFields;
  const dirty = draft !== null && !planFieldsEqual(draft, savedFields);
  const phoneBad = fields.driverPhone.trim() !== "" && validatePlanFields(fields) === "phone";
  // Restore an unsaved edit left on this phone; a draft equal to the saved plan is stale.
  useEffect(() => {
    let restored: PlanFields | null = null;
    try { restored = parsePlanDraft(localStorage.getItem(PLAN_DRAFT_KEY)); } catch { /* private mode */ }
    if (restored) void Promise.resolve().then(() => setDraft(current => current ?? restored));
  }, []);
  useEffect(() => {
    if (draft !== null && planFieldsEqual(draft, savedFields)) {
      try { localStorage.removeItem(PLAN_DRAFT_KEY); } catch { /* private mode */ }
      void Promise.resolve().then(() => setDraft(current => (current !== null && planFieldsEqual(current, savedFields) ? null : current)));
    }
    // savedFields is rebuilt each render; compare by value through its fields.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draft, savedFields.facility, savedFields.driver, savedFields.driverPhone, savedFields.donor, savedFields.group]);
  function edit(patch: Partial<PlanFields>) {
    const next = { ...fields, ...patch };
    setDraft(next);
    setNote(null);
    setConfirmClear(false);
    try { localStorage.setItem(PLAN_DRAFT_KEY, serializePlanDraft(next)); } catch { /* private mode: draft stays in memory */ }
  }
  function finishSave(next: ReturnType<typeof buildWatchPlan>, okText: string) {
    if (!saveWatch(next)) { setNote({ kind: "error", text: t(w("Could not save on this phone. Your saved plan is unchanged.", "এই ফোনে রাখা গেল না। আগের পরিকল্পনা আগের মতোই আছে।")) }); return; }
    try { localStorage.removeItem(PLAN_DRAFT_KEY); } catch { /* private mode */ }
    setDraft(null);
    setConfirmClear(false);
    setNote({ kind: "ok", text: okText });
  }
  function save() {
    const problem = validatePlanFields(fields);
    if (problem === "phone") { setNote({ kind: "error", text: t(w("Check the phone number. Bangla or English digits both work, for example 01711000000 or +8801711000000.", "ফোন নম্বরটি দেখুন। বাংলা বা ইংরেজি সংখ্যা দুটোই চলবে, যেমন ০১৭১১০০০০০০ বা +8801711000000।")) }); return; }
    if (problem === "phone-without-driver") { setNote({ kind: "error", text: t(w("Write the name of the person who takes you, or clear their phone number.", "কে নিয়ে যাবেন তাঁর নাম লিখুন, অথবা ফোন নম্বরটি মুছে দিন।")) }); return; }
    if (problem === "group-without-donor") { setNote({ kind: "error", text: t(w("Write the blood donor's name, or set the blood group back to “Not known”.", "রক্তদাতার নাম লিখুন, অথবা রক্তের গ্রুপ আবার “জানা নেই” করুন।")) }); return; }
    const next = buildWatchPlan(watch, fields);
    if (problem === "empty" || planWouldErase(watch, next)) {
      if (!hasSavedPlan(watch)) { setNote({ kind: "error", text: t(w("Nothing to save yet. Write where you will go, who takes you, or who gives blood first.", "এখনও রাখার মতো কিছু নেই। আগে কোথায় যাবেন, কে নিয়ে যাবেন, বা কে রক্ত দেবেন লিখুন।")) }); return; }
      // An empty form must never silently destroy the saved plan.
      setConfirmClear(true);
      setNote({ kind: "error", text: t(w("The form is empty, so nothing was saved. Your saved plan is still here. Clearing it cannot be undone.", "ঘরগুলো খালি, তাই কিছু রাখা হয়নি। আগের পরিকল্পনা এখনও আছে। মুছে ফেললে আর ফেরানো যাবে না।")) });
      return;
    }
    finishSave(next, t(w("Saved on this phone.", "এই ফোনে রাখা হয়েছে।")));
  }
  function clearPlan() {
    finishSave(clearWatchPlan(watch),
      t(w("Plan cleared from this phone.", "পরিকল্পনা এই ফোন থেকে মুছে ফেলা হয়েছে।")));
  }
  const n = (value: number) => bnDigits(value, language);
  const printLabels = {
    facility: t(w("Where to go", "কোথায় যাবেন")), driver: t(w("Who takes you", "কে নিয়ে যাবেন")),
    donor: t(w("Who gives blood", "কে রক্ত দেবেন")), contact: t(w("Emergency contact", "জরুরি যোগাযোগ")),
    none: t(w("No plan saved on this phone yet.", "এই ফোনে এখনও কোনো পরিকল্পনা রাখা হয়নি।")),
  };
  const sheet = motherSheet(name, items?.length ?? 0, count, language);
  if (items === null) sheet.here[0] = { ...sheet.here[0], sub: requestsError ? w("Could not load", "আনা যায়নি") : w("Loading…", "আনা হচ্ছে…") };
  return <CareFrame rail={<MotherRail open={null} />} sheet={sheet}>
    <section className={styles.planPrint} aria-hidden="true">
      <h2>{t(w("Emergency plan — keep with the family", "জরুরি পরিকল্পনা — পরিবারের কাছে রাখুন"))}</h2>
      <ul>{planPrintLines(watch, contact.kind === "ready" ? contact : null).map((line, i) =>
        <li key={i}>{line.label === "none" ? printLabels.none : <><b>{printLabels[line.label]}:</b> {line.value}</>}</li>)}</ul>
      <p className={styles.planPrintUrgent}>{t(w("Emergency: call 999. Health advice: 16263.", "জরুরি অবস্থায় ৯৯৯-এ কল করুন। স্বাস্থ্য পরামর্শ: ১৬২৬৩।"))}</p>
    </section>
    <div className={styles.planNoPrint}>
    <h1 className="h-l" id="h1" tabIndex={-1}>{t(w("Be ready in advance", "আগে থেকে তৈরি থাকুন"))}</h1>
    <div className="readyhead"><span className="ring" style={{ ["--p" as string]: Math.round(count / 3 * 100) }}><b>{n(count)}/{n(3)}</b></span>
      <p className="lead" style={{ margin: 0 }}>{t(w("In the moment there is no time to think. Set these three up once and show your family.", "দরকারের মুহূর্তে ভাবার সময় থাকে না। এই তিনটা একবার ঠিক করে রাখুন, পরিবারকেও দেখিয়ে রাখুন।"))}</p></div>
    <Step n={1} ok={steps[0]} open={!steps[0]} title={t(w("Emergency contact", "জরুরি যোগাযোগ"))} sub={contact.kind === "ready" ? t(w(`${contact.name} · call or text in one tap`, `${contact.name} · এক চাপে কল বা মেসেজ`)) : t(w("Not saved yet", "এখনও রাখা হয়নি"))}>
      {contact.kind === "none" ? <><p className="muted">{t(w("Once saved, you can call or text in one tap from here and from the urgent panel.", "রাখলে এখান থেকে আর জরুরি প্যানেল থেকে এক চাপে কল বা মেসেজ করতে পারবেন।"))}</p>
        <div><Link className="btn p" href="/app/account"><Icon name="plus" size="sm" />{t(w("Add in your account", "অ্যাকাউন্টে যোগ করুন"))}</Link></div></> : <ContactBlock contact={contact} />}
    </Step>
    <Step n={2} ok={steps[1]} open={steps[0] && !steps[1]} title={t(w("Where to go and who takes you", "কোথায় যাবেন, কে নিয়ে যাবেন"))}
      sub={steps[1] ? t(w(`${watch.facilityName} · ${watch.transport?.name}`, `${watch.facilityName} · ${watch.transport?.name}`)) : t(w("Not decided yet", "এখনও ঠিক হয়নি"))}>
      <div className="formgrid">
        <label className="f">{t(w("Where you will go", "কোথায় যাবেন"))}<input className="inp" maxLength={120} value={fields.facility} onChange={e => edit({ facility: e.target.value })} placeholder={t(w("For example: Upazila Health Complex", "যেমন: উপজেলা স্বাস্থ্য কমপ্লেক্স"))} /></label>
        <label className="f">{t(w("Who takes you", "কে নিয়ে যাবেন"))}<input className="inp" maxLength={60} value={fields.driver} onChange={e => edit({ driver: e.target.value })} placeholder={t(w("Name", "নাম"))} /></label>
        <label className="f">{t(w("Their phone (optional)", "তাঁর ফোন (চাইলে)"))}<input className="inp" type="tel" inputMode="tel" value={fields.driverPhone} onChange={e => edit({ driverPhone: e.target.value })} aria-invalid={phoneBad} aria-describedby={phoneBad ? "sk-phE" : "sk-phH"} placeholder={t(w("01711000000", "০১৭১১০০০০০০"))} /></label>
      </div>
      <p className="small muted" id="sk-phH">{t(w("Bangla or English digits both work. Example: 01711000000 or +8801711000000.", "বাংলা বা ইংরেজি সংখ্যা দুটোই চলবে। যেমন: ০১৭১১০০০০০০ বা +8801711000000।"))}</p>
      {phoneBad && <p className="err" id="sk-phE"><Icon name="alert" size="sm" />{t(w("Check the phone number. Use digits only, 6 to 15, with an optional + first.", "ফোন নম্বরটি দেখুন। শুধু সংখ্যা লিখুন, ৬ থেকে ১৫টি, শুরুতে চাইলে +।"))}</p>}
      <div><Link className="link" href="/app/poth">{t(w("Find a facility in Poth", "পথ-এ সেবাকেন্দ্র খুঁজুন"))} <Icon name="arrowr" size="sm" /></Link></div>
    </Step>
    <Step n={3} ok={steps[2]} open={steps[0] && steps[1] && !steps[2]} title={t(w("Who gives blood", "কে রক্ত দেবেন"))}
      sub={steps[2] ? t(w(`${watch.donors[0].name}${watch.donors[0].group ? ` · ${watch.donors[0].group}` : ""}`, `${watch.donors[0].name}${watch.donors[0].group ? ` · ${watch.donors[0].group}` : ""}`)) : t(w("Not confirmed yet", "এখনও নিশ্চিত হয়নি"))}>
      <div className="formgrid">
        <label className="f">{t(w("Who gives blood", "কে রক্ত দেবেন"))}<input className="inp" maxLength={60} value={fields.donor} onChange={e => edit({ donor: e.target.value })} placeholder={t(w("Name", "নাম"))} /></label>
        <label className="f">{t(w("Blood group, as they told you", "রক্তের গ্রুপ, তাঁরা যেমন বলেছেন"))}<select className="inp" value={fields.group} onChange={e => edit({ group: e.target.value })}><option value="">{t(w("Not known", "জানা নেই"))}</option>{bloodGroups.map(g => <option key={g}>{g}</option>)}</select></label>
      </div>
    </Step>
    <Step n={0} ok={false} counted={false} title={t(w("My care circle", "আমার কেয়ার সার্কেল"))} sub={t(w("Driver, blood donor, night helper or health worker · not counted in the three above", "গাড়িচালক, রক্তদাতা, রাতের সহায়ক বা স্বাস্থ্যকর্মী · উপরের তিনটায় ধরা হয়নি"))}>
      <p className="muted">{t(w("Each person sees only what their role needs, until the date you choose.", "প্রত্যেকে শুধু নিজের ভূমিকার জিনিস দেখবেন, আপনার বাছা তারিখ পর্যন্ত।"))}</p>
      <p className="note q"><Icon name="lock" size="sm" /><span>{t(w("Never shared in any role: diary, conversations with Barta, reports and documents, letters for the baby.", "কোনো ভূমিকাতেই কখনও শেয়ার হয় না: ডায়েরি, বার্তার সঙ্গে কথোপকথন, রিপোর্ট ও নথি, বাবুর জন্য চিঠি।"))}</span></p>
      <div><Link className="btn p" href="/app/bondhon"><Icon name="users" size="sm" />{t(w("Manage in Bondhon", "বন্ধনে পরিচালনা করুন"))}</Link><Link className="btn s" href="/app/account#supporters">{t(w("Share a first-day safety card", "প্রথম দিনের নিরাপত্তা কার্ড শেয়ার করুন"))}</Link></div>
    </Step>
    {dirty && <p className="note w" role="status"><Icon name="pen" size="sm" /><span>{t(w("Not saved yet. This edit is kept on this phone until you press Save.", "এখনও রাখা হয়নি। রাখুন না চাপা পর্যন্ত এই বদল এই ফোনেই থাকবে।"))}</span></p>}
    {note && <p className={note.kind === "error" ? "err" : "small muted"} role={note.kind === "error" ? "alert" : "status"}>{note.kind === "error" && <Icon name="alert" size="sm" />}{note.text}</p>}
    {confirmClear
      ? <div className="row"><button type="button" className="btn d" onClick={clearPlan}>{t(w("Yes, clear my saved plan", "হ্যাঁ, আগের পরিকল্পনা মুছুন"))}</button>
          <button type="button" className="btn s" onClick={() => { setConfirmClear(false); setNote(null); }}>{t(w("Keep my plan", "পরিকল্পনা রেখে দিন"))}</button></div>
      : <div className="row"><button type="button" className="btn p" onClick={save}>{t(w("Save · on this phone only", "রাখুন · শুধু এই ফোনে"))}</button>
          {hasSavedPlan(watch) && <button type="button" className="btn g" onClick={() => { setConfirmClear(true); setNote({ kind: "error", text: t(w("Clearing the saved plan cannot be undone.", "পরিকল্পনা মুছে ফেললে আর ফেরানো যাবে না।")) }); }}>{t(w("Clear saved plan", "পরিকল্পনা মুছুন"))}</button>}</div>}
    <div className="row" style={{ marginTop: "1.4rem" }}><Link className="btn s" href="/app/safety/first-24-hours"><Icon name="baby" size="sm" />{t(w("First 24 hours page", "প্রথম ২৪ ঘণ্টার পাতা"))}</Link>
      <button type="button" className="btn g" onClick={() => requestAnimationFrame(() => window.print())}><Icon name="printer" size="sm" />{t(w("Print for family", "পরিবারের জন্য প্রিন্ট"))}</button></div>
    <p className="small muted">{t(w("Print shows the saved plan. Save first if you changed anything.", "প্রিন্টে রাখা পরিকল্পনাই আসবে। কিছু বদলে থাকলে আগে রাখুন।"))}</p>
    </div>
  </CareFrame>;
}
