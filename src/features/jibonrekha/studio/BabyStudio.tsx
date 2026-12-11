"use client";

import { useRef, useState, useSyncExternalStore } from "react";
import { ArrowUpRight, ChevronLeft, ChevronRight, Maximize2, RotateCcw, X } from "lucide-react";
import { BabyGrowthVisual } from "../BabyGrowthVisual";
import { careForWeek, careGuideSources, guideWeekRange, whoModelContactWeeks } from "../care-guide-data";
import { ui } from "../jibonrekha-ui";
import { useL } from "../use-l";
import { developmentAssets } from "./development-assets";
import { assetFor, chooseViewer, explore, shownWeek, type Device } from "./studio-model";

function readDevice(): Omit<Device, "online"> {
  if (typeof window === "undefined") return { webgl: false, saveData: false, lowMemory: false };
  let webgl = false;
  try { const canvas = document.createElement("canvas"); webgl = Boolean(canvas.getContext("webgl2") ?? canvas.getContext("webgl")); } catch { webgl = false; }
  const nav = navigator as Navigator & { connection?: { saveData?: boolean }; deviceMemory?: number };
  return { webgl, saveData: Boolean(nav.connection?.saveData), lowMemory: typeof nav.deviceMemory === "number" && nav.deviceMemory <= 2 };
}
const subscribeOnline = (notify: () => void) => { window.addEventListener("online", notify); window.addEventListener("offline", notify); return () => { window.removeEventListener("online", notify); window.removeEventListener("offline", notify); }; };

const trimesterStart = [1, 14, 28] as const;
const trimesterOf = (week: number) => week < 14 ? 0 : week < 28 ? 1 : 2;

/** Educational week explorer. The mother's real week comes only from her pregnancy record (currentWeek);
 * browsing another week changes nothing in the record. */
