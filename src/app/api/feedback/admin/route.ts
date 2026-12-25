import { z } from "zod";
import {
  parseFeedbackFilter,
  parseFeedbackItem,
} from "@/features/feedback/feedback-logic";
import { feedbackBody, feedbackFail, feedbackRespond, feedbackRpcFailure, feedbackSession } from "../server";

/** Admin feedback inbox. The RPCs re-check public.prohor_admins, so a
 * non-admin gets 403 from the database, not just from this route. An
 * ADMIN_EMAILS owner who is not registered yet gets the bootstrap code. */
export async function GET(request: Request) {
  const gate = await feedbackSession(request, false);
  if ("response" in gate) return gate.response;
  const filter = parseFeedbackFilter(new URL(request.url).searchParams.get("status"));
  if (!filter) return feedbackFail("invalid_request", 400, "Use a supported feedback filter.");
  const result = await gate.session.db.rpc("prohor_feedback_inbox",
    { p_status: filter, p_limit: 50 });
  if (result.error) return feedbackRpcFailure(result.error, gate.session.adminViaEnv);
  if (!Array.isArray(result.data))
    return feedbackFail("unavailable", 503, "The feedback inbox is unavailable. Try again.");
  const items = result.data
    .map(parseFeedbackItem)
    .filter((item) => item !== null);
  return feedbackRespond({ data: { items }, requestId: crypto.randomUUID() }, 200);
}

const statusUpdateSchema = z.strictObject({
  id: z.uuid(),
  status: z.enum(["read", "resolved"]),
});

export async function POST(request: Request) {
  const gate = await feedbackSession(request, true);
  if ("response" in gate) return gate.response;
  const parsed = statusUpdateSchema.safeParse(await feedbackBody(request));
  if (!parsed.success)
    return feedbackFail("invalid_request", 400, "Review the feedback update and try again.");
  const result = await gate.session.db.rpc("prohor_feedback_set_status", {
    p_id: parsed.data.id,
    p_status: parsed.data.status,
  });
  if (result.error) return feedbackRpcFailure(result.error, gate.session.adminViaEnv);
  const item = parseFeedbackItem(result.data);
  if (!item) return feedbackFail("unavailable", 503, "The feedback inbox is unavailable. Try again.");
  return feedbackRespond({ data: { item }, requestId: crypto.randomUUID() }, 200);
}
