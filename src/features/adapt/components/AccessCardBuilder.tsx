"use client";
import { useRef, useState, type FormEvent } from "react";
import { InlineLiveRegion } from "@/components/accessibility/LiveRegion";
import { useLanguage } from "@/i18n/use-language";
import {
  ACCESS_CARD_ERROR_COPY, ACCESS_NEED_GROUPS, ACCESS_NEEDS, accessCardSections, parseAccessCard, urgentCardLines,
  type AccessCard, type AccessCardError, type UrgentCardOptions,
} from "../lib/access-card";
import styles from "./access-card.module.css";


const btn = "btn plain";
const field = "";
const FIELD_OF: Partial<Record<AccessCardError, string>> = {
  name_too_long: "name", helper_name_too_long: "helperName", helper_phone_invalid: "helperPhone", note_too_long: "note",
  no_needs: "needs", unknown_need: "needs",
};

/**
 * Her visit card: what helps her at a clinic, in her words. Kept in memory on this page only —
 * nothing is saved to the device or account, so it cannot reach another person on a shared phone.
 */
export function AccessCardBuilder() {
  const { language } = useLanguage();
  const bn = language === "bn";
  const [needs, setNeeds] = useState<string[]>([]);
  const [text, setText] = useState({ name: "", helperName: "", helperPhone: "", note: "" });
  const [urgent, setUrgent] = useState<UrgentCardOptions>({});
  const [errors, setErrors] = useState<AccessCardError[]>([]);
  const [card, setCard] = useState<AccessCard | null>(null);
  const [message, setMessage] = useState("");
  const errorBox = useRef<HTMLDivElement>(null);
  const preview = useRef<HTMLHeadingElement>(null);

  const invalid = (name: string) => errors.some(code => FIELD_OF[code] === name);
  const describedBy = (name: string) => (invalid(name) ? "access-card-errors" : undefined);

  function submit(event: FormEvent) {
    event.preventDefault();
    const result = parseAccessCard({ needs, ...text });
    if (!result.ok) {
      setErrors(result.errors); setCard(null);
      requestAnimationFrame(() => errorBox.current?.focus());
      return;
    }
    setErrors([]); setCard(result.card);
    setMessage(bn ? "আপনার কার্ড তৈরি হয়েছে। নিচে দেখুন।" : "Your card is ready. See it below.");
    requestAnimationFrame(() => preview.current?.focus());
  }

  const textInput = (name: keyof typeof text, label: string, extra: object = {}) => (
    <div>
      <label className="f" htmlFor={`access-card-${name}`} lang={language}>{label}</label>
      <input id={`access-card-${name}`} name={name} type="text" value={text[name]} onChange={e => setText({ ...text, [name]: e.target.value })}
        aria-invalid={invalid(name) || undefined} aria-describedby={describedBy(name)} className={field} {...extra} />
    </div>
  );
  const urgentLines = card ? { bn: urgentCardLines({ ...urgent, contactName: card.helperName, contactPhone: card.helperPhone }, "bn"),
    en: urgentCardLines({ ...urgent, contactName: card.helperName, contactPhone: card.helperPhone }, "en") } : null;

  return (
    <section className="blk" aria-labelledby="access-card-title">
      <h2 id="access-card-title" lang={language}>
        {bn ? "আমার সাক্ষাৎ কার্ড" : "My visit card"}
      </h2>
      <p lang={language}>
        {bn
          ? "দেখান বা প্রিন্ট করুন। কোথাও সংরক্ষণ হয় না। এটি আপনার রেকর্ডে কাউকে প্রবেশ দেয় না।"
          : "Show it or print it. Not saved anywhere. It gives nobody access to your records."}
      </p>

      <p className="need-count sr-only" role="status" lang={language}>
        {needs.length === 0
          ? bn ? "এখনো কিছু বেছে নেননি — যেগুলো সাহায্য করে, সেগুলোতে চাপ দিন।" : "Nothing chosen yet — tap the ones that help you."
          : bn ? `${needs.length}টি বেছে নিয়েছেন` : `${needs.length} chosen`}
      </p>
      <form onSubmit={submit} noValidate>
        {errors.length > 0 && (
          <div ref={errorBox} id="access-card-errors" role="alert" tabIndex={-1} className="err">
            <b lang={language}>{bn ? "কার্ড তৈরির আগে এগুলো ঠিক করুন:" : "Please fix these before making your card:"}</b>
            <ul>{errors.map(code => <li key={code} lang={language}>{ACCESS_CARD_ERROR_COPY[code][language]}</li>)}</ul>
          </div>
        )}
        {ACCESS_NEED_GROUPS.map(group => {
          const chosenInGroup = ACCESS_NEEDS.filter(need => need.group === group.id && needs.includes(need.id)).length;
          return (
          <fieldset key={group.id} aria-describedby={describedBy("needs")} className="sr-fieldset need-group">
            <legend className="legend-h" lang={language}>
              {group[language]}
              {chosenInGroup > 0 && <span className="group-count" aria-hidden="true">{chosenInGroup}</span>}
            </legend>
            <div className="checks">
            {ACCESS_NEEDS.filter(need => need.group === group.id).map(need => (
              <label key={need.id} className="need-chip" data-checked={needs.includes(need.id) || undefined}>
                <input type="checkbox" checked={needs.includes(need.id)}
                  onChange={e => setNeeds(e.target.checked ? [...needs, need.id] : needs.filter(id => id !== need.id))} />
                <span lang={language}>{need[language]}</span>
              </label>
            ))}
            </div>
          </fieldset>
          );
        })}
        <details>
          <summary lang={language}>{bn ? "নাম ও একটি নোট যোগ করুন (ঐচ্ছিক)" : "Add names and a note (optional)"}</summary>
        <div className="card-fields">
          {textInput("name", bn ? "আপনার নাম" : "Your name", { maxLength: 120, autoComplete: "name" })}
          {textInput("helperName", bn ? "সহায়কের নাম" : "Helper's name", { maxLength: 120 })}
          {textInput("helperPhone", bn ? "সহায়কের ফোন নম্বর" : "Helper's phone number", { type: "tel", inputMode: "tel", autoComplete: "tel" })}
        </div>
        <div>
          <label className="f" htmlFor="access-card-note" lang={language}>
            {bn ? "আপনার নিজের কথায়" : "In your own words"}
          </label>
          <textarea id="access-card-note" name="note" rows={3} maxLength={300} value={text.note} onChange={e => setText({ ...text, note: e.target.value })}
            aria-invalid={invalid("note") || undefined} aria-describedby={describedBy("note")} className={field} />
        </div>
        </details>
        <fieldset className="sr-fieldset">
          <legend className="legend-h" lang={language}>{bn ? "জরুরি কার্ডে যোগ করুন (ঐচ্ছিক)" : "Add to the urgent card (optional)"}</legend>
          <div className="checks urgent-chips">
          {([["", bn ? "কিছু না" : "Nothing"], ["pregnant", bn ? "আমি গর্ভবতী" : "I am pregnant"], ["recently-gave-birth", bn ? "আমি সম্প্রতি সন্তান জন্ম দিয়েছি" : "I gave birth recently"]] as const).map(([value, label]) => (
            <label key={value} className="need-chip" data-checked={(urgent.stage ?? "") === value || undefined}>
              <input type="radio" name="urgent-stage" checked={(urgent.stage ?? "") === value}
                onChange={() => setUrgent({ ...urgent, stage: value || undefined })} />
              <span lang={language}>{label}</span>
            </label>
          ))}
          <label className="need-chip" data-checked={urgent.cannotHear === true || undefined}>
            <input type="checkbox" checked={urgent.cannotHear === true}
              onChange={e => setUrgent({ ...urgent, cannotHear: e.target.checked })} />
            <span lang={language}>{bn ? "আমি শুনতে পাই না" : "I cannot hear"}</span>
          </label>
          </div>
        </fieldset>
        <div className="acts">
          <button type="submit" className="btn" lang={language}>
            {bn ? "আমার কার্ড তৈরি করুন" : "Make my card"}
          </button>
        </div>
      </form>

      <InlineLiveRegion message={message} />
      {card && urgentLines && (
        <>
          <div className={`${styles.printCard} card-preview`}>
            {(["bn", "en"] as const).map((lang, index) => (
              <div key={lang} className="print" lang={lang}>
                <h3 ref={index === 0 ? preview : undefined} tabIndex={index === 0 ? -1 : undefined}>
                  {lang === "bn" ? "আমার সাক্ষাৎ কার্ড" : "MY VISIT CARD"}
                </h3>
                {card.name && <p>{card.name}</p>}
                <ul>
                  {accessCardSections(card, lang).flatMap((section) =>
                    section.items.map((item) => <li key={item}>{item}</li>),
                  )}
                </ul>
                {card.note && <p>{card.note}</p>}
                {(card.helperName || card.helperPhone) && (
                  <p>
                    {lang === "bn" ? "আমার সহায়ক" : "My helper"}:{" "}
                    {[card.helperName, card.helperPhone].filter(Boolean).join(" ")}
                  </p>
                )}
                <ul>
                  {urgentLines[lang].map((line) => <li key={line}><b>{line}</b></li>)}
                </ul>
                <small>{lang === "bn" ? "এটি কোনো মেডিকেল রেকর্ড নয়।" : "This is not a medical record."}</small>
              </div>
            ))}
          </div>
          <div className="acts">
            <button type="button" className="btn" onClick={() => window.print()} lang={language}>{bn ? "প্রিন্ট করুন" : "Print"}</button>
            <button type="button" className={btn} lang={language}
              onClick={() => { setCard(null); setMessage(bn ? "কার্ড মুছে ফেলা হয়েছে।" : "Card cleared."); }}>
              {bn ? "কার্ড মুছুন" : "Clear card"}
            </button>
          </div>
        </>
      )}
    </section>
  );
}
