"use client";

import { useRef, useState, useSyncExternalStore, type KeyboardEvent } from "react";
import { BookOpen, CalendarDays, Check, CircleDashed, Clock3, FileCheck2, HeartHandshake, Layers3, MapPin, MessageCircle, MonitorPlay, ShieldCheck, SlidersHorizontal, Sun, type LucideIcon } from "lucide-react";
import { capabilityGroups, copy, statusLabels } from "./home-content";
import { useHome } from "./HomeContext";
import { SectionEyebrow } from "./SectionEyebrow";
import { preferredModuleIndex } from "./roadmap-selection";
import { featureNotes } from "./capability-notes";

type Status = keyof typeof statusLabels;
type Filter = Status | "All";
const statuses: Status[] = ["Working", "Limited", "Simulated", "Future"];
const statusIcons: Record<Filter, LucideIcon> = { All: Layers3, Working: Check, Limited: CircleDashed, Simulated: MonitorPlay, Future: Clock3 };
const moduleIcons: LucideIcon[] = [SlidersHorizontal, MessageCircle, ShieldCheck, CalendarDays, FileCheck2, Sun, MapPin, HeartHandshake];
const features = capabilityGroups.flatMap(group => group.features);
const counts = Object.fromEntries(statuses.map(status => [status, features.filter(feature => feature.status === status).length])) as Record<Status, number>;
const horizontalLayout = () => matchMedia("(max-width: 767px)").matches || document.documentElement.clientWidth <= parseFloat(getComputedStyle(document.documentElement).fontSize) * 45;
const subscribeOrientation = (callback: () => void) => {
  const observer = new ResizeObserver(callback);
  observer.observe(document.documentElement);
  window.addEventListener("resize", callback);
  return () => { observer.disconnect(); window.removeEventListener("resize", callback); };
};

