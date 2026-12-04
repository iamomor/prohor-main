// One state machine for the whole app (PDF 09). Every async result carries the session id it was
// started with; a result from an older session is dropped, so a late transcript can never act on a new page.
export type VoiceState =
  | { s: "idle" }
  | { s: "permission"; id: number }
  | { s: "listening"; id: number }
  | { s: "finalizing"; id: number }
  | { s: "review"; id: number; transcript: string }
  | { s: "acting"; id: number }
  | { s: "speaking"; id: number }
  /** Recoverable: she can try again or type. */
  | { s: "error"; id: number };

export type VoiceEvent =
  | { e: "press"; id: number }
  | { e: "granted"; id: number }
  | { e: "denied"; id: number }
  | { e: "end_speech"; id: number }
  | { e: "transcript"; id: number; text: string }
  /** She typed a command instead of speaking: same review step, no microphone. */
  | { e: "typed"; id: number; text: string }
  | { e: "act"; id: number }
  | { e: "speak"; id: number }
  | { e: "done"; id: number }
  | { e: "error"; id: number }
  | { e: "stop" };

export const idleVoice: VoiceState = { s: "idle" };

export function voiceReducer(st: VoiceState, ev: VoiceEvent): VoiceState {
  if (ev.e === "stop") return idleVoice; // Stop, Escape, tab hide, route change and timeout always win
  if (ev.e === "press") return st.s === "idle" || st.s === "review" || st.s === "error" ? { s: "permission", id: ev.id } : idleVoice; // press again = stop
  if (ev.e === "typed") return { s: "review", id: ev.id, transcript: ev.text.slice(0, 300) };
  if (!("id" in st) || st.id !== ev.id) return st; // stale session: ignore
  if (ev.e === "error") return { s: "error", id: ev.id };
  switch (`${st.s}:${ev.e}`) {
    case "permission:granted": return { s: "listening", id: ev.id };
    case "permission:denied": return idleVoice;
    case "listening:end_speech": return { s: "finalizing", id: ev.id };
    case "listening:transcript":
    case "finalizing:transcript":
      return { s: "review", id: ev.id, transcript: (ev as { text: string }).text.slice(0, 300) };
    case "review:act": return { s: "acting", id: ev.id };
    case "review:speak":
    case "acting:speak":
      return { s: "speaking", id: ev.id }; // the microphone is off before speech starts
    case "review:done":
    case "acting:done":
    case "speaking:done":
      return idleVoice;
    default:
      return st;
  }
}

/** True while the microphone may be open. Used to stop every track on hide, route change and timeout. */
export const micMayBeOpen = (st: VoiceState) => st.s === "permission" || st.s === "listening" || st.s === "finalizing";
