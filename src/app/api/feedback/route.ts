import { z } from "zod";
import {
  FEEDBACK_CATEGORIES,
  FEEDBACK_MESSAGE_MAX,
  countCodePoints,
  isFeedbackPagePath,
  parseFeedbackItem,
} from "@/features/feedback/feedback-logic";
import { feedbackBody, feedbackFail, feedbackRespond, feedbackRpcFailure, feedbackSession } from "./server";
import { notifyFeedbackEmail } from "./email";

/** Strict shape: no identity fields are accepted from the client. The RPC
 * derives the sender, role snapshot and rate limit from auth.uid(). */
const feedbackRequestSchema = z.strictObject({
  category: z.enum(FEEDBACK_CATEGORIES),
  message: z.string().transform((value) => value.trim()).refine(
    (value) => value.length > 0 && countCodePoints(value) <= FEEDBACK_MESSAGE_MAX,
  ),
  pagePath: z.string().refine(isFeedbackPagePath),
  retryKey: z.uuid(),
});

export async function POST(request: Request) {
  const gate = await feedbackSession(request, true);
  if ("response" in gate) return gate.response;
  const parsed = feedbackRequestSchema.safeParse(await feedbackBody(request));
  if (!parsed.success)
    return feedbackFail("invalid_request", 400, "Review the feedback fields and try again.");
  const { category, message, pagePath, retryKey } = parsed.data;
  const result = await gate.session.db.rpc("prohor_feedback_submit", {
    p_category: category,
    p_message: message,
    p_page_path: pagePath,
    p_retry_key: retryKey,
  });
  if (result.error) return feedbackRpcFailure(result.error);
  const row = result.data as Record<string, unknown> | null;
  const item = parseFeedbackItem(row);
  if (!item) return feedbackFail("unavailable", 503, "Feedback is unavailable. Try again.");
  const duplicate = row?.duplicate === true;
  // The row is saved; email the owner a copy of each new item. A duplicate
  // retry already emailed once, and a mail failure never fails the send.
  if (!duplicate) await notifyFeedbackEmail(item);
  return feedbackRespond(
    { data: { item, duplicate }, requestId: crypto.randomUUID() },
    duplicate ? 200 : 201,
  );
}
