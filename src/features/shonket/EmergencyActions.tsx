"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { MapPin, MessageSquare, Phone, UserRound } from "lucide-react";
import { useLanguage } from "@/i18n/use-language";
import { contactState, dialable, smsHref, type ContactState } from "./emergency-contact";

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

  const big = "inline-flex min-h-14 items-center justify-center gap-2 rounded-control px-5 text-lg font-semibold focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-pro-focus";
  return (
    <section aria-labelledby="emergency-actions-title" className="grid gap-4 rounded-card border-2 border-pro-danger bg-pro-elevated p-4 sm:p-5">
      <h2 id="emergency-actions-title" className="text-xl font-semibold">{t({ en: "Need help now?", bn: "এখনই সাহায্য দরকার?" })}</h2>

      <div className="grid gap-2">
        <a href="tel:999" className={`${big} bg-pro-danger text-white`}>
          <Phone size={22} aria-hidden="true" /> {t({ en: "Call 999 (emergency)", bn: "৯৯৯-এ কল করুন (জরুরি)" })}
        </a>
        <p className="text-sm text-pro-muted">{t({
          en: "Opens your phone's dialer with 999. You press call. PROHOR does not place the call and cannot see whether it connected. On a computer, dial 999 from any phone.",
          bn: "আপনার ফোনের ডায়ালারে ৯৯৯ খুলবে, কল বোতাম আপনিই চাপবেন। প্রহর কল করে না, কল লাগল কি না তা-ও দেখতে পায় না। কম্পিউটারে থাকলে যেকোনো ফোন থেকে ৯৯৯ ডায়াল করুন।" })}</p>
        <a href="tel:16263" className={`${big} min-h-12 border border-pro-control-border text-base text-pro-text`}>
          <Phone size={19} aria-hidden="true" /> {t({ en: "Call 16263 (health advice line)", bn: "১৬২৬৩-এ কল করুন (স্বাস্থ্য বাতায়ন)" })}
        </a>
      </div>

      <div className="grid gap-2 border-t border-pro-border pt-4" aria-live="polite">
        <h3 className="flex items-center gap-2 font-semibold"><UserRound size={19} aria-hidden="true" /> {t({ en: "Your emergency contact", bn: "আপনার জরুরি যোগাযোগ" })}</h3>
        {contact.kind === "loading" && <p className="text-sm text-pro-muted">{t({ en: "Checking your saved contact…", bn: "রাখা যোগাযোগ দেখা হচ্ছে…" })}</p>}
        {contact.kind === "signed-out" && <p className="text-sm">{t({ en: "Sign in to see the emergency contact you saved. ", bn: "রাখা জরুরি যোগাযোগ দেখতে সাইন ইন করুন। " })}<Link className="font-semibold text-pro-primary underline" href="/sign-in?next=/app/safety">{t({ en: "Sign in", bn: "সাইন ইন" })}</Link></p>}
        {contact.kind === "none" && <p className="text-sm">{t({ en: "You have not saved an emergency contact. ", bn: "আপনি কোনো জরুরি যোগাযোগ রাখেননি। " })}<Link className="font-semibold text-pro-primary underline" href="/app/account">{t({ en: "Add one in your account", bn: "অ্যাকাউন্টে যোগ করুন" })}</Link></p>}
        {contact.kind === "failed" && <p className="text-sm">{t({ en: "Your saved contact could not be loaded (you may be offline). Use your phone's own contacts.", bn: "রাখা যোগাযোগ আনা যায়নি (হয়তো ইন্টারনেট নেই)। ফোনের নিজের কন্টাক্ট তালিকা ব্যবহার করুন।" })}</p>}
        {contact.kind === "ready" && <>
          <p className="text-sm"><span className="font-semibold">{contact.name || t({ en: "Saved contact", bn: "রাখা যোগাযোগ" })}</span>{contact.relation && ` · ${contact.relation}`} · <span lang="en" dir="ltr">{contact.phone}</span></p>
          <div className="flex flex-wrap gap-2">
            <a href={`tel:${dialable(contact.phone)}`} className={`${big} min-h-12 border border-pro-control-border text-base`}><Phone size={19} aria-hidden="true" /> {t({ en: "Call", bn: "কল করুন" })}</a>
            <a href={smsHref(contact.phone, place.link)} className={`${big} min-h-12 border border-pro-control-border text-base`}><MessageSquare size={19} aria-hidden="true" /> {t({ en: "Text", bn: "মেসেজ লিখুন" })}</a>
            <button type="button" onClick={addLocation} aria-disabled={place.kind === "asking" || place.kind === "added"} className={`${big} min-h-12 border border-pro-control-border text-base aria-disabled:opacity-70`}><MapPin size={19} aria-hidden="true" /> {t({ en: "Add my location to the text", bn: "মেসেজে আমার অবস্থান যোগ করুন" })}</button>
          </div>
          <p className="text-sm text-pro-muted">{t({
            en: "Text opens your messaging app with \"Please call me as soon as you can.\" Nothing about your health is included. You check it and press send; PROHOR cannot confirm it was delivered.",
            bn: "মেসেজ খুললে লেখা থাকবে “যত তাড়াতাড়ি পারো আমাকে ফোন দাও।” আপনার স্বাস্থ্যের কোনো তথ্য থাকে না। আপনি দেখে নিজে পাঠাবেন; পৌঁছাল কি না প্রহর নিশ্চিত করতে পারে না।" })}</p>
          {place.kind === "asking" && <p role="status" className="text-sm">{t({ en: "Asking your phone for your location…", bn: "ফোনের কাছে অবস্থান চাওয়া হচ্ছে…" })}</p>}
          {place.kind === "added" && <p role="status" className="text-sm">{t({ en: "Location added to the text. It is only shared if you send the message.", bn: "মেসেজে অবস্থান যোগ হয়েছে। মেসেজ পাঠালেই শুধু তা যাবে।" })}</p>}
          {(place.kind === "denied" || place.kind === "unsupported") && <p role="status" className="text-sm">{t({ en: "Location is not available. The text works without it; say your address or a landmark on the call.", bn: "অবস্থান পাওয়া যায়নি। এটি ছাড়াই মেসেজ পাঠানো যাবে; কলে ঠিকানা বা পরিচিত জায়গার নাম বলুন।" })}</p>}
        </>}
      </div>

      <div className="grid gap-1 border-t border-pro-border pt-4">
        <Link href="/poth" className="inline-flex min-h-11 items-center gap-2 font-semibold text-pro-primary underline"><MapPin size={19} aria-hidden="true" /> {t({ en: "Find nearby care in Poth", bn: "পথ-এ কাছের সেবাকেন্দ্র খুঁজুন" })}</Link>
        <p className="text-sm text-pro-muted">{t({ en: "The directory does not confirm that a place can handle an emergency. Call before you travel if you can.", bn: "তালিকা থেকে নিশ্চিত হওয়া যায় না যে কোনো কেন্দ্র জরুরি চিকিৎসা দিতে পারে। সম্ভব হলে যাওয়ার আগে ফোন করুন।" })}</p>
      </div>
    </section>
  );
}
