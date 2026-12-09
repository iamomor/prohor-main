// "Hey Prohor" in a running transcript, and the hands-free turn timers. Pure and clock-injected,
// so every boundary (8 s wait, end of speech, 15 s cap, late or duplicate finals) is tested in Node.

/** Starting values from the upgrade brief. Tune only with device evidence. */
export const WAKE_TIMING = {
  /** After a wake phrase with no command yet: how long to wait for speech to begin. */
  wakeGraceMs: 8_000,
  /** Trailing silence after a short, clear command ("open Barta"). */
  clearSilenceMs: 1_200,
  /** Trailing silence for dictation or an unfinished phrase. */
  dictationSilenceMs: 2_200,
  /** Trailing silence when she asked for more time to finish speaking. */
  longPauseSilenceMs: 3_500,
  /** Longest command capture, counted from command onset. */
  captureCapMs: 15_000,
  /** After asking the recogniser to stop: how long to wait for its settled text. */
  finalizeDeadlineMs: 2_000,
} as const;

const words = (text: string) => text.normalize("NFKC").toLowerCase().replace(/[।,.!?:;“”"()]+/gu, " ").split(/\s+/u).filter(Boolean);
/**
 * While PROHOR speaks, the microphone may pick up its own voice. Heard words that mostly repeat what it is saying
 * are that echo; her own words (or "থামো") are an interruption. Empty is never an interruption.
 */
export function isEcho(heard: string, speaking: string): boolean {
  const said = words(heard);
  if (!said.length) return true;
  const reply = words(speaking);
  const shared = said.filter((word) => reply.some((r) => r === word || (word.length >= 3 && r.length >= 3 && (r.startsWith(word) || word.startsWith(r)))));
  return shared.length / said.length >= 0.6;
}

/** Tap-to-talk: she may stop to think mid-sentence; only real silence (or her done-word) ends the turn. */
export const TAP_TIMING = { silenceMs: 2_500, longPauseSilenceMs: 5_000, capMs: 30_000 } as const;
export const tapSilenceMs = (longPause: boolean) => longPause ? TAP_TIMING.longPauseSilenceMs : TAP_TIMING.silenceMs;

const DONE = /(?:^|[\s,.!?।;:—–-]+)(?:শেষ|ব্যাস|ব্যস|বাস|done|that'?s all|finished)[\s.!?।]*$/iu;
/** A closing "শেষ" / "done" ends the turn now and is dropped from the command. */
export function saidDone(text: string): { text: string; done: boolean } {
  const match = DONE.exec(text);
  return match ? { text: text.slice(0, match.index).trim(), done: true } : { text, done: false };
}

// A greeting plus the name is required: "prohor" alone in a sentence never wakes.
const GREETING = "(?:hey|hay|hei|hi|hello|helo|hallo|ok|okay|হেই|হে|হাই|হ্যালো|হেলো|ওকে)";
const NAME = "(?:pro\\s?h[oa]r|pra\\s?h[oa]r|porhor|prohore|প্রহর|প্রোহর|প্রহোর|প্রোহোর)";
const EDGE_BEFORE = "(?<![\\p{L}\\p{M}\\p{N}])";
const EDGE_AFTER = "(?![\\p{L}\\p{M}\\p{N}])";
// Or the name followed by a call word: "প্রহর কথা বলো", "প্রহর শোনো", "Prohor listen".
const CALL = "(?:কথা বলো|কথা বলুন|কথা বল|শোনো|শুনছো|শুনছেন|শুনুন|শোন|listen|are you there|talk to me)";
const WAKE = new RegExp(`${EDGE_BEFORE}(?:${GREETING}[\\s,]*${NAME}|${NAME}[\\s,]+${CALL})${EDGE_AFTER}`, "iu");
const SEPARATORS = /^[\s,.!?।;:—–-]*/u;
/** Words of a self-correction between two wake phrases: "Hey Prohor, sorry, hey Prohor, open Barta". */
const CORRECTION = new RegExp(`^(?:(?:sorry|wait|um+|uh+|no|i mean|actually|দুঃখিত|সরি|না|মানে|উম+|আচ্ছা)[\\s,.!?।]*)*(?=${GREETING}[\\s,]*${NAME}${EDGE_AFTER})`, "iu");

export type Wake = { at: number; commandStart: number; command: string };

/**
 * First wake phrase in `text`, and the command after it, sliced from the original text so script,
 * digits and punctuation stay exactly as the recogniser returned them. A repeated wake phrase in the
 * opening ("…sorry, hey Prohor, …") belongs to the same turn; one inside the command is content.
 */
export function findWake(text: string): Wake | null {
  const first = WAKE.exec(text);
  if (!first) return null;
  let end = first.index + first[0].length;
  for (;;) {
    end += SEPARATORS.exec(text.slice(end))![0].length;
    const correction = CORRECTION.exec(text.slice(end));
    if (!correction) break;
    const again = WAKE.exec(text.slice(end + correction[0].length));
    if (!again || again.index !== 0) break;
    end += correction[0].length + again[0].length;
  }
  return { at: first.index, commandStart: end, command: text.slice(end).trim() };
}

export type Clock = { now(): number; set(fn: () => void, ms: number): number; clear(id: number): void };
export type TurnPhase = "ready" | "waiting" | "listening" | "finalizing" | "done";
export type TurnResult =
  /** Wake phrase only, or speech that never became words: nothing runs. */
  | { kind: "wake_only" }
  /** `settled`: the recogniser's final text. `partial`: cut at the capture cap, so she reviews it. */
  | { kind: "command"; text: string; settled: boolean; partial: boolean };

export type TurnOptions = {
  clock: Clock;
  /** Short, clear commands end after a shorter silence than dictation. */
  isClear: (command: string) => boolean;
  longPause?: boolean;
  /** A follow-up answer (clarification window): starts waiting, no wake phrase needed. */
  followUp?: boolean;
  onWake?: () => void;
  onCommand?: (command: string) => void;
  /** Ask the recogniser to stop and flush its final text; `end()` follows. */
  requestStop: () => void;
  onResult: (result: TurnResult) => void;
};

/**
 * One hands-free turn. Feed it the recogniser's whole transcript (`heard`) and its settled part
 * (`settled`) on every result, `activity()` on speech onset, and `end()` when the recogniser stops.
 * It finalizes exactly once; everything after that is ignored.
 */
export function createWakeTurn(options: TurnOptions) {
  const { clock } = options;
  let phase: TurnPhase = options.followUp ? "waiting" : "ready";
  let carry = ""; // command words from an earlier recogniser session in this same turn
  let command = "";
  let settledCommand = "";
  let partial = false;
  let grace: number | null = null;
  let silence: number | null = null;
  let cap: number | null = null;
  let deadline: number | null = null;

  const stopTimer = (id: number | null) => { if (id !== null) clock.clear(id); return null; };
  const clearAll = () => { grace = stopTimer(grace); silence = stopTimer(silence); cap = stopTimer(cap); deadline = stopTimer(deadline); };
  const join = (a: string, b: string) => [a, b].filter(Boolean).join(" ");

  const finish = (result: TurnResult) => {
    if (phase === "done") return;
    phase = "done";
    clearAll();
    options.onResult(result);
  };
  const settle = () => {
    // Settled text wins only when it covers everything heard; otherwise the newest genuine words, flagged.
    const settled = settledCommand.trim() !== "" && settledCommand.trim().length >= command.trim().length;
    const words = (settled ? settledCommand : command).trim();
    finish(words ? { kind: "command", text: words, settled, partial } : { kind: "wake_only" });
  };
  const endpoint = () => {
    if (phase !== "listening" && phase !== "waiting") return;
    phase = "finalizing";
    grace = stopTimer(grace); silence = stopTimer(silence); cap = stopTimer(cap);
    deadline = clock.set(settle, WAKE_TIMING.finalizeDeadlineMs);
    options.requestStop();
  };
  const silenceMs = () => options.longPause ? WAKE_TIMING.longPauseSilenceMs : command && options.isClear(command) ? WAKE_TIMING.clearSilenceMs : WAKE_TIMING.dictationSilenceMs;
  const armSilence = () => { silence = stopTimer(silence); silence = clock.set(endpoint, silenceMs()); };
  const startCapture = () => {
    phase = "listening";
    grace = stopTimer(grace);
    if (cap === null) cap = clock.set(() => { partial = true; endpoint(); }, WAKE_TIMING.captureCapMs);
    armSilence();
  };
  if (phase === "waiting") grace = clock.set(() => finish({ kind: "wake_only" }), WAKE_TIMING.wakeGraceMs);

  return {
    get phase() { return phase; },
    /** Every recogniser result: the whole transcript of this recogniser session, and its final part. */
    heard(heard: string, settled: string) {
      if (phase === "done") return;
      let next = heard.trim();
      let nextSettled = settled.trim();
      if (phase === "ready") {
        const wake = findWake(next);
        if (!wake) return;
        phase = "waiting";
        options.onWake?.();
        next = wake.command;
        const settledWake = findWake(nextSettled);
        nextSettled = settledWake ? settledWake.command : "";
        if (!next) { grace = clock.set(() => finish({ kind: "wake_only" }), WAKE_TIMING.wakeGraceMs); return; }
      } else if (carry === "" && !options.followUp) {
        // Still the session that held the wake phrase: keep only what follows it.
        const wake = findWake(next);
        if (wake) next = wake.command;
        const settledWake = findWake(nextSettled);
        nextSettled = settledWake ? settledWake.command : nextSettled && wake ? "" : nextSettled;
      } else if (options.followUp && carry === "") {
        // A fresh wake phrase during a follow-up is a new request: keep only the words after it.
        const wake = findWake(next);
        if (wake) { next = wake.command; const s = findWake(nextSettled); nextSettled = s ? s.command : ""; }
      }
      const full = join(carry, next);
      if (phase === "finalizing") {
        command = full;
        settledCommand = join(carry, nextSettled);
        // The recogniser's final text arrived after Stop: use it now, once.
        if (nextSettled && nextSettled === next) settle();
        return;
      }
      if (!full) return;
      const changed = full !== command;
      command = full;
      settledCommand = join(carry, nextSettled);
      if (phase === "waiting") { startCapture(); options.onCommand?.(command); return; }
      if (changed) { armSilence(); options.onCommand?.(command); }
    },
    /** Speech onset from the recogniser (before any words). Starts capture inside the 8 s wait. */
    activity() {
      if (phase === "waiting") startCapture();
      else if (phase === "listening") armSilence();
    },
    /** The recogniser stopped. While finalizing this settles the turn; otherwise the caller restarts it. */
    end() {
      if (phase === "finalizing") { settle(); return; }
      if (phase === "waiting" || phase === "listening") carry = command;
    },
    cancel() { phase = "done"; clearAll(); },
  };
}
export type WakeTurn = ReturnType<typeof createWakeTurn>;

// Hands-free mode, separate from one turn. Stored opt-in, browser permission and what is really
// running are kept apart: only "ready" may say "Listening for ‘Hey Prohor’".
export type HandsFree =
  | "disabled" | "permission" | "arming" | "ready" | "waiting" | "listening" | "finalizing"
  | "executing" | "responding" | "rearming" | "paused" | "unavailable";
export type HandsFreeEvent =
  | "enable" | "blocked" | "unsupported" | "armed" | "wake" | "speech" | "endpoint" | "execute"
  | "respond" | "settle" | "pause" | "disable";

export function handsFreeStep(state: HandsFree, event: HandsFreeEvent): HandsFree {
  switch (event) {
    case "disable": return "disabled";
    case "pause": return state === "disabled" || state === "unavailable" ? state : "paused";
    case "blocked": return state === "disabled" ? state : "permission";
    case "unsupported": return "unavailable";
    case "enable": return state === "disabled" || state === "paused" || state === "permission" ? "arming" : state;
    case "armed": return state === "arming" || state === "rearming" ? "ready" : state;
    case "wake": return state === "ready" || state === "responding" ? "waiting" : state;
    case "speech": return state === "waiting" || state === "ready" ? "listening" : state;
    case "endpoint": return state === "waiting" || state === "listening" ? "finalizing" : state;
    case "execute": return state === "finalizing" ? "executing" : state;
    case "respond": return state === "executing" ? "responding" : state;
    case "settle": return ["waiting", "listening", "finalizing", "executing", "responding", "ready"].includes(state) ? "rearming" : state;
  }
}

/** True while hands-free may have the microphone open. */
export const handsFreeHearing = (state: HandsFree) => state === "ready" || state === "waiting" || state === "listening" || state === "finalizing";
