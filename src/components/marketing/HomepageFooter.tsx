"use client";

import Link from "next/link";
import { ArrowUpRight, SlidersHorizontal } from "lucide-react";
import { HomeBrand } from "./HomeBrand";
import { useHome } from "./HomeContext";
import { copy } from "./home-content";

const moduleNames = ["Adapt", "Barta", "Shonket", "Jibonrekha", "Bujhi", "Shusthota", "Poth", "Bondhon"];

export function HomepageFooter() {
  const { t, locale, setLocale, openPreferences, openSignIn } = useHome();
  return <footer className="story-footer refined-footer"><div className="home-container">
    <div className="refined-footer-columns">
      <div className="refined-footer-brand"><HomeBrand /><p lang="en">Your Care. Your Way.</p><p lang="bn">আপনার যত্ন, আপনার মতো।</p><button className="refined-footer-adjust" onClick={openPreferences} aria-haspopup="dialog"><SlidersHorizontal size={19} aria-hidden="true" />{t(copy("Adjust how you use PROHOR", "প্রহর ব্যবহারের ধরন বদলান"))}</button></div>
      <nav aria-labelledby="footer-modules-title"><h2 id="footer-modules-title">{t(copy("Modules", "মডিউল"))}</h2><ul className="refined-footer-modules">{moduleNames.map(name => <li key={name}><Link lang="en" href={`/#module-${name.toLowerCase()}`}>{name}</Link></li>)}</ul></nav>
      <nav aria-labelledby="footer-explore-title"><h2 id="footer-explore-title">{t(copy("Explore", "ঘুরে দেখুন"))}</h2><ul>{[
        ["/#why-prohor", copy("Why PROHOR", "কেন প্রহর")], ["/#how-it-works", copy("How it works", "কীভাবে কাজ করে")], ["/#responsible-ai", copy("Responsible AI", "দায়িত্বশীল এআই")], ["/#roadmap", copy("Roadmap", "পরিকল্পনা")],
      ].map(([href, label]) => <li key={href as string}><Link href={href as string}>{t(label as ReturnType<typeof copy>)}</Link></li>)}</ul></nav>
      <nav aria-labelledby="footer-start-title"><h2 id="footer-start-title">{t(copy("Get started", "শুরু করুন"))}</h2><ul><li><Link href="/plans">{t(copy("Plans", "পরিকল্পনা"))}<ArrowUpRight size={16} aria-hidden="true" /></Link></li><li><Link href="/plans#pricing-terms">{t(copy("Pricing terms", "মূল্যের শর্ত"))}<ArrowUpRight size={16} aria-hidden="true" /></Link></li><li><Link href="/help">{t(copy("Support", "সহায়তা"))}<ArrowUpRight size={16} aria-hidden="true" /></Link></li><li><Link href="/#features">{t(copy("Explore PROHOR", "প্রহর ঘুরে দেখুন"))}<ArrowUpRight size={16} aria-hidden="true" /></Link></li><li><button onClick={openSignIn} aria-haspopup="dialog">{t(copy("Sign in", "সাইন ইন"))}<ArrowUpRight size={16} aria-hidden="true" /></button></li></ul></nav>
    </div>
    <div className="refined-footer-bottom"><span lang="en">© 2026 PROHOR</span><p>{t(copy("Working demo with synthetic data; clinician review pending. Not a medical or emergency service. In an emergency, call 999.", "কৃত্রিম তথ্যসহ চলমান ডেমো; চিকিৎসকীয় পর্যালোচনা বাকি। চিকিৎসা বা জরুরি সেবা নয়। জরুরি অবস্থায় ৯৯৯-এ কল করুন।"))}</p><button className="refined-footer-language" onClick={() => setLocale(locale === "en" ? "bn" : "en")}><span lang="bn">বাংলা</span><span aria-hidden="true">/</span><span lang="en">EN</span><span className="sr-only">{t(copy("Switch homepage language to Bangla", "প্রথম পাতার ভাষা ইংরেজি করুন"))}</span></button></div>
  </div></footer>;
}
