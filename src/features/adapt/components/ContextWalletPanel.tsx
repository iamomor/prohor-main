"use client";

import { useId, useState } from "react";
import { InlineLiveRegion } from "@/components/accessibility/LiveRegion";
import { useLanguage } from "@/i18n/use-language";
import { lifeStages, type LifeStage, type WalletKey } from "@/lib/contracts/context-wallet";
import { EMPTY_WALLET, saveWallet, type Wallet } from "../lib/context-wallet";
import { useWallet } from "../hooks/useWallet";

type Words = { en: string; bn: string };
export const lifeStageNames: Record<LifeStage, Words> = {
  pregnant: { en: "Pregnant", bn: "গর্ভবতী" },
  after_birth: { en: "After birth", bn: "সন্তান জন্মের পর" },
  after_loss: { en: "After a loss", bn: "সন্তান হারানোর পর" },
  baby_in_hospital: { en: "Baby in hospital", bn: "শিশু হাসপাতালে" },
};
const stageIcons: Record<LifeStage, string> = {
  pregnant: "🤰",
  after_birth: "👶",
  after_loss: "🤍",
  baby_in_hospital: "🏥",
};
const rows: { key: WalletKey; label: Words }[] = [
  { key: "preferred_language", label: { en: "Language", bn: "ভাষা" } },
  { key: "pregnancy_week", label: { en: "Pregnancy week", bn: "গর্ভের সপ্তাহ" } },
  { key: "life_stage", label: { en: "Where I am now", bn: "আমি এখন" } },
];

