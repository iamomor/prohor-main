"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { AppButton } from "@/components/ui/AppButton";
import { AppCard } from "@/components/ui/AppCard";
import { AppDialog } from "@/components/ui/AppDialog";
import { useLanguage } from "@/i18n/use-language";
import {
  giftDisclosure, giftLimits, giftPlans, giftProposal, giftRelationships, giftTerms, initialGiftDraft,
  type GiftDraft,
} from "@/lib/membership/gift-of-care";
import { formatBdt } from "@/lib/membership/presentation";

const control = "pro-input min-h-12 w-full min-w-0 rounded-control border border-pro-control-border bg-pro-elevated px-3 py-2";

export function GiftOfCarePlanner() {
  const { t, language } = useLanguage();
  const words = (en: string, bn: string) => t({ en, bn });
  const count = new Intl.NumberFormat(language === "bn" ? "bn-BD" : "en-BD");
  const [draft, setDraft] = useState(initialGiftDraft);
  const [preview, setPreview] = useState<GiftDraft>();
  const [error, setError] = useState(false);
  const [notice, setNotice] = useState<"copied" | "manual" | "downloaded" | "download_failed">();
  const [resetNotice, setResetNotice] = useState(false);
  const [ready, setReady] = useState(false);
  const [trigger, setTrigger] = useState<HTMLButtonElement | null>(null);
  const recipientInput = useRef<HTMLInputElement>(null);
  const attempts = useRef(0);
  const terms = giftTerms(draft.planId, language);
  const proposal = preview && giftProposal(preview, language);

  useEffect(() => {
    const frame = requestAnimationFrame(() => setReady(true));
    return () => cancelAnimationFrame(frame);
  }, []);

  function update(key: keyof GiftDraft, value: string) {
    setDraft(previous => ({ ...previous, [key]: value }));
    setError(false);
    setResetNotice(false);
  }

  function generate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!giftProposal(draft, language)) { setError(true); return; }
    const submitter = (event.nativeEvent as SubmitEvent).submitter;
    setTrigger(submitter instanceof HTMLButtonElement ? submitter : null);
    setNotice(undefined);
    setPreview(draft);
  }

  function close() {
    attempts.current++;
    setPreview(undefined);
    setNotice(undefined);
  }

  async function copyProposal(text: string) {
    const attempt = ++attempts.current;
    try {
      await navigator.clipboard.writeText(text);
      if (attempt === attempts.current) setNotice("copied");
    } catch {
      if (attempt === attempts.current) setNotice("manual");
    }
  }

  function downloadProposal(text: string) {
    let url: string | undefined;
    try {
      url = URL.createObjectURL(new Blob([text], { type: "text/plain;charset=utf-8" }));
      const link = document.createElement("a");
      link.href = url;
      link.download = "prohor-gift-of-care-proposal.txt";
      link.click();
      setNotice("downloaded");
    } catch {
      setNotice("download_failed");
    } finally {
      if (url) window.setTimeout(URL.revokeObjectURL, 1000, url);
    }
  }

  return <div className="mx-auto grid w-full max-w-4xl min-w-0 gap-6">
    <div className="grid gap-3">
      <h1 className="text-3xl font-semibold leading-tight">{words("Gift of Care", "যত্নের উপহার")}</h1>
      <p className="text-lg">{words("Care knows no distance.", "যত্নের কোনো দূরত্ব নেই।")}</p>
      <p className="max-w-prose">{words(
        "Explore a future PROHOR membership sponsorship for someone you care about, from home or abroad.",
        "দেশে বা বিদেশে যেখানেই থাকুন, প্রিয়জনের জন্য ভবিষ্যতের প্রহর সদস্যপদের খরচ বহনের পরিকল্পনা দেখুন।",
      )}</p>
      <p className="rounded-card border border-pro-border bg-pro-surface p-4 font-semibold">{t(giftDisclosure)}</p>
    </div>

    <AppCard as="section" aria-labelledby="gift-setup" className="grid min-w-0 items-start gap-6 md:grid-cols-2">
      <form className="grid min-w-0 gap-4" autoComplete="off" onSubmit={generate}>
        <h2 id="gift-setup" className="text-xl font-semibold">{words("Plan a sponsorship", "পৃষ্ঠপোষকতার পরিকল্পনা করুন")}</h2>
        <label className="grid gap-1">
          {words("Proposed membership", "প্রস্তাবিত সদস্যপদ")}
          <select className={control} disabled={!ready} value={draft.planId} onChange={event => update("planId", event.target.value)}>
            {giftPlans.map(plan => <option key={plan.id} value={plan.id}>{t(plan.name)}</option>)}
          </select>
        </label>
        <p role="status" className="text-pro-muted md:sr-only">{terms && words(
          `Proposed cost ${terms.price} for ${terms.duration}.`,
          `${terms.duration} মেয়াদের প্রস্তাবিত খরচ ${terms.price}।`,
        )}</p>
        <fieldset className="grid min-w-0 gap-3" aria-describedby="gift-privacy">
          <legend className="mb-2 font-semibold">{words("Personalize your proposal (optional)", "প্রস্তাবটি নিজের মতো সাজান (ঐচ্ছিক)")}</legend>
          <p id="gift-privacy" className="text-pro-muted">{words(
            "Use display names only. Keep contact or medical details out. PROHOR does not save or send what you enter.",
            "শুধু প্রদর্শনের জন্য নাম লিখুন। যোগাযোগ বা চিকিৎসার তথ্য দেবেন না। আপনি যা লিখবেন, প্রহর তা সেভ বা পাঠায় না।",
          )}</p>
          <label className="grid gap-1">
            {words("Recipient display name", "প্রাপকের নাম")}
            <input ref={recipientInput} className={control} type="text" maxLength={giftLimits.name} value={draft.recipient} onChange={event => update("recipient", event.target.value)} />
          </label>
          <label className="grid gap-1">
            {words("Your relationship", "আপনাদের সম্পর্ক")}
            <select className={control} value={draft.relationship} onChange={event => update("relationship", event.target.value)}>
              <option value="">{words("Choose a relationship", "সম্পর্ক বেছে নিন")}</option>
              {Object.entries(giftRelationships).map(([key, name]) => <option key={key} value={key}>{t(name)}</option>)}
            </select>
          </label>
          <label className="grid gap-1">
            {words("Sponsor display name", "পৃষ্ঠপোষকের নাম")}
            <input className={control} type="text" maxLength={giftLimits.name} value={draft.sponsor} onChange={event => update("sponsor", event.target.value)} />
          </label>
          <label className="grid gap-1">
            {words("Personal message", "ব্যক্তিগত বার্তা")}
            <textarea className={control} rows={4} maxLength={giftLimits.message} value={draft.message}
              aria-describedby="gift-message-limit" onChange={event => update("message", event.target.value)} />
          </label>
          <p id="gift-message-limit" className="text-pro-muted">{words(
            `Up to ${count.format(giftLimits.message)} characters.`, `সর্বোচ্চ ${count.format(giftLimits.message)} অক্ষর।`,
          )}</p>
        </fieldset>
        {error && <p role="alert" className="text-pro-danger">{words(
          "Review the membership selection and length of the optional fields.",
          "বেছে নেওয়া সদস্যপদ ও ঐচ্ছিক ঘরগুলোর লেখার দৈর্ঘ্য দেখুন।",
        )}</p>}
        <div className="flex flex-wrap gap-2">
          <AppButton type="submit" disabled={!ready} aria-haspopup="dialog">{words("Create gift proposal", "উপহারের প্রস্তাব তৈরি করুন")}</AppButton>
          <AppButton variant="secondary" onClick={() => { setDraft(initialGiftDraft); setError(false); setResetNotice(true); }}>
            {words("Reset planner", "পরিকল্পনা আবার শুরু করুন")}
          </AppButton>
        </div>
        <p role="status" className="empty:sr-only">{resetNotice && words("Planner reset.", "পরিকল্পনা আবার শুরু হয়েছে।")}</p>
      </form>

      {terms && <section className="grid min-w-0 gap-3 rounded-card bg-pro-surface p-[var(--pro-pad-card)]" aria-labelledby="gift-package">
        <h2 id="gift-package" className="text-xl font-semibold">{t(terms.plan.name)}</h2>
        <dl className="grid gap-3">
          <div><dt>{words("Proposed sponsorship cost", "পৃষ্ঠপোষকতার প্রস্তাবিত খরচ")}</dt><dd className="text-2xl font-semibold">{terms.price}</dd></div>
          <div><dt>{words("Proposed duration", "প্রস্তাবিত মেয়াদ")}</dt><dd className="font-semibold">{terms.duration}</dd></div>
        </dl>
        {terms.savings > 0 && <p>{words(
          `Proposed upfront price, ${formatBdt(terms.savings, language)} less than ${count.format(terms.plan.durationMonths ?? 0)} monthly Mother Plus payments.`,
          `${count.format(terms.plan.durationMonths ?? 0)} মাসের মাদার প্লাসের মাসিক পরিশোধের তুলনায় একবারে প্রস্তাবিত মূল্য ${formatBdt(terms.savings, language)} কম।`,
        )}</p>}
        <p className="font-semibold">{words("Premium conveniences", "প্রিমিয়ামের বাড়তি সুবিধা")}</p>
        <ul className="grid list-disc gap-1 ps-5">
          <li>{words("Personal visit organizer", "ব্যক্তিগত সাক্ষাৎ সংগঠক")}</li>
          <li>{words("Reusable visit layouts and custom questions", "আবার ব্যবহারযোগ্য সাক্ষাতের ছক ও নিজের প্রশ্ন")}</li>
        </ul>
        <p>{words(
          "Care Benefits is a separate consultation savings simulator. Consultation funding and recipient redemption are future work.",
          "কেয়ার বেনিফিট পরামর্শে সাশ্রয়ের আলাদা একটি নমুনা হিসাব। পরামর্শে অর্থায়ন ও প্রাপকের উপহার গ্রহণের ব্যবস্থা ভবিষ্যতের কাজ।",
        )}</p>
        <p className="text-pro-muted">{words(
          "This proposal has a fixed duration. Sponsorship does not give anyone access to the recipient’s records or control over their care.",
          "প্রস্তাবে নির্দিষ্ট মেয়াদ আছে। পৃষ্ঠপোষকতা প্রাপকের রেকর্ড দেখার অনুমতি বা তাঁর যত্নের সিদ্ধান্ত নেওয়ার অধিকার দেয় না।",
        )}</p>
      </section>}
    </AppCard>

    <AppDialog open={Boolean(proposal)} onClose={close} labelledBy="gift-preview-title"
      returnFocusTo={trigger} className="max-w-[min(36rem,calc(100%_-_2rem))]">
      {proposal && <div className="grid min-w-0 gap-4 p-[var(--pro-pad-card)]">
        <div className="grid gap-1">
          <p className="font-semibold text-pro-primary">PROHOR | প্রহর</p>
          <h2 id="gift-preview-title" className="text-2xl font-semibold">{proposal.heading}</h2>
        </div>
        <p className="rounded-control bg-pro-surface p-3 font-semibold">{t(giftDisclosure)}</p>
        <dl className="grid gap-3">
          {proposal.details.map(([label, value]) => <div key={label} className="min-w-0">
            <dt className="text-pro-muted">{label}</dt><dd className="font-semibold [overflow-wrap:anywhere]">{value}</dd>
          </div>)}
        </dl>
        {proposal.message && <div className="grid gap-1 border-t border-pro-border pt-3">
          <h3 className="font-semibold">{words("Personal message", "ব্যক্তিগত বার্তা")}</h3>
          <p className="whitespace-pre-wrap [overflow-wrap:anywhere]">{proposal.message}</p>
        </div>}
        <div className="flex flex-wrap gap-2">
          <AppButton variant="secondary" autoFocus onClick={() => { close(); requestAnimationFrame(() => recipientInput.current?.focus()); }}>
            {words("Edit proposal", "প্রস্তাব সম্পাদনা করুন")}
          </AppButton>
          <AppButton onClick={() => void copyProposal(proposal.text)}>{words("Copy proposal", "প্রস্তাব কপি করুন")}</AppButton>
          <AppButton variant="secondary" onClick={() => downloadProposal(proposal.text)}>{words("Download proposal", "প্রস্তাব নামান")}</AppButton>
          <AppButton variant="ghost" onClick={close}>{words("Close preview", "পূর্বরূপ বন্ধ করুন")}</AppButton>
        </div>
        <p role="status" className="empty:sr-only">
          {notice === "copied" && words("Proposal copied.", "প্রস্তাব কপি হয়েছে।")}
          {notice === "manual" && words("Clipboard unavailable. Select and copy the proposal text below.", "ক্লিপবোর্ড ব্যবহার করা যাচ্ছে না। নিচের প্রস্তাবের লেখা নির্বাচন করে কপি করুন।")}
          {notice === "downloaded" && words("Proposal download started.", "প্রস্তাব নামানো শুরু হয়েছে।")}
          {notice === "download_failed" && words("Download unavailable. You can copy the proposal instead.", "ফাইল নামানো যাচ্ছে না। প্রস্তাবটি কপি করতে পারেন।")}
        </p>
        {notice === "manual" && <label className="grid min-w-0 gap-1">
          {words("Proposal text", "প্রস্তাবের লেখা")}
          <textarea className={control} readOnly rows={6} value={proposal.text} onFocus={event => event.currentTarget.select()} />
        </label>}
      </div>}
    </AppDialog>
  </div>;
}
