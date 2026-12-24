/** User feedback: pure validation/formatting shared by the send dialog, the
 * admin inbox and the API routes. No imports, no fetch, no React, so unit
 * tests can load it directly. The database RPCs re-validate everything and
 * derive the sender from auth.uid(); nothing here trusts client identity. */

export const FEEDBACK_CATEGORIES = ["idea", "problem", "other"] as const;
export type FeedbackCategory = (typeof FEEDBACK_CATEGORIES)[number];

export const FEEDBACK_STATUSES = ["new", "read", "resolved"] as const;
export type FeedbackStatus = (typeof FEEDBACK_STATUSES)[number];

/** Message cap in Unicode code points (a Bangla letter or an emoji counts
 * once), mirrored by char_length() in the migration. */
export const FEEDBACK_MESSAGE_MAX = 2000;
export const FEEDBACK_PAGE_PATH_MAX = 300;

export function countCodePoints(text: string): number {
  return [...text].length;
}

const BN_DIGITS = "০১২৩৪৫৬৭৮৯";

/** Counter text such as "০/২০০০" in Bangla UI, "0/2000" in English UI. */
export function feedbackCounter(message: string, language: "bn" | "en"): string {
  const raw = `${countCodePoints(message)}/${FEEDBACK_MESSAGE_MAX}`;
  return language === "bn" ? raw.replace(/[0-9]/g, (d) => BN_DIGITS[Number(d)]) : raw;
}

/** Send stays disabled for an empty (whitespace-only) or over-long draft.
 * The textarea deliberately has no maxLength, so an over-long paste is
 * visible and countable instead of silently truncated. */
export function canSendFeedback(category: unknown, message: unknown): boolean {
  if (!(FEEDBACK_CATEGORIES as readonly unknown[]).includes(category)) return false;
  if (typeof message !== "string") return false;
  const trimmed = message.trim();
  return trimmed.length > 0 && countCodePoints(trimmed) <= FEEDBACK_MESSAGE_MAX;
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Only a same-site path, never a full URL and never a query/fragment: the
 * page a mother was on is useful context, a token in a query string is not
 * something feedback should ever carry. */
export function isFeedbackPagePath(value: unknown): value is string {
  return typeof value === "string"
    && value.length >= 1 && value.length <= FEEDBACK_PAGE_PATH_MAX
    && value.startsWith("/") && !value.startsWith("//")
    && !/[\\\s?#\u0000-\u001f\u007f]/.test(value);
}

export type FeedbackInput = {
  category: FeedbackCategory;
  message: string;
  pagePath: string;
  retryKey: string;
};

export function validateFeedbackInput(input: unknown):
  | { ok: true; value: FeedbackInput }
  | { ok: false } {
  if (input === null || typeof input !== "object" || Array.isArray(input)) return { ok: false };
  const source = input as Record<string, unknown>;
  // Strict shape: identity fields (name/email/role/userId) are never accepted
  // from the client; the server and RPC derive them from the session.
  if (Object.keys(source).some((key) => !["category", "message", "pagePath", "retryKey"].includes(key)))
    return { ok: false };
  const { category, message, pagePath, retryKey } = source;
  if (!canSendFeedback(category, message)) return { ok: false };
  if (!isFeedbackPagePath(pagePath)) return { ok: false };
  if (typeof retryKey !== "string" || !UUID_PATTERN.test(retryKey)) return { ok: false };
  return {
    ok: true,
    value: {
      category: category as FeedbackCategory,
      message: (message as string).trim(),
      pagePath,
      retryKey,
    },
  };
}

export const FEEDBACK_FILTERS = ["new", "all"] as const;
export type FeedbackFilter = (typeof FEEDBACK_FILTERS)[number];

export function parseFeedbackFilter(value: string | null): FeedbackFilter | null {
  if (value === null || value === "") return "new";
  return (FEEDBACK_FILTERS as readonly string[]).includes(value) ? value as FeedbackFilter : null;
}

/** Admins may only mark read or resolve; "new" is the sender-side state. */
export function validateFeedbackStatusUpdate(input: unknown):
  | { ok: true; value: { id: string; status: "read" | "resolved" } }
  | { ok: false } {
  if (input === null || typeof input !== "object" || Array.isArray(input)) return { ok: false };
  const source = input as Record<string, unknown>;
  if (Object.keys(source).some((key) => !["id", "status"].includes(key))) return { ok: false };
  const { id, status } = source;
  if (typeof id !== "string" || !UUID_PATTERN.test(id)) return { ok: false };
  if (status !== "read" && status !== "resolved") return { ok: false };
  return { ok: true, value: { id, status } };
}

export type FeedbackErrorKind =
  | "rate_limited" | "migration_pending" | "admin_not_registered"
  | "forbidden" | "invalid" | "unavailable";

/** Honest client wording starts from an honest kind: a 429 is a wait, a 503
 * migration_pending means feedback is not switched on yet, and neither may
 * be dressed up as "sent". */
export function feedbackErrorKind(status: number, code: unknown): FeedbackErrorKind {
  if (status === 429 || code === "rate_limited") return "rate_limited";
  if (code === "migration_pending") return "migration_pending";
  if (code === "admin_not_registered") return "admin_not_registered";
  if (status === 401 || status === 403 || code === "forbidden") return "forbidden";
  if (status === 400 || code === "invalid_request") return "invalid";
  return "unavailable";
}

export type FeedbackItem = {
  id: string;
  category: FeedbackCategory;
  message: string;
  pagePath: string;
  role: string;
  status: FeedbackStatus;
  displayName: string | null;
  email: string | null;
  createdAt: string;
  updatedAt: string;
};

/** Keep only well-formed inbox rows; a malformed row is dropped, never
 * rendered as if it were real feedback. */
export function parseFeedbackItem(value: unknown): FeedbackItem | null {
  if (value === null || typeof value !== "object" || Array.isArray(value)) return null;
  const row = value as Record<string, unknown>;
  if (typeof row.id !== "string" || !UUID_PATTERN.test(row.id)) return null;
  if (!(FEEDBACK_CATEGORIES as readonly unknown[]).includes(row.category)) return null;
  if (!(FEEDBACK_STATUSES as readonly unknown[]).includes(row.status)) return null;
  if (typeof row.message !== "string" || !row.message) return null;
  if (!isFeedbackPagePath(row.pagePath)) return null;
  if (typeof row.createdAt !== "string" || Number.isNaN(Date.parse(row.createdAt))) return null;
  return {
    id: row.id,
    category: row.category as FeedbackCategory,
    message: row.message,
    pagePath: row.pagePath,
    role: typeof row.role === "string" ? row.role : "member",
    status: row.status as FeedbackStatus,
    displayName: typeof row.displayName === "string" && row.displayName.trim() ? row.displayName : null,
    email: typeof row.email === "string" && row.email.trim() ? row.email : null,
    createdAt: row.createdAt,
    updatedAt: typeof row.updatedAt === "string" && !Number.isNaN(Date.parse(row.updatedAt))
      ? row.updatedAt : row.createdAt,
  };
}
