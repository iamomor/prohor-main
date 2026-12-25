"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { AppButton } from "@/components/ui/AppButton";
import { AppCard } from "@/components/ui/AppCard";
import { AppDialog } from "@/components/ui/AppDialog";
import { useLanguage } from "@/i18n/use-language";
import { words } from "./bondhon-copy";
import { invitationFetch, invitationsResponse, invitationToken, type DoctorInvitation } from "./doctor-invitation";

const statusLabels = {
  pending: words("Pending", "অপেক্ষায়"),
  accepted: words("Accepted", "গৃহীত"),
  expired: words("Expired", "মেয়াদ শেষ"),
  revoked: words("Revoked", "বাতিল"),
};
const verificationLabels = {
  pending: words("Doctor verification pending", "চিকিৎসকের যাচাই বাকি"),
  verified: words("Verified in PROHOR’s demo", "প্রহরের ডেমোতে যাচাইকৃত"),
  unavailable: words("Doctor unavailable", "চিকিৎসক এখন উপলব্ধ নন"),
};

export function DoctorInvitations({ account, onContinue }: { account: string; onContinue: (recipient: string) => void }) {
  const { t, language } = useLanguage();
  const [rows, setRows] = useState<DoctorInvitation[]>();
  const [link, setLink] = useState("");
  const [shareAvailable, setShareAvailable] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [checking, setChecking] = useState(true);
  const [selection, setSelection] = useState<{ row: DoctorInvitation; action: "continue" | "revoke" }>();
  const active = useRef(false);
  const loadSequence = useRef(0);
  const lock = useRef(false);
  const createId = useRef<string | null>(null);
  const linkInput = useRef<HTMLInputElement>(null);
  const date = new Intl.DateTimeFormat(language === "bn" ? "bn-BD" : "en-GB", { dateStyle: "medium", timeStyle: "short" });

  const load = useCallback(async () => {
    const sequence = ++loadSequence.current;
    setChecking(true);
    try {
      const { status, data } = await invitationFetch(account);
      if (!active.current || sequence !== loadSequence.current) return;
      const parsed = invitationsResponse.safeParse(data);
      if (status === 200 && parsed.success) { setRows(parsed.data.invitations); return; }
    } catch { /* A refresh remains available. */ }
    finally { if (active.current && sequence === loadSequence.current) setChecking(false); }
    if (active.current && sequence === loadSequence.current) {
      setLink(""); setRows(undefined); setSelection(undefined); setNotice(""); setError("load");
    }
  }, [account]);

  useEffect(() => {
    active.current = true;
    function refresh() {
      if (document.visibilityState === "visible") void load();
      else { loadSequence.current++; setChecking(true); setSelection(undefined); }
    }
    const frame = requestAnimationFrame(() => { setShareAvailable(typeof navigator.share === "function"); void load(); });
    document.addEventListener("visibilitychange", refresh);
    return () => { active.current = false; cancelAnimationFrame(frame); document.removeEventListener("visibilitychange", refresh); };
  }, [load]);

  async function update(action: "create" | "continue" | "revoke", id: string) {
    if (lock.current) return;
    lock.current = true; setBusy(true); setError(""); setNotice("");
    try {
      const response = await invitationFetch(account, { action, id });
      if (!active.current) return;
      if (response.status !== 200) {
        if (response.status === 401 || response.data.code === "account_changed") {
          setLink(""); setRows(undefined); setSelection(undefined);
        }
        if (action === "create" && response.data.code === "already_created") { createId.current = null; await load(); }
        setError(response.data.code);
        return;
      }
      if (action === "create") {
        const token = invitationToken.parse(response.data.token);
        createId.current = null;
        setLink(`${window.location.origin}/doctor-invite#${token}`);
        setNotice("created");
      } else if (action === "continue") {
        setSelection(undefined);
        onContinue(response.data.recipient);
        return;
      } else {
        setLink("");
        setSelection(undefined);
        setNotice("revoked");
      }
      await load();
    } catch { if (active.current) setError("unavailable"); }
    finally { lock.current = false; if (active.current) setBusy(false); }
  }

  async function share(native: boolean) {
    try {
      if (native) await navigator.share({ title: t(words("PROHOR doctor invitation", "প্রহরে চিকিৎসকের আমন্ত্রণ")), url: link });
      else { await navigator.clipboard.writeText(link); setNotice("copied"); }
    } catch (reason) {
      if (reason instanceof Error && reason.name === "AbortError") return;
      linkInput.current?.focus(); linkInput.current?.select(); setNotice("manual");
    }
  }

  const errorText = error === "creation_limit"
    ? t(words("You can create up to five invitations every 24 hours.", "২৪ ঘণ্টায় সর্বোচ্চ পাঁচটি আমন্ত্রণ তৈরি করা যায়।"))
    : error === "already_created"
      ? t(words("The invitation was created earlier. Revoke it and make a replacement if you lost the link.", "আমন্ত্রণটি আগেই তৈরি হয়েছে। লিংক হারিয়ে গেলে সেটি বাতিল করে নতুন আমন্ত্রণ তৈরি করুন।"))
      : error === "invitation_unavailable"
        ? t(words("This invitation or doctor is no longer available. Refresh the list.", "এই আমন্ত্রণ বা চিকিৎসক এখন উপলব্ধ নন। তালিকা হালনাগাদ করুন।"))
        : error === "rate_limited"
          ? t(words("Too many attempts. Wait a moment and try again.", "অনেকবার চেষ্টা করা হয়েছে। একটু অপেক্ষা করে আবার চেষ্টা করুন।"))
          : t(words("We couldn’t confirm the latest information. Check your connection and sign-in, then try again.", "সর্বশেষ তথ্য নিশ্চিত করা যায়নি। সংযোগ ও সাইন-ইন দেখে আবার চেষ্টা করুন।"));

  return (
    <AppCard as="section" aria-labelledby="doctor-invitations" className="min-w-0 space-y-4">
      <h2 id="doctor-invitations" className="scroll-mt-32 text-xl font-semibold">{t(words("Invite your doctor", "আপনার চিকিৎসককে আমন্ত্রণ জানান"))}</h2>
      <p>{t(words("Send a private link to a doctor you already know. This is free. You decide what to share after they accept and complete verification.", "পরিচিত চিকিৎসককে ব্যক্তিগত লিংক পাঠান। এটি বিনামূল্যে। তিনি আমন্ত্রণ গ্রহণ ও যাচাই সম্পন্ন করার পর কী শেয়ার করবেন, তা আপনি ঠিক করবেন।"))}</p>
      <div className="flex flex-wrap gap-2">
        <AppButton disabled={busy || checking || !rows} onClick={() => { createId.current ??= crypto.randomUUID(); void update("create", createId.current); }}>
          {t(words("Create invitation", "আমন্ত্রণ তৈরি করুন"))}
        </AppButton>
        <AppButton variant="secondary" disabled={busy} onClick={() => { setError(""); void load(); }}>
          {t(words("Refresh invitations", "আমন্ত্রণের তালিকা হালনাগাদ করুন"))}
        </AppButton>
      </div>
      {checking && <p role="status">{t(words("Loading invitations…", "আমন্ত্রণের তালিকা আনা হচ্ছে…"))}</p>}
      {error && !selection && <p role="alert">{errorText}</p>}
      <p role="status" className="empty:hidden">
        {notice === "copied" ? t(words("Invitation link copied.", "আমন্ত্রণের লিংক কপি হয়েছে।"))
          : notice === "created" ? t(words("Invitation created. Copy or share the link now.", "আমন্ত্রণ তৈরি হয়েছে। এখন লিংক কপি বা শেয়ার করুন।"))
          : notice === "revoked" ? t(words("Invitation revoked.", "আমন্ত্রণ বাতিল হয়েছে।"))
          : notice === "manual" ? t(words("Copy the selected link to share it privately.", "ব্যক্তিগতভাবে পাঠাতে নির্বাচিত লিংকটি কপি করুন।")) : ""}
      </p>
      {link && <div hidden={checking} className="min-w-0 space-y-2 rounded-card border border-pro-border bg-pro-surface p-3">
        <label htmlFor="new-doctor-link" className="block font-semibold">{t(words("Invitation link", "আমন্ত্রণের লিংক"))}</label>
        <input id="new-doctor-link" ref={linkInput} dir="ltr" readOnly value={link} autoComplete="off"
          className="min-h-11 w-full min-w-0 rounded-card border border-pro-control-border bg-pro-elevated px-3 text-pro-text focus-visible:outline-3 focus-visible:outline-pro-focus"
          onFocus={event => event.currentTarget.select()} />
        <p>{t(words("Share it privately. You can copy this link while it is displayed here.", "লিংকটি ব্যক্তিগতভাবে পাঠান। এখানে দেখা যাওয়ার সময় লিংকটি কপি করতে পারবেন।"))}</p>
        <div className="flex flex-wrap gap-2">
          <AppButton variant="secondary" onClick={() => void share(false)}>{t(words("Copy link", "লিংক কপি করুন"))}</AppButton>
          {shareAvailable && <AppButton variant="secondary" onClick={() => void share(true)}>{t(words("Share link", "লিংক শেয়ার করুন"))}</AppButton>}
          <AppButton variant="ghost" onClick={() => setLink("")}>{t(words("Hide link", "লিংক লুকান"))}</AppButton>
        </div>
      </div>}
      {!checking && rows?.length === 0 && <p>{t(words("You haven’t created an invitation yet.", "আপনি এখনো কোনো আমন্ত্রণ তৈরি করেননি।"))}</p>}
      {!!rows?.length && <ul hidden={checking} className="divide-y divide-pro-border">
        {rows.map(row => <li key={row.id} className="min-w-0 space-y-2 py-3">
          <p className="font-semibold break-words">{row.name || t(words("Doctor invitation", "চিকিৎসকের আমন্ত্রণ"))} · {t(statusLabels[row.status])}</p>
          <div className="text-pro-muted">
            <p>{t(words("Created", "তৈরি হয়েছে"))} <time dateTime={row.createdAt}>{date.format(new Date(row.createdAt))}</time></p>
            <p>{t(words("Link expiry", "লিংকের মেয়াদ শেষ"))} <time dateTime={row.expiresAt}>{date.format(new Date(row.expiresAt))}</time></p>
            {row.verification && <p>{t(verificationLabels[row.verification])}</p>}
          </div>
          <div className="flex flex-wrap gap-2">
            {row.status === "accepted" && row.verification === "verified" && row.name && <AppButton disabled={busy} variant="secondary" onClick={() => setSelection({ row, action: "continue" })}>{t(words("Review doctor", "চিকিৎসকের পরিচয় দেখুন"))}</AppButton>}
            {(row.status === "accepted" || row.status === "pending") && <AppButton disabled={busy} variant="ghost" onClick={() => setSelection({ row, action: "revoke" })}>{row.status === "accepted" ? t(words("Reject invitation match", "এই মিল প্রত্যাখ্যান করুন")) : t(words("Revoke invitation", "আমন্ত্রণ বাতিল করুন"))}</AppButton>}
          </div>
        </li>)}
      </ul>}
      <AppDialog open={!!selection} onClose={() => { if (!busy) { setSelection(undefined); setError(""); } }} labelledBy="doctor-invite-confirm">
        {selection && <div className="space-y-4 p-5">
          <h3 id="doctor-invite-confirm" className="text-lg font-semibold">{selection.action === "continue" ? t(words("Is this your doctor?", "ইনি কি আপনার চিকিৎসক?")) : t(words("Revoke this invitation?", "এই আমন্ত্রণ বাতিল করবেন?"))}</h3>
          {selection.action === "continue" ? <>
            <p className="break-words font-semibold">{selection.row.name}</p>
            <p>{t(words("Continue only if you recognize this doctor. You’ll review what to share in Bondhon before sending a request.", "চিকিৎসককে চিনতে পারলেই এগিয়ে যান। অনুরোধ পাঠানোর আগে বন্ধনে কী শেয়ার করবেন তা দেখে নিতে পারবেন।"))}</p>
          </> : <p>{t(words("This closes the invitation. To stop sharing existing records, revoke consent separately in Bondhon.", "এতে আমন্ত্রণটি বন্ধ হবে। আগে শেয়ার করা রেকর্ডের অনুমতি বন্ধ করতে বন্ধনে আলাদাভাবে সম্মতি প্রত্যাহার করুন।"))}</p>}
          {error && <p role="alert">{errorText}</p>}
          <div className="flex flex-wrap gap-2">
            <AppButton variant="secondary" disabled={busy} onClick={() => { setSelection(undefined); setError(""); }}>{t(words("Cancel", "ফিরে যান"))}</AppButton>
            <AppButton disabled={busy} onClick={() => void update(selection.action, selection.row.id)}>{selection.action === "continue" ? t(words("Confirm doctor and review sharing", "চিকিৎসক নিশ্চিত করে শেয়ারের তথ্য দেখুন")) : t(words("Revoke invitation", "আমন্ত্রণ বাতিল করুন"))}</AppButton>
          </div>
        </div>}
      </AppDialog>
    </AppCard>
  );
}
