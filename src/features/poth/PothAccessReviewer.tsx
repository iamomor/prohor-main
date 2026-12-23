"use client";
import { useRef, useState, type FormEvent } from "react";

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
export function PothAccessReviewer({ facilityId, facilityName }: { facilityId: string; facilityName?: string }) {
  const [attribute, setAttribute] = useState<keyof typeof attributes>("wheelchair");
  const [value, setValue] = useState<keyof typeof values>("reported_available");
  const [source, setSource] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState<"verified" | "withdrawn" | null>(null);
  const status = useRef<HTMLParagraphElement>(null);

  const unknownVerified = value === "unknown";
  const sourceTooShort = source.trim().length < 10;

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
    setMessage("");
    setConfirming(state);
  }

  async function send(state: "verified" | "withdrawn") {
    if (busy) return;
    setBusy(true); setMessage("");
    try {
      const response = await fetch("/api/poth/access-evidence/review", { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ facilityId, attribute, value, status: state, source }) });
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
      if (response.ok) setConfirming(null);
    } catch { setMessage("সার্ভারে পৌঁছানো যায়নি। কিছু বদলায়নি। · Could not reach the server. Nothing was changed."); }
    finally { setBusy(false); requestAnimationFrame(() => status.current?.focus()); }
  }
  const field = "min-h-11 rounded-field border border-pro-control-border bg-pro-bg px-3";
  return (
    <form className="grid gap-2 border-t border-pro-border pt-3" aria-label="যাচাইকারী: প্রবেশ-তথ্য · Reviewer: access evidence" onSubmit={event => askConfirm(event, "verified")}>
      <h4 className="font-semibold">শুধু যাচাইকারীর জন্য: প্রবেশ-তথ্য যাচাই করুন · Reviewer only: verify access evidence</h4>
      <p>
        জায়গা · Facility: <strong>{facilityName ?? facilityId}</strong>
        {facilityName ? <> (<span>{facilityId}</span>)</> : null}
      </p>
      <label className="grid gap-1">বিষয় · Attribute<select className={field} value={attribute} onChange={event => { setAttribute(event.target.value as keyof typeof attributes); setConfirming(null); }}>{Object.entries(attributes).map(([key, name]) => <option key={key} value={key}>{name}</option>)}</select></label>
      <label className="grid gap-1">যা পেয়েছেন · Finding<select className={field} value={value} onChange={event => { setValue(event.target.value as keyof typeof values); setConfirming(null); }}>{Object.entries(values).map(([key, name]) => <option key={key} value={key}>{name}</option>)}</select></label>
      <label className="grid gap-1">উৎসের নোট (যেমন “সামনের ডেস্কে ফোনে কথা, 2026-11-20”; ফোন নম্বর/ইমেইল/লিংক নয়) · Evidence source (for example “phone call with front desk, 2026-11-20”; no phone numbers, emails or links)
        <input className={field} value={source} maxLength={300} onChange={event => { setSource(event.target.value); setConfirming(null); }} /></label>
      {confirming ? (
        <div className="grid gap-2" role="group" aria-label="নিশ্চিত করুন · Confirm">
          <p>
            {confirming === "verified"
              ? <>নিশ্চিত করুন: <strong>{facilityName ?? facilityId}</strong>-এর {attributes[attribute]} — {values[value]} — আপনার পরিচয়ে যাচাইকৃত হিসেবে প্রকাশিত হবে। · Confirm: publish this finding as verified under your identity.</>
              : <>নিশ্চিত করুন: <strong>{facilityName ?? facilityId}</strong>-এর {attributes[attribute]} দাবিটি প্রত্যাহার করা হবে। · Confirm: withdraw this claim.</>}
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
  );
}
