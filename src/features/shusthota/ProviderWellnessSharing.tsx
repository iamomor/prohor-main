"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import { ArrowUpRight, Check, Eye, Lock, ShieldCheck, UserCheck, XCircle } from "lucide-react";
import { AppButton } from "@/components/ui/AppButton";
import { useLanguage } from "@/i18n/use-language";
import { careRecipientsSchema, supportRequestSchema } from "@/lib/contracts/bondhon";
import { bondhonDetailSchema } from "@/lib/contracts/bondhon-detail";
import { bondhonTermsVersion } from "@/lib/contracts/coordination";
import { apiSuccessSchema } from "@/lib/contracts/transport";
import { loadWellnessEntries, type WellnessHistoryEntry } from "./api";
import { SHARE_REFRESH_EVENT } from "./ShareSupport";

// Internal demo-fixture wording must never reach her or a provider.
const fixturePattern = /\b(fixture|showcase|seeded|demo[- ]seed)\b|^\s*synthetic\b[^.]*\b(fixture|showcase|seed|data|record)\b/i;
const scrubFixture = (value: string | null | undefined, sample: string) => (value && fixturePattern.test(value.trim()) ? sample : value);

// The care-recipients DTO as the server sends it: {id, displayName,
// providerMode, canReceiveRecords}. (This component once filtered on
// invented userId/role/relationshipStatus fields, so the provider list was
// always empty.) canReceiveRecords is explicit false for a CHW and absent
// from the pre-20261218193000 RPC; only explicit false is barred.
type CareRecipient = {
  id: string;
  displayName: string;
  providerMode: "simulated";
  canReceiveRecords?: boolean;
};

type ShareableField = "mood" | "energy" | "activityNote" | "restNote" | "occurredAt";

const shareableFieldLabels: Record<ShareableField, { en: string; bn: string }> = {
  mood: { en: "Mood check-in", bn: "মনের অবস্থা" },
  energy: { en: "Energy level", bn: "শক্তির মাত্রা" },
  activityNote: { en: "Activity note", bn: "কাজকর্মের নোট" },
  restNote: { en: "Rest & sleep note", bn: "বিশ্রামের নোট" },
  occurredAt: { en: "Timestamp of record", bn: "রেকর্ডের সময়কাল" },
};

