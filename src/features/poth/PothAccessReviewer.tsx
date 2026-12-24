"use client";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { normalizeDigits } from "./poth-text";
import { PothFacilityClaim } from "./PothFacilityClaim";

const values = {
  reported_available: "আছে · Available",
  reported_limited: "সীমিত · Limited",
  reported_unavailable: "নেই · Not available",
  unknown: "জানা নেই · Unknown",
} as const;
const attributes = {
  wheelchair: "হুইলচেয়ার প্রবেশ · Wheelchair access",
  accessibleToilet: "প্রবেশগম্য টয়লেট · Accessible toilet",
  hearingLoop: "হিয়ারিং লুপ · Hearing loop",
} as const;

// Shown only to people the database lists as Poth reviewers. The server re-checks that on every write.
// Labels are bilingual because this form has no language setting of its own.
type ExistingClaim = { attribute: keyof typeof attributes; value: keyof typeof values; verified_on: string | null };

export function PothAccessReviewer({ facilityId, facilityName }: { facilityId: string; facilityName?: string }) {
  const [attribute, setAttribute] = useState<keyof typeof attributes>("wheelchair");
  const [value, setValue] = useState<keyof typeof values>("reported_available");
  const [source, setSource] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState<"verified" | "withdrawn" | null>(null);
  const [existing, setExisting] = useState<ExistingClaim[] | null>(null);
  const valueTouched = useRef(false);
  const status = useRef<HTMLParagraphElement>(null);

  // Show what is already verified for this facility, so a reviewer never
  // overwrites a claim blind. The public evidence endpoint is the source;
  // it never exposes who verified or their source note.
  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/poth/access-evidence?" + new URLSearchParams({ facilityId }), { signal: controller.signal })
      .then(response => response.ok ? response.json() : Promise.reject(new Error("unavailable")))
      .then((body: { claims?: ExistingClaim[] }) => {
        if (controller.signal.aborted) return;
        const claims = (body.claims ?? []).filter(claim => claim.attribute in attributes && claim.value in values);
        setExisting(claims);
        const current = claims.find(claim => claim.attribute === "wheelchair");
        if (current && !valueTouched.current) setValue(current.value);
      })
      .catch(() => { if (!controller.signal.aborted) setExisting([]); });
    return () => controller.abort();
  }, [facilityId]);

  const existingFor = (key: keyof typeof attributes) => existing?.find(claim => claim.attribute === key);
  const unknownVerified = value === "unknown";
  const sourceTooShort = source.trim().length < 10;
  // Privacy check with Bangla digits normalized first, so a phone number
  // written ০১৭… is caught exactly like 017….
  const sourceDigits = normalizeDigits(source).replace(/[\s()-]/g, "");
  const sourcePrivate = /[^\s@]+@[^\s@]+\.[^\s@]+/.test(source) || /https?:\/\//i.test(source) ||
    /(?:\+?880|0)1[3-9]\d{8}/.test(sourceDigits);

  function askConfirm(event: FormEvent, state: "verified" | "withdrawn") {
    event.preventDefault();
    if (busy) return;
    if (state === "verified" && unknownVerified) {
      setMessage("“জানা নেই” যাচাইকৃত হিসেবে প্রকাশ করা যায় না — যা পেয়েছেন তা বাছুন। · An unknown finding cannot be published as verified.");
      return;
    }
    if (state === "verified" && sourceTooShort) {
      setMessage("উৎসের নোট কমপক্ষে ১০ অক্ষরের হতে হবে (যেমন কার সঙ্গে কবে কথা হয়েছে)। · The source note needs at least 10 characters.");
      return;
    }
    if (state === "verified" && sourcePrivate) {
      setMessage("উৎসের নোটে ফোন নম্বর, ইমেইল বা লিংক রাখা যাবে না (বাংলা সংখ্যায় লিখলেও নয়)। উৎসের নাম ও তারিখ লিখুন, যেমন “DGHS রেজিস্ট্রি পাতা দেখা হয়েছে, 2026-11-20”। · No phone numbers, emails or links in the source note, in Bangla digits either. Name the source and date instead.");
      return;
    }
    if (state === "withdrawn" && !existingFor(attribute)) {
      setMessage("এই বিষয়ে এখন কোনো যাচাইকৃত দাবি নেই, তাই প্রত্যাহার করার কিছু নেই। · There is no verified claim for this attribute to withdraw.");
      return;
    }
    setMessage("");
    setConfirming(state);
  }

  async function send(state: "verified" | "withdrawn") {
    if (busy) return;
    setBusy(true); setMessage("");
    try {
      // Withdraw sends the EXISTING value back, so the withdrawn row keeps
      // what was found instead of being overwritten by whatever the form
      // happened to show.
      const sendValue = state === "withdrawn" ? (existingFor(attribute)?.value ?? value) : value;
      const response = await fetch("/api/poth/access-evidence/review", { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ facilityId, attribute, value: sendValue, status: state, source: state === "withdrawn" ? "" : source }) });
      const body = await response.json().catch(() => null) as
        { message?: { en?: string; bn?: string }; error?: string; errorBn?: string } | null;
      const serverMessage = body?.message?.bn && body?.message?.en
        ? `${body.message.bn} · ${body.message.en}`
        : body?.errorBn && body?.error ? `${body.errorBn} · ${body.error}` : null;
      setMessage(serverMessage ?? (response.ok
        ? (state === "verified"
            ? "আপনার যাচাইকারী পরিচয়ে যাচাইকৃত হিসেবে রাখা হয়েছে। দেখতে পাতাটি আবার লোড করুন। · Saved as verified under your reviewer identity. Reload to see it."
            : "দাবিটি প্রত্যাহার করা হয়েছে। এটি আর যাচাইকৃত দেখাবে না। · Claim withdrawn. It is no longer shown as verified.")
        : response.status === 403
          ? "আপনি অনুমোদিত যাচাইকারী নন। কিছু বদলায়নি। · You are not an authorised reviewer. Nothing was changed."
          : "রাখা যায়নি। কিছু বদলায়নি। আবার চেষ্টা করুন। · Could not save. Nothing was changed. Try again."));
      if (response.ok) {
        setConfirming(null);
        setExisting(current => state === "withdrawn"
          ? (current ?? []).filter(claim => claim.attribute !== attribute)
          : [...(current ?? []).filter(claim => claim.attribute !== attribute),
             { attribute, value, verified_on: new Date().toISOString().slice(0, 10) }]);
      }
    } catch { setMessage("সার্ভারে পৌঁছানো যায়নি। কিছু বদলায়নি। · Could not reach the server. Nothing was changed."); }
    finally { setBusy(false); requestAnimationFrame(() => status.current?.focus()); }
  }
  const field = "min-h-11 rounded-field border border-pro-control-border bg-pro-bg px-3";
  return (
    <>
    <form className="grid gap-2 border-t border-pro-border pt-3" aria-label="যাচাইকারী: প্রবেশ-তথ্য · Reviewer: access evidence" onSubmit={event => askConfirm(event, "verified")}>
      <h4 className="font-semibold">শুধু যাচাইকারীর জন্য: প্রবেশ-তথ্য যাচাই করুন · Reviewer only: verify access evidence</h4>
      <p>
        জায়গা · Facility: <strong>{facilityName ?? facilityId}</strong>
        {facilityName ? <> (<span>{facilityId}</span>)</> : null}
      </p>
      {existing === null
        ? <p role="status">বর্তমান যাচাইকৃত তথ্য আনা হচ্ছে… · Loading current verified claims…</p>
        : existing.length
          ? <div className="grid gap-1"><p className="font-semibold">এখন যা যাচাইকৃত আছে · Currently verified:</p>
              <ul className="list-disc ps-5">{existing.map(claim => <li key={claim.attribute}>{attributes[claim.attribute]} — {values[claim.value]}{claim.verified_on ? ` (${claim.verified_on})` : ""}</li>)}</ul></div>
          : <p>এই জায়গার কোনো যাচাইকৃত প্রবেশ-তথ্য এখনো নেই। · No verified access claim exists for this facility yet.</p>}
      <label className="grid gap-1">বিষয় · Attribute<select className={field} value={attribute} onChange={event => {
        const next = event.target.value as keyof typeof attributes;
        setAttribute(next); setConfirming(null);
        const current = existingFor(next);
        if (current) { setValue(current.value); valueTouched.current = false; }
      }}>{Object.entries(attributes).map(([key, name]) => <option key={key} value={key}>{name}</option>)}</select></label>
      <label className="grid gap-1">যা পেয়েছেন · Finding<select className={field} value={value} onChange={event => { valueTouched.current = true; setValue(event.target.value as keyof typeof values); setConfirming(null); }}>{Object.entries(values).map(([key, name]) => <option key={key} value={key}>{name}</option>)}</select></label>
      <label className="grid gap-1">উৎসের নোট (যেমন “সামনের ডেস্কে ফোনে কথা, 2026-11-20”; ফোন নম্বর/ইমেইল/লিংক নয়) · Evidence source (for example “phone call with front desk, 2026-11-20”; no phone numbers, emails or links)
        <input className={field} value={source} maxLength={300} onChange={event => { setSource(event.target.value); setConfirming(null); }} /></label>
      {confirming ? (
        <div className="grid gap-2" role="group" aria-label="নিশ্চিত করুন · Confirm">
          <p>
            {confirming === "verified"
              ? <>নিশ্চিত করুন: <strong>{facilityName ?? facilityId}</strong>-এর {attributes[attribute]} — {values[value]} — আপনার পরিচয়ে যাচাইকৃত হিসেবে প্রকাশিত হবে। উৎসের নোট: “{source.trim()}” · Confirm: publish this finding as verified under your identity, with that source note.</>
              : <>নিশ্চিত করুন: <strong>{facilityName ?? facilityId}</strong>-এর {attributes[attribute]} দাবিটি ({existingFor(attribute) ? values[existingFor(attribute)!.value] : values[value]}) প্রত্যাহার করা হবে; মানটি বদলাবে না, শুধু যাচাইকৃত হিসেবে আর দেখাবে না। · Confirm: withdraw this claim; its value stays, it just stops showing as verified.</>}
          </p>
          <div className="flex flex-wrap gap-3">
            <button type="button" disabled={busy} className="pro-btn pro-btn-primary" onClick={() => void send(confirming)}>
              হ্যাঁ, নিশ্চিত · Yes, confirm
            </button>
            <button type="button" disabled={busy} className="pro-btn pro-btn-secondary" onClick={() => setConfirming(null)}>
              বাতিল · Cancel
            </button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap gap-3">
          <button type="submit" disabled={busy} className="pro-btn pro-btn-primary">যাচাই করে প্রকাশ করুন · Verify and publish</button>
          <button type="button" disabled={busy} className="pro-btn pro-btn-secondary" onClick={event => askConfirm(event, "withdrawn")}>এই দাবি প্রত্যাহার করুন · Withdraw this claim</button>
        </div>
      )}
      <p ref={status} tabIndex={-1} role="status" aria-atomic="true">{message}</p>
    </form>
    {/* Provider facility claim/edit and the pending-claim review queue live
        on the same provider/reviewer page, below access-evidence review. */}
    <PothFacilityClaim facilityId={facilityId} facilityName={facilityName} />
    </>
  );
}