export function BabyStudio({ currentWeek, explored, onExplore, onOpenGuide }: {
  currentWeek: number | null;
  explored: number | null;
  onExplore: (week: number | null) => void;
  onOpenGuide: () => void;
}) {
  const t = useL();
  const dialog = useRef<HTMLDialogElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const number = new Intl.NumberFormat(t.bn ? "bn-BD" : "en");
  const week = shownWeek(currentWeek, explored);
  const isCurrent = currentWeek !== null && week === currentWeek;
  const asset = assetFor(developmentAssets, week);
  // Explorer renders only in the browser (after records load), so the device can be read once here.
  const [device] = useState(readDevice);
  const online = useSyncExternalStore(subscribeOnline, () => navigator.onLine, () => true);
  const viewer = chooseViewer(developmentAssets, week, { ...device, online });
  const reasonText: Record<string, [string, string]> = {
    "no-reviewed-model": ["3D view: no clinically reviewed 3D model is available for this week, so a 2D illustration is shown.", "৩ডি দৃশ্য: এই সপ্তাহের জন্য চিকিৎসকের যাচাই করা কোনো ৩ডি মডেল নেই, তাই ২ডি চিত্রণ দেখানো হচ্ছে।"],
    "no-webgl": ["3D view is not supported on this device, so a 2D illustration is shown.", "এই ডিভাইসে ৩ডি দৃশ্য চলে না, তাই ২ডি চিত্রণ দেখানো হচ্ছে।"],
    offline: ["You are offline, so the 2D illustration is shown.", "আপনি অফলাইনে আছেন, তাই ২ডি চিত্রণ দেখানো হচ্ছে।"],
    "save-data": ["Data saver is on, so the 2D illustration is shown.", "ডেটা সাশ্রয় চালু আছে, তাই ২ডি চিত্রণ দেখানো হচ্ছে।"],
    "low-memory": ["To keep this device responsive, the 2D illustration is shown.", "ডিভাইস সচল রাখতে ২ডি চিত্রণ দেখানো হচ্ছে।"],
    "missing-asset": ["The picture for this week is not available. Its description is shown instead.", "এই সপ্তাহের ছবি পাওয়া যাচ্ছে না। তার বদলে বর্ণনা দেখানো হচ্ছে।"],
  };
  const care = careForWeek(week);
  const nextContact = whoModelContactWeeks.find(value => value >= week) ?? null;
  const trimesterNames: [string, string][] = [["First trimester", "প্রথম ত্রৈমাসিক"], ["Second trimester", "দ্বিতীয় ত্রৈমাসিক"], ["Third trimester", "তৃতীয় ত্রৈমাসিক"]];
  const go = (next: number) => onExplore(explore(currentWeek, next));
  const notice = t("An educational illustration of typical development at this stage. This is not an ultrasound or a live image of your baby.",
    "এই পর্যায়ের সাধারণ বিকাশের একটি শিক্ষামূলক চিত্রণ। এটি আল্ট্রাসাউন্ড বা আপনার শিশুর সরাসরি ছবি নয়।");

  const controls = <div className="grid gap-3">
    <div className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2">
      <button type="button" className={`${ui.secondary} px-3`} disabled={week <= guideWeekRange.first} onClick={() => go(week - 1)}>
        <ChevronLeft className="size-5" aria-hidden="true" /><span className="sr-only">{t("Previous week", "আগের সপ্তাহ")}</span></button>
      <div className="grid justify-items-center text-center">
        <p role="status" className="text-2xl font-semibold leading-tight">{t(`Week ${number.format(week)}`, `${number.format(week)} সপ্তাহ`)}</p>
        <p className="text-sm text-pro-muted">{t(...trimesterNames[trimesterOf(week)])}</p>
      </div>
      <button type="button" className={`${ui.secondary} px-3`} disabled={week >= guideWeekRange.last} onClick={() => go(week + 1)}>
        <ChevronRight className="size-5" aria-hidden="true" /><span className="sr-only">{t("Next week", "পরের সপ্তাহ")}</span></button>
    </div>
    <input type="range" min={guideWeekRange.first} max={guideWeekRange.last} value={week} onChange={event => go(Number(event.target.value))}
      aria-label={t("Choose a week to explore", "দেখার জন্য সপ্তাহ বেছে নিন")} aria-valuetext={t(`Week ${week}`, `${number.format(week)} সপ্তাহ`)}
      className="h-11 w-full accent-[var(--pro-primary)]" />
    <div className="flex flex-wrap items-center gap-2" role="group" aria-label={t("Jump to a trimester", "ত্রৈমাসিকে যান")}>
      {trimesterStart.map((start, index) => <button key={start} type="button" aria-pressed={trimesterOf(week) === index} onClick={() => go(start)}
        className={`min-h-11 rounded-pill border px-3 text-sm font-semibold transition-colors duration-150 focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-pro-focus motion-reduce:transition-none ${trimesterOf(week) === index ? "border-pro-primary bg-pro-primary text-pro-on-primary" : "border-pro-border bg-pro-elevated"}`}>
        {t(...trimesterNames[index])}</button>)}
      {currentWeek !== null && !isCurrent && <button type="button" onClick={() => onExplore(null)} className={`${ui.link} text-sm`}><RotateCcw className="size-4" aria-hidden="true" />{t("Back to my week", "আমার সপ্তাহে ফিরুন")}</button>}
    </div>
  </div>;

  const picture = (size: string) => <figure className="grid gap-2">
    {viewer.mode === "text" || !asset
      ? <div className={`mx-auto grid aspect-square w-full ${size} place-content-center gap-2 rounded-hero border border-dashed border-pro-border bg-pro-surface p-6 text-center`}>
        <p className="font-semibold">{t(`Week ${number.format(week)}`, `${number.format(week)} সপ্তাহ`)}</p>
        <p className="text-sm text-pro-muted">{t("No picture for this week.", "এই সপ্তাহের ছবি নেই।")}</p>
      </div>
      : <div className={`mx-auto aspect-square w-full ${size} rounded-hero bg-pro-primary p-3`}>
        <BabyGrowthVisual week={week} label={`${t(asset.description.en, asset.description.bn)} ${notice}`} />
      </div>}
    <figcaption className="grid gap-1 text-center text-sm text-pro-muted">
      <span>{notice}</span>
      {viewer.mode !== "3d" && <span role="status">{t(...reasonText[viewer.reason])}</span>}
    </figcaption>
  </figure>;

  return (
    <section aria-labelledby="baby-studio-title" className={`${ui.card} grid gap-5 sm:p-6`}>
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="grid gap-1">
          <h2 id="baby-studio-title" className="text-2xl font-semibold">{t("My baby's development", "আমার শিশুর বিকাশ")}</h2>
          <p className="flex flex-wrap items-center gap-2 text-sm">
            {currentWeek !== null && <span className={ui.tag}>{t(`Your week: ${currentWeek}`, `আপনার সপ্তাহ: ${number.format(currentWeek)}`)}</span>}
            <span className={isCurrent ? ui.tag : ui.limitedTag}>{isCurrent ? t("Showing your week", "আপনার সপ্তাহ দেখছেন") : t(`Exploring week ${week}`, `${number.format(week)} সপ্তাহ ঘুরে দেখছেন`)}</span>
          </p>
        </div>
        <button ref={opener} type="button" className={`${ui.secondary} ${ui.small}`} onClick={() => dialog.current?.showModal()}>
          <Maximize2 className="size-4" aria-hidden="true" />{t("Full screen", "পূর্ণ পর্দায়")}</button>
      </header>
      <div className="grid gap-5 md:grid-cols-[minmax(0,18rem)_minmax(0,1fr)] md:items-start">
        {picture("max-w-[16rem] md:max-w-none")}
        <div className="grid min-w-0 gap-4">
          {controls}
          <div className="grid gap-2">
            <h3 className="font-semibold">{t("What is often discussed around this week", "এই সময়ে সাধারণত যা নিয়ে কথা হয়")}</h3>
            {care.length ? <ul className="grid gap-2">{care.map(item => <li key={item.id} className="grid gap-1 rounded-field bg-pro-surface p-3">
              <span className="font-semibold" lang="bn">{item.title}</span>
              <span className="text-sm" lang="bn">{item.why}</span>
              <a href={careGuideSources[item.source].url} target="_blank" rel="noreferrer" className={`${ui.link} w-fit text-sm`}>{careGuideSources[item.source].label}<ArrowUpRight className="size-4" aria-hidden="true" /></a>
            </li>)}</ul> : <p className="text-pro-muted">{t("No specific check is usually scheduled this week.", "এই সপ্তাহে সাধারণত নির্দিষ্ট কোনো পরীক্ষা থাকে না।")}</p>}
            {nextContact && <p className="text-sm text-pro-muted">{t(`In the WHO model, the next antenatal contact is usually around week ${nextContact}. Your own plan may differ.`, `ডব্লিউএইচও-র মডেলে পরের যোগাযোগ সাধারণত ${number.format(nextContact)} সপ্তাহের কাছাকাছি। আপনার নিজের পরিকল্পনা আলাদা হতে পারে।`)}</p>}
          </div>
          <p className="rounded-field bg-pro-info-soft p-3 text-sm text-pro-info">{t("Week-by-week baby and body-change notes and size comparisons will appear here after clinical review. Until then PROHOR does not show them.",
            "সপ্তাহভিত্তিক শিশুর বিকাশ, মায়ের শরীরের পরিবর্তন ও আকারের তুলনা চিকিৎসকের যাচাইয়ের পরে এখানে দেখানো হবে। তার আগে প্রহর এগুলো দেখায় না।")}</p>
          <button type="button" onClick={onOpenGuide} className={`${ui.link} w-fit`}>{t("Open the full weekly care guide", "পুরো সপ্তাহভিত্তিক যত্নের পথ খুলুন")}<ChevronRight className="size-4" aria-hidden="true" /></button>
        </div>
      </div>

      <dialog ref={dialog} aria-labelledby="baby-studio-full" onClose={() => opener.current?.focus()}
        className="m-auto max-h-[100dvh] w-full max-w-3xl overflow-y-auto rounded-hero bg-pro-bg p-5 text-pro-text backdrop:bg-pro-text/60 sm:p-8">
        <div className="grid gap-5">
          <div className="flex items-center justify-between gap-3">
            <h2 id="baby-studio-full" className="text-2xl font-semibold">{t("My baby's development", "আমার শিশুর বিকাশ")}</h2>
            <button type="button" className={`${ui.secondary} px-3`} onClick={() => dialog.current?.close()}><X className="size-5" aria-hidden="true" /><span className="sr-only">{t("Close", "বন্ধ করুন")}</span></button>
          </div>
          {picture("max-w-[26rem]")}
          {controls}
        </div>
      </dialog>
    </section>
  );
}
