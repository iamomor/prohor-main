"use client";
// Shonket hub (/app/care): one question first, three clear paths, everything else one tap deeper.
import { useEffect, useState } from "react";
import Link from "next/link";
import { useLanguage } from "@/i18n/use-language";
import { translations } from "@/i18n/translations";
import { NetworkStatus } from "@/components/pwa/NetworkStatus";
import { CapsList, CareFrame, MotherRail, bnDigits, openUrgent, w } from "./care/CareFrame";
import { Icon } from "./care/Icon";
import { isOpen, type CareItem } from "./care/care-data";
import { motherSheet, useFirstDay, useMyRequests, useReadiness } from "./care/mother-shared";
import { dialable } from "./emergency-contact";
import { requestsState } from "./first-24h";

const WELCOME_KEY = "prohor-shonket-welcome-dismissed";
export const statusWords = {
  submitted: w("Sent", "পাঠানো হয়েছে"), delivered: w("Delivered · provider opened", "পৌঁছেছে · সেবাদাতা খুলেছেন"),
  acknowledged: w("Acknowledged", "প্রাপ্তি স্বীকার করা হয়েছে"), responded: w("Provider replied", "সেবাদাতা উত্তর দিয়েছেন"),
  closed: w("Closed · sharing stopped", "বন্ধ · শেয়ার থেমেছে"),
} as const;
const STEP_OF = { submitted: 0, delivered: 1, acknowledged: 2, responded: 3, closed: 3 } as const;

export function whenText(iso: string, lang: "en" | "bn") {
  return new Intl.DateTimeFormat(lang === "bn" ? "bn-BD" : "en-GB", { timeZone: "Asia/Dhaka", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }).format(new Date(iso));
}

function StatusStrip({ item, name }: { item: CareItem; name: string }) {
  const { language, t } = useLanguage();
  const who = name || t(w("Your doctor or health worker", "আপনার সেবাদাতা"));
  const title = item.status === "submitted" ? t(w(`Sent to ${who}`, `${who}-কে পাঠানো হয়েছে`))
    : item.status === "responded" ? t(w(`${who} replied`, `${who} উত্তর দিয়েছেন`))
    : t(w(`${who} opened your message`, `${who} আপনার বার্তা খুলেছেন`));
  return <Link className="status-strip" href={`/app/care/status?id=${encodeURIComponent(item.id)}`}>
    <span className="av" aria-hidden="true">{who.replace(/^ডা\.\s*|^Dr\.?\s*/u, "").charAt(0)}</span>
    <div><b>{title}</b><small>“{item.message}” · {whenText(item.createdAt, language)}</small>
      <div className="dots" aria-hidden="true">{[0, 1, 2].map(i => <i key={i} className={i <= STEP_OF[item.status] ? "on" : ""} />)}</div></div>
    <span className="link">{t(w("See status", "অবস্থা দেখুন"))} <Icon name="arrowr" size="sm" /></span>
  </Link>;
}

function Person({ initial, name, role, phone }: { initial: string; name: string; role: string; phone?: string }) {
  const { t } = useLanguage();
  return <div className="person"><span className="av soft">{initial}</span><div><b>{name}</b><small>{role}</small></div>
    {phone && <a className="btn s" href={`tel:${dialable(phone)}`}><Icon name="phone" size="sm" /><span>{t(w(`Call ${name}`, `${name}কে কল`))}</span></a>}</div>;
}