export function RoadmapExplorer() {
  const { t } = useHome();
  const [selected, setSelected] = useState(() => preferredModuleIndex(capabilityGroups));
  const [filter, setFilter] = useState<Filter>("All");
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);
  const horizontal = useSyncExternalStore(subscribeOrientation, horizontalLayout, () => false);
  function selectModule(index: number) {
    setSelected(index);
    if (filter !== "All" && !capabilityGroups[index].features.some(feature => feature.status === filter)) setFilter("All");
  }
  function selectFilter(next: Filter) {
    if (next !== "All" && counts[next] === 0) return;
    setFilter(next);
    if (next !== "All" && !capabilityGroups[selected].features.some(feature => feature.status === next)) setSelected(preferredModuleIndex(capabilityGroups, [next]));
  }
  function moveTab(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    let next = index;
    if (event.key === "Home") next = 0;
    else if (event.key === "End") next = capabilityGroups.length - 1;
    else if (["ArrowRight", "ArrowDown"].includes(event.key)) next = (index + 1) % capabilityGroups.length;
    else if (["ArrowLeft", "ArrowUp"].includes(event.key)) next = (index + capabilityGroups.length - 1) % capabilityGroups.length;
    else return;
    event.preventDefault(); selectModule(next); tabs.current[next]?.focus({ preventScroll: true });
    tabs.current[next]?.scrollIntoView({ block: "nearest", inline: "nearest", behavior: "instant" });
  }
  return <section id="roadmap" tabIndex={-1} className="story-roadmap story-section refined-roadmap" aria-labelledby="roadmap-title"><div className="home-container">
    <div className="story-section-heading"><div><SectionEyebrow>{t(copy("An ambitious vision. An honest view.", "বড় স্বপ্ন। স্পষ্ট বাস্তবতা।"))}</SectionEyebrow><h2 id="roadmap-title"><em>{t(copy("What’s taking shape.", "যা গড়ে উঠছে।"))}</em></h2></div><p>{t(copy("Working capabilities are live in the signed-in product; Limited ones work within the bounds stated; demo data is synthetic, and clinician review is still pending — Working does not mean clinically approved. Future items are not available yet.", "চলমান সুবিধাগুলো সাইন-ইন করা পণ্যে কাজ করে; সীমিতগুলো উল্লেখিত সীমার মধ্যে কাজ করে; ডেমো তথ্য কৃত্রিম, আর চিকিৎসকীয় পর্যালোচনা এখনও বাকি — চলমান মানেই চিকিৎসাগতভাবে অনুমোদিত নয়। ভবিষ্যতের সুবিধা এখনো পাওয়া যায় না।"))}</p></div>
    <div className="roadmap-filters" role="group" aria-label={t(copy("Filter capabilities by status", "অবস্থান অনুযায়ী সুবিধা বাছাই"))}>{(["All", ...statuses] as Filter[]).map(status => { const Icon = statusIcons[status]; return <button key={status} aria-pressed={filter === status} aria-disabled={status !== "All" && counts[status] === 0 ? true : undefined} onClick={() => selectFilter(status)}><Icon size={17} aria-hidden="true" /><span>{status === "All" ? t(copy("All", "সব")) : t(statusLabels[status])}</span><span className="roadmap-count">{status === "All" ? features.length : counts[status]}</span></button>; })}</div>
    <p className="home-sr-only" id="roadmap-available-note">{t(copy("Includes Working or Limited capabilities", "চলমান বা সীমিত সুবিধা আছে"))}</p><div className="roadmap-explorer"><div className="roadmap-tabs" role="tablist" aria-label={t(copy("Roadmap modules", "পরিকল্পনার মডিউল"))} aria-orientation={horizontal ? "horizontal" : "vertical"}>{capabilityGroups.map((group, index) => { const name = group.name === "Shonket + Bondhon" ? "Shonket" : group.name; const Icon = moduleIcons[index]; const hasCurrent = group.features.some(feature => (["Working", "Limited"] as readonly string[]).includes(feature.status)); return <button key={group.name} role="tab" id={`roadmap-tab-${index}`} aria-controls={`roadmap-panel-${index}`} aria-selected={selected === index} aria-describedby={hasCurrent ? "roadmap-available-note" : undefined} tabIndex={selected === index ? 0 : -1} ref={element => { tabs.current[index] = element; }} onKeyDown={event => moveTab(event, index)} onClick={() => selectModule(index)}><Icon size={19} aria-hidden="true" /><span lang="en">{name}</span>{hasCurrent && <span className="roadmap-available-dot" aria-hidden="true" />}<span className="roadmap-count">{group.features.length}</span></button>; })}</div>
      <div className="roadmap-panels">{capabilityGroups.map((group, index) => { const visible = group.features.filter(feature => filter === "All" || feature.status === filter); return <div key={group.name} id={`roadmap-panel-${index}`} className="roadmap-panel" role="tabpanel" aria-labelledby={`roadmap-tab-${index}`} hidden={selected !== index} tabIndex={0}><div className="roadmap-panel-heading"><span><BookOpen size={18} aria-hidden="true" /><strong lang="en">{group.name}</strong></span><span>{visible.length} / {group.features.length}</span></div><ul>{visible.map(feature => { const Icon = statusIcons[feature.status]; return <li key={feature.id}><span className="story-capability-number" aria-label={t(copy(`Capability ${feature.id}`, `সুবিধা ${feature.id}`))}>{String(feature.id).padStart(2,"0")}</span><div><h3>{t(feature.title)}</h3><p>{t(featureNotes[feature.id])}</p></div><span className={`story-status font-tag story-status-${feature.status.toLowerCase()}`}><Icon size={15} aria-hidden="true" />{t(statusLabels[feature.status])}</span></li>; })}</ul>{!visible.length && <div className="roadmap-empty"><CircleDashed size={28} aria-hidden="true" /><p>{t(copy("No capabilities in this module match this filter.", "এই বাছাই অনুযায়ী এই মডিউলে কোনো সুবিধা নেই।"))}</p><button onClick={() => setFilter("All")}>{t(copy("Show all statuses", "সব অবস্থান দেখুন"))}</button></div>}</div>; })}</div>
    </div><p className="home-sr-only" role="status">{t(copy(`${capabilityGroups[selected].name}: ${capabilityGroups[selected].features.filter(feature => filter === "All" || feature.status === filter).length} matching capabilities.`, `${capabilityGroups[selected].name}: ${capabilityGroups[selected].features.filter(feature => filter === "All" || feature.status === filter).length}টি মিল থাকা সুবিধা।`))}</p>
  </div></section>;
}
