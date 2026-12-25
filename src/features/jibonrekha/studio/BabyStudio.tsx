"use client";

import { useEffect, useId, useRef, useState, type MouseEvent } from "react";
import { ArrowUpRight, ChevronLeft, ChevronRight, RotateCcw, X } from "lucide-react";
import { ReadAloudButton } from "@/features/adapt";
import { Baby, Heart, Stethoscope, FileText, Plus, Maximize2 } from "./PrototypeIcons";
import { BabyStage } from "./BabyStage";
import { careForWeek, careGuideSources, guideWeekRange, whoModelContactWeeks } from "../care-guide-data";
import { ui } from "../jibonrekha-ui";
import { useL } from "../use-l";
import { developmentAssets } from "./development-assets";
import { assetFor, explore, shownWeek } from "./studio-model";

const trimesterStart = [6, 20, 32] as const;
const trimesterOf = (week: number) => week < 14 ? 0 : week < 28 ? 1 : 2;

/** Educational week explorer. The mother's real week comes only from her pregnancy record (currentWeek);
 * browsing another week changes nothing in the record. */
export function BabyStudio({ currentWeek, explored, onExplore, onOpenGuide, onWriteNote, questions, onAddQuestion }: {
  currentWeek: number | null;
  explored: number | null;
  onExplore: (week: number | null) => void;
  onOpenGuide: () => void;
  onWriteNote?: () => void;
  questions: readonly string[];
  onAddQuestion: (question: string) => void;
}) {
  const t = useL();
  const dialog = useRef<HTMLDialogElement>(null);
  const opener = useRef<HTMLButtonElement | null>(null);
  const pickerId = useId();
  const pickerTrigger = useRef<HTMLButtonElement>(null);
  const fullScreenPickerTrigger = useRef<HTMLButtonElement>(null);
  const number = new Intl.NumberFormat(t.bn ? "bn-BD" : "en");
  const week = shownWeek(currentWeek, explored);
  const isCurrent = currentWeek !== null && week === currentWeek;
  const asset = assetFor(developmentAssets, week);
  const care = careForWeek(week).sort((a,b) => b.firstWeek - a.firstWeek);
  const practicalCare = (week < 14 ? [["Take medicines as your doctor directed", "ডাক্তারের দেওয়া ওষুধ সময়মতো নিন"], ["Arrange your first visit", "প্রথম ভিজিটের তারিখ ঠিক করুন"], ["Keep questions for your visit", "কিছু জানতে চাইলে প্রশ্নের তালিকায় লিখে রাখুন"]] : week < 28 ? [["Bring earlier reports to your visit", "ভিজিটে আগের রিপোর্ট সঙ্গে নিন"], ["Record blood pressure when measured", "রক্তচাপ মাপা হলে এখানে লিখে রাখুন"], ["Note any new symptoms", "শরীরে নতুন কিছু লাগলে নোট লিখুন"]] : [["Pack your hospital bag", "হাসপাতালের ব্যাগ গুছিয়ে রাখুন"], ["Choose who will accompany you", "কে সঙ্গে যাবেন, ঠিক করে রাখুন"], ["Read or listen to warning signs", "বিপদচিহ্নগুলো একবার শুনে নিন"]]).map(([en,bn]) => t(en,bn));
  const question = care[0] ? t(`I want to know about ${care[0].titleEn}`, `${care[0].title} নিয়ে জানতে চাই`) : null;
  const questionAdded = question !== null && questions.includes(question);
  const nextContact = whoModelContactWeeks.find(value => value >= week) ?? null;
  const go = (next: number) => onExplore(explore(currentWeek, next));
  const [expanded, setExpanded] = useState<"larger" | "full" | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  function openLarger(event: MouseEvent<HTMLButtonElement>, full = false) {
    opener.current = event.currentTarget;
    setPickerOpen(false);
    setExpanded(full ? "full" : "larger");
    dialog.current?.showModal();
  }

  const triIndex = trimesterOf(week);
  const trimesters = [t("First trimester", "প্রথম ত্রৈমাসিক"), t("Second trimester", "দ্বিতীয় ত্রৈমাসিক"), t("Third trimester", "তৃতীয় ত্রৈমাসিক")];
  const roundBtn = "grid size-11 shrink-0 place-items-center rounded-full border-[1.5px] border-pro-control-border bg-pro-elevated text-lg font-semibold text-pro-text hover:bg-pro-surface focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-pro-focus disabled:opacity-40";

  function closePicker(inDialog: boolean) {
    setPickerOpen(false);
    (inDialog ? fullScreenPickerTrigger : pickerTrigger).current?.focus();
  }
  useEffect(() => {
    if (!pickerOpen) return;
    const popovers = document.querySelectorAll(".jr-week-picker-popover");
    (expanded ? popovers[popovers.length - 1] : popovers[0])?.querySelector<HTMLButtonElement>(".jr-week-choice")?.focus();
    const onPointerDown = (event: PointerEvent) => {
      if (!(event.target as HTMLElement).closest(".jr-week-controls")) setPickerOpen(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [pickerOpen, expanded]);

  const weekPicker = (inDialog: boolean) => <div className={"jr-week-browser " + (inDialog ? "jr-week-dialog" : "jr-week-page") + " grid min-w-0 grid-cols-[minmax(0,1fr)] gap-3 [overflow-wrap:anywhere]"}>
    <div className="jr-week-controls relative flex min-w-0 items-center gap-2">
      <button type="button" className={roundBtn} disabled={week <= guideWeekRange.first} onClick={() => go(week - 1)}><ChevronLeft className="size-5" aria-hidden="true" /><span className="sr-only">{t("Previous week", "আগের সপ্তাহ")}</span></button>
      <button ref={inDialog ? fullScreenPickerTrigger : pickerTrigger} type="button" aria-haspopup="true" aria-controls={`${pickerId}-${inDialog ? "dialog" : "page"}`} aria-expanded={pickerOpen} onClick={() => setPickerOpen(open => !open)}
        className="jr-week-picker-trigger flex min-w-0 flex-1 items-center justify-between gap-1 border border-pro-control-border bg-pro-elevated text-start focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-pro-focus"
        onKeyDown={event => { if (event.key === "Escape" && pickerOpen) { event.preventDefault(); closePicker(inDialog); } }}>
        <span className="grid min-w-0 [overflow-wrap:anywhere]"><small className="text-xs text-pro-muted">{t("Week you are viewing", "যে সপ্তাহ দেখছেন")}</small><b role="status">{t(`Week ${number.format(week)}`, `সপ্তাহ ${number.format(week)}`)}</b>{!inDialog && isCurrent && <span className="jr-week-current">{t("Your week", "আপনার সপ্তাহ")}</span>}</span><span aria-hidden="true">▾</span>
      </button>
      <button type="button" className={roundBtn} disabled={week >= guideWeekRange.last} onClick={() => go(week + 1)}><ChevronRight className="size-5" aria-hidden="true" /><span className="sr-only">{t("Next week", "পরের সপ্তাহ")}</span></button>
      {pickerOpen && <div id={`${pickerId}-${inDialog ? "dialog" : "page"}`} role="group" aria-label={t("Choose a week", "সপ্তাহ বাছুন")} onKeyDown={event => { if (event.key === "Escape") { event.preventDefault(); closePicker(inDialog); } }}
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
    <label className="grid gap-1 text-sm font-semibold text-pro-muted">
      <span className={inDialog ? undefined : "sr-only"}>{t("Explore by week", "সপ্তাহ ধরে দেখুন")}</span>
      <input className="min-h-11 w-full accent-[var(--pro-primary)]" type="range" min={guideWeekRange.first} max={guideWeekRange.last} value={week}
        aria-valuetext={t(`Week ${week}`, `সপ্তাহ ${number.format(week)}`)} onChange={event => go(Number(event.target.value))} />
    </label>
    <div className="jr-week-trimesters grid grid-cols-3 rounded-pill bg-pro-surface p-1" role="group" aria-label={t("Trimester", "ত্রৈমাসিক")}>
      {trimesterStart.map((start, index) => <button key={start} type="button" aria-pressed={triIndex === index} onClick={() => go(start)}
        className={`min-h-10 rounded-pill px-2 text-sm font-semibold focus-visible:outline-3 focus-visible:outline-pro-focus ${triIndex === index ? "bg-pro-elevated text-pro-text shadow-sm" : "text-pro-muted"}`}>{inDialog || !t.bn ? trimesters[index] : ["১ম ত্রৈমাসিক", "২য় ত্রৈমাসিক", "৩য় ত্রৈমাসিক"][index]}</button>)}
    </div>
  </div>;

  return (
    <section aria-labelledby="baby-studio-title" className="jr-baby-studio @container grid gap-4">
      <h2 id="baby-studio-title" className="sr-only">{t("My baby's growth", "শিশুর বেড়ে ওঠা")}</h2>
      <div className="jr-viewer grid gap-4">
        <div className="jr-viewer-stage">
          <BabyStage week={week} current={isCurrent} active={!expanded} actionsAfterControls action={<>
            <button type="button" onClick={event => openLarger(event, true)}><Maximize2 size={18} aria-hidden="true" />{t("Full screen", "পুরো পর্দা")}</button>

          </>} />
        </div>
        <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] content-start gap-[.9rem]">
          {isCurrent ? <p className="jr-viewer-status sr-only bg-pro-success-soft font-semibold text-pro-success"><span aria-hidden="true">● </span>{t("This is your current week. It moves on by itself every day.", "এটা আপনার এখনকার সপ্তাহ — প্রতিদিন নিজে এগোয়")}</p>
            : <p className="jr-viewer-status bg-pro-warning-soft text-pro-warning">{currentWeek === null
              ? t(`Shown as an example — your dates are not entered yet. You are exploring week ${week}.`, `উদাহরণ হিসেবে দেখানো হচ্ছে — আপনার তারিখ দেওয়া নেই। আপনি সপ্তাহ ${number.format(week)} ঘুরে দেখছেন`)
              : t(`You are exploring week ${week}.`, `আপনি সপ্তাহ ${number.format(week)} ঘুরে দেখছেন`)}{currentWeek !== null && <> · <button type="button" onClick={() => onExplore(null)} className={`${ui.link} min-h-0 text-sm`}><RotateCcw className="size-4" aria-hidden="true" />{t(`Back to my week (${currentWeek})`, `আমার সপ্তাহে (${number.format(currentWeek)}) ফিরুন`)}</button></>}</p>}
          {weekPicker(false)}
          <div className="jr-week-cards">
            <div className="jr-viewer-card"><h3><Baby size={20} aria-hidden="true" />{t("Baby now", "শিশু এখন")}</h3><p>{asset ? t(asset.description.en, asset.description.bn) : ""}</p></div>
            <div className="jr-viewer-card"><h3><Heart size={20} aria-hidden="true" />{t("Your care", "আপনার যত্ন")}{!isCurrent && t(" · general information", " · সাধারণ তথ্য")}</h3><ul>{practicalCare.map(text => <li key={text}>{text}</li>)}</ul></div>
            <div className="jr-viewer-card"><h3><Stethoscope size={20} aria-hidden="true" />{t("Discuss with your doctor", "ডাক্তারের সঙ্গে আলোচনা")}</h3>{care[0] && <p>{t.bn ? care[0].title : care[0].titleEn}</p>}
              {question && <button type="button" aria-disabled={questionAdded || questions.length >= 15} className={ui.link} onClick={() => { if (!questionAdded && questions.length < 15) onAddQuestion(question); }}><Plus size={20} aria-hidden="true" />{t("Add to question list", "প্রশ্নের তালিকায় রাখুন")}</button>}
              <p role="status" className="text-sm text-pro-muted">{questionAdded ? t("Added to visit preparation", "ভিজিটের প্রস্তুতিতে যোগ হয়েছে") : questions.length >= 15 ? t("The list has 15 questions", "তালিকায় ১৫টি প্রশ্ন আছে") : ""}</p>
            </div>
          </div>
          <div className="jr-week-source text-sm text-pro-muted"><FileText size={18} aria-hidden="true" />{t("Source: ", "উৎস: ")}<a href={careGuideSources.who.url} target="_blank" rel="noopener noreferrer">{t("WHO antenatal care guideline", "WHO প্রসবপূর্ব যত্নের নির্দেশিকা")}</a> · {t("Clinician and Bangla translation review pending", "চিকিৎসক ও বাংলা অনুবাদের পর্যালোচনা বাকি")} <ReadAloudButton compact text={(asset ? t(asset.description.en, asset.description.bn) : "") + "। " + practicalCare.join("। ")} language={t.bn ? "bn" : "en"} label={t("Listen", "শুনুন")} /></div>
          <details className="jr-week-more"><summary className="min-h-11 cursor-pointer text-pro-primary">{t("More information about this week and ways to see it", "এই সপ্তাহের আরও তথ্য ও দেখার উপায়")}</summary><div className="grid gap-3">
            {care.map(item => <div key={item.id}><b>{t.bn ? item.title : item.titleEn}</b><p>{t.bn ? item.why : item.whyEn}</p><a href={careGuideSources[item.source].url} target="_blank" rel="noopener noreferrer" className={ui.link}>{careGuideSources[item.source].label}<ArrowUpRight size={16} aria-hidden="true" /></a></div>)}
            {nextContact && <p className="text-sm text-pro-muted">{t("In the WHO model, the next antenatal contact is usually around week " + nextContact + ". Your own plan may differ.", "ডব্লিউএইচও-র মডেলে পরের যোগাযোগ সাধারণত " + number.format(nextContact) + " সপ্তাহের কাছাকাছি। আপনার নিজের পরিকল্পনা আলাদা হতে পারে।")}</p>}
            <div className="jr-viewer-actions flex flex-wrap gap-3"><button type="button" onClick={onOpenGuide} className={ui.primary}>{t("What to do this week", "এই সপ্তাহে কী করবেন")}</button>{onWriteNote && <button type="button" onClick={onWriteNote} className={ui.secondary}>{t("Write something about this", "এ নিয়ে কিছু লিখে রাখুন")}</button>}<button type="button" onClick={event => openLarger(event)} className={ui.secondary}>{t("See it bigger", "বড় করে দেখুন")}</button></div>
          </div></details>

        </div>
      </div>

      <dialog ref={dialog} aria-labelledby="baby-studio-full" onClose={() => { setExpanded(null); setPickerOpen(false); opener.current?.focus(); }}
        className={`m-auto max-h-[100dvh] w-full overflow-y-auto bg-pro-bg p-5 text-pro-text backdrop:bg-pro-text/60 sm:p-8 ${expanded === "full" ? "h-dvh max-w-none" : "max-w-3xl rounded-hero"}`}>
        <div className="grid gap-5">
          <div className="flex items-center justify-between gap-3">
            <h2 id="baby-studio-full" className="text-2xl font-semibold">{t("My baby's growth", "শিশুর বেড়ে ওঠা")}</h2>
            <button type="button" className={roundBtn} onClick={() => dialog.current?.close()}><X className="size-5" aria-hidden="true" /><span className="sr-only">{t("Close", "বন্ধ করুন")}</span></button>
          </div>
          {expanded && <BabyStage week={week} current={isCurrent} />}
          {weekPicker(true)}
        </div>
      </dialog>
    </section>
  );
}
