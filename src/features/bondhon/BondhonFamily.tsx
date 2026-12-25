"use client";

import { Copy, Users } from "lucide-react";
import { useState } from "react";
import { ReadAloudButton } from "@/features/adapt";
import { useWallet } from "@/features/adapt/hooks/useWallet";
import { topicContent } from "@/features/shonket/topic-content";
import { useLanguage } from "@/i18n/use-language";
import { describeRole, roleIds, type RoleId } from "./roles";
import { useMotherhoodStage } from "@/features/jibonrekha/use-motherhood-stage";
import styles from "./bondhon.module.css";

/** A weekly note for her supporter (V1): fixed lines and the reviewed WHO signs; she shares it herself.
 * Birth preparation (S3) leads with the reviewed labour signs, then the
 * danger signs. There are no reviewed newborn danger signs in the topic
 * content yet, so S5 keeps the mother's postpartum signs — none invented. */
export function supporterNote(lang: "bn" | "en", stage: "pregnancy" | "labour" | "postpartum", checkup: string | null) {
  const topic = topicContent[stage === "labour" ? "labour-and-childbirth" : stage];
  const danger = (topic.groups.find((group) => group.urgency === "now") ?? topic.groups[0]).items.map((item) => item[lang]);
  const labour = stage === "labour" ? topic.groups[0] : null;
  return lang === "bn"
    ? [
        "এই সপ্তাহে তাঁর পাশে থাকুন। রাতে পানি এনে দেওয়া আর বিশ্রামের সুযোগ করে দেওয়া, ছোট সাহায্যও অনেক।",
        ...(checkup ? [`${checkup} তারিখের চেকআপে তাঁর সঙ্গে যান।`] : []),
        ...(labour ? [`${labour.title.bn} ${labour.items.map((item) => item.bn).join("; ")}।`] : []),
        `এর যেকোনো একটি দেখলে দেরি করবেন না, এখনই হাসপাতালে নিন বা ৯৯৯-এ কল করুন: ${danger.join("; ")}।`,
      ]
    : [
        "Stay close to her this week. Bringing water at night and making room for rest are small things that help a lot.",
        ...(checkup ? [`Go with her to the check-up on ${checkup}.`] : []),
        ...(labour ? [`${labour.title.en} ${labour.items.map((item) => item.en).join("; ")}.`] : []),
        `If you see any one of these, do not wait: take her to hospital now or call 999: ${danger.join("; ")}.`,
      ];
}

