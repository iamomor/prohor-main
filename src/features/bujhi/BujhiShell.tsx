"use client";

import Link from "next/link";
import { useState, useSyncExternalStore, type ReactNode } from "react";
import { FolderOpen, ArrowLeft, ChevronRight, LifeBuoy, ShieldCheck, X, Activity, House, MessageCircle, HandHeart, Users, Heart, MapPin, FileText, TriangleAlert, Accessibility, type LucideIcon } from "./BujhiIcons";
import { useLanguage } from "@/i18n/use-language";
import { AppDialog } from "@/components/ui/AppDialog";
import "./bujhi.css";
import "./bujhi-reference.css";

type Item = { href: string; en: string; bn: string; icon: LucideIcon; module?: string };
function subscribe(callback: () => void) {
  window.addEventListener("hashchange", callback);
  return () => window.removeEventListener("hashchange", callback);
}

function subscribeOnline(callback: () => void) {
  globalThis.addEventListener("online", callback); globalThis.addEventListener("offline", callback);
  return () => { globalThis.removeEventListener("online", callback); globalThis.removeEventListener("offline", callback); };
}

export function BujhiShell({ children, userName, careNav, exploreNav, preferences, pathname }: {
  pathname: string | null;
  children: ReactNode;
  userName?: string | null;
  careNav: Item[];
  exploreNav: Item[];
  preferences: ReactNode;
}) {
  const { t, language, setLanguage } = useLanguage();
  const path = pathname;
  const online = useSyncExternalStore(subscribeOnline, () => navigator.onLine, () => true);
  const hash = useSyncExternalStore(subscribe, () => window.location.hash, () => "");
  const [menuOpen, setMenuOpen] = useState(false);
  const [menuTrigger, setMenuTrigger] = useState<HTMLButtonElement | null>(null);
  const name = userName?.trim() || t({ en: "My account", bn: "আমার অ্যাকাউন্ট" });
  const initial = Array.from(name)[0];
  const subPage = path?.endsWith("/kit") || path?.endsWith("/library") || ["#report-review", "#glossary", "#lab", "#manual"].includes(hash);
  const title = path?.endsWith("/kit") ? t({ en: "Pregnancy kit", bn: "প্রেগন্যান্সি কিটের ফল" })
    : path?.endsWith("/library") ? t({ en: "My reports and measurements", bn: "আমার রিপোর্ট ও মাপ" })
    : hash === "#glossary" ? t({ en: "Report glossary", bn: "রিপোর্টের শব্দের মানে" })
    : hash === "#lab" ? t({ en: "Detailed forms and samples", bn: "বিস্তারিত ফর্ম ও নমুনা" })
    : hash === "#report-review" || hash === "#manual" ? t({ en: "Understand a report photo", bn: "রিপোর্টের ছবি বুঝুন" })
    : t({ en: "Reports", bn: "রিপোর্ট" });
  const navIcons: Record<string, LucideIcon> = {"/app":House,"/app/jibonrekha":Activity,"/app/ask":MessageCircle,"/app/care":HandHeart,"/app/bondhon":Users,"/app/bujhi":FileText,"/app/wellbeing":Heart,"/app/poth":MapPin,"/app/safety":TriangleAlert,"/app/accessibility":Accessibility};
  const navigation = <>
    <Link className="acct" href="/app/account"><span className="av">{initial}</span><span><b>{name}</b><small>{t({ en: "My account & roles", bn: "আমার অ্যাকাউন্ট ও পরিচয়" })}</small></span><ChevronRight className="sm" /></Link>
    {[{ title: t({ en: "Your care, your way", bn: "আপনার যত্ন, আপনার মতো" }), items: careNav }, { title: t({ en: "Explore", bn: "আরও দেখুন" }), items: exploreNav }].map(group => <div key={group.title}>
      <h2>{group.title}</h2><ul>{group.items.map(item => { const Icon = navIcons[item.href] ?? item.icon; return <li key={item.href}><Link href={item.href} onClick={() => setMenuOpen(false)} aria-current={item.href === "/app/bujhi" ? "page" : undefined}><Icon /><span>{t(item)}{item.module && <small lang="en">{item.module}</small>}</span></Link></li>; })}</ul>
    </div>)}
    <a className="bujhi-mobile-tools" href="#bujhi-communication" onClick={() => setMenuOpen(false)}>{t({en:"Communication and access",bn:"যোগাযোগ ও প্রবেশগম্যতা"})}</a>
    <div className="private"><span className="tg"><ShieldCheck />{t({ en: "Private by design", bn: "গোপনীয়তা সুরক্ষিত" })}</span><b>{t({ en: "Your space, your decision.", bn: "আপনার জায়গা, আপনার সিদ্ধান্ত।" })}</b><p>{t({ en: "Report photos are read on this device. You choose what to keep.", bn: "রিপোর্টের ছবি এই ফোনেই পড়া হয়। কী রাখবেন, আপনিই ঠিক করেন।" })}</p></div>
  </>;
  return <div className="bujhi-shell bujhi-reference-shell" lang={language}>
    <a className="sr-only focus:not-sr-only" href="#auth-main">{t({ en: "Skip to content", bn: "মূল বিষয়বস্তুতে যান" })}</a>
    <aside className="side"><nav aria-label={t({ en: "PROHOR sections", bn: "প্রহরের অংশসমূহ" })}>{navigation}</nav></aside>
    <div className="col">
      <header className="top">
        <button type="button" className="pill menu-btn" aria-label={t({ en: "Open menu", bn: "মেনু খুলুন" })} onClick={event => { setMenuTrigger(event.currentTarget); setMenuOpen(true); }}><span>{title}</span></button>
        <div className="crumb"><small><span lang="en">PROHOR</span> / {t({ en: "Reports", bn: "রিপোর্ট" })}</small><b>{title}</b></div>
        <Link className="pill urgent" href="/safety"><LifeBuoy className="sm" /><span>{t({ en: "Urgent help", bn: "জরুরি সাহায্য" })}</span></Link>
        <div className="lang" role="group" aria-label={t({ en: "Language", bn: "ভাষা" })}><button aria-pressed={language === "bn"} onClick={() => setLanguage("bn")}>বাং</button><span aria-hidden="true">|</span><button lang="en" aria-pressed={language === "en"} onClick={() => setLanguage("en")}>EN</button></div>
        <div className="shell-preferences">{preferences}</div>
        <Link className="pill topuser" href="/app/account"><span className="av">{initial}</span><span>{name}</span></Link>
      </header>
      <main className="wrap" id="auth-main" tabIndex={-1}>
        <div className="backrow"><Link className="back" href={subPage ? "/app/bujhi" : "/app"}><ArrowLeft className="sm" />{subPage ? t({ en: "Reports", bn: "রিপোর্ট" }) : t({ en: "Home", bn: "হোম" })}</Link><span className="modchip"><FolderOpen className="sm" /><b>Bujhi</b> · {t({ en: "Reports", bn: "রিপোর্ট" })}</span></div>
        {!online && <div className="bujhi-ui"><p className="note w" role="status" style={{marginTop:"1rem"}}>ইন্টারনেট নেই। আগে নামানো থাকলে রিপোর্ট রিডার এই ফোনেই কাজ করে। কিটের প্রশ্ন আর শব্দের মানে অফলাইনেও খোলে। অ্যাকাউন্টে রাখতে ইন্টারনেট লাগবে।</p></div>}
        <div className="bujhi-content">{children}</div>
      </main>
    </div>
    {menuOpen && <AppDialog open labelledBy="bujhi-menu-title" returnFocusTo={menuTrigger} onClose={() => setMenuOpen(false)} className="bujhi-mobile-menu">
      <div className="flex items-center justify-between"><h2 id="bujhi-menu-title">{t({ en: "PROHOR sections", bn: "প্রহরের অংশসমূহ" })}</h2><button className="pill" onClick={() => setMenuOpen(false)} aria-label={t({ en: "Close menu", bn: "মেনু বন্ধ করুন" })}><X /></button></div>
      <nav>{navigation}</nav>
    </AppDialog>}
  </div>;
}
