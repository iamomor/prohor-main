"use client";

import { useCallback, useSyncExternalStore } from "react";
import {
  ACCESS_PREFERENCES_KEY,
  LANGUAGE_COOKIE,
  readLocalPreferences,
  saveLocalPreferences,
  type ProhorLanguage,
} from "@/lib/access-preferences";
import { translations, type Language } from "./translations";
import { useInitialLanguage } from "./initial-language-provider";

function subscribe(callback: () => void) {
  if (typeof window === "undefined") return () => {};
  window.addEventListener("prohor-preferences-change", callback);
  window.addEventListener("storage", callback);
  return () => {
    window.removeEventListener("prohor-preferences-change", callback);
    window.removeEventListener("storage", callback);
  };
}

function getSnapshot(): ProhorLanguage {
  // If local preferences were cleared or blocked but the language cookie
  // mirror survives, honour the cookie so the client agrees with the
  // server-rendered first paint instead of flipping language on hydration.
  try {
    if (typeof document !== "undefined" && !localStorage.getItem(ACCESS_PREFERENCES_KEY)) {
      const cookie = document.cookie.split("; ").find((part) => part.startsWith(`${LANGUAGE_COOKIE}=`));
      if (cookie) return cookie.slice(LANGUAGE_COOKIE.length + 1) === "en" ? "en" : "bn";
    }
  } catch { /* storage blocked: fall through to the local snapshot */ }
  return readLocalPreferences().language;
}

export function useLanguage() {
  // Server snapshot = her saved language (cookie mirror), so the first paint
  // is already in her language; the client store then confirms it.
  const initial = useInitialLanguage();
  const language: Language = useSyncExternalStore(subscribe, getSnapshot, () => initial);

  function setLanguage(next: ProhorLanguage) {
    const prefs = readLocalPreferences();
    const updated = { ...prefs, language: next };
    saveLocalPreferences(updated);
    if (typeof document !== "undefined") {
      document.documentElement.lang = next;
    }
    window.dispatchEvent(new CustomEvent("prohor-preferences-change", { detail: updated }));
  }

  // Stable per language: components list `t` in effect/callback deps (e.g. Shusthota's load),
  // so a new identity every render caused an endless refetch loop.
  const t = useCallback(
    <T extends { [K in Language]: string }>(textObj: T): string => textObj[language] ?? textObj.bn ?? "",
    [language],
  );

  return {
    language,
    setLanguage,
    t,
    translations,
  };
}
