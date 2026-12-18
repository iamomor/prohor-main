"use client";
// "Danger signs" (WHO PCPNC source-linked content, unchanged) and "Get ready" (contact, care circle, plan on this phone).
import { useState } from "react";
import Link from "next/link";
import { ReadAloudButton } from "@/features/adapt";
import { NetworkStatus } from "@/components/pwa/NetworkStatus";
import { useLanguage } from "@/i18n/use-language";
import { translations } from "@/i18n/translations";
import { bloodGroups, cleanPhone, saveWatch, type Helper } from "../first-24h";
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
  const { items } = useMyRequests(account);
  const [topic, setTopic] = useState<keyof typeof topicContent>(TOPICS.some(x => x.key === initialTopic) ? initialTopic as keyof typeof topicContent : "pregnancy");
  const content = topicContent[topic];
  const spoken = content.groups.map(g => `${t(g.title)} ${g.items.map(item => t(item)).join("। ")}`).join(" ");
  return <CareFrame rail={<MotherRail open={null} />} sheet={motherSheet(name, items?.length ?? 0, ready.count, language)}>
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

function Step({ n, ok, title, sub, open, children }: { n: number; ok: boolean; title: string; sub: string; open?: boolean; children: React.ReactNode }) {
  const { language } = useLanguage();
  return <details className="step" open={open}><summary><span className={`num${ok ? " ok" : ""}`}>{ok ? <Icon name="check" size="sm" /> : bnDigits(n, language)}</span>
    <div><b>{title}</b><small>{sub}</small></div><Icon name="chevr" /></summary><div className="inner">{children}</div></details>;
}

