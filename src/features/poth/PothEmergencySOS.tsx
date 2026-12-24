"use client";

import { useEffect, useRef, useState } from "react";
import { useLanguage } from "@/i18n/use-language";
import styles from "./poth.module.css";
import { AlertTriangle, Copy, MapPin, Pencil, Phone, Save, ShieldCheck, Trash2 } from "lucide-react";
import { firstBdPhone, normalizeBdPhones } from "./poth-text";

type EmergencyContact = { name: string; phone: string; address: string };
export type PothEmergencyDraft = { contact: EmergencyContact; address: string; dirty: boolean };
const storageKey = "prohor-poth-emergency-contact-v1";
const addressKey = "prohor-poth-emergency-address-v1";
const emptyContact: EmergencyContact = { name: "", phone: "", address: "" };

/**
 * With an account id the emergency details live under account-namespaced keys,
 * so another account (or a guest) on the same browser never sees them and the
 * old un-namespaced data is not read in account mode. Without an account the
 * original public keys are used, unchanged.
 */
const keysFor = (account?: string) => account
  ? { contact: `${storageKey}:${account}`, address: `${addressKey}:${account}` }
  : { contact: storageKey, address: addressKey };

export function readPothEmergency(account?: string) {
  let address = "";
  let contact = emptyContact;
  const keys = keysFor(account);
  try {
    address = localStorage.getItem(keys.address)?.slice(0, 300) ?? "";
    const parsed: unknown = JSON.parse(localStorage.getItem(keys.contact) ?? "null");
    if (parsed && typeof parsed === "object" && "name" in parsed && "phone" in parsed && "address" in parsed &&
      typeof parsed.name === "string" && typeof parsed.phone === "string" && typeof parsed.address === "string") {
      contact = { name: parsed.name.slice(0, 80), phone: parsed.phone.slice(0, 40), address: parsed.address.slice(0, 300) };
    }
  } catch { /* Optional device storage. */ }
  return { contact, address };
}

export function pothEmergencyText(address: string, contact: EmergencyContact) {
  return [
    "URGENT HELP REQUEST / জরুরি সাহায্য প্রয়োজন",
    address.trim() && `My location / আমার অবস্থান: ${address.trim()}`,
    contact.name.trim() && `Trusted contact / বিশ্বস্ত যোগাযোগ: ${contact.name.trim()}`,
    contact.phone.trim() && `Phone / ফোন: ${contact.phone.trim()}`,
    contact.address.trim() && `Contact address / যোগাযোগের ঠিকানা: ${contact.address.trim()}`,
  ].filter(Boolean).join("\n");
}

function directionsToAddress(address: string): string {
  return "https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent(address);
}

