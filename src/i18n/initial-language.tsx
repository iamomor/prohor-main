import { cookies } from "next/headers";
import { LANGUAGE_COOKIE, type ProhorLanguage } from "@/lib/access-preferences";
import { InitialLanguageProvider } from "./initial-language-provider";

/** Server-render her saved language in the first paint (cookie mirror of the
 * local preference), so an English choice never flashes Bangla on load.
 * Behaviour only: same UI, same copy, correct language from the start. */
export async function InitialLanguage({ children }: { children: React.ReactNode }) {
  const value = (await cookies()).get(LANGUAGE_COOKIE)?.value;
  const initial: ProhorLanguage = value === "en" ? "en" : "bn";
  return <InitialLanguageProvider initial={initial}>{children}</InitialLanguageProvider>;
}
