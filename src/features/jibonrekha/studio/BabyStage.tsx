"use client";

import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { Focus, Pause, Play } from "lucide-react";
import { Hand, RotateCcw, RotateCw, ZoomIn, ZoomOut } from "./PrototypeIcons";
import { ReadAloudButton, useAdaptPreferences } from "@/features/adapt";
import { BabyGrowthVisual } from "../BabyGrowthVisual";
import { assetForWeek } from "./development-assets";
import { clampWeek } from "./studio-model";
import { useL } from "../use-l";
import type { createBabyScene } from "./baby-scene";

const controls = [
  ["left", RotateCcw, "বাঁয়ে ঘোরান", "ArrowLeft", "Turn left"],
  ["right", RotateCw, "ডানে ঘোরান", "ArrowRight", "Turn right"],
  ["in", ZoomIn, "কাছে আনুন", "ArrowUp", "Zoom in"],
  ["out", ZoomOut, "দূরে নিন", "ArrowDown", "Zoom out"],
] as const;
const reducedMotionQuery = "(prefers-reduced-motion: reduce)";
function subscribeMotion(update: () => void) {
  const preference = matchMedia(reducedMotionQuery);
  preference.addEventListener("change", update);
  return () => preference.removeEventListener("change", update);
}

export function BabyStage({ week: requestedWeek, current = true, active = true, action, actionsAfterControls = false, compact = false }: {
  week: number;
  current?: boolean;
  active?: boolean;
  action?: ReactNode;
  actionsAfterControls?: boolean;
  /** Today shows the picture and one action; the turning and zoom buttons sit behind "View controls". */
  compact?: boolean;
}) {
  const t = useL();
  const number = new Intl.NumberFormat(t("en", "bn-BD"));
  const week = clampWeek(requestedWeek);
  const source = assetForWeek(week);
  const host = useRef<HTMLDivElement>(null);
  const scene = useRef<ReturnType<typeof createBabyScene> | null>(null);
  const drag = useRef<{ start: number; angle: number } | null>(null);
  const [mode, setMode] = useState<"loading" | "3d" | "2d">("loading");
  const [angle, setAngle] = useState(0);
  const [zoom, setZoom] = useState(1);
  const [motion, setMotion] = useState(true);
  const { prefs } = useAdaptPreferences();
  const systemReduced = useSyncExternalStore(subscribeMotion, () => matchMedia(reducedMotionQuery).matches, () => false);
  const canAnimate = !prefs.reducedMotion && !systemReduced;

  useEffect(() => {
    const element = host.current;
    if (!active || !element) return;
    const renderHost = element;
    const data = navigator as Navigator & { connection?: { saveData?: boolean }; deviceMemory?: number };
    const forcedColors = matchMedia("(forced-colors: active)");
    let disposed = false;
    let generation = 0;
    let handle: ReturnType<typeof createBabyScene> | null = null;
    function fallback() {
      generation++;
      scene.current = null;
      handle?.dispose();
      handle = null;
      setMode("2d");
    }
    async function start() {
      if (disposed) return;
      const attempt = ++generation;
      setMode("loading");
      if (!canAnimate || !navigator.onLine || data.connection?.saveData || (data.deviceMemory ?? Infinity) <= 2 || forcedColors.matches) {
        fallback();
        return;
      }
      try {
        const { createBabyScene } = await import("./baby-scene");
        if (disposed || attempt !== generation) return;
        handle = createBabyScene(renderHost, fallback);
        scene.current = handle;
        setMode("3d");
      } catch {
        if (!disposed && attempt === generation) fallback();
      }
    }
    void Promise.resolve().then(start);
    const updateContrast = () => { if (forcedColors.matches) fallback(); else void start(); };
    forcedColors.addEventListener("change", updateContrast);
    return () => {
      disposed = true;
      forcedColors.removeEventListener("change", updateContrast);
      scene.current = null;
      handle?.dispose();
    };
  }, [active, canAnimate]);

  useEffect(() => {
    if (mode === "3d") scene.current?.setWeek(week);
  }, [mode, week]);

  useEffect(() => {
    if (active && mode === "3d") scene.current?.setMotion(motion && canAnimate);
  }, [active, mode, motion, canAnimate]);

  function adjust(direction: (typeof controls)[number][0]) {
    if (scene.current) {
      setMotion(false);
      scene.current.setMotion(false);
      scene.current.adjust(direction);
      return;
    }
    if (direction === "left" || direction === "right") {
      setAngle(value => Math.min(60, Math.max(-60, value + (direction === "left" ? -25 : 25))));
    } else {
      setZoom(value => Math.min(1.5, Math.max(1, value + (direction === "in" ? 0.25 : -0.25))));
    }
  }

  const viewControls = <>
    {controls.map(([direction, Icon, title, , english]) => <button key={direction} type="button" className="jr-stage-icon" aria-label={t(english, title)} onClick={() => adjust(direction)}><Icon size={19} aria-hidden="true" /></button>)}
    {actionsAfterControls && action}
    <button type="button" aria-label={t("Reset view", "সামনে থেকে দেখুন")} onClick={() => { setMotion(false); scene.current?.setMotion(false); scene.current?.reset(); setAngle(0); setZoom(1); }}><Focus size={19} aria-hidden="true" /></button>
    {active && <button type="button" aria-pressed={motion && canAnimate && mode === "3d"} aria-disabled={!canAnimate || mode !== "3d"} aria-label={t("Automatic rotation", "স্বয়ংক্রিয় ঘোরানো")} onClick={() => { if (canAnimate && mode === "3d") setMotion(value => !value); }}>{motion && canAnimate && mode === "3d" ? <Pause size={19} aria-hidden="true" /> : <Play size={19} aria-hidden="true" />}</button>}
    <ReadAloudButton compact className="jr-stage-speech" text={t(source.description.en, source.description.bn)} language={t.bn ? "bn" : "en"} label={t("Listen", "শুনুন")} />
  </>;

  return <figure className="jr-today-stage" lang={t("en", "bn")}>
    <div className="jr-stage-image" data-renderer={active ? mode : "2d"} tabIndex={0} role="group" aria-roledescription={t("Interactive illustration", "ইন্টার‌্যাক্টিভ চিত্র")}
      aria-label={t(`Week ${number.format(week)} educational illustration, not a clinically reviewed model and not your baby. Use left and right arrows to rotate or up and down to zoom.`, `সপ্তাহ ${number.format(week)}-এর শিক্ষামূলক নমুনা; চিকিৎসক-পর্যালোচিত মডেল নয়, আপনার শিশুও নয়। বাম-ডান তীর দিয়ে ঘোরান, ওপর-নিচ তীর দিয়ে কাছে বা দূরে নিন।`)}
      onPointerDown={event => {
        if (scene.current) { setMotion(false); scene.current.setMotion(false); return; }
        if (!event.isPrimary || event.button !== 0) return;
        drag.current = { start: event.clientX, angle };
        event.currentTarget.setPointerCapture(event.pointerId);
      }}
      onPointerMove={event => {
        if (!drag.current || !event.isPrimary || !event.currentTarget.hasPointerCapture(event.pointerId)) return;
        setAngle(Math.min(60, Math.max(-60, drag.current.angle + (event.clientX - drag.current.start) * 0.5)));
      }}
      onLostPointerCapture={() => { drag.current = null; }}
      onKeyDown={event => {
        const direction = controls.find(item => item[3] === event.key)?.[0];
        if (!direction) return;
        event.preventDefault();
        adjust(direction);
      }}>
      <div ref={host} className="jr-stage-canvas" />
      {(!active || mode !== "3d") && <div className="jr-stage-fallback" aria-hidden="true" style={{ transform: `perspective(850px) rotateY(${angle}deg) scale(${zoom})` }}>
        <BabyGrowthVisual week={week} label="" />
      </div>}
      <span className="jr-stage-label">{current && requestedWeek >= 1 ? t("Your week", "আপনার সপ্তাহ") : t("Viewing", "দেখছেন")} · {number.format(week)}</span>
      {active && mode === "3d" && <span className="jr-stage-label jr-stage-gesture"><Hand size={16} aria-hidden="true" />{t("Drag to turn", "টেনে ঘোরান")}</span>}
      {active && mode !== "3d" && <span className="jr-stage-label jr-stage-gesture" role="status">{mode === "loading" ? t("Loading 3D preview…", "৩ডি খুলছে…") : t("2D illustration", "২ডি চিত্র")}</span>}
    </div>
    <figcaption className="jr-stage-caption">
      <h2>{week < 10 ? t("Early development", "শুরুর সময়") : current && requestedWeek >= 1 ? t("Your baby this week", "আপনার শিশু, এই সপ্তাহে") : t(`Baby at week ${number.format(week)}`, `সপ্তাহ ${number.format(week)}-এ শিশু`)}</h2>
      <p>{t(source.description.en, source.description.bn)}</p>
      <div className="jr-stage-controls">
        {!actionsAfterControls && action}
        {!compact && viewControls}
      </div>
      {compact && <details className="jr-stage-more"><summary>{t("Turn, zoom or listen", "ঘোরান, বড় করুন বা শুনুন")}</summary><div className="jr-stage-controls">{viewControls}</div></details>}
      <p className="text-sm">{t("Educational illustration only — not your baby, not a scan, and not a clinically reviewed model. Size and proportions are artistic, not measured.", "শুধু শিক্ষামূলক নমুনা ছবি — আপনার শিশু নয়, স্ক্যান নয়, চিকিৎসক-পর্যালোচিত মডেলও নয়। আকার ও অনুপাত শিল্পভিত্তিক, মাপা নয়।")}</p>
    </figcaption>
  </figure>;
}