export function BondhonFamily() {
  const { language } = useLanguage();
  const lang = language === "bn" ? "bn" : "en";
  const t = (en: string, bn: string) => (lang === "bn" ? bn : en);
  const { lifeStage } = useWallet();
  const [role, setRole] = useState<RoleId>("driver");
  const [checkup, setCheckup] = useState("");
  const [copied, setCopied] = useState("");
  const described = describeRole(role, lang);
  const hidden = lifeStage === "after_loss";
  // Record-derived stage as fallback (this page is public: signed-out and
  // other-role visitors fetch nothing usable and keep the exact previous
  // note; a signed-in mother's own records choose the right danger signs).
  // Her wallet still wins for after-loss hiding (above, unchanged),
  // baby-in-hospital and after-birth; the derived stage only replaces a
  // stale or unset wallet value, matching Barta's starter ordering.
  const motherhood = useMotherhoodStage(true);
  const derivedNoteStage =
    motherhood?.stage === "postpartum_recovery" || motherhood?.stage === "early_motherhood"
      ? "postpartum"
      : motherhood?.stage === "birth_preparation"
        ? "labour"
        : motherhood?.stage
          ? "pregnancy"
          : null;
  const checkupText = checkup && !Number.isNaN(Date.parse(checkup)) ? new Date(`${checkup}T12:00:00`).toLocaleDateString(lang === "bn" ? "bn-BD" : "en-GB", { day: "numeric", month: "long" }) : null;
  const note = supporterNote(lang, lifeStage === "after_birth" || lifeStage === "baby_in_hospital" ? "postpartum" : derivedNoteStage ?? "pregnancy", checkupText);
  const copy = async () => {
    try { await navigator.clipboard.writeText(note.join("\n")); setCopied(t("Copied. Paste it where you choose; PROHOR sends nothing.", "কপি হয়েছে। যেখানে চান পেস্ট করুন; প্রহর কিছু পাঠায় না।")); }
    catch { setCopied(t("Copy did not work here. Select the text and copy it yourself.", "এখানে কপি হলো না। লেখাটি বেছে নিজে কপি করুন।")); }
  };
  return (
    <div className={styles.introColumns}>
      <section className={styles.panel} aria-labelledby="bondhon-roles" data-bondhon-roles>
        <p className={styles.eyebrow}>{t("Preview", "আগে দেখে নিন")}</p>
        <h2 id="bondhon-roles" className="flex items-center gap-2"><Users size={20} aria-hidden="true" />{t("Give each person a job", "প্রত্যেকের একটা দায়িত্ব")}</h2>
        <fieldset className="mt-2 flex flex-wrap gap-2">
          <legend className="sr-only">{t("Role", "দায়িত্ব")}</legend>
          {roleIds.map((id) => (
            <label key={id} className="inline-flex min-h-11 items-center gap-2 rounded-pill border border-pro-control-border px-3">
              <input type="radio" name="bondhon-role" className="size-5 accent-pro-primary" checked={role === id} onChange={() => setRole(id)} />{describeRole(id, lang).name}
            </label>
          ))}
        </fieldset>
        <p className="mt-3" role="status" data-role-summary>{described.summary}</p>
        <p className="mt-2 font-semibold">{t("Never shared through a supporter connection:", "সহায়ক সংযোগের মাধ্যমে কখনো শেয়ার হয় না:")}</p>
        <ul className={styles.plainList}>{described.never.map((item) => <li key={item}>{item}</li>)}</ul>
        <p className={styles.meta}>{t("This preview does not give anyone access and does not share anything. To actually connect a helper, they first make a supporter account and send you their account ID; you then invite them from Account → Supporters with a one-time code, choose the help areas and 7, 14 or 30 days, and can stop it any time. That connection opens none of your records. Separately, in Bondhon you may choose specific record fields to share with a provider — only what you pick, only after you press Send.", "এই আগাম দেখায় কেউ প্রবেশ পান না এবং কিছুই শেয়ার হয় না। সত্যিই সহায়ক যুক্ত করতে তিনি আগে সহায়ক অ্যাকাউন্ট খুলে তাঁর অ্যাকাউন্ট আইডি আপনাকে পাঠাবেন; তারপর ‘অ্যাকাউন্ট → সহায়ক’ থেকে একবার ব্যবহারযোগ্য কোড দিয়ে তাঁকে আমন্ত্রণ জানাবেন, সাহায্যের ক্ষেত্র ও ৭, ১৪ বা ৩০ দিন বাছবেন, এবং যেকোনো সময় বন্ধ করতে পারবেন। এই সংযোগে আপনার কোনো নথি খোলে না। আলাদাভাবে, বন্ধনে আপনি নির্দিষ্ট তথ্য বেছে সেবাদাতার সঙ্গে শেয়ার করতে পারেন — শুধু যা বাছবেন, শুধু ‘পাঠান’ চাপার পর।")}</p>
        <p><a className={styles.textLink} href="/app/account#supporters">{t("Add a supporter in your account", "আপনার অ্যাকাউন্টে সহায়ক যোগ করুন")}</a></p>
        <p><a className={styles.textLink} href="/app/bondhon">{t("Open Bondhon to share with a provider", "সেবাদাতার সঙ্গে শেয়ার করতে বন্ধন খুলুন")}</a></p>
      </section>
      <section className={styles.panel} aria-labelledby="bondhon-note" data-supporter-note>
        <p className={styles.eyebrow}>{t("For him, or for her mother", "স্বামী বা মায়ের জন্য")}</p>
        <h2 id="bondhon-note">{t("A weekly note for your supporter", "সহায়কের জন্য সাপ্তাহিক বার্তা")}</h2>
        {hidden ? (
          <p>{t("Hidden while “After a loss” is chosen in My information.", "“সন্তান হারানোর পর” বেছে নেওয়া থাকায় এটি লুকানো আছে।")}</p>
        ) : (
          <>
            <label className="mt-2 grid max-w-xs gap-1"><span className="font-semibold">{t("Next check-up (only if you want to share it)", "পরের চেকআপ (শুধু শেয়ার করতে চাইলে)")}</span>
              <input type="date" value={checkup} min={new Date().toISOString().slice(0, 10)} onChange={(e) => setCheckup(e.target.value)} className="min-h-11 rounded-field border border-pro-control-border bg-pro-bg px-3" />
            </label>
            <div className="mt-3 grid gap-2" lang={lang}>{note.map((line) => <p key={line}>{line}</p>)}</div>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <button type="button" className="pro-btn pro-btn-secondary" onClick={copy}><Copy size={16} aria-hidden="true" />{t("Copy the note", "বার্তাটি কপি করুন")}</button>
              <ReadAloudButton sensitive={Boolean(checkup)} text={note.join(" ")} language={lang} label={t("Listen", "শুনুন")} />
            </div>
            <p role="status" className="mt-2 text-sm">{copied}</p>
            <p className={styles.meta}>{t("Written from fixed lines and the WHO danger-sign list, not by AI. Wording awaits clinical review.", "নির্দিষ্ট লেখা ও ডব্লিউএইচও-র বিপদচিহ্নের তালিকা থেকে, এআই নয়। লেখার চিকিৎসকীয় যাচাই বাকি।")}</p>
          </>
        )}
      </section>
    </div>
  );
}