const copy = {
  eyebrow: { en: "PHASE 05 · PROVIDER SHARING", bn: "ধাপ ০৫ · সেবাদাতাকে তথ্য শেয়ার" },
  title: { en: "Consent-controlled wellness sharing", bn: "সম্মতি-নিয়ন্ত্রিত সুস্থতার তথ্য শেয়ার" },
  lead: {
    en: "You decide if and when to share individual wellness entries with verified healthcare providers. You control the exact fields, inspect a live preview, and can revoke access anytime.",
    bn: "যাচাইকৃত স্বাস্থ্যসেবাদাতার সাথে আপনার সুস্থতার এন্ট্রি শেয়ার করবেন কি না তা সম্পূর্ণ আপনার সিদ্ধান্ত। কোন তথ্য শেয়ার হবে তা বেছে নিতে পারবেন, লাইভ প্রিভিউ দেখতে পারবেন এবং যেকোনো সময় সম্মতি প্রত্যাহার করতে পারবেন।",
  },
  diaryExcluded: {
    en: "Your private diary is strictly excluded and cannot be shared with any provider or AI under any circumstance.",
    bn: "আপনার ব্যক্তিগত ডায়েরি কঠোরভাবে সুরক্ষিত এবং কোনো অবস্থাতেই কোনো সেবাদাতা বা এআই-এর কাছে শেয়ার করা যাবে না।",
  },
  selectRecord: { en: "1. Select a wellness check-in record", bn: "১. একটি সুস্থতার রেকর্ড বেছে নিন" },
  selectFields: { en: "2. Choose specific fields to disclose", bn: "২. প্রকাশের জন্য সুনির্দিষ্ট তথ্য নির্বাচন করুন" },
  selectRecipient: { en: "3. Choose a verified provider", bn: "৩. যাচাইকৃত সেবাদাতা নির্বাচন করুন" },
  previewTitle: { en: "Exact provider preview", bn: "সেবাদাতা যেভাবে দেখবেন (হুবহু প্রিভিউ)" },
  consentCheckbox: {
    en: "I explicitly authorize my verified provider to view only the exact fields selected above for clinical care coordination.",
    bn: "চিকিৎসাগত সমন্বয়ের জন্য উপরে নির্বাচিত সুনির্দিষ্ট তথ্যগুলো আমার যাচাইকৃত সেবাদাতাকে দেখতে আমি স্পষ্ট সম্মতি দিচ্ছি।",
  },
  shareBtn: { en: "Confirm & Share with Provider", bn: "নিশ্চিত করুন ও সেবাদাতাকে শেয়ার করুন" },
  sharing: { en: "Processing consent…", bn: "সম্মতি প্রক্রিয়াধীন…" },
  sharedSuccess: { en: "Consent grant created successfully.", bn: "সম্মতি সফলভাবে তৈরি হয়েছে।" },
  revokeBtn: { en: "Revoke Access Immediately", bn: "তাৎক্ষণিক সম্মতি প্রত্যাহার করুন" },
  revoking: { en: "Revoking…", bn: "প্রত্যাহার হচ্ছে…" },
  revokedSuccess: { en: "Consent successfully revoked. Provider access terminated.", bn: "সম্মতি সফলভাবে প্রত্যাহার করা হয়েছে। সেবাদাতার প্রবেশাধিকার বাতিল।" },
  noVerifiedProvider: {
    en: "No verified provider is currently connected. Provider sharing is kept safely disabled until an approved provider relationship is established in Bondhon.",
    bn: "বর্তমানে কোনো যাচাইকৃত সেবাদাতা সংযুক্ত নেই। বন্ধনে অনুমোদিত সেবাদাতার সম্পর্ক যুক্ত না হওয়া পর্যন্ত শেয়ারিং নিরাপদে নিষ্ক্রিয় রাখা হয়েছে।",
  },
  noWellnessRecords: {
    en: "No wellness check-ins recorded yet. Record a gentle check-in above first.",
    bn: "এখনো কোনো সুস্থতার তথ্য নথিভুক্ত নেই। উপরে একটি খোঁজখবর যোগ করুন।",
  },
  goToBondhon: { en: "Manage providers in Bondhon", bn: "বন্ধনে সেবাদাতা পরিচালনা করুন" },
} as const;

const shareExpiry = () => new Date(Date.now() + 14 * 86_400_000).toISOString();

