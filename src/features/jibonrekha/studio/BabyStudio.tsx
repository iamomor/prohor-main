"use client";

import { useRef, useState, useSyncExternalStore } from "react";
import { ArrowUpRight, ChevronLeft, ChevronRight, Maximize2, RotateCcw, X } from "lucide-react";
import { BabyGrowthVisual } from "../BabyGrowthVisual";
import { careForWeek, careGuideSources, guideWeekRange, whoModelContactWeeks } from "../care-guide-data";
import { ui } from "../jibonrekha-ui";
import { Speak } from "./V4";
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
export function BabyStudio({ currentWeek, explored, onExplore, onOpenGuide, onWriteNote }: {
  currentWeek: number | null;
  explored: number | null;
  onExplore: (week: number | null) => void;
  onOpenGuide: () => void;
  onWriteNote?: () => void;
}) {
  const t = useL();
  const dialog = useRef<HTMLDialogElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const pickerTrigger = useRef<HTMLButtonElement>(null);
  const fullScreenPickerTrigger = useRef<HTMLButtonElement>(null);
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
  const go = (next: number) => onExplore(explore(currentWeek, next));
  const [rotation, setRotation] = useState(0);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [questionSaved, setQuestionSaved] = useState(false);
  const turn = (delta: number) => setRotation(value => Math.max(-60, Math.min(60, value + delta)));
  // Drag turns the illustration left/right, clamped to ±60° so it never shows its blank back.
  function startDrag(event: React.PointerEvent<HTMLDivElement>) {
    const startX = event.clientX;
    const startRotation = rotation;
    const target = event.currentTarget;
    target.setPointerCapture(event.pointerId);
    const move = (moveEvent: PointerEvent) => setRotation(Math.max(-60, Math.min(60, startRotation + (moveEvent.clientX - startX) * 0.5)));
    const end = () => { target.removeEventListener("pointermove", move); target.removeEventListener("pointerup", end); target.removeEventListener("pointercancel", end); };
    target.addEventListener("pointermove", move);
    target.addEventListener("pointerup", end);
    target.addEventListener("pointercancel", end);
  }
  const notice = t("An educational illustration of typical development at this stage. This is not an ultrasound or a live image of your baby.",
    "এই পর্যায়ের সাধারণ বিকাশের একটি শিক্ষামূলক চিত্রণ। এটি আল্ট্রাসাউন্ড বা আপনার শিশুর সরাসরি ছবি নয়।");

  const triIndex = trimesterOf(week);
  const trimesters = [t("First trimester", "প্রথম ত্রৈমাসিক"), t("Second trimester", "দ্বিতীয় ত্রৈমাসিক"), t("Third trimester", "তৃতীয় ত্রৈমাসিক")];
  const roundBtn = "grid size-11 shrink-0 place-items-center rounded-full border-[1.5px] border-pro-control-border bg-pro-elevated text-lg font-semibold text-pro-text hover:bg-pro-surface focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-pro-focus disabled:opacity-40";

  const orb = (big: boolean) => <figure className="grid justify-items-center gap-2">
    {viewer.mode === "text" || !asset
      ? <div className="grid aspect-square w-[min(280px,80%)] place-content-center gap-2 rounded-full border border-dashed border-pro-border bg-pro-surface p-6 text-center">
        <p className="font-semibold">{t(`Week ${number.format(week)}`, `সপ্তাহ ${number.format(week)}`)}</p>
        <p className="text-sm text-pro-muted">{t("No picture for this week.", "এই সপ্তাহের ছবি নেই।")}</p>
      </div>
      : <div className={`relative [perspective:900px] ${big ? "w-[min(420px,90%)]" : "mt-[2.6rem] w-[min(280px,80%)]"}`}>
        <div tabIndex={0} role="img" aria-label={`${t(asset.description.en, asset.description.bn)} ${t("Left and right arrow keys turn it.", "বাম-ডান তীর চাপলে ঘোরে।")}`}
          onKeyDown={event => { if (event.key === "ArrowLeft") turn(-25); if (event.key === "ArrowRight") turn(25); }}
          onPointerDown={startDrag}
          className="relative aspect-square cursor-grab touch-none overflow-hidden rounded-full bg-pro-primary shadow-[inset_-18px_-24px_40px_rgb(80_20_25/0.35),0_22px_40px_rgb(125_47_55/0.28)] transition-transform duration-300 [transform-style:preserve-3d] focus-visible:outline-3 focus-visible:outline-offset-4 focus-visible:outline-pro-focus active:cursor-grabbing active:transition-none motion-reduce:transition-none"
          style={{ transform: `rotateY(${rotation}deg) rotateX(4deg)` }}>
          <div className="size-full scale-[1.18]"><BabyGrowthVisual week={week} label="" /></div>
          <span aria-hidden="true" className="pointer-events-none absolute inset-0 rounded-full bg-[radial-gradient(circle_at_32%_26%,rgb(255_255_255/0.45),transparent_38%)]" />
        </div>
        <span className="jr-viewer-floor" aria-hidden="true" />
      </div>}
    <div className="my-1.5 flex gap-[.6rem]">
      <button type="button" className={roundBtn} onClick={() => turn(-25)}><span aria-hidden="true">↺</span><span className="sr-only">{t("Turn left", "বামে ঘোরান")}</span></button>
      <button type="button" className={roundBtn} onClick={() => setRotation(0)}><span aria-hidden="true">◎</span><span className="sr-only">{t("Face front", "সামনে থেকে দেখুন")}</span></button>
      <button type="button" className={roundBtn} onClick={() => turn(25)}><span aria-hidden="true">↻</span><span className="sr-only">{t("Turn right", "ডানে ঘোরান")}</span></button>
    </div>
    <figcaption className="grid w-full max-w-xs gap-1 text-start text-sm text-pro-muted">
      <span>{notice}</span>
      {viewer.mode !== "3d" && <span>{t(...reasonText[viewer.reason])}</span>}
    </figcaption>
  </figure>;

  function closePicker(inDialog: boolean) {
    setPickerOpen(false);
    (inDialog ? fullScreenPickerTrigger : pickerTrigger).current?.focus();
  }

  const weekPicker = (inDialog: boolean) => <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-3 [overflow-wrap:anywhere]">
    <div className="jr-week-controls relative flex min-w-0 items-center gap-2">
      <button type="button" className={roundBtn} disabled={week <= guideWeekRange.first} onClick={() => go(week - 1)}><ChevronLeft className="size-5" aria-hidden="true" /><span className="sr-only">{t("Previous week", "আগের সপ্তাহ")}</span></button>
      <button ref={inDialog ? fullScreenPickerTrigger : pickerTrigger} type="button" aria-expanded={pickerOpen} onClick={() => setPickerOpen(open => !open)}
        className="jr-week-picker-trigger flex min-w-0 flex-1 items-center justify-between gap-1 border border-pro-control-border bg-pro-elevated text-start focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-pro-focus"
        onKeyDown={event => { if (event.key === "Escape" && pickerOpen) { event.preventDefault(); closePicker(inDialog); } }}>
        <span className="grid min-w-0 [overflow-wrap:anywhere]"><small className="text-xs text-pro-muted">{t("Week you are viewing", "যে সপ্তাহ দেখছেন")}</small><b role="status">{t(`Week ${number.format(week)}`, `সপ্তাহ ${number.format(week)}`)}</b></span><span aria-hidden="true">▾</span>
      </button>
      <button type="button" className={roundBtn} disabled={week >= guideWeekRange.last} onClick={() => go(week + 1)}><ChevronRight className="size-5" aria-hidden="true" /><span className="sr-only">{t("Next week", "পরের সপ্তাহ")}</span></button>
      {pickerOpen && <div role="group" aria-label={t("Choose a week", "সপ্তাহ বাছুন")} onKeyDown={event => { if (event.key === "Escape") { event.preventDefault(); closePicker(inDialog); } }}
        className="jr-week-picker-popover absolute top-full z-20 mt-1.5 grid max-h-[340px] gap-1 overflow-y-auto rounded-card border border-pro-border bg-pro-elevated p-3 shadow-lg">
        {([[1, 13], [14, 27], [28, guideWeekRange.last]] as const).map(([from, to], index) => <div key={from}>
          <small className="mt-1 mb-1 block text-xs font-semibold text-pro-muted">{trimesters[index]}</small>
          <div className="grid grid-cols-7 gap-1">{Array.from({ length: to - from + 1 }, (_, j) => from + j).map(n => <button key={n} type="button" aria-pressed={n === week}
            onClick={() => { go(n); closePicker(inDialog); }}
            className="jr-week-choice relative min-h-9 rounded-[9px] bg-pro-surface text-sm font-semibold hover:bg-pro-border focus-visible:outline-3 focus-visible:outline-pro-focus">
            {number.format(n)}{n === currentWeek && <><span aria-hidden="true" className="absolute bottom-0.5 left-1/2 size-1 -translate-x-1/2 rounded-full bg-current" /><span className="sr-only">{t(", your week", ", আপনার সপ্তাহ")}</span></>}
          </button>)}</div>
        </div>)}
        <p className="mt-1 text-xs text-pro-muted">{t("Dotted box = your current week", "• দাগ দেওয়া ঘর = আপনার এখনকার সপ্তাহ")}</p>
      </div>}
    </div>
    <div className="jr-week-trimesters grid grid-cols-3 rounded-pill bg-pro-surface p-1" role="group" aria-label={t("Trimester", "ত্রৈমাসিক")}>
      {trimesterStart.map((start, index) => <button key={start} type="button" aria-pressed={triIndex === index} onClick={() => go(start)}
        className={`min-h-10 rounded-pill px-2 text-sm font-semibold focus-visible:outline-3 focus-visible:outline-pro-focus ${triIndex === index ? "bg-pro-elevated text-pro-text shadow-sm" : "text-pro-muted"}`}>{trimesters[index]}</button>)}
    </div>
  </div>;

  return (
    <section aria-labelledby="baby-studio-title" className="@container grid gap-4">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div className="grid min-w-0 gap-0.5">
          <h2 id="baby-studio-title" className="font-[family-name:var(--pro-font-heading)] text-2xl font-semibold">{t("My baby's growth", "শিশুর বেড়ে ওঠা")}</h2>
          <p className="text-sm text-pro-muted">{t("Drag the picture left or right with a mouse or finger. The picture changes with the week.", "ছবিটা মাউস বা আঙুল দিয়ে ডানে-বামে ঘুরিয়ে দেখুন। সপ্তাহ বদলালে ছবিও বদলায়।")}</p>
        </div>
        <button ref={opener} type="button" className={`${ui.secondary} ${ui.small}`} onClick={() => { setPickerOpen(false); dialog.current?.showModal(); }}><Maximize2 className="size-4" aria-hidden="true" />{t("View larger", "বড় করে দেখুন")}</button>
      </header>
      <div className="jr-viewer grid rounded-[24px] border @min-[721px]:grid-cols-2">
        <div className="jr-viewer-stage relative grid content-start justify-items-center">
          <p className="jr-viewer-week jr-ink-clay absolute top-[1.1rem] start-[1.4rem] text-5xl">{number.format(week)}<small className="block text-xs text-pro-muted">{t("week", "সপ্তাহ")}</small></p>
          {orb(false)}
        </div>
        <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] content-start gap-[.9rem] p-[1.4rem]">
          {isCurrent ? <p className="jr-viewer-status bg-pro-success-soft font-semibold text-pro-success"><span aria-hidden="true">● </span>{t("This is your current week. It moves on by itself every day.", "এটা আপনার এখনকার সপ্তাহ — প্রতিদিন নিজে এগোয়")}</p>
            : <p className="jr-viewer-status bg-pro-warning-soft text-pro-warning">{t(`You are exploring week ${week}.`, `আপনি সপ্তাহ ${number.format(week)} ঘুরে দেখছেন`)}{currentWeek !== null && <> · <button type="button" onClick={() => onExplore(null)} className={`${ui.link} min-h-0 text-sm`}><RotateCcw className="size-4" aria-hidden="true" />{t(`Back to my week (${currentWeek})`, `আমার সপ্তাহে (${number.format(currentWeek)}) ফিরুন`)}</button></>}</p>}
          {weekPicker(false)}
          <div className="jr-viewer-card grid gap-2 rounded-card border bg-pro-elevated">
            <small className="text-xs font-semibold text-pro-muted">{t("What is often discussed around this week", "এই সময়ে সাধারণত যা নিয়ে কথা হয়")}</small>
            {care.length ? care.map(item => <div key={item.id} className="grid gap-0.5">
              <b lang="bn">{item.title}</b><span className="text-sm text-pro-muted" lang="bn">{item.why}</span>
              <a href={careGuideSources[item.source].url} target="_blank" rel="noopener noreferrer" className={`${ui.link} min-h-0 w-fit text-sm`}>{t("Where this comes from", "কোথা থেকে জানলাম")}: {careGuideSources[item.source].label}<ArrowUpRight className="size-4" aria-hidden="true" /></a>
            </div>) : <p className="text-sm text-pro-muted">{t("No specific check is usually scheduled this week.", "এই সপ্তাহে সাধারণত নির্দিষ্ট কোনো পরীক্ষা থাকে না।")}</p>}
            {nextContact && <p className="text-xs text-pro-muted">{t(`In the WHO model, the next antenatal contact is usually around week ${nextContact}. Your own plan may differ.`, `ডব্লিউএইচও-র মডেলে পরের যোগাযোগ সাধারণত ${number.format(nextContact)} সপ্তাহের কাছাকাছি। আপনার নিজের পরিকল্পনা আলাদা হতে পারে।`)}</p>}
          </div>
          {asset && <div className="jr-viewer-card rounded-card bg-pro-surface"><small className="text-xs font-semibold text-pro-muted">{t("What the picture shows", "ছবিতে যা দেখছেন")}</small><p className="text-sm">{t(asset.description.en, asset.description.bn)}</p></div>}
          <p className="text-sm text-pro-muted">{t("Week-by-week baby and body changes and size comparisons will be added here after clinical review.", "প্রতি সপ্তাহে শিশু ও শরীরের পরিবর্তন, আর শিশু কত বড় — এসব চিকিৎসকের যাচাইয়ের পর এখানে যোগ হবে।")}</p>
          <div className="jr-viewer-actions flex flex-wrap gap-[.7rem]">
            <button type="button" onClick={onOpenGuide} className={`${ui.primary} ${ui.small}`}>{t("What to do this week", "এই সপ্তাহে কী করবেন")}</button>
            {onWriteNote && <button type="button" onClick={onWriteNote} className={`${ui.secondary} ${ui.small}`}>{t("Write something about it", "এ নিয়ে কিছু লিখে রাখুন")}</button>}
          </div>
        </div>
      </div>

      <div className="wkbar">
        <button type="button" className="round" disabled={week <= 1} aria-label={t("Previous week", "আগের সপ্তাহ")} onClick={() => go(week - 1)}><ChevronLeft className="i" aria-hidden="true" /></button>
        <div className="wkn"><b>{t("Week", "সপ্তাহ")} {number.format(week)}</b>
          {isCurrent ? <span className="chip clay">{t("Your week", "আপনার সপ্তাহ")}</span>
            : currentWeek !== null && <button type="button" className="link" onClick={() => onExplore(null)}>{t("Back to my week", "আমার সপ্তাহে ফিরুন")}</button>}
        </div>
        <button type="button" className="round" disabled={week >= 41} aria-label={t("Next week", "পরের সপ্তাহ")} onClick={() => go(week + 1)}><ChevronRight className="i" aria-hidden="true" /></button>
      </div>
      <label className="sr" htmlFor="jr4-week-range">{t("Choose a week", "সপ্তাহ বাছুন")}</label>
      <input id="jr4-week-range" className="range" type="range" min={1} max={41} step={1} value={week}
        aria-valuetext={t(`Week ${week}`, `সপ্তাহ ${number.format(week)}`)} onChange={e => go(Number(e.target.value))} />
      <div className="tris" role="group" aria-label={t("Trimester", "ত্রৈমাসিক")}>
        {([6, 20, 32] as const).map((w, i) => <button key={w} type="button" aria-pressed={triIndex === i} onClick={() => go(w)}>{trimesters[i]}</button>)}
      </div>
      <div className="info3">
        <div className="soft"><h3>{t("Baby now", "শিশু এখন")}</h3><p>{asset ? t(asset.description.en, asset.description.bn) : notice}</p></div>
        <div className="soft"><h3>{t("Your care", "আপনার যত্ন")}</h3>
          {care.length ? <ul>{care.map(item => <li key={item.id} lang="bn">{item.why}</li>)}</ul>
            : <p>{t("No specific check is usually scheduled this week.", "এই সপ্তাহে সাধারণত নির্দিষ্ট কোনো পরীক্ষা থাকে না।")}</p>}</div>
        <div className="soft"><h3>{t("Discuss with the doctor", "ডাক্তারের সঙ্গে আলোচনা")}</h3>
          <p>{care[0] ? <span lang="bn">{care[0].title}</span> : t("Write your questions for the next visit.", "পরের ভিজিটের প্রশ্ন লিখে রাখুন।")}</p>
          <button type="button" className="link" aria-pressed={questionSaved} onClick={() => {
            const q = care[0]?.title; if (!q) return;
            try {
              const raw = window.localStorage.getItem("prohor:jibonrekha:visit-choice");
              const choice = raw ? JSON.parse(raw) as { questions?: string[] } : {};
              const questions = [...new Set([...(choice.questions ?? []), q])].slice(0, 15);
              window.localStorage.setItem("prohor:jibonrekha:visit-choice", JSON.stringify({ ...choice, questions }));
              setQuestionSaved(true);
            } catch { onWriteNote?.(); }
          }}>{questionSaved ? `✓ ${t("Kept in my questions", "প্রশ্নের তালিকায় রাখা হয়েছে")}` : `+ ${t("Keep in my questions", "প্রশ্নের তালিকায় রাখুন")}`}</button></div>
      </div>
      <p className="small muted">📄 {t("Source: WHO antenatal care guidance · clinician and Bangla review pending", "উৎস: WHO প্রসবপূর্ব যত্নের নির্দেশিকা · চিকিৎসক ও বাংলা অনুবাদের পর্যালোচনা বাকি")} <Speak text={asset ? t(asset.description.en, asset.description.bn) : notice} /></p>

      <dialog ref={dialog} aria-labelledby="baby-studio-full" onClose={() => { setPickerOpen(false); opener.current?.focus(); }}
        className="m-auto max-h-[100dvh] w-full max-w-3xl overflow-y-auto rounded-hero bg-pro-bg p-5 text-pro-text backdrop:bg-pro-text/60 sm:p-8">
        <div className="grid gap-5">
          <div className="flex items-center justify-between gap-3">
            <h2 id="baby-studio-full" className="text-2xl font-semibold">{t("My baby's growth", "শিশুর বেড়ে ওঠা")}</h2>
            <button type="button" className={roundBtn} onClick={() => dialog.current?.close()}><X className="size-5" aria-hidden="true" /><span className="sr-only">{t("Close", "বন্ধ করুন")}</span></button>
          </div>
          {orb(true)}
          {weekPicker(true)}
        </div>
      </dialog>
    </section>
  );
}
