"use client";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";

// Provider facility claim/edit (Role-8) plus the reviewer queue for pending
// claims. The server and database re-check every role on every request:
// claiming needs a provider account, reviewing needs a reviewer account,
// and nobody can review their own claim. Labels are bilingual because this
// form has no language setting of its own (same as PothAccessReviewer).
type ClaimStatus = "pending" | "approved" | "rejected" | "withdrawn";
type Claim = {
  id: string;
  facilityId: string;
  facilityName: string;
  contactPhone: string;
  contactEmail: string | null;
  openingHours: string | null;
  accessibilityNote: string | null;
  status: ClaimStatus;
  reviewNote: string | null;
  createdAt: string;
  updatedAt: string;
};
type LoadState = "loading" | "ready" | "sign-in" | "not-switched-on" | "unavailable";

const statusNames: Record<ClaimStatus, string> = {
  pending: "অপেক্ষমাণ · Pending review",
  approved: "অনুমোদিত · Approved",
  rejected: "প্রত্যাখ্যাত · Rejected",
  withdrawn: "প্রত্যাহার করা · Withdrawn",
};
const field = "min-h-11 rounded-field border border-pro-control-border bg-pro-bg px-3";

function serverMessage(body: unknown): string | null {
  if (!body || typeof body !== "object") return null;
  const record = body as {
    message?: { en?: string; bn?: string }; error?: string; errorBn?: string;
  };
  if (record.message?.bn && record.message?.en) return `${record.message.bn} · ${record.message.en}`;
  if (record.errorBn && record.error) return `${record.errorBn} · ${record.error}`;
  return null;
}