export function GetReady({ account, name }: { account: string; name: string }) {
  const { language, t } = useLanguage();
  const { contact, watch, steps, count } = useReadiness();
  const { items } = useMyRequests(account);
  const [facility, setFacility] = useState(watch.facilityName ?? "");
  const [driver, setDriver] = useState(watch.transport?.name ?? "");
  const [driverPhone, setDriverPhone] = useState(watch.transport?.phone ?? "");
  const [donor, setDonor] = useState(watch.donors[0]?.name ?? "");
  const [group, setGroup] = useState<string>(watch.donors[0]?.group ?? "");
  const [note, setNote] = useState("");
  const phoneBad = driverPhone.trim() !== "" && !cleanPhone(driverPhone);
  function save() {
    if (phoneBad) return;
    const transport: Helper | undefined = driver.trim() ? { name: driver.trim(), ...(cleanPhone(driverPhone) ? { phone: cleanPhone(driverPhone) } : {}) } : undefined;
    const donors: Helper[] = donor.trim() ? [{ name: donor.trim(), ...(bloodGroups.includes(group as Helper["group"] & string) ? { group: group as Helper["group"] } : {}) }, ...watch.donors.slice(1)] : watch.donors.slice(1);
    setNote(saveWatch({ ...watch, facilityName: facility.trim() || undefined, transport, donors }) ? t(w("Saved on this phone.", "এই ফোনে রাখা হয়েছে।")) : t(w("Could not save on this phone.", "এই ফোনে রাখা গেল না।")));
  }
  const n = (value: number) => bnDigits(value, language);
  return <CareFrame rail={<MotherRail open={null} />} sheet={motherSheet(name, items?.length ?? 0, count, language)}>
    <h1 className="h-l" id="h1" tabIndex={-1}>{t(w("Be ready in advance", "আগে থেকে তৈরি থাকুন"))}</h1>
    <div className="readyhead"><span className="ring" style={{ ["--p" as string]: Math.round(count / 3 * 100) }}><b>{n(count)}/{n(3)}</b></span>
      <p className="lead" style={{ margin: 0 }}>{t(w("In the moment there is no time to think. Set these three up once and show your family.", "দরকারের মুহূর্তে ভাবার সময় থাকে না। এই তিনটা একবার ঠিক করে রাখুন, পরিবারকেও দেখিয়ে রাখুন।"))}</p></div>
    <Step n={1} ok={steps[0]} open={!steps[0]} title={t(w("Emergency contact", "জরুরি যোগাযোগ"))} sub={contact.kind === "ready" ? t(w(`${contact.name} · call or text in one tap`, `${contact.name} · এক চাপে কল বা মেসেজ`)) : t(w("Not saved yet", "এখনও রাখা হয়নি"))}>
      {contact.kind === "none" ? <><p className="muted">{t(w("Once saved, you can call or text in one tap from here and from the urgent panel.", "রাখলে এখান থেকে আর জরুরি প্যানেল থেকে এক চাপে কল বা মেসেজ করতে পারবেন।"))}</p>
        <div><Link className="btn p" href="/app/account"><Icon name="plus" size="sm" />{t(w("Add in your account", "অ্যাকাউন্টে যোগ করুন"))}</Link></div></> : <ContactBlock contact={contact} />}
    </Step>
    <Step n={2} ok={false} title={t(w("My care circle", "আমার কেয়ার সার্কেল"))} sub={t(w("Driver, blood donor, night helper or health worker", "গাড়িচালক, রক্তদাতা, রাতের সহায়ক বা স্বাস্থ্যকর্মী"))}>
      <p className="muted">{t(w("Each person sees only what their role needs, until the date you choose.", "প্রত্যেকে শুধু নিজের ভূমিকার জিনিস দেখবেন, আপনার বাছা তারিখ পর্যন্ত।"))}</p>
      <p className="note q"><Icon name="lock" size="sm" /><span>{t(w("Never shared in any role: diary, conversations with Barta, reports and documents, letters for the baby.", "কোনো ভূমিকাতেই কখনও শেয়ার হয় না: ডায়েরি, বার্তার সঙ্গে কথোপকথন, রিপোর্ট ও নথি, বাবুর জন্য চিঠি।"))}</span></p>
      <div><Link className="btn p" href="/app/bondhon"><Icon name="users" size="sm" />{t(w("Manage in Bondhon", "বন্ধনে পরিচালনা করুন"))}</Link><Link className="btn s" href="/app/account#supporters">{t(w("Share a first-day safety card", "প্রথম দিনের নিরাপত্তা কার্ড শেয়ার করুন"))}</Link></div>
    </Step>
    <Step n={3} ok={steps[1] && steps[2]} open={steps[0] && !(steps[1] && steps[2])} title={t(w("Where to go, who takes you, who gives blood", "কোথায় যাবেন, কে নিয়ে যাবেন, কে রক্ত দেবেন"))}
      sub={steps[1] && steps[2] ? t(w("All set", "সব ঠিক আছে")) : steps[1] ? t(w("Place and transport set · confirm a blood donor", "সেবাকেন্দ্র আর গাড়ি ঠিক · রক্তদাতা নিশ্চিত করুন")) : t(w("Not decided yet", "এখনও ঠিক হয়নি"))}>
      <div className="formgrid">
        <label className="f">{t(w("Where you will go", "কোথায় যাবেন"))}<input className="inp" maxLength={120} value={facility} onChange={e => setFacility(e.target.value)} placeholder={t(w("For example: Upazila Health Complex", "যেমন: উপজেলা স্বাস্থ্য কমপ্লেক্স"))} /></label>
        <label className="f">{t(w("Who takes you", "কে নিয়ে যাবেন"))}<input className="inp" maxLength={60} value={driver} onChange={e => setDriver(e.target.value)} placeholder={t(w("Name", "নাম"))} /></label>
        <label className="f">{t(w("Their phone (optional)", "তাঁর ফোন (চাইলে)"))}<input className="inp" type="tel" inputMode="tel" value={driverPhone} onChange={e => setDriverPhone(e.target.value)} aria-invalid={phoneBad} aria-describedby={phoneBad ? "sk-phE" : undefined} /></label>
        <label className="f">{t(w("Who gives blood", "কে রক্ত দেবেন"))}<input className="inp" maxLength={60} value={donor} onChange={e => setDonor(e.target.value)} placeholder={t(w("Name", "নাম"))} /></label>
        <label className="f">{t(w("Blood group, as they told you", "রক্তের গ্রুপ, তাঁরা যেমন বলেছেন"))}<select className="inp" value={group} onChange={e => setGroup(e.target.value)}><option value="">{t(w("Not known", "জানা নেই"))}</option>{bloodGroups.map(g => <option key={g}>{g}</option>)}</select></label>
      </div>
      {phoneBad && <p className="err" id="sk-phE"><Icon name="alert" size="sm" />{t(w("Use digits only, 6 to 15, with an optional + first.", "শুধু সংখ্যা লিখুন, ৬ থেকে ১৫টি, শুরুতে চাইলে +।"))}</p>}
      <div className="row"><button type="button" className="btn p" onClick={save}>{t(w("Save · on this phone only", "রাখুন · শুধু এই ফোনে"))}</button><Link className="link" href="/app/poth">{t(w("Find a facility in Poth", "পথ-এ সেবাকেন্দ্র খুঁজুন"))} <Icon name="arrowr" size="sm" /></Link></div>
      {note && <p className="small muted" role="status">{note}</p>}
    </Step>
    <div className="row" style={{ marginTop: "1.4rem" }}><Link className="btn s" href="/app/safety/first-24-hours"><Icon name="baby" size="sm" />{t(w("First 24 hours page", "প্রথম ২৪ ঘণ্টার পাতা"))}</Link>
      <button type="button" className="btn g" onClick={() => window.print()}><Icon name="printer" size="sm" />{t(w("Print for family", "পরিবারের জন্য প্রিন্ট"))}</button></div>
  </CareFrame>;
}