export function CareHub({ account, name }: { account: string; name: string }) {
  const { language, t } = useLanguage();
  const { items, names, error, partial, reload } = useMyRequests(account);
  const ready = useReadiness();
  const { watch, state } = useFirstDay();
  const [welcome, setWelcome] = useState(false);
  useEffect(() => { void Promise.resolve().then(() => { try { setWelcome(localStorage.getItem(WELCOME_KEY) !== "1"); } catch { setWelcome(true); } }); }, []);
  const n = (value: number) => bnDigits(value, language);
  const list = items ?? [];
  const open = list.find(item => isOpen(item));
  const reqState = requestsState(items, error, partial);
  const fresh = reqState === "ready" && list.length === 0;
  const requestsSub = (withActions: boolean) => reqState === "error" ? t(w("Could not load · check again", "আনা যায়নি · আবার দেখুন"))
    : reqState === "loading" ? t(w("Loading…", "আনা হচ্ছে…"))
    : list.length ? t(w(`${list.length} requests${withActions ? " · see status, stop sharing" : ""}${reqState === "partial" ? " · some could not load" : ""}`, `${n(list.length)}টি অনুরোধ${withActions ? " · অবস্থা দেখুন, শেয়ার থামান" : ""}${reqState === "partial" ? " · কিছু আনা যায়নি" : ""}`))
    : t(w("No requests sent yet", "এখনও কোনো অনুরোধ পাঠাননি"));
  const requestsAlert = reqState === "error"
    ? <p className="note e" role="alert" style={{ flexWrap: "wrap", marginBottom: "1.2rem" }}><Icon name="alert" size="sm" /><span>{t(w("Your requests could not be loaded. They are not lost — check again a little later. If it is urgent, call 999.", "অনুরোধগুলো আনা যায়নি। হারিয়ে যায়নি — একটু পরে আবার দেখুন। জরুরি হলে ৯৯৯-এ কল করুন।"))}</span><button type="button" className="btn s" onClick={reload}><Icon name="refresh" size="sm" />{t(w("Check again", "আবার দেখুন"))}</button></p>
    : reqState === "partial"
      ? <p className="note w" role="status" style={{ flexWrap: "wrap", marginBottom: "1.2rem" }}><Icon name="alert" size="sm" /><span>{t(w("Some requests could not be loaded. Check again later.", "কিছু অনুরোধ আনা যায়নি। পরে আবার দেখুন।"))}</span><button type="button" className="btn s" onClick={reload}><Icon name="refresh" size="sm" />{t(w("Check again", "আবার দেখুন"))}</button></p>
      : null;
  const first = name.split(/\s+/)[0] || name;
  const rail = <MotherRail open={null} />;
  const baseSheet = motherSheet(name, list.length, ready.count, language);
  if (items === null) baseSheet.here[0] = { ...baseSheet.here[0], sub: error ? w("Could not load", "আনা যায়নি") : w("Loading…", "আনা হচ্ছে…") };
  const sheet = { ...baseSheet, children: <CapsList /> };
  const dismiss = () => { setWelcome(false); try { localStorage.setItem(WELCOME_KEY, "1"); } catch { /* private mode */ } };

  if (state.state === "first_day") {
    const birth = watch.birthAt ? new Date(watch.birthAt) : null;
    const next = state.nextCheckin ? new Intl.DateTimeFormat(language === "bn" ? "bn-BD" : "en-GB", { timeZone: "Asia/Dhaka", hour: "numeric", minute: "2-digit" }).format(state.nextCheckin) : null;
    return <CareFrame rail={rail} sheet={sheet}>
      <NetworkStatus message={t(translations.shonket.offline.care)} />
      <h1 className="h-xl" id="h1" tabIndex={-1} style={{ marginBottom: "1.3rem" }}>{t(w(`Congratulations, ${first}. Let's watch the first day together.`, `অভিনন্দন, ${first}। প্রথম দিনটা আমরা একসাথে দেখি।`))}</h1>
      {requestsAlert}
      {open && <StatusStrip item={open} name={(open.recipientId && names[open.recipientId]) || ""} />}
      <section className="watch" aria-labelledby="wt">
        <div className="big" role="img" aria-label={t(w(`About ${state.hoursLeft} hours of the first day left`, `প্রথম দিনের প্রায় ${n(state.hoursLeft)} ঘণ্টা বাকি`))} style={{ background: `conic-gradient(#fff 0 ${Math.round((24 - state.hoursLeft) / 24 * 100)}%,rgba(255,255,255,.2) 0)` }}>
          <div><b>{n(state.hoursLeft)}</b><small>{t(w("hours left", "ঘণ্টা বাকি"))}</small></div></div>
        <div><h2 id="wt">{next ? t(w(`Check the signs next at ${next}`, `পরের বার লক্ষণ দেখুন ${next}-এ`)) : t(w("Check the danger signs often today", "আজ বারবার বিপদচিহ্ন দেখুন"))}</h2>
          <p>{birth && t(w(`Baby was born ${whenText(birth.toISOString(), "en")}. `, `শিশুর জন্ম ${whenText(birth.toISOString(), "bn")}। `))}{t(w("The first 24 hours matter most. If you see any danger sign, call 999 without waiting.", "প্রথম ২৪ ঘণ্টা সবচেয়ে গুরুত্বপূর্ণ। কোনো বিপদচিহ্ন দেখলে দেরি না করে ৯৯৯-এ কল করুন।"))}</p>
          <div className="row"><Link className="btn s" href="/app/safety/first-24-hours"><Icon name="eye" size="sm" />{t(w("Check the signs now", "এখন লক্ষণ দেখুন"))}</Link><a className="btn g" href="tel:999"><Icon name="phone" size="sm" />{t(w("Call 999", "৯৯৯-এ কল"))}</a></div></div>
      </section>
      <div className="sec"><div className="sec-h"><h2 className="h-m">{t(w("Who to call if needed", "দরকার হলে যাঁদের ফোন করবেন"))}</h2><Link className="link" href="/app/care/ready">{t(w("Change", "বদলান"))} <Icon name="arrowr" size="sm" /></Link></div>
        <div className="people">
          {watch.transport && <Person initial={watch.transport.name.charAt(0)} name={watch.transport.name} role={t(w("Will drive", "গাড়ি চালাবেন"))} phone={watch.transport.phone} />}
          {watch.donors.map(d => <Person key={d.name} initial={d.name.charAt(0)} name={d.name} role={t(w("Will give blood", "রক্ত দেবেন")) + (d.group ? ` · ${d.group}` : "")} phone={d.phone} />)}
          {ready.contact.kind === "ready" && <Person initial={ready.contact.name.charAt(0)} name={ready.contact.name} role={t(w("Emergency contact", "জরুরি যোগাযোগ"))} phone={ready.contact.phone} />}
          {watch.facilityName && <div className="person"><span className="av soft"><Icon name="map" size="sm" /></span><div><b>{watch.facilityName}</b><small>{t(w("Where you will go", "যেখানে যাবেন"))}</small></div></div>}
          {!watch.transport && !watch.donors.length && ready.contact.kind !== "ready" && !watch.facilityName && <p className="muted" style={{ padding: ".8rem 0" }}>{t(w("No one saved yet.", "এখনও কাউকে রাখা হয়নি।"))} <Link className="link" href="/app/care/ready">{t(w("Make a plan", "পরিকল্পনা তৈরি করুন"))}</Link></p>}
        </div></div>
      <div className="sec"><h2 className="h-m" style={{ marginBottom: ".9rem" }}>{t(w("Need anything else?", "আর কিছু দরকার?"))}</h2><div className="paths">
        <Link className="path" href="/app/care/new"><span className="pi"><Icon name="chat" size="lg" /></span><div><b>{t(w("I want to tell a person", "একজন মানুষকে জানাতে চাই"))}</b><small>{t(w("Care after birth, feeding or another question", "প্রসবের পরের সেবা, খাওয়ানো বা অন্য প্রশ্ন"))}</small></div><Icon name="chevr" /></Link>
        <Link className="path" href="/app/care/signs?topic=perinatal-mental-health"><span className="pi"><Icon name="heart" size="lg" /></span><div><b>{t(w("I don't feel well in my mind", "মন ভালো নেই"))}</b><small>{t(w("When to talk to a health worker", "কখন স্বাস্থ্যকর্মীর সঙ্গে কথা বলবেন"))}</small></div><Icon name="chevr" /></Link>
        <Link className="path" href="/app/care/requests"><span className="pi"><Icon name="inbox" size="lg" /></span><div><b>{t(w("My requests", "আমার অনুরোধ"))}</b><small>{requestsSub(false)}</small></div><Icon name="chevr" /></Link>
      </div></div>
    </CareFrame>;
  }

  return <CareFrame rail={rail} sheet={sheet}>
    <NetworkStatus message={t(translations.shonket.offline.care)} />
    {fresh && welcome ? <section className="welcome" aria-labelledby="wh">
      <div className="row" style={{ justifyContent: "space-between" }}><h2 className="h-m" id="wh">{t(w(`Welcome, ${first}. Shonket does three things.`, `স্বাগতম, ${first}। সংকেত তিনটি কাজ করে।`))}</h2><button type="button" className="btn g" onClick={dismiss}>{t(w("Got it", "বুঝেছি"))}</button></div>
      <ol><li><span className="pi"><Icon name="chat" /></span><b>{t(w("Tell a person", "একজন মানুষকে জানানো"))}</b>{t(w("In writing, with pictures, or by asking for a call. You check it before it goes.", "লিখে, ছবি দিয়ে বা ফোনের পছন্দ জানিয়ে। পাঠানোর আগে আপনি দেখে নেবেন।"))}</li>
        <li><span className="pi"><Icon name="alert" /></span><b>{t(w("Know the danger signs", "বিপদচিহ্ন চেনা"))}</b>{t(w("When to go to hospital at once, from WHO guidance.", "কখন সঙ্গে সঙ্গে হাসপাতালে যাবেন, WHO নির্দেশিকা থেকে।"))}</li>
        <li><span className="pi"><Icon name="users" /></span><b>{t(w("Get ready in advance", "আগে থেকে তৈরি থাকা"))}</b>{t(w("Who to call, where to go, who takes you.", "কাকে ফোন করবেন, কোথায় যাবেন, কে নিয়ে যাবেন।"))}</li></ol></section>
      : open ? <StatusStrip item={open} name={(open.recipientId && names[open.recipientId]) || ""} /> : null}
    {requestsAlert}
    <div className="ask"><h1 className="h-xl" id="h1" tabIndex={-1}>{t(w(`What do you need now, ${first}?`, `এখন কী দরকার, ${first}?`))}</h1>
      <p className="lead">{t(w("Pick what fits. Nothing goes to anyone until you press Send.", "যেটা মিলে যায় সেটা বেছে নিন। আপনি পাঠান না চাপা পর্যন্ত কিছুই কারও কাছে যায় না।"))}</p></div>
    <p className="quiet-urgent" style={{ margin: "0 0 1.2rem", paddingTop: 0, borderTop: "none" }}><Icon name="alert" size="sm" /><span>{t(w("In an emergency, do not wait for a reply here.", "জরুরি অবস্থায় এখানে উত্তরের অপেক্ষা করবেন না।"))}</span><a className="link" href="tel:999">{t(w("Call 999", "৯৯৯-এ কল করুন"))}</a><span aria-hidden="true">·</span><button type="button" className="link" onClick={openUrgent}>{t(w("Other urgent options", "অন্য জরুরি পথ"))}</button></p>
    <div className="paths">
      <Link className="path-hero" href="/app/care/new"><div><span className="hero-ic"><Icon name="chat" size="lg" /></span>
        <span className="kicker">{t(list.length ? w("Tell someone again", "আবার কাউকে জানাতে") : w("The easiest start", "সবচেয়ে সহজ শুরু"))}</span>
        <h3>{t(w("I want to tell a person", "একজন মানুষকে জানাতে চাই"))}</h3>
        <p>{t(w("Write to a doctor or health worker. You choose what is shared and for how long.", "একজন ডাক্তার বা স্বাস্থ্যকর্মীকে লিখুন। কোন তথ্য যাবে, কতক্ষণ দেখবেন, সব আপনি বাছবেন।"))}</p>
        <div className="meta"><span><Icon name="clock" size="sm" />{t(w("About 2 minutes", "প্রায় ২ মিনিট"))}</span><span><Icon name="lock" size="sm" />{t(w("You check it before sending", "পাঠানোর আগে দেখে নেবেন"))}</span><span className="tag demo">{t(w("Demo providers · not real doctors yet", "ডেমো সেবাদাতা · এখনও আসল ডাক্তার নন"))}</span></div></div>
        <span className="go">{t(w("Start", "শুরু করুন"))} <Icon name="arrowr" size="sm" /></span></Link>
      <Link className="path" href="/app/care/signs"><span className="pi w"><Icon name="alert" size="lg" /></span><div><b>{t(w("I'm worried about a sign", "কোনো লক্ষণ নিয়ে চিন্তা হচ্ছে"))}</b><small>{t(w("Which signs mean go to hospital now, and which mean be seen soon", "কোনটা হলে এখনই হাসপাতালে যাবেন, আর কোনটায় দ্রুত দেখাবেন"))}</small></div><Icon name="chevr" /></Link>
      <Link className="path" href="/app/care/ready"><span className="ring" style={{ ["--p" as string]: Math.round(ready.count / 3 * 100) }}><b>{n(ready.count)}/{n(3)}</b></span>
        <div><b>{t(w("I want to be ready in advance", "আগে থেকে তৈরি থাকতে চাই"))}</b><small>{ready.count === 0 ? t(w("Who to call, where to go, who takes you", "কাকে ফোন করবেন, কোথায় যাবেন, কে নিয়ে যাবেন"))
          : ready.count === 3 ? t(w("All set. Show your family.", "সব ঠিক আছে। পরিবারকে দেখিয়ে রাখুন।"))
          : t(!ready.steps[0] ? w("Still to do: save an emergency contact", "আর বাকি: জরুরি যোগাযোগ রাখুন") : !ready.steps[1] ? w("Still to do: where to go and who drives", "আর বাকি: কোথায় যাবেন, কে নিয়ে যাবেন") : w("One left: confirm a blood donor", "আর একটা বাকি: রক্তদাতা নিশ্চিত করুন"))}</small></div><Icon name="chevr" /></Link>
      <Link className="path" href="/app/care/requests"><span className="pi"><Icon name="inbox" size="lg" /></span><div><b>{t(w("My requests", "আমার অনুরোধ"))}</b><small>{requestsSub(true)}</small></div><Icon name="chevr" /></Link>
    </div>
    <CapsList className="hub-caps" />
  </CareFrame>;
}