export function ProviderWellnessSharing() {
  const { language, t } = useLanguage();
  const id = useId();

  const [records, setRecords] = useState<WellnessHistoryEntry[]>([]);
  const [recipients, setRecipients] = useState<CareRecipient[]>([]);
  const [selectedRecordId, setSelectedRecordId] = useState<string>("");
  const [selectedFields, setSelectedFields] = useState<ShareableField[]>(["mood", "energy", "occurredAt"]);
  const [selectedRecipientId, setSelectedRecipientId] = useState<string>("");
  const [explicitConsent, setExplicitConsent] = useState(false);
  const [activeGrantId, setActiveGrantId] = useState<string | null>(null);
  const [activeRequestId, setActiveRequestId] = useState<string | null>(null);
  const [grantStandalone, setGrantStandalone] = useState(false);
  // Frozen attempt (key + expiry): a retry sends the identical payload, so
  // the server returns the first share instead of conflicting on a
  // regenerated expiry under the same idempotency key.
  const shareAttempt = useRef<{ key: string; expiresAt: string } | null>(null);

  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [revoking, setRevoking] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string>("");
  const [errorMessage, setErrorMessage] = useState<string>("");

  const loadData = useCallback(async () => {
    setLoading(true);
    setErrorMessage("");
    try {
      const [wellness, care] = await Promise.allSettled([
        loadWellnessEntries(),
        fetch("/api/care-recipients", { credentials: "same-origin", cache: "no-store" }).then(async res => {
          if (!res.ok) throw new Error("Care recipients unavailable");
          const parsed = apiSuccessSchema(careRecipientsSchema).safeParse(await res.json());
          if (!parsed.success) throw new Error("Care recipients unavailable");
          return parsed.data.data;
        }),
      ]);

      if (wellness.status === "fulfilled") {
        setRecords(wellness.value);
        setSelectedRecordId(current => (wellness.value.some(item => item.id === current) ? current : wellness.value[0]?.id || ""));
      }
      if (care.status === "fulfilled") {
        const verifiedProviders = care.value.filter(item => item.canReceiveRecords !== false);
        setRecipients(verifiedProviders);
        setSelectedRecipientId(current => (verifiedProviders.some(item => item.id === current) ? current : verifiedProviders[0]?.id || ""));
      } else {
        // A failed read is not "no provider connected".
        setErrorMessage(t({ en: "Your connected providers could not be loaded. This does not mean nobody is connected — try again.", bn: "আপনার সংযুক্ত সেবাদাতার তথ্য আনা যায়নি। এর মানে এই নয় যে কেউ সংযুক্ত নেই — আবার চেষ্টা করুন।" }));
      }
    } catch {
      setErrorMessage(t({ en: "Could not load sharing information.", bn: "শেয়ারিং তথ্য আনা যায়নি।" }));
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    const refresh = () => void loadData();
    window.addEventListener("prohor-shusthota-checkin-changed", refresh);
    window.addEventListener(SHARE_REFRESH_EVENT, refresh);
    void Promise.resolve().then(() => loadData());
    return () => {
      window.removeEventListener("prohor-shusthota-checkin-changed", refresh);
      window.removeEventListener(SHARE_REFRESH_EVENT, refresh);
    };
  }, [loadData]);

  const selectedRecord = records.find(r => r.id === selectedRecordId);

  // Toggle field selection
  const toggleField = (field: ShareableField) => {
    if (field === "occurredAt") return; // timestamp always included for provenance
    setExplicitConsent(false);
    shareAttempt.current = null;
    setSelectedFields(current =>
      current.includes(field)
        ? current.filter(f => f !== field)
        : [...current, field],
    );
  };

  // Generate exact projection preview
  const projectionPreview = selectedRecord ? {
    recordType: "wellness_entry",
    recordId: selectedRecord.id,
    disclosedFields: {
      ...(selectedFields.includes("occurredAt") ? { occurredAt: selectedRecord.occurred_at } : {}),
      ...(selectedFields.includes("mood") && selectedRecord.mood ? { mood: selectedRecord.mood } : {}),
      ...(selectedFields.includes("energy") && selectedRecord.energy ? { energy: selectedRecord.energy } : {}),
      ...(selectedFields.includes("activityNote") && selectedRecord.activity_note ? { activityNote: scrubFixture(selectedRecord.activity_note, t({ en: "Sample record", bn: "নমুনা রেকর্ড" })) } : {}),
      ...(selectedFields.includes("restNote") && selectedRecord.rest_note ? { restNote: scrubFixture(selectedRecord.rest_note, t({ en: "Sample record", bn: "নমুনা রেকর্ড" })) } : {}),
    },
    privacyGuarantee: "Private diary text is excluded from all sharing contracts.",
  } : null;

  // Handle consent grant submission. A bare consent grant has no provider
  // surface — nobody can open it — so sharing creates a coordinated care
  // request (POST /api/care-requests) carrying exactly the previewed
  // fields, which the provider opens in Bondhon. Diary never included.
  const handleShare = async () => {
    if (!selectedRecord || !selectedRecipientId || !explicitConsent || submitting) return;
    // Only fields actually present in this check-in can be shared; sending
    // an absent field fails server verification.
    const shownFields = selectedFields.filter(field => field === "occurredAt"
      || (field === "mood" && selectedRecord.mood) || (field === "energy" && selectedRecord.energy)
      || (field === "activityNote" && selectedRecord.activity_note) || (field === "restNote" && selectedRecord.rest_note));
    if (shownFields.length === 0) return;

    setSubmitting(true);
    setErrorMessage("");
    setStatusMessage("");

    try {
      const attempt = shareAttempt.current
        ?? (shareAttempt.current = { key: crypto.randomUUID(), expiresAt: shareExpiry() });
      const response = await fetch("/api/care-requests", {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json", "Idempotency-Key": attempt.key },
        credentials: "same-origin",
        signal: AbortSignal.timeout(30_000),
        body: JSON.stringify({
          coordination: {
            termsVersion: bondhonTermsVersion, expiresAt: attempt.expiresAt, allowReplies: true,
            language: language === "bn" ? "bn" : "en", accommodations: [],
            records: [{ type: "wellness_entry", id: selectedRecord.id, fields: shownFields }],
          },
          recipientUserId: selectedRecipientId,
          message: language === "bn"
            ? "আমি আমার এই সুস্থতার খোঁজখবর আপনার পর্যালোচনার জন্য শেয়ার করছি।"
            : "I am sharing this wellness check-in for your review.",
          method: "text",
          purpose: "Maternal wellness review and care coordination",
          consentGrantIds: [], reviewConfirmed: true,
        }),
      });

      if (!response.ok) throw new Error("Share not confirmed");
      const result = apiSuccessSchema(supportRequestSchema).safeParse(await response.json());
      if (!result.success || result.data.data.recipientUserId !== selectedRecipientId
        || result.data.data.consentGrantIds.length === 0)
        throw new Error("The server response did not confirm the share.");
      setActiveGrantId(result.data.data.consentGrantIds[0]);
      setActiveRequestId(result.data.data.id);
      setGrantStandalone(false);
      shareAttempt.current = null;
      setStatusMessage(t(copy.sharedSuccess));
    } catch {
      // Never assert "nothing was shared": the request may have landed.
      setErrorMessage(t({ en: "Sharing could not be confirmed — it may or may not have been created. Check Bondhon before trying again, so you do not share twice.", bn: "শেয়ার নিশ্চিত করা যায়নি — এটি তৈরি হয়ে থাকতেও পারে, নাও পারে। আবার চেষ্টার আগে বন্ধন দেখুন, যাতে দুবার শেয়ার না হয়।" }));
    } finally {
      setSubmitting(false);
    }
  };

  // Handle immediate revocation
  const handleRevoke = async () => {
    if (!activeGrantId || revoking) return;

    setRevoking(true);
    setErrorMessage("");

    try {
      if (!activeRequestId) throw new Error("No request to revoke");
      const response = await fetch(`/api/care-requests/${encodeURIComponent(activeRequestId)}/revoke`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        credentials: "same-origin",
      });

      if (!response.ok) throw new Error("Revocation failed");
      const result = apiSuccessSchema(bondhonDetailSchema).safeParse(await response.json());
      const detail = result.success ? result.data.data : null;
      const stopped = detail !== null && detail.request.id === activeRequestId
        && (detail.grants.some(item => item.id === activeGrantId && item.revokedAt !== null)
          || ("coordination" in detail.request && detail.request.coordination?.revokedAt != null));
      if (!stopped) throw new Error("The server response did not confirm revocation.");

      setActiveGrantId(null);
      setActiveRequestId(null);
      setGrantStandalone(false);
      setExplicitConsent(false);
      setStatusMessage(t(copy.revokedSuccess));
    } catch {
      setErrorMessage(t({ en: "Stopping could not be confirmed — it may still be sharing. Check Bondhon, or try again.", bn: "বন্ধ করা নিশ্চিত করা যায়নি — শেয়ার এখনও চলতে পারে। বন্ধন দেখুন, অথবা আবার চেষ্টা করুন।" }));
    } finally {
      setRevoking(false);
    }
  };

  const hasVerifiedProvider = recipients.length > 0;

  return (
    <section id="provider-sharing" aria-labelledby={`${id}-title`} lang={language} className="grid gap-6 border-t border-pro-border pt-7 sm:pt-9">
      <header className="grid gap-2">
        <p className="pro-eyebrow tracking-normal">{t(copy.eyebrow)}</p>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id={`${id}-title`} className="pro-display text-2xl sm:text-3xl flex items-center gap-2">
            <ShieldCheck size={26} className="text-pro-primary" aria-hidden="true" />
            {t(copy.title)}
          </h2>
          <span className="inline-flex items-center gap-1.5 rounded-pill border border-pro-border bg-pro-surface px-3 py-1 text-xs font-semibold text-pro-muted">
            <Lock size={14} className="text-pro-primary" aria-hidden="true" />
            {t({ en: "Diary never shared", bn: "ডায়েরি কখনো শেয়ার হয় না" })}
          </span>
        </div>
        <p className="pro-muted max-w-prose leading-relaxed">{t(copy.lead)}</p>
        <p className="text-xs font-medium text-pro-primary">{t(copy.diaryExcluded)}</p>
      </header>

      {/* Main sharing interface */}
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="grid gap-5 rounded-hero border border-pro-border bg-pro-surface p-5 sm:p-7">
          {/* Step 1: Record Selection */}
          <div className="grid gap-2">
            <label htmlFor={`${id}-record-select`} className="font-semibold text-sm">
              {t(copy.selectRecord)}
            </label>
            {records.length > 0 ? (
              <select
                id={`${id}-record-select`}
                value={selectedRecordId}
                disabled={submitting}
                onChange={e => { setSelectedRecordId(e.target.value); setExplicitConsent(false); shareAttempt.current = null; }}
                className="min-h-12 rounded-field border border-pro-control-border bg-pro-elevated px-3 text-sm focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-pro-focus"
              >
                {records.map(rec => (
                  <option key={rec.id} value={rec.id}>
                    {new Intl.DateTimeFormat(language === "bn" ? "bn-BD" : "en-BD", {
                      dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Dhaka",
                    }).format(new Date(rec.occurred_at))}

                  </option>
                ))}
              </select>
            ) : (
              <p className="text-sm text-pro-muted italic">{t(copy.noWellnessRecords)}</p>
            )}
          </div>

          {/* Step 2: Field Selection */}
          <fieldset className="grid gap-2 border-t border-pro-border/70 pt-4">
            <legend className="font-semibold text-sm mb-1">{t(copy.selectFields)}</legend>
            <div className="grid gap-2 sm:grid-cols-2">
              {(["mood", "energy", "activityNote", "restNote"] as ShareableField[]).map(field => {
                const record = records.find(item => item.id === selectedRecordId);
                const present = Boolean(record && (field === "mood" ? record.mood : field === "energy" ? record.energy : field === "activityNote" ? record.activity_note : record.rest_note));
                return (
                <label
                  key={field}
                  className="flex min-h-11 items-center gap-2.5 rounded-control border border-pro-control-border bg-pro-elevated p-2.5 text-xs font-medium cursor-pointer"
                >
                  <input
                    type="checkbox"
                    checked={present && selectedFields.includes(field)}
                    disabled={submitting || !present}
                    onChange={() => toggleField(field)}
                    className="size-4 rounded accent-pro-primary"
                  />
                  <span>{t(shareableFieldLabels[field])}{!present && <span className="text-pro-muted"> ({t({ en: "not in this check-in", bn: "এই খোঁজখবরে নেই" })})</span>}</span>
                </label>
                );
              })}
            </div>
          </fieldset>

          {/* Step 3: Recipient Selection */}
          <div className="grid gap-2 border-t border-pro-border/70 pt-4">
            <label htmlFor={`${id}-recipient-select`} className="font-semibold text-sm">
              {t(copy.selectRecipient)}
            </label>
            {hasVerifiedProvider ? (
              <select
                id={`${id}-recipient-select`}
                value={selectedRecipientId}
                disabled={submitting}
                onChange={e => { setSelectedRecipientId(e.target.value); setExplicitConsent(false); shareAttempt.current = null; }}
                className="min-h-12 rounded-field border border-pro-control-border bg-pro-elevated px-3 text-sm focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-pro-focus"
              >
                {recipients.map(provider => (
                  <option key={provider.id} value={provider.id}>
                    {provider.displayName}
                  </option>
                ))}
              </select>
            ) : (
              <div className="rounded-control border border-pro-warning bg-pro-warning-soft p-3 text-xs text-pro-text leading-relaxed">
                <p className="flex items-center gap-1.5 font-semibold text-pro-warning mb-1">
                  <UserCheck size={16} aria-hidden="true" />
                  {t({ en: "Provider verification required", bn: "সেবাদাতা যাচাই প্রয়োজন" })}
                </p>
                {t(copy.noVerifiedProvider)}
                <div className="mt-2">
                  <Link
                    href="/app/bondhon#bondhon-circle"
                    className="inline-flex items-center gap-1 font-semibold text-pro-primary underline"
                  >
                    {t(copy.goToBondhon)}
                    <ArrowUpRight size={13} aria-hidden="true" />
                  </Link>
                </div>
              </div>
            )}
          </div>

          {/* Consent Checkbox */}
          <div className="border-t border-pro-border/70 pt-4">
            <label className="flex items-start gap-3 cursor-pointer text-xs leading-relaxed text-pro-text">
              <input
                type="checkbox"
                checked={explicitConsent}
                disabled={!hasVerifiedProvider || records.length === 0 || !!activeGrantId}
                onChange={e => setExplicitConsent(e.target.checked)}
                className="mt-0.5 size-4 rounded accent-pro-primary shrink-0"
              />
              <span>{t(copy.consentCheckbox)}</span>
            </label>
          </div>

          {/* Action Buttons */}
          <div className="flex flex-wrap gap-3 pt-2">
            {!activeGrantId ? (
              <AppButton
                type="button"
                disabled={!hasVerifiedProvider || !explicitConsent || records.length === 0 || submitting || loading}
                onClick={() => void handleShare()}
                className="min-h-11"
              >
                {submitting ? t(copy.sharing) : t(copy.shareBtn)}
              </AppButton>
            ) : (
              <AppButton
                type="button"
                variant="secondary"
                disabled={revoking}
                onClick={() => void handleRevoke()}
                className="min-h-11 border-pro-danger text-pro-danger hover:bg-pro-danger-soft"
              >
                <XCircle size={16} className="me-1.5" aria-hidden="true" />
                {revoking ? t(copy.revoking) : t(copy.revokeBtn)}
              </AppButton>
            )}
          </div>

          {statusMessage && <p role="status" className="text-xs font-semibold text-pro-success flex items-center gap-1"><Check size={14} />{statusMessage}</p>}
          {errorMessage && <p role="alert" className="text-xs font-semibold text-pro-danger">{errorMessage}</p>}
        </div>

        {/* Live Preview Panel */}
        <div className="grid content-start gap-4 rounded-hero border border-pro-border bg-pro-elevated p-5 sm:p-7">
          <div className="flex items-center justify-between border-b border-pro-border/70 pb-3">
            <h3 className="font-semibold text-sm flex items-center gap-2 text-pro-primary">
              <Eye size={18} aria-hidden="true" />
              {t(copy.previewTitle)}
            </h3>
            <span className="text-xs text-pro-muted">
              {activeGrantId ? t(grantStandalone ? { en: "Saved permission — not sent yet", bn: "রাখা অনুমতি — এখনও পাঠানো হয়নি" } : { en: "Active grant", bn: "সক্রিয় অনুমতি" }) : t({ en: "Draft preview", bn: "খসড়া প্রিভিউ" })}
            </span>
          </div>

          <p className="text-xs text-pro-muted leading-relaxed">
            {t({
              en: "This is the sanitized data projection generated for your provider. Only the fields you checked are transmitted. Diary entries and AI analysis are strictly absent.",
              bn: "এটি আপনার সেবাদাতার জন্য প্রস্তুতকৃত তথ্য প্রজেকশন। আপনি যেসব তথ্য টিক দিয়েছেন কেবল সেগুলোই প্রেরিত হবে। ডায়েরির লেখা ও এআই বিশ্লেষণ এখানে সম্পূর্ণরূপে অনুপস্থিত।",
            })}
          </p>

          <pre className="overflow-x-auto rounded-field bg-pro-bg p-4 text-xs font-mono text-pro-text border border-pro-border leading-relaxed">
            {projectionPreview ? JSON.stringify(projectionPreview, null, 2) : "// No record selected"}
          </pre>

          <div className="rounded-control bg-pro-surface p-3 text-xs text-pro-muted border border-pro-border">
            <p className="font-medium text-pro-text">{t({ en: "Server-side Audit Enforcement", bn: "সার্ভার-সাইড অডিট ব্যবস্থা" })}</p>
            <p className="mt-1">
              {t({
                en: "Every sharing event and revocation writes an immutable audit record to the security log. Access expires automatically after 14 days unless renewed.",
                bn: "প্রতিটি শেয়ারিং এবং প্রত্যাহারের ঘটনা অপরিবর্তনীয় অডিট লগে সংরক্ষিত হয়। পুনরায় বৃদ্ধি না করলে ১৪ দিন পর অনুমতি নিজে থেকেই মেয়াদোত্তীর্ণ হবে।",
              })}
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}
