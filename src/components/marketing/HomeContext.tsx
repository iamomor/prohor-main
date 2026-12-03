"use client";

import { createContext, useContext } from "react";
import type { Copy, Locale } from "./home-content";
import type { ModuleName } from "./product/content";

export const HomeContext = createContext<{
  locale: Locale;
  setLocale: (locale: Locale) => void;
  openPreferences: () => void;
  openSignIn: () => void;
  /** Open a module's preview dialog. Focus returns to `trigger` when it closes. */
  openModule: (name: ModuleName, trigger?: HTMLElement | null) => void;
}>({ locale: "en", setLocale: () => {}, openPreferences: () => {}, openSignIn: () => {}, openModule: () => {} });

export function useHome() {
  const context = useContext(HomeContext);
  return { ...context, t: (value: Copy) => value[context.locale] };
}
