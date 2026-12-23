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
const lifeStageHelp: Record<LifeStage, Words> = {
  pregnant: { en: "Pregnancy wording across PROHOR.", bn: "প্রহরজুড়ে গর্ভকালের কথা।" },
  after_birth: { en: "Your own recovery and your baby's care.", bn: "আপনার সেরে ওঠা ও শিশুর যত্ন।" },
  after_loss: { en: "Baby prompts, feeding topics and celebrations are hidden. Your own care and help come first.", bn: "শিশু-বিষয়ক প্রশ্ন, খাওয়ানোর বিষয় ও উদযাপন লুকানো থাকবে। আপনার নিজের যত্ন ও সহায়তা আগে।" },
  baby_in_hospital: { en: "Your own care stays in view. PROHOR asks nothing about feeding.", bn: "আপনার নিজের যত্ন সামনে থাকবে। খাওয়ানো নিয়ে কিছু জিজ্ঞেস করা হবে না।" },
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
    <section className="blk" id="context-wallet" aria-labelledby={`${id}-title`}>
      <h2 id={`${id}-title`} tabIndex={-1} lang={language}>{bn ? "আমার তথ্য, আমার হাতে" : "My information, in my hands"}</h2>
      <p className="sub" lang={language}>{bn ? "প্রহরের এআই শুধু এখানে চালু রাখা তথ্যই জানতে পারে। প্রতিটি বন্ধ করা যায়। এগুলো এই ডিভাইসে থাকে, কারো সাথে শেয়ার হয় না, কখনো অনুমান করা হয় না।" : "PROHOR's AI may only know what is switched on here. Each item can be switched off. They stay on this device, are never shared, and are never guessed."}</p>

      <h3 lang={language}>{bn ? "আমি এখন…" : "I am now…"}</h3>
      <fieldset className="sr-fieldset">
        <legend className="sr-only" lang={language}>{bn ? "আমি এখন…" : "I am now…"}</legend>
        {lifeStages.map((stage) => (
          <label key={stage} className="check">
            <input type="radio" name={`${id}-stage`} checked={wallet.lifeStage === stage} onChange={() => update({ lifeStage: stage }, w({ en: `Now: ${lifeStageNames[stage].en}.`, bn: `এখন: ${lifeStageNames[stage].bn}।` }))} />
            <span lang={language}>{w(lifeStageNames[stage])}<small>{w(lifeStageHelp[stage])}</small></span>
          </label>
        ))}
        <label className="check">
          <input type="radio" name={`${id}-stage`} checked={wallet.lifeStage === null} onChange={() => update({ lifeStage: null }, w({ en: "Life stage not set.", bn: "অবস্থা বেছে নেওয়া হয়নি।" }))} />
          <span lang={language}>{w({ en: "Prefer not to say", bn: "বলতে চাই না" })}</span>
        </label>
      </fieldset>

      <label className="f" htmlFor={`${id}-week`} lang={language}>{bn ? "গর্ভের সপ্তাহ (চাইলে)" : "Pregnancy week (optional)"}</label>
      <input id={`${id}-week`} type="number" inputMode="numeric" min={0} max={45} style={{ maxWidth: "13.75rem" }} value={wallet.pregnancyWeek ?? ""} onChange={(event) => { const n = event.target.value === "" ? null : Number(event.target.value); update({ pregnancyWeek: n !== null && Number.isInteger(n) && n >= 0 && n <= 45 ? n : null }); }} />

      <h3 style={{ marginTop: "1.625rem" }} lang={language}>{bn ? "এআই যে তথ্য ব্যবহার করতে পারে" : "Information the AI may use"}</h3>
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
            <span className="st">{wallet.enabled[row.key] ? w({ en: "On", bn: "চালু" }) : w({ en: "Off", bn: "বন্ধ" })}</span>
            <span className="knob" />
          </button>
        </div>
      ))}

      <div className="row-actions">
        <button type="button" className="btn plain" lang={language} onClick={() => { const before = wallet; saveWallet({ ...EMPTY_WALLET, enabled: { preferred_language: false, pregnancy_week: false, life_stage: false } }); setUndo(before); setMessage(w({ en: "Cleared. Everything is off.", bn: "মুছে ফেলা হয়েছে। সব বন্ধ।" })); }}>{bn ? "সব মুছুন" : "Clear all"}</button>
        {undo && <button type="button" className="btn ghost" lang={language} onClick={() => { saveWallet(undo); setUndo(null); setMessage(w({ en: "Restored.", bn: "ফিরিয়ে আনা হয়েছে।" })); }}>{bn ? "ফিরিয়ে আনুন" : "Undo"}</button>}
      </div>
      <p className="note" lang={language}>{bn ? "এগুলো কখনো এআই-তে যায় না: ডায়েরি, বার্তার কথোপকথন, রিপোর্টের ছবি, অবস্থান, ফোন নম্বর, নাম, মনের অবস্থার এন্ট্রি।" : "Never sent to AI: diary, Barta chat history, report images, location, phone number, name, mood entries."}</p>
      <InlineLiveRegion message={message} />
    </section>
  );
}