export function PothFacilityClaim({ facilityId, facilityName }: {
  facilityId: string; facilityName?: string;
}) {
  const [loadState, setLoadState] = useState<LoadState>("loading");
  const [claims, setClaims] = useState<Claim[]>([]);
  const [pendingClaims, setPendingClaims] = useState<Claim[]>([]);
  const [reviewQueue, setReviewQueue] = useState<"ready" | "not-reviewer" | "unavailable">("not-reviewer");
  const [name, setName] = useState(facilityName ?? "");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [hours, setHours] = useState("");
  const [note, setNote] = useState("");
  const [reviewNotes, setReviewNotes] = useState<Record<string, string>>({});
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirmingWithdraw, setConfirmingWithdraw] = useState(false);
  const formTouched = useRef(false);
  const status = useRef<HTMLParagraphElement>(null);

  const load = useCallback(async (signal?: AbortSignal) => {
    try {
      const response = await fetch("/api/poth/facility-claim", {
        credentials: "same-origin", signal,
      });
      const body = await response.json().catch(() => null) as {
        code?: string; claims?: Claim[]; pendingClaims?: Claim[];
        reviewQueue?: "ready" | "not-reviewer" | "unavailable";
      } | null;
      if (signal?.aborted) return;
      if (response.status === 401) { setLoadState("sign-in"); return; }
      if (!response.ok || !body || !Array.isArray(body.claims)) {
        setLoadState(body?.code === "not-switched-on" ? "not-switched-on" : "unavailable");
        return;
      }
      setClaims(body.claims);
      setPendingClaims(Array.isArray(body.pendingClaims) ? body.pendingClaims : []);
      setReviewQueue(body.reviewQueue ?? "not-reviewer");
      setLoadState("ready");
      // Prefill from my live claim for this facility, unless I already typed.
      const mine = body.claims.find(claim => claim.facilityId === facilityId &&
        (claim.status === "pending" || claim.status === "approved"));
      if (mine && !formTouched.current) {
        setName(mine.facilityName);
        setPhone(mine.contactPhone);
        setEmail(mine.contactEmail ?? "");
        setHours(mine.openingHours ?? "");
        setNote(mine.accessibilityNote ?? "");
      }
    } catch {
      if (!signal?.aborted) setLoadState("unavailable");
    }
  }, [facilityId]);

  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(() => void load(controller.signal), 0);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [load]);

  const myClaim = claims.find(claim => claim.facilityId === facilityId &&
    (claim.status === "pending" || claim.status === "approved"));
  const myHistory = claims.filter(claim => claim.facilityId === facilityId && claim.id !== myClaim?.id);

  async function send(payload: unknown, method: "POST" | "PATCH", fallback: string) {
    if (busy) return false;
    setBusy(true); setMessage("");
    try {
      const response = await fetch("/api/poth/facility-claim", {
        method, credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const body = await response.json().catch(() => null) as unknown;
      setMessage(serverMessage(body) ?? fallback);
      if (response.ok) {
        setConfirmingWithdraw(false);
        formTouched.current = false;
        await load();
      }
      return response.ok;
    } catch {
      setMessage("সার্ভারে পৌঁছানো যায়নি। কিছু বদলায়নি। · Could not reach the server. Nothing was changed.");
      return false;
    } finally {
      setBusy(false);
      requestAnimationFrame(() => status.current?.focus());
    }
  }

  function submitClaim(event: FormEvent) {
    event.preventDefault();
    if (name.trim().length < 2) {
      setMessage("সেবাকেন্দ্রের নাম লিখুন। · Enter the facility name.");
      return;
    }
    if (phone.trim().length < 6) {
      setMessage("যোগাযোগের ফোন নম্বর লিখুন। · Enter a contact phone number.");
      return;
    }
    void send({
      facilityId,
      facilityName: name.trim(),
      contactPhone: phone.trim(),
      contactEmail: email.trim(),
      openingHours: hours.trim(),
      accessibilityNote: note.trim(),
    }, "POST", "রাখা যায়নি। কিছু বদলায়নি। আবার চেষ্টা করুন। · Could not save. Nothing was changed. Try again.");
  }

  return (
    <section className="grid gap-2 border-t border-pro-border pt-3"
      aria-label="সেবাদাতা: সেবাকেন্দ্র দাবি · Provider: facility claim">
      <h4 className="font-semibold">
        সেবাদাতা: আপনার সেবাকেন্দ্র দাবি বা তথ্য বদল করুন · Provider: claim your facility or update its details
      </h4>
      <p>
        জায়গা · Facility: <strong>{facilityName ?? facilityId}</strong>
        {facilityName ? <> (<span>{facilityId}</span>)</> : null}
      </p>
      <p>
        দাবি পাঠালে তা প্রথমে অপেক্ষমাণ থাকবে; যাচাইকারী অনুমোদন করলেই গণ্য হবে।
        অনুমোদিত দাবি বদলালে তা আবার যাচাইয়ের জন্য অপেক্ষমাণ হবে।
        · A claim starts as pending and counts only after a reviewer approves it.
        Editing an approved claim sends it back for review.
      </p>

      {loadState === "loading" && (
        <p role="status">আপনার দাবির অবস্থা আনা হচ্ছে… · Loading your claim status…</p>
      )}
      {loadState === "sign-in" && (
        <p role="status">দাবি করতে আগে সেবাদাতা অ্যাকাউন্টে সাইন ইন করুন। · Sign in with a provider account to claim a facility.</p>
      )}
      {loadState === "not-switched-on" && (
        <p role="status">
          সেবাকেন্দ্র দাবির সুবিধা এখনো চালু হয়নি, তাই এখন দাবি পাঠানো যাবে না।
          · Facility claims are not switched on yet, so a claim cannot be sent right now.
        </p>
      )}
      {loadState === "unavailable" && (
        <p role="status">
          দাবির অবস্থা এখন আনা যায়নি। পাতাটি আবার লোড করে চেষ্টা করুন।
          · Your claim status could not be loaded. Reload the page and try again.
        </p>
      )}

      {loadState === "ready" && (
        <>
          {myClaim ? (
            <p>
              এই সেবাকেন্দ্রে আপনার দাবি · Your claim for this facility:{" "}
              <strong>{statusNames[myClaim.status]}</strong>
              {myClaim.reviewNote ? <> — {myClaim.reviewNote}</> : null}
            </p>
          ) : (
            <p>এই সেবাকেন্দ্রে আপনার কোনো সক্রিয় দাবি নেই। · You have no live claim for this facility.</p>
          )}
          {myHistory.length > 0 && (
            <ul className="list-disc ps-5">
              {myHistory.map(claim => (
                <li key={claim.id}>
                  আগের দাবি · Earlier claim: {statusNames[claim.status]}
                  {claim.reviewNote ? <> — {claim.reviewNote}</> : null}
                </li>
              ))}
            </ul>
          )}

          <form className="grid gap-2" onSubmit={submitClaim}
            onChange={() => { formTouched.current = true; }}>
            <label className="grid gap-1">
              সেবাকেন্দ্রের নাম · Facility name
              <input className={field} value={name} maxLength={160} autoComplete="organization"
                onChange={event => setName(event.target.value)} />
            </label>
            <label className="grid gap-1">
              যোগাযোগের ফোন নম্বর · Contact phone number
              <input className={field} value={phone} maxLength={40} inputMode="tel" autoComplete="tel"
                onChange={event => setPhone(event.target.value)} />
            </label>
            <label className="grid gap-1">
              ইমেইল (ঐচ্ছিক) · Email (optional)
              <input className={field} value={email} maxLength={254} inputMode="email" autoComplete="email"
                onChange={event => setEmail(event.target.value)} />
            </label>
            <label className="grid gap-1">
              খোলার সময় (যেমন “সকাল ৯টা–রাত ৯টা” বা “24/7”) · Opening hours (for example “9am–9pm” or “24/7”)
              <input className={field} value={hours} maxLength={120}
                onChange={event => setHours(event.target.value)} />
            </label>
            <label className="grid gap-1">
              প্রবেশ-সুবিধার নোট (যেমন হুইলচেয়ার প্রবেশ, লিফট) · Accessibility note (for example wheelchair entry, lift)
              <textarea className={field} value={note} maxLength={500} rows={3}
                onChange={event => setNote(event.target.value)} />
            </label>
            <div className="flex flex-wrap gap-3">
              <button type="submit" disabled={busy} className="pro-btn pro-btn-primary">
                {myClaim ? "বদলে আবার যাচাইয়ে পাঠান · Save and send for review"
                  : "দাবি পাঠান · Send claim"}
              </button>
              {myClaim && !confirmingWithdraw && (
                <button type="button" disabled={busy} className="pro-btn pro-btn-secondary"
                  onClick={() => setConfirmingWithdraw(true)}>
                  দাবি প্রত্যাহার করুন · Withdraw claim
                </button>
              )}
            </div>
            {myClaim && confirmingWithdraw && (
              <div className="grid gap-2" role="group" aria-label="নিশ্চিত করুন · Confirm">
                <p>
                  নিশ্চিত করুন: এই সেবাকেন্দ্রে আপনার দাবি প্রত্যাহার করা হবে।
                  পরে চাইলে আবার দাবি পাঠাতে পারবেন।
                  · Confirm: your claim for this facility will be withdrawn.
                  You can send a new claim later.
                </p>
                <div className="flex flex-wrap gap-3">
                  <button type="button" disabled={busy} className="pro-btn pro-btn-primary"
                    onClick={() => void send({ action: "withdraw", facilityId }, "PATCH",
                      "প্রত্যাহার করা যায়নি। কিছু বদলায়নি। · Could not withdraw. Nothing was changed.")}>
                    হ্যাঁ, প্রত্যাহার করুন · Yes, withdraw
                  </button>
                  <button type="button" disabled={busy} className="pro-btn pro-btn-secondary"
                    onClick={() => setConfirmingWithdraw(false)}>
                    বাতিল · Cancel
                  </button>
                </div>
              </div>
            )}
          </form>

          {reviewQueue === "unavailable" && (
            <p role="status">
              যাচাইয়ের তালিকা এখন আনা যায়নি। · The review queue could not be loaded right now.
            </p>
          )}
          {reviewQueue === "ready" && (
            <div className="grid gap-2 border-t border-pro-border pt-3">
              <h5 className="font-semibold">
                শুধু যাচাইকারীর জন্য: অপেক্ষমাণ সেবাকেন্দ্র দাবি · Reviewer only: pending facility claims
              </h5>
              {pendingClaims.length === 0 ? (
                <p>কোনো অপেক্ষমাণ দাবি নেই। · No pending claims.</p>
              ) : (
                <ul className="grid gap-3">
                  {pendingClaims.map(claim => {
                    const ownClaim = claims.some(mine => mine.id === claim.id);
                    return (
                    <li key={claim.id} className="grid gap-1">
                      <p>
                        <strong>{claim.facilityName}</strong> ({claim.facilityId})
                      </p>
                      <p>
                        ফোন · Phone: {claim.contactPhone}
                        {claim.contactEmail ? <> · ইমেইল · Email: {claim.contactEmail}</> : null}
                        {claim.openingHours ? <> · সময় · Hours: {claim.openingHours}</> : null}
                      </p>
                      {claim.accessibilityNote && (
                        <p>প্রবেশ-নোট · Accessibility note: {claim.accessibilityNote}</p>
                      )}
                      {ownClaim && (
                        <p>এটি আপনার নিজের দাবি; অন্য যাচাইকারীকে পর্যালোচনা করতে হবে।
                          · This is your own claim; another reviewer must review it.</p>
                      )}
                      <label className="grid gap-1">
                        যাচাইকারীর নোট (ঐচ্ছিক; সেবাদাতা দেখতে পাবেন) · Reviewer note (optional; the provider will see it)
                        <input className={field} maxLength={300}
                          value={reviewNotes[claim.id] ?? ""}
                          onChange={event => setReviewNotes(current => ({
                            ...current, [claim.id]: event.target.value,
                          }))} />
                      </label>
                      <div className="flex flex-wrap gap-3">
                        <button type="button" disabled={busy || ownClaim} className="pro-btn pro-btn-primary"
                          onClick={() => void send({
                            action: "review", claimId: claim.id, decision: "approved",
                            note: (reviewNotes[claim.id] ?? "").trim(),
                          }, "PATCH", "অনুমোদন করা যায়নি। কিছু বদলায়নি। · Could not approve. Nothing was changed.")}>
                          অনুমোদন করুন · Approve
                        </button>
                        <button type="button" disabled={busy || ownClaim} className="pro-btn pro-btn-secondary"
                          onClick={() => void send({
                            action: "review", claimId: claim.id, decision: "rejected",
                            note: (reviewNotes[claim.id] ?? "").trim(),
                          }, "PATCH", "প্রত্যাখ্যান করা যায়নি। কিছু বদলায়নি। · Could not reject. Nothing was changed.")}>
                          প্রত্যাখ্যান করুন · Reject
                        </button>
                      </div>
                    </li>
                    );
                  })}
                </ul>
              )}
            </div>
          )}
        </>
      )}
      <p ref={status} tabIndex={-1} role="status" aria-atomic="true">{message}</p>
    </section>
  );
}
