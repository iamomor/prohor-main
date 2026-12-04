"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { ArrowUpRight, Check, ChevronDown, CircleDashed, Clock3, LockKeyhole, MonitorPlay, X, type LucideIcon } from "lucide-react";
import { AppDialog } from "@/components/ui/AppDialog";
import { BartaPreview } from "../care/BartaPreview";
import { BondhonPreview } from "../care/BondhonPreview";
import { ShonketPreview } from "../care/ShonketPreview";
import { featureNotes } from "../capability-notes";
import { copy, statusLabels, type Copy } from "../home-content";
import { useHome } from "../HomeContext";
import { ModuleScreen } from "../product/ModuleScreen";
import { SharedVisitPhones } from "../product/SharedVisitPhones";
import { SectionEyebrow } from "../SectionEyebrow";
import { moduleCapabilities, moduleEntry, moduleSlug, type ModuleName } from "./module-catalog";

type Layout = "adapt" | "card" | "phone";

// Copy below is moved unchanged from the homepage sections these previews used to live in.
const cardCopy: Partial<Record<ModuleName, { title: Copy; text: Copy; preview: () => ReactNode }>> = {
  Barta: { title: copy("A question deserves clarity.", "প্রশ্নের পাশে থাকুক স্পষ্টতা।"), text: copy("Bangla explanations, with sources to open and read.", "বাংলায় ব্যাখ্যার সঙ্গে খুলে পড়ার মতো সূত্র।"), preview: () => <BartaPreview /> },
  Shonket: { title: copy("Help beyond the chatbot.", "চ্যাটবটের বাইরেও সহায়তা।"), text: copy("Reviewed warning signs. A direct path to help.", "পর্যালোচিত সতর্কসংকেত। সহায়তার সরাসরি পথ।"), preview: () => <ShonketPreview /> },
  Bondhon: { title: copy("Connection, with permission.", "অনুমতি নিয়েই সংযোগ।"), text: copy("Choose the people and records before sharing.", "শেয়ারের আগে মানুষ ও রেকর্ড বেছে নিন।"), preview: () => <BondhonPreview /> },
};

const phoneCaptions: Partial<Record<ModuleName, { caption: string; bn: string }>> = {
  Jibonrekha: { caption: "Two stories, held together.", bn: "দুটি গল্প, একসঙ্গে।" },
  Bujhi: { caption: "A little more understanding.", bn: "আরও একটু বোঝাপড়া।" },
  Shusthota: { caption: "Room for the person, too.", bn: "মানুষটির জন্যও জায়গা।" },
  Poth: { caption: "A clearer way forward.", bn: "সামনের পথ আরও পরিষ্কার।" },
};

const statusIcons: Record<keyof typeof statusLabels, LucideIcon> = { Working: Check, Limited: CircleDashed, Simulated: MonitorPlay, Future: Clock3 };

const layoutFor = (name: ModuleName): Layout => name === "Adapt" ? "adapt" : cardCopy[name] ? "card" : "phone";

function FeatureStatus({ name }: { name: ModuleName }) {
  const { t } = useHome();
  const features = moduleCapabilities(name);
  if (!features.length) return null;
  return <details className="module-status">
    <summary>
      <span className="module-status-title">{t(copy("Feature status", "সুবিধার অবস্থান"))}</span>
      <span className="module-status-count font-tag">{features.length}</span>
      <ChevronDown className="module-status-chevron" size={20} aria-hidden="true" />
    </summary>
    <ul>{features.map(feature => {
      const Icon = statusIcons[feature.status];
      return <li key={feature.id}>
        <span className="story-capability-number" aria-label={t(copy(`Capability ${feature.id}`, `সুবিধা ${feature.id}`))}>{String(feature.id).padStart(2, "0")}</span>
        <div><h4>{t(feature.title)}</h4><p>{t(featureNotes[feature.id])}</p></div>
        <span className={`story-status font-tag story-status-${feature.status.toLowerCase()}`}><Icon size={15} aria-hidden="true" />{t(statusLabels[feature.status])}</span>
      </li>;
    })}</ul>
  </details>;
}

