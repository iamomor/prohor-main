"use client";

import { useEffect, useRef, useState } from "react";
import { applyPreferences, readLocalPreferences, saveLocalPreferences } from "@/lib/access-preferences";
import { HomeContext } from "./HomeContext";
import { HomePreferences, applyReadingPreferences, readReadingPreferences } from "./HomePreferences";
import { PublicNav } from "./PublicNav";
import { HomepageFooter } from "./HomepageFooter";
import { PlansStory } from "./PlansStory";
import { ModulePreviewDialog } from "./modules/ModulePreviewDialog";
import type { ModuleName } from "./modules/module-catalog";
import { SignInNotice } from "./SignInNotice";
import { copy, type Locale } from "./home-content";

/**
 * Public /plans page (Blueprint p02-p03): same homepage shell, theme,
 * language and navigation as the public homepage — not a new landing page.
 * No login is needed to compare plans; sign-in is only for account actions.
 */
export function PlansPage({ fontVariables }: { fontVariables: string }) {
  const [locale, setLocaleState] = useState<Locale>("en");
  const [preferencesOpen, setPreferencesOpen] = useState(false);
  const [signInOpen, setSignInOpen] = useState(false);
  const [openModuleName, setOpenModuleName] = useState<ModuleName | null>(null);
  const [moduleTrigger, setModuleTrigger] = useState<HTMLElement | null>(null);
  const languageChosen = useRef(false);

  useEffect(() => {
    const saved = readLocalPreferences();
    applyPreferences(saved);
    applyReadingPreferences(readReadingPreferences());
    const stored = (() => { try { return localStorage.getItem("prohor-access-preferences-v1"); } catch { return null; } })();
    const chosen = stored ? saved.language : "en";
    document.documentElement.lang = chosen;
    const timer = setTimeout(() => { if (!languageChosen.current) setLocaleState(chosen); }, 0);
    const syncLocale = () => {
      const storedPrefs = (() => { try { return localStorage.getItem("prohor-access-preferences-v1"); } catch { return null; } })();
      if (!storedPrefs) return;
      const next = readLocalPreferences().language;
      setLocaleState(next);
      document.documentElement.lang = next;
    };
    window.addEventListener("storage", syncLocale);
    window.addEventListener("prohor-preferences-change", syncLocale);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("storage", syncLocale);
      window.removeEventListener("prohor-preferences-change", syncLocale);
    };
  }, []);

  function setLocale(next: Locale) {
    languageChosen.current = true;
    setLocaleState(next);
    document.documentElement.lang = next;
    saveLocalPreferences({ ...readLocalPreferences(), language: next });
    window.dispatchEvent(new CustomEvent("prohor-preferences-change"));
  }

  function openModule(name: ModuleName, trigger?: HTMLElement | null) {
    setModuleTrigger(trigger?.isConnected ? trigger : null);
    setOpenModuleName(name);
  }

  return <HomeContext.Provider value={{ locale, setLocale, openPreferences: () => setPreferencesOpen(true), openSignIn: () => setSignInOpen(true), openModule }}>
    <div className={`pro-home ${fontVariables}`} lang={locale}>
      <a className="home-skip" href="#main-content">{copy("Skip to main content", "মূল বিষয়বস্তুতে যান")[locale]}</a>
      <PublicNav />
      <main id="main-content" tabIndex={-1}>
        <PlansStory />
      </main>
      <HomepageFooter />
      {preferencesOpen && <HomePreferences open={preferencesOpen} onClose={() => setPreferencesOpen(false)} />}
      {signInOpen && <SignInNotice onClose={() => setSignInOpen(false)} />}
      <ModulePreviewDialog name={openModuleName} trigger={moduleTrigger} onClose={() => setOpenModuleName(null)} />
    </div>
  </HomeContext.Provider>;
}
