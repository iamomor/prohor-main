import { claimAudioSession, ownsAudioSession, releaseAudioSession } from "@/lib/audio-session";
export type SpeechLanguage = "bn" | "en";

function voiceLanguage(voice: SpeechSynthesisVoice): string {
  return voice.lang.trim().replaceAll("_", "-").split("-")[0]?.toLowerCase() ?? "";
}

// Closest dialect first: a Bangladeshi mother hears bn-BD before bn-IN, and
// any Bangla voice before none. An English voice is never substituted for
// Bangla text — it would garble names and instructions; the button offers
// large text and copy instead (see ReadAloudButton).
const DIALECT_RANK: Record<SpeechLanguage, string[]> = {
  bn: ["bn-bd", "bn-in", "bn"],
  en: ["en-bd", "en-in", "en-gb", "en-us", "en"],
};
function dialectRank(voice: SpeechSynthesisVoice, language: SpeechLanguage): number {
  const tag = voice.lang.trim().replaceAll("_", "-").toLowerCase();
  const ranks = DIALECT_RANK[language];
  const exact = ranks.indexOf(tag);
  return exact >= 0 ? exact : ranks.length;
}

export function voicesForLanguage(
  voices: readonly SpeechSynthesisVoice[],
  language: SpeechLanguage,
): SpeechSynthesisVoice[] {
  const tag = language === "bn" ? "bn" : "en";
  return voices
    .filter((voice) => voiceLanguage(voice) === tag)
    .sort((a, b) =>
      dialectRank(a, language) - dialectRank(b, language) ||
      Number(b.localService) - Number(a.localService) ||
      a.name.localeCompare(b.name));
}

export function preferredVoice(
  voices: readonly SpeechSynthesisVoice[],
  language: SpeechLanguage,
): SpeechSynthesisVoice | undefined {
  return voicesForLanguage(voices, language)[0];
}

/** Coordinate only PROHOR-owned utterances; never cancel unrelated speech when idle. */
export const claimSpeech = claimAudioSession;

export const ownsSpeech = ownsAudioSession;

export const releaseSpeech = releaseAudioSession;