export function PothEmergencySOS({ setupOnly = false, account, onDraftChange }: {
  setupOnly?: boolean; account?: string; onDraftChange?: (draft: PothEmergencyDraft) => void;
} = {}) {
  const { language } = useLanguage();
  const t = (en: string, bn: string) => language === "bn" ? bn : en;
  const [contact, setContact] = useState<EmergencyContact>({ name: "", phone: "", address: "" });
  const [address, setAddress] = useState("");
  const [ready, setReady] = useState(false);
  const [status, setStatus] = useState("");
  const [editing, setEditing] = useState(true);
  const [saved, setSaved] = useState<{ contact: EmergencyContact; address: string }>({ contact: emptyContact, address: "" });
  const [confirmingClear, setConfirmingClear] = useState(false);
  const [cleared, setCleared] = useState<{ contact: EmergencyContact; address: string } | null>(null);
  const savedSnapshot = useRef("");

  useEffect(() => {
    const timer = window.setTimeout(() => {
      const saved = readPothEmergency(account);
      setContact(saved.contact);
      setAddress(saved.address);
      savedSnapshot.current = JSON.stringify(saved);
      setSaved(saved);
      setEditing(!Boolean(saved.contact.name || saved.contact.phone || saved.contact.address || saved.address));
      setReady(true);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [account]);

  // Let the plan print/copy the current (possibly unsaved) draft, not stale saved data.
  useEffect(() => {
    if (!ready) return;
    onDraftChange?.({ contact, address, dirty: JSON.stringify({ contact, address }) !== savedSnapshot.current });
  }, [contact, address, ready, onDraftChange]);

  const edit = (next: EmergencyContact) => { setContact(next); setStatus(""); };

  function save() {
    // One or two real numbers ("017… / 018…", Bangla digits, "ext 12") are
    // kept as written in normalized form; an extension never merges into
    // the main number, and a fake short number is refused, not half-kept.
    const normalizedPhone = contact.phone.trim() ? normalizeBdPhones(contact.phone) : "";
    if (contact.phone.trim() && !normalizedPhone) {
      setStatus(t("Enter a valid Bangladesh phone number (Bangla digits are fine; two numbers may be separated by /) or clear the field.", "সঠিক বাংলাদেশি ফোন নম্বর লিখুন (বাংলা সংখ্যাও চলবে; দুটি নম্বর / দিয়ে আলাদা করা যায়) অথবা ঘরটি খালি রাখুন।"));
      return;
    }
    const trimmed: EmergencyContact = { name: contact.name.trim(), phone: normalizedPhone ?? "", address: contact.address.trim() };
    const trimmedAddress = address.trim();
    if (!trimmed.name && !trimmed.phone && !trimmed.address && !trimmedAddress) {
      setStatus(t("Nothing to save yet — write your address or a trusted contact first.", "এখনো রাখার মতো কিছু নেই — আগে ঠিকানা বা বিশ্বস্ত যোগাযোগ লিখুন।"));
      return;
    }
    const keys = keysFor(account);
    let contactSaved = true;
    let addressSaved = true;
    try { window.localStorage.setItem(keys.contact, JSON.stringify(trimmed)); } catch { contactSaved = false; }
    try { window.localStorage.setItem(keys.address, trimmedAddress); } catch { addressSaved = false; }
    if (contactSaved && addressSaved) {
      setContact(trimmed);
      setAddress(trimmedAddress);
      savedSnapshot.current = JSON.stringify({ contact: trimmed, address: trimmedAddress });
      setSaved({ contact: trimmed, address: trimmedAddress });
      setCleared(null); setConfirmingClear(false);
      setEditing(false);
      window.requestAnimationFrame(() => document.getElementById("poth-sos-heading")?.focus());
      setStatus(t("Emergency information saved on this device. No message was sent.", "জরুরি তথ্য এই ডিভাইসে রাখা হয়েছে। কোনো বার্তা পাঠানো হয়নি।"));
    } else if (contactSaved || addressSaved) {
      // Honest partial result: say exactly which part was kept.
      setStatus(contactSaved
        ? t("Trusted contact saved, but your address could not be saved on this device. Keep this page open and try again.", "বিশ্বস্ত যোগাযোগ রাখা হয়েছে, কিন্তু আপনার ঠিকানা এই ডিভাইসে রাখা যায়নি। পাতা খোলা রেখে আবার চেষ্টা করুন।")
        : t("Your address was saved, but the trusted contact could not be saved on this device. Keep this page open and try again.", "আপনার ঠিকানা রাখা হয়েছে, কিন্তু বিশ্বস্ত যোগাযোগ এই ডিভাইসে রাখা যায়নি। পাতা খোলা রেখে আবার চেষ্টা করুন।"));
    } else {
      setStatus(t("Could not save on this device. The national emergency number is still available.", "এই ডিভাইসে রাখা যায়নি। জাতীয় জরুরি নম্বর ব্যবহার করতে পারবেন।"));
    }
  }

  function clearSaved() {
    setCleared({ contact, address });
    setConfirmingClear(false);
    const keys = keysFor(account);
    let contactRemoved = true;
    let addressRemoved = true;
    try { window.localStorage.removeItem(keys.contact); } catch { contactRemoved = false; }
    try { window.localStorage.removeItem(keys.address); } catch { addressRemoved = false; }
    setContact({ name: "", phone: "", address: "" });
    setAddress(""); setEditing(true);
    setSaved({ contact: emptyContact, address: "" });
    savedSnapshot.current = JSON.stringify({ contact: emptyContact, address: "" });
    setStatus(contactRemoved && addressRemoved
      ? t("Saved emergency information cleared from this browser.", "এই ব্রাউজারের রাখা জরুরি তথ্য মুছে গেছে।")
      : t("Cleared here, but part of the browser's saved copy could not be removed.", "এখানে মুছেছে, তবে ব্রাউজারে রাখা কপির একাংশ সরানো যায়নি।"));
  }

  function undoClear() {
    if (!cleared) return;
    const keys = keysFor(account);
    try {
      window.localStorage.setItem(keys.contact, JSON.stringify(cleared.contact));
      window.localStorage.setItem(keys.address, cleared.address);
    } catch { /* The restored values stay on screen either way. */ }
    setContact(cleared.contact); setAddress(cleared.address); setSaved(cleared);
    savedSnapshot.current = JSON.stringify(cleared);
    setCleared(null); setEditing(false);
    setStatus(t("Emergency information restored.", "জরুরি তথ্য ফিরিয়ে আনা হয়েছে।"));
  }

  function cancelEdit() {
    setContact(saved.contact); setAddress(saved.address); setEditing(false); setConfirmingClear(false);
    setStatus(t("Changes discarded; your saved information is unchanged.", "বদল বাতিল হয়েছে; রাখা তথ্য আগের মতোই আছে।"));
  }

  async function copyMessage() {
    if (!address.trim() && !contact.name.trim() && !contact.phone.trim() && !contact.address.trim()) {
      setStatus(t("Nothing saved to copy yet — add your address or a trusted contact first. You can still call 999.", "কপি করার মতো এখনো কিছু রাখা হয়নি — আগে ঠিকানা বা বিশ্বস্ত যোগাযোগ যোগ করুন। ৯৯৯-এ কল করতে পারবেন।"));
      return;
    }
    try {
      await navigator.clipboard.writeText(pothEmergencyText(address, contact));
      setStatus(t("SOS text copied. Paste it into a message and send it yourself. No alert has been dispatched.", "জরুরি লেখা কপি হয়েছে। বার্তায় বসিয়ে নিজে পাঠান। কোনো সতর্কবার্তা পাঠানো হয়নি।"));
    } catch { setStatus(t("Copy unavailable. Use the call buttons or manually share your address.", "কপি করা যায়নি। কলের বোতাম ব্যবহার করুন বা ঠিকানা নিজে জানান।")); }
  }

  // The call button dials the SAVED contact only — never an unsaved draft
  // she is still typing.
  const savedPhone = firstBdPhone(saved.contact.phone);
  const dirty = ready && JSON.stringify({ contact, address }) !== JSON.stringify(saved);
  const hasSaved = !!(contact.name || contact.phone || contact.address || address);
  const showForm = !ready || editing || !hasSaved;
  return (
    <section id="poth-sos" aria-labelledby="poth-sos-heading" className={`${styles.panel} ${styles.sos} ${styles.stack}`}>
      <div className={styles.sectionHead}>
        <span className={styles.iconTile} aria-hidden="true"><AlertTriangle size={22} /></span>
        <div><h2 id="poth-sos-heading" tabIndex={-1}>{setupOnly ? t("Emergency information", "জরুরি তথ্য") : t("Emergency help", "জরুরি সহায়তা")}</h2></div>
      </div>
      {!setupOnly && <>
      <p lang="bn">জীবনঝুঁকি বা জরুরি মাতৃস্বাস্থ্য সমস্যায় ৯৯৯ নম্বরে কল করুন বা নিকটস্থ জরুরি বিভাগে যান। এই অ্যাপ অ্যাম্বুলেন্স পাঠায় না।</p>
      <p className={styles.small}>For severe bleeding, seizures, breathing difficulty, unconsciousness, or other urgent symptoms, seek emergency medical care immediately. Do not rely on community map tags to confirm emergency obstetric capability.</p>
      </>}
      {/* The emergency call is always reachable, even in setup-only mode and
          while the details disclosure below stays closed. */}
      <div className={styles.actions}>
        <a href="tel:999" className={styles.sosCall}><Phone size={24} aria-hidden="true" /> {t("Call 999 · emergency", "৯৯৯-এ কল করুন · জরুরি")}</a>
        {ready && savedPhone && (
          <a href={"tel:" + savedPhone} className={styles.button}>
            <Phone size={19} aria-hidden="true" /> {t("Call saved contact", "রাখা যোগাযোগে কল করুন")}{saved.contact.name.trim() && ` · ${saved.contact.name.trim()}`}
          </a>
        )}
        {dirty && savedPhone && <span className={styles.meta}>{t("Unsaved changes are not used for this call.", "সংরক্ষণ না করা বদল এই কলে ব্যবহার হবে না।")}</span>}
      </div>
      <p className={`${styles.line} ${styles.small}`}><ShieldCheck size={17} aria-hidden="true" /><span>{t("999 is Bangladesh’s national emergency number. This app does not dispatch an ambulance or place calls automatically.", "৯৯৯ বাংলাদেশের জাতীয় জরুরি নম্বর। এই অ্যাপ অ্যাম্বুলেন্স পাঠায় না বা নিজে কল করে না।")}</span></p>
      <details className={styles.disclosure}>
        <summary>{t("Optional: my emergency contact & address", "ঐচ্ছিক: আমার জরুরি যোগাযোগ ও ঠিকানা")}</summary>
        <p className={`${styles.meta} ${styles.small}`}>{account
          ? t("Kept in this browser under your account, not sent anywhere. Another account on this device will not see it. Avoid medical history.", "এই ব্রাউজারে আপনার অ্যাকাউন্টের নামে থাকে, কোথাও পাঠানো হয় না। এই ডিভাইসে অন্য অ্যাকাউন্টে দেখা যাবে না। চিকিৎসার ইতিহাস লিখবেন না।")
          : t("Saved only in this browser, not secure storage. Avoid medical history; a shared device may expose these details.", "শুধু এই ব্রাউজারে থাকে, নিরাপদ সংরক্ষণ নয়। চিকিৎসার ইতিহাস লিখবেন না; শেয়ার করা ডিভাইসে অন্য কেউ দেখতে পারেন।")}</p>
        {!showForm && (
          <div className={styles.savedSummary}>
            {address && <p><strong>{t("My address", "আমার ঠিকানা")}:</strong> {address}</p>}
            {contact.name && <p><strong>{t("Trusted contact", "বিশ্বস্ত যোগাযোগ")}:</strong> {contact.name}</p>}
            {contact.phone && <p><strong>{t("Phone", "ফোন")}:</strong> {contact.phone}</p>}
            {contact.address && <p><strong>{t("Contact address", "যোগাযোগের ঠিকানা")}:</strong> {contact.address}</p>}
            {contact.address && <a href={directionsToAddress(contact.address)} target="_blank" rel="noopener noreferrer" className={styles.textButton} style={{ justifySelf: "start" }}><MapPin size={17} aria-hidden="true" />{t("Search contact address on map (unverified; the address is sent to Google Maps)", "মানচিত্রে ঠিকানা খুঁজুন (যাচাই হয়নি; ঠিকানাটি Google Maps-এ যাবে)")}</a>}
          </div>
        )}
        {showForm && (
          <div className={styles.fieldGrid}>
            <label className={styles.field}>{t("My emergency address / landmark", "আমার জরুরি ঠিকানা / পরিচিত স্থান")}
              <textarea value={address} maxLength={300} rows={2} onChange={e => { setAddress(e.target.value); setStatus(""); }} placeholder={t("House, road, area, district, landmark", "বাসা, রাস্তা, এলাকা, জেলা, পরিচিত স্থান")} />
            </label>
            <label className={styles.field}>{t("Trusted contact name", "বিশ্বস্ত যোগাযোগের নাম")}
              <input value={contact.name} maxLength={80} onChange={e => edit({ ...contact, name: e.target.value })} placeholder={t("Family or caregiver", "পরিবার বা যত্নকারী")} />
            </label>
            <label className={styles.field}>{t("Trusted contact telephone", "বিশ্বস্ত যোগাযোগের ফোন")}
              <input type="tel" value={contact.phone} maxLength={40} onChange={e => edit({ ...contact, phone: e.target.value })} placeholder={t("01XXXXXXXXX or +880… (Bangla digits are fine)", "০১XXXXXXXXX বা +৮৮০… (বাংলা সংখ্যাও চলবে)")} />
            </label>
            <label className={styles.field}>{t("Trusted contact address (optional)", "বিশ্বস্ত যোগাযোগের ঠিকানা (ঐচ্ছিক)")}
              <input value={contact.address} maxLength={300} onChange={e => edit({ ...contact, address: e.target.value })} placeholder={t("Area, district, landmark", "এলাকা, জেলা, পরিচিত স্থান")} />
            </label>
          </div>
        )}
        <div className={styles.actions}>
          {showForm ?
            <button type="button" onClick={save} disabled={!ready} className={`${styles.button} ${styles.primary}`}><Save size={18} aria-hidden="true" />{t("Save emergency information on this device", "জরুরি তথ্য এই ডিভাইসে রাখুন")}</button> :
            <button type="button" onClick={() => { setEditing(true); window.requestAnimationFrame(() => document.querySelector<HTMLTextAreaElement>("#poth-sos textarea")?.focus()); }} className={styles.button}><Pencil size={17} aria-hidden="true" />{t("Edit SOS details", "জরুরি তথ্য বদলান")}</button>}
          <button type="button" onClick={() => { void copyMessage(); }} disabled={!ready} className={styles.button}>
            <Copy size={17} aria-hidden="true" /> {t("Copy SOS text", "জরুরি বার্তা কপি করুন")}
          </button>
          {showForm && (saved.contact.name || saved.contact.phone || saved.contact.address || saved.address) &&
            <button type="button" onClick={cancelEdit} disabled={!ready} className={styles.textButton}>{t("Cancel editing", "সম্পাদনা বাতিল করুন")}</button>}
          {confirmingClear ? <>
            <span role="status">{t("Clear your saved emergency information?", "রাখা জরুরি তথ্য মুছে ফেলবেন?")}</span>
            <button type="button" onClick={clearSaved} disabled={!ready} className={styles.textButton}>
              <Trash2 size={17} aria-hidden="true" /> {t("Yes, clear it", "হ্যাঁ, মুছুন")}
            </button>
            <button type="button" onClick={() => setConfirmingClear(false)} className={styles.textButton}>{t("Keep it", "রেখে দিন")}</button>
          </> : <button type="button" onClick={() => setConfirmingClear(true)} disabled={!ready} className={styles.textButton}>
            <Trash2 size={17} aria-hidden="true" /> {t("Clear saved info", "রাখা তথ্য মুছুন")}
          </button>}
          {cleared && <button type="button" onClick={undoClear} className={styles.textButton}>{t("Undo clear", "মোছা ফিরিয়ে আনুন")}</button>}
        </div>
        <p role="status" aria-live="polite" className={styles.small}>{status}</p>
      </details>
      <p className={`${styles.meta} ${styles.small}`}>{t("Number source:", "নম্বরের উৎস:")} <a href="https://www.police.gov.bd/en/hot_line_number" target="_blank" rel="noopener noreferrer" style={{ textDecoration: "underline" }}>Bangladesh Police hotline list</a>. {t("Your saved contacts and addresses are not verified.", "নিজের রাখা যোগাযোগ ও ঠিকানা যাচাইকৃত নয়।")}</p>
    </section>
  );
}