function AdaptBody() {
  const { t } = useHome();
  return <div className="module-adapt-stage story-adapt">
    <SharedVisitPhones intro={<>
      <SectionEyebrow>{t(copy("Designed around difference", "ভিন্নতার কথা ভেবে তৈরি"))}</SectionEyebrow>
      <h3 className="module-preview-title">{t(copy("One care. ", "একই যত্ন। "))}<em>{t(copy("Your way.", "আপনার মতো।"))}</em></h3>
      <p className="adapt-lede">{t(copy("The same visit question, three ways to see and answer it. Type a question, then switch: your words stay put.", "সাক্ষাতের একই প্রশ্ন, দেখার ও উত্তর দেওয়ার তিনটি উপায়। প্রশ্ন লিখে উপস্থাপনা বদলান: আপনার লেখা থাকবে।"))}</p>
    </>} />
  </div>;
}

function CardBody({ name }: { name: ModuleName }) {
  const { t } = useHome();
  const card = cardCopy[name];
  if (!card) return null;
  return <div className="module-card-preview care-companion">
    <div className="module-card-copy"><h3 className="module-preview-title">{t(card.title)}</h3><p>{t(card.text)}</p></div>
    {card.preview()}
  </div>;
}

function PhoneBody({ name }: { name: ModuleName }) {
  const caption = phoneCaptions[name];
  return <div className="module-phone-preview">
    <ModuleScreen name={name} />
    {caption && <div className="module-phone-caption"><p className="upgrade-phone-caption" lang="en"><em>{caption.caption}</em></p><p className="upgrade-phone-bangla" lang="bn">{caption.bn}</p></div>}
  </div>;
}

export function ModulePreviewDialog({ name, trigger, onClose }: { name: ModuleName | null; trigger: HTMLElement | null; onClose: () => void }) {
  const { t } = useHome();
  if (!name) return null;
  const entry = moduleEntry(name);
  const Icon = entry.icon;
  const layout = layoutFor(name);
  const titleId = `module-dialog-title-${moduleSlug(name)}`;
  const privateRoute = entry.href.startsWith("/app/");

  return <AppDialog key={name} bare open onClose={onClose} labelledBy={titleId} returnFocusTo={trigger} className={`module-dialog module-dialog-${layout}`}>
    <div className="module-dialog-frame" data-module={moduleSlug(name)}>
      <header className="module-dialog-head">
        <span className="module-dialog-icon" aria-hidden="true"><Icon size={24} /></span>
        <div className="module-dialog-heading">
          <p className="font-tag">{t(copy("Module preview", "মডিউলের নমুনা"))}</p>
          <h2 id={titleId}><span lang="en">{entry.name}</span><span className="module-dialog-bn" lang="bn">{entry.bn}</span></h2>
        </div>
        <button type="button" className="module-dialog-close" onClick={onClose}><X size={20} aria-hidden="true" /><span>{t(copy("Close", "বন্ধ করুন"))}</span></button>
      </header>
      <div className="module-dialog-body">
        <div className="module-dialog-preview">
          {layout === "adapt" ? <AdaptBody /> : layout === "card" ? <CardBody name={name} /> : <PhoneBody name={name} />}
        </div>
        <FeatureStatus name={name} />
      </div>
      <footer className="module-dialog-foot">
        {privateRoute && <p className="module-dialog-note"><LockKeyhole size={16} aria-hidden="true" />{t(copy("Sign in to use your own records.", "নিজের রেকর্ড ব্যবহার করতে সাইন ইন করুন।"))}</p>}
        <Link className="home-button module-dialog-cta" href={entry.href}>{t(entry.cta)}<ArrowUpRight size={19} aria-hidden="true" /></Link>
      </footer>
    </div>
  </AppDialog>;
}
