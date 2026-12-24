"use client";
// Shared Shonket care frame: content grid + right rail, urgent-help drawer, ⋮ sheet (≤1023px), toast.
// Markup and class names follow prototypes/shonket-redesign-prototype.html one to one; styles live in care.css.
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { useLanguage } from "@/i18n/use-language";
import { contactState, dialable, smsHref, type ContactState } from "../emergency-contact";
import { Icon, type IconName } from "./Icon";
import "./care.css";

export const w = (en: string, bn: string) => ({ en, bn });

/** Language persistence guard for every Shonket mother surface.
 * The choice lives in the shared access-preferences store (same key the shell
 * reads); a page restored from the back/forward cache or a stale snapshot can
 * otherwise paint Bangla after she chose EN on the previous page. On mount,
 * focus and pageshow, re-read the stored choice and wake useLanguage if this
 * page disagrees with it. Never writes a new choice of its own. */
export function useLanguageSync() {
  const { language } = useLanguage();
  useEffect(() => {
    const sync = () => {
      try {
        const stored = JSON.parse(localStorage.getItem("prohor-access-preferences-v1") ?? "null") as { language?: unknown } | null;
        const chosen = stored?.language === "en" || stored?.language === "bn" ? stored.language : null;
        if (chosen && chosen !== language) window.dispatchEvent(new CustomEvent("prohor-preferences-change"));
        if (chosen) document.documentElement.lang = chosen;
      } catch { /* storage unavailable: the in-page choice still applies */ }
    };
    sync();
    window.addEventListener("pageshow", sync);
    window.addEventListener("focus", sync);
    return () => { window.removeEventListener("pageshow", sync); window.removeEventListener("focus", sync); };
  }, [language]);
}
export const bnDigits = (value: number | string, lang: "en" | "bn") => lang === "bn" ? String(value).replace(/\d/g, d => "০১২৩৪৫৬৭৮৯"[Number(d)]) : String(value);

/** The saved emergency contact from the mother's own account, plus "add my location" to the SMS. */
export function useEmergencyContact(enabled: boolean) {
  const [contact, setContact] = useState<ContactState>({ kind: "loading" });
  const [tick, setTick] = useState(0);
  // Refetch on focus/return: another tab may have signed in as a different
  // account, and a fetch-once contact would show the previous mother's.
  useEffect(() => {
    const bump = () => { if (!document.hidden) setTick(value => value + 1); };
    window.addEventListener("focus", bump);
    document.addEventListener("visibilitychange", bump);
    return () => { window.removeEventListener("focus", bump); document.removeEventListener("visibilitychange", bump); };
  }, []);
  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    fetch("/auth/account", { cache: "no-store", credentials: "same-origin", signal: controller.signal })
      .then(async response => setContact(contactState(response.status, response.ok ? await response.json() : null)))
      .catch(() => { if (!controller.signal.aborted) setContact({ kind: "failed" }); });
    return () => controller.abort();
  }, [enabled, tick]);
  return contact;
}

