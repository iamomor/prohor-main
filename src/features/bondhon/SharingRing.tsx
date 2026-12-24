"use client";
import { useLanguage } from "@/i18n/use-language";
import { shortLeft, type RingNode } from "./bondhon-view";
import styles from "./bondhon.module.css";

// Prototype geometry (Bondhon redesign prototype.html, orbit()): 330 × 330, you at (165, 160), people above, diary lock below.
const SIZE = 330, CX = 165, CY = 160, ORBIT = 116, ARC = 2 * Math.PI * 34;
const SPOTS: Record<number, Array<[number, number]>> = { 0: [], 1: [[165, 36]], 2: [[62, 72], [268, 72]], 3: [[62, 72], [165, 36], [268, 72]],
  4: [[52, 96], [112, 40], [218, 40], [278, 96]], 5: [[44, 112], [88, 52], [165, 34], [242, 52], [286, 112]],
  6: [[40, 128], [66, 66], [128, 36], [202, 36], [264, 66], [290, 128]] };
/** The bond ring: you in the middle, each person around you with a ring that drains as their access runs out, and a dashed lock for what can never be shared.
 *  Decorative: the parent must also give the same facts as text. */
export function SharingRing({ nodes, label }: { nodes: readonly RingNode[]; label: string }) {
  const { language, t } = useLanguage();
  const shown = nodes.slice(0, 6);
  const spots = shown.map((node, i) => ({ node, x: SPOTS[shown.length][i][0], y: SPOTS[shown.length][i][1] }));
  const first = (name: string) => { const word = [...name.split(" ")[0]]; const cap = shown.length > 3 ? 8 : 10; return word.length > cap ? `${word.slice(0, cap).join("")}…` : word.join(""); };
  // Adjacent labels must not run into each other: cap each label to its
  // slot width (tighter as more people join) and stagger alternate rows.
  const labelCap = shown.length >= 6 ? 70 : shown.length === 5 ? 82 : shown.length === 4 ? 100 : 124;
  return <svg className={styles.ring} viewBox={`0 0 ${SIZE} ${SIZE}`} role="img" aria-label={label} focusable="false">
    <circle className={styles.ringTrack} cx={CX} cy={CY} r={ORBIT} />
    {spots.map(({ node, x, y }) => <line key={`l${node.id}`} className={`${styles.ringLine} ${node.soon ? styles.ringLineSoon : ""}`} x1={CX} y1={CY} x2={x} y2={y} />)}
    {spots.map(({ node, x, y }, index) => { const label = node.name ? `${first(node.name)} · ${shortLeft(node.msLeft, language)}` : shortLeft(node.msLeft, language);
      const stagger = shown.length >= 4 && index % 2 === 1 ? 14 : 0;
      return <g key={node.id}>
      <circle className={styles.ringBack} cx={x} cy={y} r={34} />
      <circle className={`${styles.ringArc} ${node.soon ? styles.ringArcSoon : ""}`} cx={x} cy={y} r={34} strokeDasharray={`${ARC * node.frac} ${ARC}`} transform={`rotate(-90 ${x} ${y})`} />
      <circle className={`${styles.ringNode} ${node.soon ? styles.ringNodeSoon : ""}`} cx={x} cy={y} r={26} />
      <text className={styles.ringInitial} x={x} y={y + 7} textAnchor="middle">{node.initial}</text>
      <text className={styles.ringName} x={shown.length > 3 ? Math.min(Math.max(x, 62), SIZE - 62) : x} y={y + 52 + stagger} textAnchor="middle"
        {...(shown.length > 3 && [...label].length * 7 > labelCap ? { textLength: labelCap, lengthAdjust: "spacingAndGlyphs" as const } : {})}>{label}</text>
    </g>; })}
    <line className={styles.ringLockLine} x1={CX} y1={CY} x2={CX} y2={262} />
    <circle className={styles.ringMother} cx={CX} cy={CY} r={44} />
    <text className={styles.ringMotherText} x={CX} y={CY + 7} textAnchor="middle">{t({ en: "You", bn: "আপনি" })}</text>
    <circle className={styles.ringLock} cx={CX} cy={272} r={20} />
    <g className={styles.ringLockIcon} transform={`translate(${CX - 12} 260)`}><rect x="5" y="11" width="14" height="10" rx="2" /><path d="M8 11V7a4 4 0 0 1 8 0v4" /></g>
    <text className={styles.ringLockText} x={CX} y={312} textAnchor="middle">{t({ en: "Diary · always private", bn: "ডায়েরি · সবসময় ব্যক্তিগত" })}</text>
  </svg>;
}