/** Adapt V1 + V2: what PROHOR's AI may know about her, each with a switch, and the life-stage mode she chose. */
export function ContextWalletPanel() {
  const { language } = useLanguage();
  const bn = language === "bn";
  const w = (words: Words) => (bn ? words.bn : words.en);
  const id = useId();
  const wallet = useWallet();
  const [undo, setUndo] = useState<Wallet | null>(null);
  const [message, setMessage] = useState("");
  const update = (patch: Partial<Wallet>, say?: string) => { saveWallet({ ...wallet, ...patch }); setUndo(null); if (say) setMessage(say); };
  const value = (key: WalletKey) => key === "preferred_language" ? (bn ? "বাংলা" : "English")
    : key === "pregnancy_week" ? (wallet.pregnancyWeek === null ? w({ en: "Not given", bn: "দেওয়া হয়নি" }) : w({ en: `Week ${wallet.pregnancyWeek}`, bn: `সপ্তাহ ${wallet.pregnancyWeek.toLocaleString("bn-BD")}` }))
      : wallet.lifeStage ? w(lifeStageNames[wallet.lifeStage]) : w({ en: "Prefer not to say", bn: "বলতে চাই না" });
  const used = (key: WalletKey) => {
    const use = wallet.lastUsed[key];
    if (!use) return w({ en: "Not used yet", bn: "এখনো ব্যবহার হয়নি" });
    const when = new Date(use.at).toLocaleString(bn ? "bn-BD" : "en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Dhaka" });
    return w({ en: `Last used by ${use.by}, ${when}`, bn: `শেষ ব্যবহার: ${use.by}, ${when}` });
  };

  return (
    <div id="context-wallet">
      <section className="blk" aria-labelledby={`${id}-title`}>
        <h2 id={`${id}-title`} tabIndex={-1} lang={language}>{bn ? "আমি এখন…" : "I am now…"}</h2>
        <p lang={language}>
          {bn
            ? "চাইলে বেছে নিন। এই ডিভাইসেই থাকে। কখনো অনুমান করা হয় না।"
            : "Optional. Stays on this device. Never guessed."}
        </p>
        <fieldset className="sr-fieldset">
          <legend className="sr-only" lang={language}>{bn ? "আমি এখন…" : "I am now…"}</legend>
          <div className="opts">
            {lifeStages.map((stage) => (
              <label key={stage} className="opt" data-checked={wallet.lifeStage === stage || undefined}>
                <input type="radio" name={`${id}-stage`} checked={wallet.lifeStage === stage} onChange={() => update({ lifeStage: stage }, w({ en: `Now: ${lifeStageNames[stage].en}.`, bn: `এখন: ${lifeStageNames[stage].bn}।` }))} />
                <span className="opt-icon" aria-hidden="true">{stageIcons[stage]}</span>
                <span className="opt-title" lang={language}>
                  {w(lifeStageNames[stage])}
                  {wallet.lifeStage === stage ? <span aria-hidden="true"> ✓</span> : null}
                </span>
              </label>
            ))}
            <label className="opt" data-checked={wallet.lifeStage === null || undefined}>
              <input type="radio" name={`${id}-stage`} checked={wallet.lifeStage === null} onChange={() => update({ lifeStage: null }, w({ en: "Life stage not set.", bn: "অবস্থা বেছে নেওয়া হয়নি।" }))} />
              <span className="opt-icon" aria-hidden="true">—</span>
              <span className="opt-title" lang={language}>
                {w({ en: "Prefer not to say", bn: "বলতে চাই না" })}
                {wallet.lifeStage === null ? <span aria-hidden="true"> ✓</span> : null}
              </span>
            </label>
          </div>
        </fieldset>
        {wallet.lifeStage === "after_loss" && (
          <p role="status" lang={language}>
            {bn
              ? "শিশু, খাওয়ানো ও উদযাপনের প্রশ্ন লুকানো থাকবে। আপনার নিজের যত্ন আগে।"
              : "Baby, feeding and celebration prompts are hidden. Your own care comes first."}
          </p>
        )}
        {wallet.lifeStage === "baby_in_hospital" && (
          <p role="status" lang={language}>
            {bn ? "প্রহর খাওয়ানো নিয়ে কিছু জিজ্ঞেস করবে না।" : "PROHOR will not ask about feeding."}
          </p>
        )}
        {wallet.lifeStage === "pregnant" && (
          <>
            <label className="f" htmlFor={`${id}-week`} lang={language}>{bn ? "গর্ভের সপ্তাহ (চাইলে, ০ থেকে ৪৫)" : "Pregnancy week (optional, 0 to 45)"}</label>
            <input id={`${id}-week`} type="number" inputMode="numeric" min={0} max={45} value={wallet.pregnancyWeek ?? ""} onChange={(event) => { const n = event.target.value === "" ? null : Number(event.target.value); update({ pregnancyWeek: n !== null && Number.isInteger(n) && n >= 0 && n <= 45 ? n : null }); }} />
          </>
        )}
      </section>

      <section className="blk" aria-labelledby={`${id}-ai-title`}>
        <h2 id={`${id}-ai-title`} lang={language}>{bn ? "এআই যে তথ্য ব্যবহার করতে পারে" : "Information the AI may use"}</h2>
        <p lang={language}>
          <span className="dev">{bn ? "শুধু এই ডিভাইসে" : "This device only"}</span>
        </p>
        {rows.map((row) => (
          <div className="ctlrow" key={row.key}>
            <div>
              <h3 lang={language}>{w(row.label)}</h3>
              <p lang={language}>{value(row.key)} · {used(row.key)}</p>
            </div>
            <button
              type="button"
              className="switch"
              role="switch"
              aria-checked={wallet.enabled[row.key]}
              aria-label={w(row.label)}
              onClick={() => update({ enabled: { ...wallet.enabled, [row.key]: !wallet.enabled[row.key] } }, `${w(row.label)}: ${!wallet.enabled[row.key] ? w({ en: "on", bn: "চালু" }) : w({ en: "off", bn: "বন্ধ" })}`)}
            >
              <span aria-hidden="true">{wallet.enabled[row.key] ? w({ en: "On", bn: "চালু" }) : w({ en: "Off", bn: "বন্ধ" })}</span>
              <span className="track" aria-hidden="true"><span className="knob" /></span>
            </button>
          </div>
        ))}
        <div className="acts">
          <button type="button" className="btn ghost" lang={language} onClick={() => { const before = wallet; saveWallet({ ...EMPTY_WALLET, enabled: { preferred_language: false, pregnancy_week: false, life_stage: false } }); setUndo(before); setMessage(w({ en: "Cleared. Everything is off.", bn: "মুছে ফেলা হয়েছে। সব বন্ধ।" })); }}>{bn ? "সব মুছুন" : "Clear all"}</button>
          {undo && <button type="button" className="btn ghost" lang={language} onClick={() => { saveWallet(undo); setUndo(null); setMessage(w({ en: "Restored.", bn: "ফিরিয়ে আনা হয়েছে।" })); }}>{bn ? "ফিরিয়ে আনুন" : "Undo"}</button>}
        </div>
        <p lang={language}>
          {bn
            ? "কখনো অন্তর্ভুক্ত নয়: ডায়েরি, বার্তার ইতিহাস, রিপোর্টের ছবি, অবস্থান, ফোন, নাম, মনের অবস্থা।"
            : "Never included: diary, Barta history, report images, location, phone, name, mood."}
        </p>
        <InlineLiveRegion message={message} />
      </section>
    </div>
  );
}
