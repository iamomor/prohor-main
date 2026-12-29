import "server-only";

import {
  buildFeedbackEmail,
  parseFeedbackNotifyEmails,
  type FeedbackEmailItem,
} from "@/features/feedback/feedback-email-logic";

/** Email the owner a copy of each new feedback item via Resend.
 *
 * The database row is the record of truth and is already saved before this
 * runs, so every failure here is swallowed: a missing key, a provider
 * outage or a rejected address must never turn a saved মতামত into an error
 * for the mother who sent it. Only the provider status is logged — never
 * the message, the sender, or the key.
 *
 * Environment (Vercel, Production):
 * - RESEND_API_KEY: sending-access key from the owner's Resend account.
 * - FEEDBACK_NOTIFY_EMAIL: owner mailbox(es), comma-separated. With the
 *   free onboarding sender this must be the Resend account's own email,
 *   because onboarding@resend.dev may only mail the account owner until a
 *   custom domain is verified.
 * - RESEND_FROM_EMAIL: optional; defaults to the onboarding sender. Set it
 *   to a verified-domain address once Prohor has its own domain. */
export async function notifyFeedbackEmail(item: FeedbackEmailItem): Promise<boolean> {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  const notifyEmails = parseFeedbackNotifyEmails(process.env.FEEDBACK_NOTIFY_EMAIL);
  if (!apiKey || notifyEmails.length === 0) {
    console.error("feedback email skipped: RESEND_API_KEY or FEEDBACK_NOTIFY_EMAIL not set");
    return false;
  }
  const payload = buildFeedbackEmail(
    item,
    notifyEmails,
    process.env.RESEND_FROM_EMAIL?.trim() || "Prohor <onboarding@resend.dev>",
    process.env.NEXT_PUBLIC_SITE_URL?.trim() || "https://prohor-main.vercel.app",
  );
  if (!payload) return false;
  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
        // One email per feedback row, even if this request is retried.
        "Idempotency-Key": `prohor-feedback-${item.id}`,
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) {
      console.error(`feedback email rejected by provider: HTTP ${response.status}`);
      return false;
    }
    return true;
  } catch {
    console.error("feedback email could not be sent (network or timeout)");
    return false;
  }
}
