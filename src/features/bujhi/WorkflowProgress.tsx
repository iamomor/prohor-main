import { words } from "./QuickAnswers";

export function WorkflowProgress({ language, current, onNavigate }: { language: "bn" | "en"; current: "add" | "check" | "learn" | "save" | "done";onNavigate?:(step:"add"|"check"|"learn")=>void }) {
  const w = (bn: string, en: string) => words(language, bn, en);
  const steps = [
    ["add", w("আপলোড", "Upload")],
    ["check", w("যাচাই", "Verify")],
    ["learn", w("বুঝুন", "Understand")],
  ] as const;
  const activeIndex = current === "done" || current==="save" ? 2 : steps.findIndex(([step]) => step === current);
  return <ol className="grid min-w-0 grid-cols-3 gap-x-3 gap-y-2" lang={language} aria-label={w("রিপোর্টের ধাপ", "Report progress")}>
    {steps.map(([step, label], index) => <li key={step} aria-current={index === activeIndex ? "step" : undefined} className={index === activeIndex ? "min-w-0 font-semibold text-pro-text" : "min-w-0 text-pro-muted"}>
      <span aria-hidden="true" className={index <= activeIndex ? "mb-1 block h-1 rounded-control bg-pro-primary" : "mb-1 block h-1 rounded-control bg-pro-border"} />
      {onNavigate&&index<activeIndex?<button type="button" className="min-h-12 underline" onClick={()=>onNavigate(step)}>{label}</button>:<span className="[overflow-wrap:anywhere]">{label}</span>}
    </li>)}
  </ol>;
}