export function ContactBlock({ contact }: { contact: ContactState }) {
  const { language, t } = useLanguage();
  const [place, setPlace] = useState<{ kind: "none" | "asking" | "added" | "denied" | "unsupported"; link?: string; at?: number; accuracy?: number }>({ kind: "none" });
  function addLocation(refresh = false) {
    if (place.kind === "asking") return;
    if (!("geolocation" in navigator)) { setPlace({ kind: "unsupported" }); return; }
    setPlace(current => ({ ...current, kind: "asking" }));
    navigator.geolocation.getCurrentPosition(
      position => setPlace({ kind: "added", at: position.timestamp, accuracy: position.coords.accuracy,
        link: `https://maps.google.com/?q=${position.coords.latitude.toFixed(5)},${position.coords.longitude.toFixed(5)}` }),
      () => setPlace(current => current.link ? { ...current, kind: "added" } : { kind: "denied" }),
      // A refresh must be a fresh fix, never the cached one shown as new.
      { enableHighAccuracy: false, timeout: 10000, maximumAge: refresh ? 0 : 120000 },
    );
  }
  const placeWhen = place.at ? new Intl.DateTimeFormat(language === "bn" ? "bn-BD" : "en-GB",
    { timeZone: "Asia/Dhaka", hour: "numeric", minute: "2-digit" }).format(new Date(place.at)) : "";
  if (contact.kind === "loading") return <p className="small muted" role="status">{t(w("Checking your saved contact…", "রাখা যোগাযোগ দেখা হচ্ছে…"))}</p>;
  if (contact.kind === "signed-out")
    return <p className="note w"><Icon name="lock" size="sm" /><span>{t(w("You are not signed in here (maybe another tab signed in as someone else), so your saved contact cannot be shown. Sign in again, or use your phone's contact list.", "এখানে সাইন ইন করা নেই (হয়তো অন্য ট্যাবে অন্য কেউ সাইন ইন করেছেন), তাই রাখা যোগাযোগ দেখানো যাচ্ছে না। আবার সাইন ইন করুন, বা ফোনের কন্টাক্ট তালিকা ব্যবহার করুন।"))}</span></p>;
  if (contact.kind === "failed")
    return <p className="note w"><Icon name="wifix" size="sm" /><span>{t(w("Your saved contact could not be loaded (maybe no internet). Use your phone's contact list.", "রাখা যোগাযোগ আনা যায়নি (হয়তো ইন্টারনেট নেই)। ফোনের কন্টাক্ট তালিকা ব্যবহার করুন।"))}</span></p>;
  if (contact.kind === "invalid")
    return <p className="note w"><Icon name="alert" size="sm" /><span>{t(w("The emergency number saved in your account does not look dialable, so it cannot be called from here. Fix it in your account.", "অ্যাকাউন্টে রাখা জরুরি নম্বরটি ডায়াল করার মতো মনে হচ্ছে না, তাই এখান থেকে কল করা যাবে না। অ্যাকাউন্টে ঠিক করুন।"))} <Link href="/app/account">{t(w("Fix it now", "এখনই ঠিক করুন"))}</Link></span></p>;
  if (contact.kind === "none")
    return <p className="muted small">{t(w("Not saved yet.", "রাখা হয়নি।"))} <Link href="/app/account">{t(w("Add it now", "এখনই যোগ করুন"))}</Link></p>;
  if (contact.kind !== "ready")
    return <p className="muted small" role="status">{t(contact.kind === "loading" ? w("Loading…", "আনা হচ্ছে…") : w("The contact could not be loaded.", "যোগাযোগ আনা যায়নি।"))}</p>;
  const placeNote = place.kind === "added" ? w(`Your location from ${placeWhen}${place.accuracy ? ` (about ${Math.round(place.accuracy)} metres accurate)` : ""} is added to the message. It goes only if you send the message. If you have moved since then, update it.`,
      `${placeWhen}-এর অবস্থান${place.accuracy ? ` (প্রায় ${bnDigits(Math.round(place.accuracy), "bn")} মিটার নির্ভুল)` : ""} মেসেজে যোগ হয়েছে। আপনি মেসেজ পাঠালেই শুধু তা যাবে। এরপর সরে গিয়ে থাকলে হালনাগাদ করুন।`)
    : place.kind === "asking" ? w("Finding your location…", "অবস্থান খোঁজা হচ্ছে…")
    : place.kind === "denied" ? w("Location was not shared. The message still works without it.", "অবস্থান দেওয়া হয়নি। অবস্থান ছাড়াও মেসেজ কাজ করে।")
    : place.kind === "unsupported" ? w("This browser cannot share location.", "এই ব্রাউজার অবস্থান দিতে পারে না।")
    : w("The message says “Please call me as soon as you can.” No health information is included. You send it; PROHOR cannot know if it arrived.", "মেসেজে লেখা থাকবে “যত তাড়াতাড়ি পারো আমাকে ফোন দাও।” স্বাস্থ্যের কোনো তথ্য থাকে না। পাঠাবেন আপনি; পৌঁছাল কি না প্রহর জানে না।");
  return <>
    <div className="person" style={{ border: 0, padding: 0 }}><span className="av soft">{contact.name.charAt(0) || "•"}</span>
      <div><b>{contact.name || t(w("Emergency contact", "জরুরি যোগাযোগ"))}</b><small>{contact.relation ? `${contact.relation} · ` : ""}<span dir="ltr">{contact.phone}</span></small></div></div>
    <div className="row">
      <a className="btn s" href={`tel:${dialable(contact.phone)}`}><Icon name="phone" size="sm" />{t(w("Call", "কল"))}</a>
      <a className="btn s" href={smsHref(contact.phone, place.link)}><Icon name="chat" size="sm" />{t(w("Text", "মেসেজ"))}</a>
      <button type="button" className="btn g" disabled={place.kind === "asking"} onClick={() => addLocation(Boolean(place.link))}><Icon name="map" size="sm" />{t(place.link ? w("Update my location", "আমার অবস্থান হালনাগাদ করুন") : w("Add my location to the text", "মেসেজে আমার অবস্থান যোগ করুন"))}</button>
    </div>
    <p className="small muted" role="status">{t(placeNote)}</p>
  </>;
}

