import { useId } from "react";

/** Illustration-only colours for womb and skin. They are artwork, not brand or status colours,
 * and forced-colors mode replaces them. Kept here so no feature file scatters them. */
const art = {
  wombLight: "#f6c9bd", wombMid: "#d9837a", wombDeep: "#7d2f37",
  fluid: "#fbe3d6",
  skinEarlyLight: "#f7c7c0", skinEarlyDeep: "#c9706f",
  skinLateLight: "#fde1cf", skinLateDeep: "#d98f78",
  line: "#8c3f3f", cord: "#e7a9a4", placenta: "#a8434b",
};

function mix(a: string, b: string, t: number) {
  const n = (hex: string) => [1, 3, 5].map(i => Number.parseInt(hex.slice(i, i + 2), 16));
  const [x, y] = [n(a), n(b)];
  return `#${x.map((v, i) => Math.round(v + (y[i] - v) * t).toString(16).padStart(2, "0")).join("")}`;
}

/** An original, softly shaded illustration of a typical baby's posture and proportions at a week.
 * Proportions follow the general pattern (large head early, fuller body later). It is never the mother's
 * own baby, a scan or a measured size, and every use carries that label. */
export function BabyGrowthVisual({ week, label }: { week: number; label: string }) {
  const id = useId().replace(/:/g, "");
  const w = Math.max(1, Math.min(41, week));
  const form = w < 5 ? "early" : w < 10 ? "embryo" : "fetus";
  const p = Math.max(0, Math.min(1, (w - 10) / 28)); // 0 at week 10, 1 from week 38
  const scale = form === "fetus" ? 0.66 + 0.5 * p : 1;
  const headR = 27 - 8 * p;           // head is a large share early, smaller share later
  const fat = 0.85 + 0.35 * p;         // body fills out in later weeks
  const skinLight = mix(art.skinEarlyLight, art.skinLateLight, p);
  const skinDeep = mix(art.skinEarlyDeep, art.skinLateDeep, p);
  const veins = form === "fetus" && w < 24;
  const g = (name: string) => `url(#${name}-${id})`;

  return (
    <svg viewBox="0 0 200 200" role="img" aria-label={label} className="block size-full">
      <style>{`@media (forced-colors: active) { .jr-art-${id} * { fill: Canvas; stroke: CanvasText; } }`}</style>
      <defs>
        <radialGradient id={`womb-${id}`} cx="42%" cy="38%" r="70%">
          <stop offset="0%" stopColor={art.wombLight} />
          <stop offset="55%" stopColor={art.wombMid} />
          <stop offset="100%" stopColor={art.wombDeep} />
        </radialGradient>
        <radialGradient id={`fluid-${id}`} cx="40%" cy="35%" r="65%">
          <stop offset="0%" stopColor={art.fluid} stopOpacity="0.55" />
          <stop offset="100%" stopColor={art.fluid} stopOpacity="0.08" />
        </radialGradient>
        <radialGradient id={`skin-${id}`} cx="35%" cy="30%" r="75%">
          <stop offset="0%" stopColor={skinLight} />
          <stop offset="70%" stopColor={mix(skinLight, skinDeep, 0.55)} />
          <stop offset="100%" stopColor={skinDeep} />
        </radialGradient>
        <radialGradient id={`shine-${id}`} cx="30%" cy="25%" r="40%">
          <stop offset="0%" stopColor="#ffffff" stopOpacity="0.6" />
          <stop offset="100%" stopColor="#ffffff" stopOpacity="0" />
        </radialGradient>
      </defs>

      <g className={`jr-art-${id}`}>
        <rect width="200" height="200" rx="28" fill={g("womb")} />
        <circle cx="100" cy="102" r="84" fill={g("fluid")} stroke="#ffffff" strokeOpacity="0.35" strokeWidth="1.5" />
        <ellipse cx="72" cy="58" rx="26" ry="12" transform="rotate(-28 72 58)" fill={g("shine")} />

        {form === "early" && <g>
          {/* Gestational sac with a small yolk sac; no baby shape this early. */}
          <circle cx="100" cy="104" r="34" fill={art.fluid} fillOpacity="0.5" stroke="#ffffff" strokeOpacity="0.6" />
          <circle cx="112" cy="98" r="7" fill="none" stroke={art.line} strokeOpacity="0.5" strokeWidth="1.5" />
          <circle cx="94" cy="110" r="2.5" fill={art.line} fillOpacity="0.6" />
        </g>}

        {form === "embryo" && <g transform={`translate(100 104) scale(${(0.7 + (w - 5) * 0.07).toFixed(3)}) translate(-100 -104)`}>
          {/* Yolk sac, then a C-shaped embryo with a large head and limb buds. */}
          <circle cx="140" cy="84" r="9" fill="none" stroke={art.line} strokeOpacity="0.45" strokeWidth="1.5" />
          <path d="M132 88c-6 6-10 10-16 12" stroke={art.cord} strokeWidth="3" fill="none" strokeLinecap="round" />
          <path d="M96 66c20-4 34 12 30 32-3 16-14 28-26 38-8 7-17 6-19-2-1-7 6-10 9-16 4-8-4-12-12-18-12-10-8-30 18-34z"
            fill={g("skin")} stroke={art.line} strokeOpacity="0.3" />
          <circle cx="98" cy="84" r="3.2" fill={art.line} fillOpacity="0.7" />
          <ellipse cx="116" cy="104" rx="5" ry="3" transform="rotate(30 116 104)" fill={g("skin")} stroke={art.line} strokeOpacity="0.3" />
          <ellipse cx="108" cy="124" rx="5" ry="3" transform="rotate(-20 108 124)" fill={g("skin")} stroke={art.line} strokeOpacity="0.3" />
        </g>}

        {form === "fetus" && <g transform={`translate(100 108) scale(${scale.toFixed(3)}) translate(-100 -108)`}>
          {/* Placenta on the wall and the cord to the belly. */}
          <ellipse cx="166" cy="50" rx="28" ry="8" transform="rotate(42 166 50)" fill={art.placenta} fillOpacity="0.85" />
          <path d="M150 70c-6 18-20 22-30 34s-10 20-18 22" fill="none" stroke={art.cord} strokeWidth="5" strokeLinecap="round" />
          <path d="M150 70c-6 18-20 22-30 34s-10 20-18 22" fill="none" stroke={art.line} strokeOpacity="0.25" strokeWidth="1" strokeDasharray="2 3" />

          {/* Curled back and torso */}
          <ellipse cx="114" cy="122" rx={25 * fat} ry={37} transform="rotate(-38 114 122)" fill={g("skin")} stroke={art.line} strokeOpacity="0.25" />
          {/* Legs folded to the chest: thigh, lower leg, foot */}
          <ellipse cx="104" cy="146" rx={22 * fat} ry={10 * fat} transform="rotate(-18 104 146)" fill={g("skin")} stroke={art.line} strokeOpacity="0.3" />
          <ellipse cx="88" cy="134" rx={17} ry={7 * fat} transform="rotate(62 88 134)" fill={g("skin")} stroke={art.line} strokeOpacity="0.3" />
          <ellipse cx="80" cy="120" rx="8" ry="4.5" transform="rotate(-25 80 120)" fill={g("skin")} stroke={art.line} strokeOpacity="0.35" />
          {/* Head */}
          <circle cx="80" cy={86 - (24 - headR) * 0.3} r={headR} fill={g("skin")} stroke={art.line} strokeOpacity="0.25" />
          {veins && <path d="M70 70c6-4 12-4 16 2M76 64c4 0 7 2 9 5" fill="none" stroke={art.skinEarlyDeep} strokeOpacity="0.5" strokeWidth="0.8" />}
          {/* Face: closed eye, brow, nose, mouth, ear */}
          <path d="M66 86c3 2.5 7 2.5 10 0" fill="none" stroke={art.line} strokeOpacity="0.7" strokeWidth="1.6" strokeLinecap="round" />
          {p > 0.4 && <path d="M65 80c3-1.5 7-1.5 10 0" fill="none" stroke={art.line} strokeOpacity="0.35" strokeWidth="1.2" strokeLinecap="round" />}
          <path d="M60 92c-2 1-2 3 0 4" fill="none" stroke={art.line} strokeOpacity="0.55" strokeWidth="1.4" strokeLinecap="round" />
          <path d="M63 100c2 1.5 5 1.5 7 0" fill="none" stroke={art.line} strokeOpacity="0.55" strokeWidth="1.4" strokeLinecap="round" />
          <path d="M90 84c4-2 7 1 6 5-1 3-4 4-6 2" fill="none" stroke={art.line} strokeOpacity="0.45" strokeWidth="1.4" strokeLinecap="round" />
          {/* Arm folded towards the face, with a small hand */}
          <ellipse cx="94" cy="110" rx="12" ry={5.5 * fat} transform="rotate(35 94 110)" fill={g("skin")} stroke={art.line} strokeOpacity="0.3" />
          <ellipse cx="80" cy="106" rx="11" ry={5 * fat} transform="rotate(-15 80 106)" fill={g("skin")} stroke={art.line} strokeOpacity="0.3" />
          <circle cx="70" cy="104" r="5.5" fill={g("skin")} stroke={art.line} strokeOpacity="0.35" />
          <path d="M66 101l-2-2M66 104h-3M67 107l-2 2" stroke={art.line} strokeOpacity="0.35" strokeWidth="0.9" strokeLinecap="round" />
          {/* Soft highlight on the head and back */}
          <ellipse cx="74" cy="72" rx={headR * 0.45} ry={headR * 0.25} transform="rotate(-25 74 72)" fill={g("shine")} />
          <ellipse cx="128" cy="104" rx="10" ry="18" transform="rotate(-32 128 104)" fill={g("shine")} />
        </g>}
      </g>
    </svg>
  );
}
