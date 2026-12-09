// A short two-tone cue when PROHOR hears its name: she knows it is listening without looking.
// Tones, not words, so the recogniser never mistakes the cue for her command. Silent in quiet mode
// or when the browser has not allowed sound yet.
let context: AudioContext | null = null;

export function chime(kind: "wake" | "done" = "wake") {
  if (typeof window === "undefined" || document.documentElement.dataset.quiet === "true") return;
  try {
    context ??= new AudioContext();
    if (context.state === "suspended") void context.resume().catch(() => undefined);
    const ctx = context;
    const start = ctx.currentTime + 0.02;
    (kind === "wake" ? [660, 880] : [880, 660]).forEach((frequency, index) => {
      const at = start + index * 0.1;
      const tone = ctx.createOscillator();
      const gain = ctx.createGain();
      tone.frequency.value = frequency;
      gain.gain.setValueAtTime(0.0001, at);
      gain.gain.exponentialRampToValueAtTime(0.09, at + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.14);
      tone.connect(gain).connect(ctx.destination);
      tone.start(at);
      tone.stop(at + 0.15);
    });
  } catch { /* no audio here: the on-screen state still says it is listening */ }
}
