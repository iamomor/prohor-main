import { useId } from "react";

/** A soft, depth-shaded illustration of a typical baby's posture at a pregnancy week.
 * It is an educational picture: it never shows the mother's own baby, a scan, a size or any measured value. */
export function BabyGrowthVisual({ week, label }: { week: number; label: string }) {
  const id = useId().replace(/:/g, "");
  const w = Math.max(4, Math.min(41, week));
  // Grows from a small curled shape to filling the sac, without any number attached.
  const scale = 0.34 + 0.66 * Math.min(1, (w - 4) / 34);
  const embryo = w < 10;
  const late = w >= 28;
  const skin = "color-mix(in oklab, var(--pro-accent) 58%, var(--pro-on-primary))";
  const skinDeep = "color-mix(in oklab, var(--pro-accent) 70%, var(--pro-text) 18%)";
  return (
    <svg viewBox="0 0 200 200" role="img" aria-label={label} className="block size-full">
      <style>{`
        .jr-baby-float-${id} { animation: jr-baby-float-${id} 6s ease-in-out infinite; transform-origin: 100px 100px; }
        .jr-baby-glow-${id} { animation: jr-baby-glow-${id} 6s ease-in-out infinite; }
        @keyframes jr-baby-float-${id} { 0%,100% { transform: translateY(0) rotate(0deg); } 50% { transform: translateY(-3px) rotate(-1.5deg); } }
        @keyframes jr-baby-glow-${id} { 0%,100% { opacity: .55; } 50% { opacity: .8; } }
        @media (prefers-reduced-motion: reduce) { .jr-baby-float-${id}, .jr-baby-glow-${id} { animation: none; } }
        :root[data-motion="reduce"] .jr-baby-float-${id}, :root[data-motion="reduce"] .jr-baby-glow-${id} { animation: none; }
        @media (forced-colors: active) { .jr-baby-fill-${id} { fill: CanvasText; } }
      `}</style>
      <defs>
        <radialGradient id={`glow-${id}`} cx="50%" cy="50%" r="50%">
          <stop offset="0%" style={{ stopColor: "var(--pro-accent)", stopOpacity: 0.55 }} />
          <stop offset="70%" style={{ stopColor: "var(--pro-accent)", stopOpacity: 0.12 }} />
          <stop offset="100%" style={{ stopColor: "var(--pro-accent)", stopOpacity: 0 }} />
        </radialGradient>
        <radialGradient id={`sac-${id}`} cx="38%" cy="32%" r="75%">
          <stop offset="0%" style={{ stopColor: "var(--pro-on-primary)", stopOpacity: 0.34 }} />
          <stop offset="55%" style={{ stopColor: "var(--pro-on-primary)", stopOpacity: 0.12 }} />
          <stop offset="100%" style={{ stopColor: "var(--pro-on-primary)", stopOpacity: 0.04 }} />
        </radialGradient>
        <radialGradient id={`skin-${id}`} cx="35%" cy="30%" r="80%">
          <stop offset="0%" style={{ stopColor: "var(--pro-on-primary)" }} />
          <stop offset="45%" style={{ stopColor: skin }} />
          <stop offset="100%" style={{ stopColor: skinDeep }} />
        </radialGradient>
      </defs>
      <circle cx="100" cy="100" r="98" fill={`url(#glow-${id})`} className={`jr-baby-glow-${id}`} />
      <circle cx="100" cy="100" r="80" fill={`url(#sac-${id})`} stroke="var(--pro-on-primary)" strokeOpacity="0.45" strokeWidth="1.5" />
      <ellipse cx="74" cy="62" rx="22" ry="11" transform="rotate(-30 74 62)" fill="var(--pro-on-primary)" fillOpacity="0.22" />
      <g className={`jr-baby-float-${id}`}>
        <g transform={`translate(100 104) scale(${scale.toFixed(3)}) translate(-100 -104)`}>
          {embryo ? (
            <g className={`jr-baby-fill-${id}`} fill={`url(#skin-${id})`}>
              <path d="M88 62c22-10 46 6 44 32-2 22-18 38-30 52-6 7-14 6-14-2 0-8 8-14 10-24 2-8-8-10-16-16-14-10-12-34 6-42z" />
              <circle cx="96" cy="78" r="3" fill={skinDeep} />
            </g>
          ) : (
            <g className={`jr-baby-fill-${id}`}>
              {/* Cord, behind the body */}
              <path d="M112 128c10 8 22 10 30 22" fill="none" stroke={skinDeep} strokeWidth="5" strokeLinecap="round" opacity="0.6" />
              {/* Curled body */}
              <ellipse cx="110" cy="118" rx={late ? 38 : 32} ry={late ? 44 : 38} transform="rotate(-24 110 118)" fill={`url(#skin-${id})`} />
              {/* Folded leg */}
              <path d={late ? "M96 150c10 10 34 12 46-2 6-8 0-18-10-16-10 2-14 12-28 10" : "M98 146c8 8 28 10 38 0 5-6 0-14-8-12-8 2-12 10-22 8"} fill={`url(#skin-${id})`} stroke={skinDeep} strokeOpacity="0.35" strokeWidth="1.5" />
              {/* Head */}
              <circle cx="84" cy="80" r={late ? 30 : 28} fill={`url(#skin-${id})`} />
              {/* Closed eye, ear, nose */}
              <path d="M70 82c3 3 8 3 11 0" fill="none" stroke={skinDeep} strokeWidth="2" strokeLinecap="round" />
              <path d="M96 84c4-2 7 1 6 5-1 3-5 4-7 2" fill="none" stroke={skinDeep} strokeWidth="2" strokeLinecap="round" opacity="0.7" />
              <path d="M58 90c-2 2-2 5 0 6" fill="none" stroke={skinDeep} strokeWidth="2" strokeLinecap="round" opacity="0.7" />
              {/* Hand near the face */}
              <path d="M92 108c-8-2-16 0-20 6-3 5 2 9 8 7 6-2 10-6 14-8" fill={`url(#skin-${id})`} stroke={skinDeep} strokeOpacity="0.35" strokeWidth="1.5" />
            </g>
          )}
        </g>
      </g>
    </svg>
  );
}