function useDialog(open: boolean, close: () => void, focusSelector: string) {
  const ref = useRef<HTMLDivElement>(null);
  const opener = useRef<Element | null>(null);
  useEffect(() => {
    if (!open) return;
    opener.current = document.activeElement;
    const timer = window.setTimeout(() => ref.current?.querySelector<HTMLElement>(focusSelector)?.focus(), 60);
    const key = (event: KeyboardEvent) => {
      if (event.key === "Escape") close();
      if (event.key !== "Tab" || !ref.current) return;
      const items = [...ref.current.querySelectorAll<HTMLElement>("a[href],button:not([disabled]),input,select,textarea")];
      const first = items[0], last = items[items.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
    };
    document.addEventListener("keydown", key);
    const back = opener.current;
    return () => { window.clearTimeout(timer); document.removeEventListener("keydown", key); (back as HTMLElement | null)?.focus?.(); };
  }, [open, close, focusSelector]);
  return ref;
}

export function UrgentDrawer({ open, onClose, mother }: { open: boolean; onClose: () => void; mother: boolean }) {
  const { t } = useLanguage();
  const ref = useDialog(open, onClose, "[data-close-drawer]");
  const contact = useEmergencyContact(open && mother);
  return <div ref={ref} className={`drawer${open ? " on" : ""}`} role="dialog" aria-modal="true" aria-labelledby="drawerH" hidden={!open}>
    {open && <>
      <div className="dh"><h2 className="h-m" id="drawerH">{t(w("Urgent help", "জরুরি সাহায্য"))}</h2>
        <button type="button" className="btn g" data-close-drawer aria-label={t(w("Close", "বন্ধ করুন"))} onClick={onClose}><Icon name="x" /></button></div>
      <a className="call999" href="tel:999"><b><Icon name="phone" size="lg" />{t(w("Call 999", "৯৯৯-এ কল করুন"))}</b>
        <small>{t(w("National emergency service: police, fire service, ambulance. 24 hours, free from any phone. Your phone's dialer opens and you press call. PROHOR does not place the call or check whether it connected. On a computer, dial from any phone. Calling does not guarantee an ambulance; it is not a separate maternity dispatch service.",
          "জাতীয় জরুরি সেবা: পুলিশ, ফায়ার সার্ভিস, অ্যাম্বুলেন্স। ২৪ ঘণ্টা, যেকোনো ফোন থেকে বিনা খরচে। ফোনের ডায়ালার খুলবে, কল বোতাম আপনিই চাপবেন। প্রহর কল করে না, কল লাগল কি না তা-ও দেখে না। কম্পিউটারে থাকলে যেকোনো ফোন থেকে ডায়াল করুন। কল করলেই অ্যাম্বুলেন্স নিশ্চিত নয়; এটি মাতৃসেবার আলাদা প্রেরণ-সেবা নয়।"))}</small></a>
      <div><div className="person" style={{ border: 0 }}><span className="av soft"><Icon name="hand" size="sm" /></span>
        <div><b>{t(w("16263 · Shastho Batayon", "১৬২৬৩ · স্বাস্থ্য বাতায়ন"))}</b><small>{t(w("Doctor advice and health information. Ambulance information does not mean an ambulance is sent. Calls may cost money.", "চিকিৎসকের পরামর্শ ও স্বাস্থ্যতথ্য। অ্যাম্বুলেন্সের তথ্য মানেই অ্যাম্বুলেন্স পাঠানো নয়। কলের খরচ হতে পারে।"))}</small></div>
        <a className="btn s" href="tel:16263">{t(w("Call", "কল"))}</a></div>
        <p className="small muted">{t(w("PROHOR does not contact these services or send help. Official listings checked 18 November 2026 · ", "প্রহর এসব সেবার সঙ্গে যোগাযোগ করে না বা সেবা পাঠায় না। সরকারি তালিকা দেখা হয়েছে ১৮ নভেম্বর ২০২৬ · "))}
          <a href="https://999.gov.bd/" target="_blank" rel="noopener noreferrer">{t(w("999 official listing", "৯৯৯ সরকারি তালিকা"))}</a> · <a href="https://dghs.gov.bd/" target="_blank" rel="noopener noreferrer">{t(w("Directorate General of Health Services", "স্বাস্থ্য অধিদপ্তর"))}</a></p></div>
      {mother && <div><h3 style={{ fontSize: "1rem", marginBottom: ".6rem" }}>{t(w("Your emergency contact", "আপনার জরুরি যোগাযোগ"))}</h3><ContactBlock contact={contact} /></div>}
      <Link className="person" href="/app/poth" style={{ textDecoration: "none", borderTop: "1px solid var(--line)", borderBottom: 0 }} onClick={onClose}>
        <span className="av soft"><Icon name="map" size="sm" /></span>
        <div><b>{t(w("Nearby facilities in Poth", "পথ-এ কাছের সেবাকেন্দ্র"))}</b><small>{t(w("The list does not confirm that a facility can give emergency care. Call before going if you can.", "তালিকা নিশ্চিত করে না কোনো কেন্দ্র জরুরি চিকিৎসা দিতে পারে। সম্ভব হলে যাওয়ার আগে ফোন করুন।"))}</small></div><Icon name="chevr" size="sm" /></Link>
    </>}
  </div>;
}

export type SheetRow = { href: string; icon: IconName; title: { en: string; bn: string }; sub?: { en: string; bn: string } };
export function MoreSheet({ open, onClose, name, here, linked, settings, children }: {
  open: boolean; onClose: () => void; name: string; here: SheetRow[]; linked: SheetRow[]; settings: SheetRow[]; children?: ReactNode;
}) {
  const { language, setLanguage, t } = useLanguage();
  const ref = useDialog(open, onClose, "[data-sheet-close]");
  const row = (item: SheetRow) => <Link key={item.href + item.title.en} className="rl" href={item.href} onClick={onClose}>
    <span className="ic"><Icon name={item.icon} size="sm" /></span><div><b>{t(item.title)}</b>{item.sub && <small>{t(item.sub)}</small>}</div><Icon name="chevr" size="sm" /></Link>;
  return <div ref={ref} className={`sheet${open ? " on" : ""}`} role="dialog" aria-modal="true" aria-labelledby="sheetH" hidden={!open}>
    {open && <>
      <div className="grab" aria-hidden="true" />
      <div className="row" style={{ justifyContent: "space-between" }}><div className="row"><span className="av">{name.trim().charAt(0).toUpperCase() || "•"}</span>
        <div style={{ lineHeight: 1.3 }}><b id="sheetH">{name}</b><small className="muted" style={{ display: "block", fontSize: ".84rem" }}>{t(w("My account and roles", "আমার অ্যাকাউন্ট ও পরিচয়"))}</small></div></div>
        <button type="button" className="btn g" data-sheet-close aria-label={t(w("Close", "বন্ধ করুন"))} onClick={onClose}><Icon name="x" /></button></div>
      <div><h4>{t(w("IN THIS SECTION", "এই অংশে"))}</h4>{here.map(row)}</div>
      {linked.length > 0 && <div><h4>{t(w("LINKED IN PROHOR", "প্রহরে যুক্ত"))}</h4>{linked.map(row)}</div>}
      <div><h4>{t(w("SETTINGS", "সেটিংস"))}</h4>
        <div className="rl" style={{ cursor: "default" }}><span className="ic"><Icon name="globe" size="sm" /></span><div><b>{t(w("Language", "ভাষা"))}</b></div>
          <div className="seg"><button type="button" aria-pressed={language === "bn"} onClick={() => setLanguage("bn")}>বাং</button><button type="button" lang="en" aria-pressed={language === "en"} onClick={() => setLanguage("en")}>EN</button></div></div>
        {settings.map(row)}</div>
      {children}
    </>}
  </div>;
}

export function CapsList({ className = "" }: { className?: string }) {
  const { t } = useLanguage();
  return <details className={`caps ${className}`}><summary><Icon name="chevr" /><b>{t(w("What you can do here", "এই অংশে কী কী করা যায়"))}</b>
    <span>{t(w("2 live now · 1 partly live · 1 planned", "২ এখন চালু · ১ সীমিতভাবে চালু · ১ পরিকল্পনায়"))}</span></summary><ul>
    <li><span>{t(w("Danger-sign information and direct calls to 999 / 16263", "বিপদের লক্ষণ সম্পর্কিত তথ্য ও ৯৯৯ / ১৬২৬৩-এ সরাসরি কল"))}</span><span className="tag ok"><Icon name="check" size="sm" />{t(w("Live now", "এখন চালু"))}</span></li>
    <li><span>{t(w("Concern messages with the talking board and read aloud", "কথা বলার বোর্ডে উদ্বেগের বার্তা ও পড়ে শোনানো"))}</span><span className="tag ok"><Icon name="check" size="sm" />{t(w("Live now", "এখন চালু"))}</span></li>
    <li><span>{t(w("Some urgent information works offline; check your connection status", "কিছু জরুরি তথ্য অফলাইনেও পাওয়া যায়; সংযোগের অবস্থা দেখে নিন"))}</span><span className="tag w"><Icon name="clock" size="sm" />{t(w("Partly live", "সীমিতভাবে চালু"))}</span></li>
    <li><span>{t(w("Human-made Bangla sign-language videos of danger signs and more reviewed safety information", "মানুষের তৈরি বাংলা ইশারা ভাষায় বিপদের লক্ষণের ভিডিও ও আরও পর্যালোচিত নিরাপত্তা তথ্য"))}</span><span className="tag n"><Icon name="info" size="sm" />{t(w("Planned", "পরিকল্পনায়"))}</span></li></ul>
    <p className="demo-note" style={{ marginTop: ".6rem" }}>{t(w("Preview · no emergency service or care worker is connected.", "প্রিভিউ · কোনো জরুরি সেবা বা সেবাকর্মী যুক্ত নেই।"))}</p></details>;
}

export function MotherRail({ open }: { open?: { id: string; label: string; sub: string } | null }) {
  const { t } = useLanguage();
  const link = (href: string, icon: IconName, title: { en: string; bn: string }, sub: { en: string; bn: string }) =>
    <Link className="rl" href={href}><span className="ic"><Icon name={icon} size="sm" /></span><div><b>{t(title)}</b><small>{t(sub)}</small></div></Link>;
  return <aside className="rail" aria-label={t(w("More information", "পাশের তথ্য"))}>
    {open && <div><h4>{t(w("OPEN REQUEST", "খোলা অনুরোধ"))}</h4><Link className="rl" href={`/app/care/status?id=${encodeURIComponent(open.id)}`}><span className="ic"><Icon name="chat" size="sm" /></span><div><b>{open.label}</b><small>{open.sub}</small></div><Icon name="chevr" size="sm" /></Link></div>}
    <div><h4>{t(w("LINKED IN PROHOR", "প্রহরে যুক্ত"))}</h4>
      {link("/app/bondhon", "users", w("Bondhon", "বন্ধন"), w("Who can see what", "কে কী দেখতে পারেন"))}
      {link("/app/poth", "map", w("Poth", "পথ"), w("Nearby facilities", "কাছের সেবাকেন্দ্র"))}
      {link("/app/ask", "chat", w("Barta", "বার্তা"), w("Ask a question, answers with sources", "প্রশ্ন করুন, উৎসসহ উত্তর"))}
      {link("/app/wellbeing", "heart", w("Wellbeing & diary", "সুস্থতা ও ডায়েরি"), w("Five minutes for yourself", "পাঁচ মিনিট নিজের জন্য"))}</div>
    <div className="rcard"><b>{t(w("How you connect", "যোগাযোগের পছন্দ"))}</b><p>{t(w("No one should have to call, speak, or hear audio to get help. Text always works.", "কাউকে কল করতে, কথা বলতে বা অডিও শুনতে হবে না। লেখা সবসময় চলে।"))}</p>
      <Link className="link" href="/app/accessibility">{t(w("Adjust how I connect", "যোগাযোগের ধরন বদলান"))} <Icon name="arrowr" size="sm" /></Link></div>
    <p className="urg"><Icon name="alert" size="sm" /><span>{t(w("If it is urgent, do not wait for a reply: ", "জরুরি হলে উত্তরের অপেক্ষা নয়: "))}<a href="tel:999">{t(w("999", "৯৯৯"))}</a> {t(w("or", "বা"))} <a href="tel:16263">{t(w("16263", "১৬২৬৩"))}</a></span></p>
    <p className="demo-note">{t(w("Demo providers, synthetic data. A request counts as “delivered” only when PROHOR shows it.", "ডেমো সেবাদাতা, কৃত্রিম ডেটা। PROHOR দেখালে তবেই অনুরোধ “পৌঁছেছে” ধরা হয়।"))}</p>
  </aside>;
}

export function useToast() {
  const [text, setText] = useState("");
  const timer = useRef<number | undefined>(undefined);
  const show = useCallback((message: string) => { setText(message); window.clearTimeout(timer.current); timer.current = window.setTimeout(() => setText(""), 2600); }, []);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  return { show, node: <div className={`toast${text ? " on" : ""}`} role="status" aria-live="polite">{text}</div> };
}

/** The page frame. The header's "Urgent help" pill (AuthShell) and the ⋮ button both open their panels here. */
export function CareFrame({ layout = "", rail, mother = true, sheet, children }: {
  layout?: "" | "focus" | "wide"; rail?: ReactNode; mother?: boolean;
  sheet?: Omit<Parameters<typeof MoreSheet>[0], "open" | "onClose">; children: ReactNode;
}) {
  const { t } = useLanguage();
  useLanguageSync();
  const [drawer, setDrawer] = useState(false);
  const [more, setMore] = useState(false);
  const closeDrawer = useCallback(() => setDrawer(false), []);
  const closeMore = useCallback(() => setMore(false), []);
  useEffect(() => {
    const receive = (event: Event) => { event.preventDefault(); setMore(false); setDrawer(true); };
    window.addEventListener("prohor:care-emergency", receive);
    return () => window.removeEventListener("prohor:care-emergency", receive);
  }, []);
  return <div className="sk">
    {sheet && <div className="sk-more-row"><button type="button" className="pill menu-more" aria-label={t(w("More options", "আরও অপশন"))} aria-haspopup="dialog" onClick={() => setMore(true)}>
      <svg className="i" viewBox="0 0 24 24" aria-hidden="true"><circle cx="5" cy="12" r="1.6" fill="currentColor" stroke="none" /><circle cx="12" cy="12" r="1.6" fill="currentColor" stroke="none" /><circle cx="19" cy="12" r="1.6" fill="currentColor" stroke="none" /></svg></button></div>}
    <div className={`grid${layout ? ` ${layout}` : ""}`}>
      <div className="area">{children}</div>
      {rail}
    </div>
    <div className={`scrim${drawer || more ? " on" : ""}`} onClick={() => { setDrawer(false); setMore(false); }} aria-hidden="true" />
    <UrgentDrawer open={drawer} onClose={closeDrawer} mother={mother} />
    {sheet && <MoreSheet open={more} onClose={closeMore} {...sheet} />}
  </div>;
}

/** Opens the urgent drawer from inside page content (same as the header pill). */
export function openUrgent() { window.dispatchEvent(new CustomEvent("prohor:care-emergency", { cancelable: true })); }
