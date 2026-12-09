"use client";
// First keyboard stop on every page: a screen-reader user hears it first and presses Enter to talk.
// A browser lets a page use the microphone and speak only after one press like this.
import { usePathname } from "next/navigation";
import { useLanguage } from "@/i18n/use-language";
import { VOICE_START_EVENT, VOICE_WARM_EVENT } from "./voice-handoff";
import "./prohor-voice.css";

export function VoiceStartLink() {
  const { language } = useLanguage();
  const pathname = usePathname() ?? "/";
  if (pathname === "/neutral" || pathname.startsWith("/neutral/")) return null; // the quick-exit page stays blank
  return (
    <button type="button" className="prohor-voice-skip" onFocus={() => window.dispatchEvent(new Event(VOICE_WARM_EVENT))} onClick={() => window.dispatchEvent(new Event(VOICE_START_EVENT))}>
      {language === "bn" ? "প্রহরের সাথে কথা বলতে Enter চাপুন" : "Press Enter to talk to PROHOR"}
    </button>
  );
}
