"use client";
import styles from "./shonket.module.css";

/** Hand-drawn flat hero: mother + baby under a smiling sun and protective arc.
 * Theme-token colours only; motion stops under reduce-motion (global rule). */
export function ShonketHeroArt() {
  return (
    <svg viewBox="0 0 400 320" role="img" aria-hidden="true" className={styles.sotArtSvg}>
      <circle cx="200" cy="168" r="132" fill="var(--pro-surface)" />
      <path d="M62 236 A150 150 0 0 1 338 236" fill="none" stroke="var(--pro-primary)" strokeWidth="3" strokeDasharray="2 10" strokeLinecap="round" opacity=".65" />
      <g className={styles.sotRays} stroke="var(--pro-accent)" strokeWidth="5" strokeLinecap="round">
        {Array.from({ length: 12 }).map((_, i) => {
          const a = (i * Math.PI) / 6;
          const r = (v: number) => Math.round(v * 100) / 100;
          const x1 = r(292 + Math.cos(a) * 44), y1 = r(74 + Math.sin(a) * 44);
          const x2 = r(292 + Math.cos(a) * 58), y2 = r(74 + Math.sin(a) * 58);
          return <line key={i} x1={x1} y1={y1} x2={x2} y2={y2} />;
        })}
      </g>
      <circle cx="292" cy="74" r="36" fill="var(--pro-accent-soft, var(--pro-surface))" stroke="var(--pro-accent)" strokeWidth="3" />
      <circle cx="280" cy="68" r="3.5" fill="var(--pro-text)" />
      <circle cx="304" cy="68" r="3.5" fill="var(--pro-text)" />
      <path d="M280 82 Q292 92 304 82" fill="none" stroke="var(--pro-text)" strokeWidth="3" strokeLinecap="round" />
      <g className={styles.sotFloat}>
        {/* mother */}
        <circle cx="168" cy="128" r="30" fill="#b97a56" />
        <path d="M138 122 a30 30 0 0 1 60 0 l0 -14 a30 22 0 0 0 -60 0 Z" fill="#2e211c" />
        <circle cx="140" cy="98" r="13" fill="#2e211c" />
        <path d="M168 158 C128 168 112 214 108 286 L232 286 C228 216 210 168 168 158Z" fill="var(--pro-primary)" />
        <path d="M140 196 Q186 226 224 204" fill="none" stroke="#b97a56" strokeWidth="17" strokeLinecap="round" />
        {/* baby */}
        <circle cx="214" cy="196" r="21" fill="#c98a63" />
        <path d="M194 192 a21 21 0 0 1 40 -4 l2 -10 a22 16 0 0 0 -42 4Z" fill="#2e211c" />
        <path d="M188 218 Q214 204 240 220 L246 252 Q214 264 182 250Z" fill="var(--pro-elevated)" stroke="var(--pro-border)" strokeWidth="2" />
      </g>
      <path className={styles.sotHeart} d="M96 150 c-14-18-44-6-44 14 0 18 22 30 44 46 22-16 44-28 44-46 0-20-30-32-44-14Z" fill="var(--sot-burgundy)" opacity=".9" transform="translate(-18 -34) scale(.72)" />
      <g fill="none" stroke="var(--pro-primary)" strokeWidth="4" strokeLinecap="round">
        <path className={styles.sotWave} d="M318 168 q14 16 0 34" />
        <path className={`${styles.sotWave} ${styles.sotWave2}`} d="M338 156 q20 28 0 58" />
      </g>
      <ellipse cx="200" cy="292" rx="128" ry="10" fill="var(--pro-border)" opacity=".55" />
    </svg>
  );
}

export function SvcVisual({ kind }: { kind: "phone" | "clinician" | "envelope" | "book" | "clock" }) {
  const common = { fill: "none", stroke: "var(--pro-primary)", strokeWidth: 3, strokeLinecap: "round" as const, strokeLinejoin: "round" as const };
  return (
    <svg viewBox="0 0 120 120" aria-hidden="true" className={styles.sotSvcSvg}>
      <circle cx="60" cy="60" r="50" fill="var(--pro-surface)" />
      {kind === "phone" && <>
        <path {...common} stroke="var(--sot-burgundy)" d="M38 34 q-6 30 16 48 q18 14 34 10 l6-14 -18-8 -8 8 q-14-8-20-22 l8-8 -6-18Z" />
        <path className={styles.sotWave} {...common} d="M74 30 q12 12 0 26" />
        <path className={`${styles.sotWave} ${styles.sotWave2}`} {...common} d="M86 22 q18 20 0 42" />
      </>}
      {kind === "clinician" && <>
        <circle cx="60" cy="44" r="17" fill="#b97a56" />
        <path d="M43 42 a17 17 0 0 1 34 0 l0-8 a17 12 0 0 0-34 0Z" fill="#2e211c" />
        <path d="M34 96 C38 72 48 64 60 64 C72 64 82 72 86 96Z" fill="var(--pro-elevated)" stroke="var(--pro-border)" strokeWidth="2" />
        <path {...common} d="M48 66 v14 a12 12 0 0 0 24 0 V66" />
        <circle cx="72" cy="86" r="6" fill="none" stroke="var(--sot-burgundy)" strokeWidth="3" />
      </>}
      {kind === "envelope" && <>
        <rect x="24" y="38" width="72" height="48" rx="6" fill="var(--pro-elevated)" stroke="var(--pro-primary)" strokeWidth="3" />
        <path {...common} d="M26 42 L60 68 L94 42" />
        <path d="M60 92 c-6-8-20-3-20 6 0 8 10 13 20 20 10-7 20-12 20-20 0-9-14-14-20-6Z" fill="var(--sot-burgundy)" transform="translate(0 -14) scale(.9) translate(7 10)" />
      </>}
      {kind === "book" && <>
        <path d="M60 36 C48 26 32 24 22 28 V88 C32 84 48 86 60 96 C72 86 88 84 98 88 V28 C88 24 72 26 60 36Z" fill="var(--pro-elevated)" stroke="var(--pro-primary)" strokeWidth="3" />
        <path {...common} d="M60 36 V96 M32 42 q12-3 20 3 M32 56 q12-3 20 3 M68 45 q12-6 20-3 M68 59 q12-6 20-3" />
      </>}
      {kind === "clock" && <>
        <circle cx="60" cy="60" r="38" fill="var(--pro-elevated)" stroke="var(--pro-primary)" strokeWidth="3" />
        <path {...common} d="M60 38 V60 L78 72" />
        <path d="M60 14 a46 46 0 0 1 40 24" fill="none" stroke="var(--pro-accent)" strokeWidth="4" strokeLinecap="round" />
        <path d="M100 30 l2 10 -10-2" fill="none" stroke="var(--pro-accent)" strokeWidth="4" strokeLinecap="round" />
      </>}
    </svg>
  );
}
