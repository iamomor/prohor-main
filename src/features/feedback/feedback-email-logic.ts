/** Owner email notification for user feedback: pure payload building shared
 * by the API route's mail sender and unit tests. No imports, no fetch, so
 * tests can load it directly. The feedback row itself is already saved by
 * the database RPC before any email is attempted; this only formats the
 * copy that lands in the owner's mailbox. */

export type FeedbackEmailItem = {
  id: string;
  category: "idea" | "problem" | "other";
  message: string;
  pagePath: string;
  role: string;
  displayName: string | null;
  email: string | null;
  createdAt: string;
};

export const FEEDBACK_CATEGORY_LABELS = {
  idea: { bn: "পরামর্শ", en: "Suggestion" },
  problem: { bn: "সমস্যা", en: "Problem" },
  other: { bn: "অন্য কিছু", en: "Other" },
} as const;

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** FEEDBACK_NOTIFY_EMAIL may hold several comma-separated owner addresses.
 * Invalid entries are dropped, duplicates removed, and the list is capped
 * so a typo in the environment can never fan feedback out widely. */
export function parseFeedbackNotifyEmails(value: string | undefined | null): string[] {
  if (!value) return [];
  const seen = new Set<string>();
  for (const part of value.split(",")) {
    const email = part.trim().toLowerCase();
    if (EMAIL_PATTERN.test(email)) seen.add(email);
    if (seen.size >= 5) break;
  }
  return [...seen];
}

export function escapeFeedbackHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/** One line, no header injection, bounded length. */
function headerSafe(text: string, max: number): string {
  return text.replace(/[\r\n]+/g, " ").trim().slice(0, max);
}

function dhakaTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat("bn-BD", {
    timeZone: "Asia/Dhaka",
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

export type FeedbackEmailPayload = {
  from: string;
  to: string[];
  reply_to?: string;
  subject: string;
  text: string;
  html: string;
};

/** Build the Resend payload, or null when there is nobody to notify.
 * reply_to is the sender's own account email (derived server-side by the
 * RPC, never accepted from the client) so the owner can answer directly. */
export function buildFeedbackEmail(
  item: FeedbackEmailItem,
  notifyEmails: string[],
  from: string,
  siteUrl: string,
): FeedbackEmailPayload | null {
  const to = parseFeedbackNotifyEmails(notifyEmails.join(","));
  if (to.length === 0 || !from.trim()) return null;
  const label = FEEDBACK_CATEGORY_LABELS[item.category];
  const sender = headerSafe(item.displayName ?? "", 80) || "প্রহর ব্যবহারকারী";
  const senderEmail = item.email && EMAIL_PATTERN.test(item.email.trim())
    ? item.email.trim()
    : null;
  const inboxUrl = `${siteUrl.replace(/\/+$/, "")}/account/admin`;
  const subject = headerSafe(`[প্রহর মতামত] ${label.bn} — ${sender}`, 150);
  const lines = [
    `প্রহরে নতুন মতামত এসেছে (${label.bn} / ${label.en})।`,
    "",
    `পাঠিয়েছেন: ${sender}${senderEmail ? ` (${senderEmail})` : ""}`,
    `ভূমিকা: ${item.role}`,
    `পেজ: ${item.pagePath}`,
    `সময়: ${dhakaTime(item.createdAt)} (ঢাকা)`,
    "",
    "বার্তা:",
    item.message,
    "",
    `Admin inbox-এ দেখুন: ${inboxUrl}`,
  ];
  const text = lines.join("\n");
  const html = [
    `<p>প্রহরে নতুন মতামত এসেছে (<strong>${escapeFeedbackHtml(label.bn)}</strong> / ${escapeFeedbackHtml(label.en)})।</p>`,
    `<p>পাঠিয়েছেন: ${escapeFeedbackHtml(sender)}${senderEmail ? ` (${escapeFeedbackHtml(senderEmail)})` : ""}<br>`,
    `ভূমিকা: ${escapeFeedbackHtml(item.role)}<br>`,
    `পেজ: ${escapeFeedbackHtml(item.pagePath)}<br>`,
    `সময়: ${escapeFeedbackHtml(dhakaTime(item.createdAt))} (ঢাকা)</p>`,
    `<p style="white-space:pre-wrap;border-left:3px solid #0f766e;padding-left:12px">${escapeFeedbackHtml(item.message)}</p>`,
    `<p><a href="${escapeFeedbackHtml(inboxUrl)}">Admin inbox-এ দেখুন</a></p>`,
  ].join("\n");
  return {
    from: from.trim(),
    to,
    ...(senderEmail ? { reply_to: senderEmail } : {}),
    subject,
    text,
    html,
  };
}
