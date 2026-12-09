// How loud PROHOR's reply is right now, so the orb moves with the voice (still when quiet).
// Pure helpers are tested in Node; trackAudio needs a browser.

/** Loudness 0..1 from 8-bit time-domain samples (128 = silence). */
export function levelFromSamples(samples: Uint8Array): number {
  let sum = 0;
  for (const value of samples) { const x = (value - 128) / 128; sum += x * x; }
  return Math.min(1, Math.sqrt(sum / Math.max(1, samples.length)) * 2.5);
}

/** Rise fast with the voice, settle slowly: the orb follows speech without flickering. */
export const easeLevel = (previous: number, next: number) => previous + (next - previous) * (next > previous ? 0.5 : 0.12);

let context: AudioContext | null = null;

/** Called from her press or key: the browser lets a page analyse sound only after one. */
export function primeAudio() {
  try {
    context ??= new AudioContext();
    if (context.state === "suspended") void context.resume().catch(() => undefined);
  } catch { /* no Web Audio: the orb shows a gentle pulse instead */ }
}

/**
 * Measures a reply as it plays and reports its loudness every frame; returns stop(). Null when audio
 * analysis is not allowed yet: the reply then plays untouched (routing it through a suspended context
 * would silence it).
 */
export function trackAudio(audio: HTMLAudioElement, onLevel: (level: number) => void): (() => void) | null {
  try {
    if (!context || context.state !== "running") return null;
    const source = context.createMediaElementSource(audio);
    const analyser = context.createAnalyser();
    analyser.fftSize = 512;
    source.connect(analyser);
    analyser.connect(context.destination);
    const samples = new Uint8Array(analyser.fftSize);
    let level = 0;
    let frame = 0;
    const tick = () => {
      analyser.getByteTimeDomainData(samples);
      level = easeLevel(level, levelFromSamples(samples));
      onLevel(level);
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(frame);
      onLevel(0);
      try { source.disconnect(); analyser.disconnect(); } catch { /* already gone */ }
    };
  } catch {
    return null;
  }
}
