"use client";

import { createContext, useContext } from "react";
import type { ProhorLanguage } from "@/lib/access-preferences";

const InitialLanguageContext = createContext<ProhorLanguage>("bn");

export function InitialLanguageProvider({ initial, children }: { initial: ProhorLanguage; children: React.ReactNode }) {
  return <InitialLanguageContext.Provider value={initial}>{children}</InitialLanguageContext.Provider>;
}

export function useInitialLanguage(): ProhorLanguage {
  return useContext(InitialLanguageContext);
}
