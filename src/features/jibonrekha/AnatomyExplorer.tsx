"use client";

import { useEffect, useRef, useState } from "react";
import { HeartPulse, Wind, PersonStanding, RotateCcw, RotateCw, ZoomIn, ZoomOut, Focus } from "lucide-react";
import type { AnatomyAction, mountAnatomyScene } from "./anatomy-scene";
import type { HealthMetric } from "./health-history";
import { useL } from "./use-l";

const views = [
  { id: "heart", icon: HeartPulse, title: ["Heart", "হৃদ্‌যন্ত্র"], metric: "heart_average",
    links: ["heart_average", "resting_heart", "blood_pressure", "pulse"] },
  { id: "lungs", icon: Wind, title: ["Lungs", "ফুসফুস"], metric: "oxygen_saturation",
    links: ["oxygen_saturation"] },
  { id: "maternal", icon: PersonStanding, title: ["Maternal health", "মায়ের স্বাস্থ্য"], metric: "weight",
    links: ["weight", "temperature", "hemoglobin"] },
] as const;

const controls = [
  ["left", RotateCcw, "Rotate left", "বাঁয়ে ঘোরান"],
  ["right", RotateCw, "Rotate right", "ডানে ঘোরান"],
  ["in", ZoomIn, "Zoom in", "কাছে আনুন"],
  ["out", ZoomOut, "Zoom out", "দূরে নিন"],
  ["reset", Focus, "Reset view", "আগের অবস্থায় ফেরান"],
] as const;

export function AnatomyExplorer({ metric, onMetric, metricName }: {
  metric: HealthMetric;
  onMetric: (metric: HealthMetric) => void;
  metricName: (metric: HealthMetric) => string;
}) {
  const t = useL();
  const relevant = views.find(entry => entry.links.some(link => link === metric) ||
    (entry.id === "heart" && metric.startsWith("heart_")));
  const [chosen, setChosen] = useState<(typeof views)[number]["id"]>("heart");
  const view = relevant ?? views.find(entry => entry.id === chosen)!;
  const organ = view.id === "maternal" ? undefined : view.id;
  const host = useRef<HTMLDivElement>(null);
  const hotspot = useRef<HTMLButtonElement>(null);
  const scene = useRef<Awaited<ReturnType<typeof mountAnatomyScene>> | null>(null);
  const [mode, setMode] = useState<{ organ: string; status: "ready" | "fallback" }>();
  const status = mode?.organ === organ ? mode?.status : undefined;

  useEffect(() => {
    const target = host.current;
    const marker = hotspot.current;
    if (!organ || !target || !marker) return;
    const controller = new AbortController();
    const fallback = () => {
      controller.abort();
      scene.current?.dispose();
      scene.current = null;
      setMode({ organ, status: "fallback" });
    };
    void (async () => {
      try {
        const { mountAnatomyScene } = await import("./anatomy-scene");
        if (controller.signal.aborted) return;
        const instance = await mountAnatomyScene(target, marker, organ, controller.signal, fallback);
        if (controller.signal.aborted) { instance.dispose(); return; }
        scene.current = instance;
        setMode({ organ, status: "ready" });
      } catch {
        if (!controller.signal.aborted) fallback();
      }
    })();
    return () => {
      controller.abort();
      scene.current?.dispose();
      scene.current = null;
    };
  }, [organ]);

  const move = (action: AnatomyAction) => scene.current?.adjust(action);
  return <section className="jr-atlas" aria-labelledby="jr-atlas-title">
    <header className="jr-atlas-heading">
      <div>
        <p>{t("Educational anatomy", "শিক্ষামূলক অঙ্গচিত্র")}</p>
        <h3 id="jr-atlas-title">{t(view.title[0], view.title[1])}</h3>
      </div>
      {organ && <span className="jr-atlas-mode" role="status">{status === "ready"
        ? t("Interactive 3D", "ঘোরানো যায় এমন ৩ডি")
        : status === "fallback" ? t("Still image", "স্থির চিত্র") : t("Loading 3D", "৩ডি খুলছে")}</span>}
    </header>
    <div className="jr-atlas-stage" data-view={view.id} data-status={status ?? "loading"}>
      <div ref={host} className="jr-atlas-canvas" aria-hidden="true" />
      {(status !== "ready" || !organ) && <div className="jr-atlas-still" role="img"
        aria-label={t(view.title[0], view.title[1])} style={{ backgroundImage: `url(/maternal-anatomy/${view.id}.webp)` }} />}
      <button ref={hotspot} type="button" className="jr-atlas-hotspot" onClick={() => onMetric(view.metric)}
        aria-label={metricName(view.metric)}><view.icon size={19} aria-hidden="true" /></button>
      {organ && status === "ready" && <div className="jr-atlas-controls" role="group"
        aria-label={t("Model view controls", "মডেল দেখার নিয়ন্ত্রণ")}>
        {controls.map(([action, Icon, en, bn]) => <button key={action} type="button" title={t(en, bn)}
          aria-label={t(en, bn)} onClick={() => move(action)}><Icon size={17} aria-hidden="true" /></button>)}
      </div>}
    </div>
    <div className="jr-atlas-options" role="group" aria-label={t("Choose anatomy", "অঙ্গচিত্র বেছে নিন")}>
      {views.map(entry => <button key={entry.id} type="button" aria-pressed={view.id === entry.id}
        onClick={() => { setChosen(entry.id); onMetric(entry.metric); }}>
        <entry.icon size={20} aria-hidden="true" />{t(entry.title[0], entry.title[1])}
      </button>)}
    </div>
    <div className="jr-atlas-related" role="group" aria-label={t("Related readings", "সম্পর্কিত মাপ")}>
      {view.links.map(link => <button key={link} type="button" aria-pressed={metric === link}
        onClick={() => onMetric(link)}>{metricName(link)}</button>)}
    </div>
    <p className="jr-atlas-caption">{t("General anatomy illustration. Your saved measurements appear separately.", "সাধারণ অঙ্গচিত্র। আপনার সংরক্ষিত মাপ আলাদাভাবে দেখানো হয়েছে।")}</p>
    {organ && <a className="jr-atlas-credit" href={organ === "heart"
      ? "https://doi.org/10.48539/HBM449.SHRV.225" : "https://doi.org/10.48539/HBM994.HXJP.575"}>
      {t("Model source · Human Reference Atlas", "মডেলের উৎস · Human Reference Atlas")}
    </a>}
  </section>;
}
