"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { MapPin, MessageSquare, Phone, UserRound } from "lucide-react";
import { useLanguage } from "@/i18n/use-language";
import { contactState, dialable, smsHref, type ContactState } from "./emergency-contact";
import styles from "./shonket.module.css";

/** The first thing on Shonket: 999 first, then her own saved contact, then nearby care.
 * Nothing here waits for sign-in, location or the network before 999 can be tapped.
 * PROHOR never places a call or sends a message: each link opens her phone's own app and she finishes it there. */
export function EmergencyActions() {
  const { t } = useLanguage();
  const [contact, setContact] = useState<ContactState>({ kind: "loading" });
  const [place, setPlace] = useState<{ kind: "none" | "asking" | "added" | "denied" | "unsupported"; link?: string }>({ kind: "none" });

  useEffect(() => {
    const controller = new AbortController();
    fetch("/auth/account", { cache: "no-store", credentials: "same-origin", signal: controller.signal })
      .then(async response => setContact(contactState(response.status, response.ok ? await response.json() : null)))
      .catch(() => { if (!controller.signal.aborted) setContact({ kind: "failed" }); });
    return () => controller.abort();
  }, []);

  function addLocation() {
    if (place.kind === "asking" || place.kind === "added") return;
    if (!("geolocation" in navigator)) { setPlace({ kind: "unsupported" }); return; }
    setPlace({ kind: "asking" });
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => setPlace({ kind: "added", link: `https://maps.google.com/?q=${coords.latitude.toFixed(5)},${coords.longitude.toFixed(5)}` }),
      () => setPlace({ kind: "denied" }),
      { enableHighAccuracy: false, timeout: 10000, maximumAge: 120000 },
    );
  }

  return (
    <section aria-labelledby="emergency-actions-title">
      <h2 id="emergency-actions-title" className={styles.sotH2}>{t({ en: "Need help now?", bn: "এখনই সাহায্য দরকার?" })}</h2>
      <p className={styles.sotSub}>{t({ en: "If it is urgent, do not wait for a reply.", bn: "জরুরি হলে উত্তরের জন্য অপেক্ষা করবেন না।" })}</p>

      <a href="tel:999" className={styles.sotCall999} aria-label={t({ en: "Call 999 (emergency)", bn: "৯৯৯-এ কল করুন (জরুরি)" })}>
        <span className={styles.sotBig999} aria-hidden="true">{t({ en: "999", bn: "৯৯৯" })}</span>
        <span className={styles.sotCall999Text}>
          {t({ en: "Call now (emergency)", bn: "এখনই কল করুন (জরুরি)" })}
          <small>{t({ en: "National Emergency Service · 24 hours · free", bn: "জাতীয় জরুরি সেবা · ২৪ ঘণ্টা · বিনা খরচে" })}</small>
        </span>
        <Phone size={30} aria-hidden="true" />
      </a>
      <p className={styles.sotDisc}>{t({
        en: "One tap opens your phone's dialer with 999 ready — then press call there. PROHOR does not place the call and cannot see whether it connected. On a computer with no dialer app, dial 999 from any phone.",
        bn: "একবার চাপলেই আপনার ফোনের ডায়ালারে ৯৯৯ তৈরি হয়ে খুলবে — তারপর সেখানে কল বোতাম চাপুন। প্রহর নিজে কল করে না, কল লাগল কি না তা-ও দেখতে পায় না। কম্পিউটারে ডায়ালার অ্যাপ না থাকলে যেকোনো ফোন থেকে ৯৯৯ ডায়াল করুন।" })}</p>
      <a href="tel:16263" className={styles.sotCall16263} aria-label={t({ en: "Call 16263 (health advice line)", bn: "১৬২৬৩-এ কল করুন (স্বাস্থ্য বাতায়ন)" })}>
        <Phone size={20} aria-hidden="true" />
        <span className={styles.sotN16263} aria-hidden="true">{t({ en: "16263", bn: "১৬২৬৩" })}</span>
        {t({ en: "Call (Shastho Batayon — for advice, not emergency)", bn: "এ কল করুন (স্বাস্থ্য বাতায়ন — পরামর্শের জন্য, জরুরির জন্য নয়)" })}
      </a>
      <p className={styles.sotDisc}>{t({
        en: "One tap opens your phone's dialer with 16263 ready — then press call there.",
        bn: "একবার চাপলেই আপনার ফোনের ডায়ালারে ১৬২৬৩ তৈরি হয়ে খুলবে — তারপর সেখানে কল বোতাম চাপুন।" })}</p>

      <div className={styles.sotRow} aria-live="polite">
        <span className={styles.sotRowIc}><UserRound size={27} aria-hidden="true" /></span>
        <div className={styles.sotGrow}>
          <h3>{t({ en: "Your emergency contact", bn: "আপনার জরুরি যোগাযোগ" })}</h3>
          {contact.kind === "loading" && <p>{t({ en: "Checking your saved contact…", bn: "রাখা যোগাযোগ দেখা হচ্ছে…" })}</p>}
          {contact.kind === "signed-out" && <p>{t({ en: "Sign in to see the emergency contact you saved. ", bn: "রাখা জরুরি যোগাযোগ দেখতে সাইন ইন করুন। " })}<Link className={styles.sotLink} href="/sign-in?next=/app/care/new">{t({ en: "Sign in (sign-in needed)", bn: "সাইন ইন করুন (সাইন ইন লাগবে)" })}</Link></p>}
          {contact.kind === "none" && <p>{t({ en: "You have not saved an emergency contact. ", bn: "আপনি কোনো জরুরি যোগাযোগ রাখেননি। " })}<Link className={styles.sotLink} href="/app/account">{t({ en: "Add one in your account", bn: "অ্যাকাউন্টে যোগ করুন" })}</Link></p>}
          {contact.kind === "failed" && <p>{t({ en: "Your saved contact could not be loaded (you may be offline). Use your phone's own contacts.", bn: "রাখা যোগাযোগ আনা যায়নি (হয়তো ইন্টারনেট নেই)। ফোনের নিজের কন্টাক্ট তালিকা ব্যবহার করুন।" })}</p>}
          {contact.kind === "ready" && <>
            <p><strong>{contact.name || t({ en: "Saved contact", bn: "রাখা যোগাযোগ" })}</strong>{contact.relation && ` · ${contact.relation}`} · <span lang="en" dir="ltr">{contact.phone}</span></p>
            <div className={styles.sotChips}>
              <a href={`tel:${dialable(contact.phone)}`} className={styles.sotChip}><Phone size={18} aria-hidden="true" /> {t({ en: "Call", bn: "কল করুন" })}</a>
              <a href={smsHref(contact.phone, place.link)} className={styles.sotChip}><MessageSquare size={18} aria-hidden="true" /> {t({ en: "Text", bn: "মেসেজ লিখুন" })}</a>
              <button type="button" onClick={addLocation} aria-disabled={place.kind === "asking" || place.kind === "added"} className={styles.sotChip}><MapPin size={18} aria-hidden="true" /> {t({ en: "Add my location to the text", bn: "মেসেজে আমার অবস্থান যোগ করুন" })}</button>
            </div>
            <p className={styles.sotDisc}>{t({
              en: "Text opens your messaging app with \"Please call me as soon as you can.\" Nothing about your health is included. You check it and press send; PROHOR cannot confirm it was delivered.",
              bn: "মেসেজ খুললে লেখা থাকবে “যত তাড়াতাড়ি পারো আমাকে ফোন দাও।” আপনার স্বাস্থ্যের কোনো তথ্য থাকে না। আপনি দেখে নিজে পাঠাবেন; পৌঁছাল কি না প্রহর নিশ্চিত করতে পারে না।" })}</p>
            {place.kind === "asking" && <p role="status">{t({ en: "Asking your phone for your location…", bn: "ফোনের কাছে অবস্থান চাওয়া হচ্ছে…" })}</p>}
            {place.kind === "added" && <p role="status">{t({ en: "Location added to the text. It is only shared if you send the message.", bn: "মেসেজে অবস্থান যোগ হয়েছে। মেসেজ পাঠালেই শুধু তা যাবে।" })}</p>}
            {(place.kind === "denied" || place.kind === "unsupported") && <p role="status">{t({ en: "Location is not available. The text works without it; say your address or a landmark on the call.", bn: "অবস্থান পাওয়া যায়নি। এটি ছাড়াই মেসেজ পাঠানো যাবে; কলে ঠিকানা বা পরিচিত জায়গার নাম বলুন।" })}</p>}
          </>}
        </div>
      </div>

      <div className={styles.sotRow}>
        <span className={`${styles.sotRowIc} ${styles.sotPin}`}><MapPin size={27} aria-hidden="true" /></span>
        <div className={styles.sotGrow}>
          <h3><Link href="/poth" className={styles.sotLink}>{t({ en: "Find nearby care in Poth", bn: "পথ-এ কাছের সেবাকেন্দ্র খুঁজুন" })}</Link></h3>
          <p>{t({ en: "The directory does not confirm that a place can handle an emergency. Call before you travel if you can.", bn: "তালিকা থেকে নিশ্চিত হওয়া যায় না যে কোনো কেন্দ্র জরুরি চিকিৎসা দিতে পারে। সম্ভব হলে যাওয়ার আগে ফোন করুন।" })}</p>
        </div>
      </div>
    </section>
  );
}
