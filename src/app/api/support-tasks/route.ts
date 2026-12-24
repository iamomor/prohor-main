import { after } from "next/server";
import { jsonNoStore } from "@/lib/api-response";
import { boundedJson, sameOriginPost, siteOrigin } from "@/lib/auth/validation";
import { readIdentity } from "@/lib/auth/access";
import { supportTaskActionSchema, supportTaskListSchema, supportTaskPageSchema, type SupportTask } from "@/lib/contracts/support-tasks";
import { createServerSupabase } from "@/lib/supabase/server";
import { notifyTaskCounterpart } from "@/lib/notifications/server";

// Every permission check is in the database functions (owner, supporter, active connection,
// care_coordination scope, expiry, revocation). This route only authenticates and validates shapes.
function respond(body: unknown, status = 200) {
  const response = jsonNoStore(body, status);
  response.headers.set("Cache-Control", "private, no-store");
  response.headers.set("Referrer-Policy", "no-referrer");
  return response;
}
function failure(error: { code?: string } | null) {
  if (error?.code === "PGRST202") return respond({ code: "unavailable" }, 503);
  if (error?.code === "42501") return respond({ code: "access-denied" }, 403);
  if (error?.code === "P0002") return respond({ code: "not-found" }, 404);
  if (error?.code === "22023") return respond({ code: "invalid-input" }, 400);
  if (error?.code === "PT409") return respond({ code: "already-done" }, 409);
  // Assign retry key reused with a different payload (migration
  // 20261224110000 raises 40001; a lost unique-index race surfaces 23505):
  // a conflict the client can resolve by refreshing, never a silent 503.
  if (error?.code === "40001" || error?.code === "23505") return respond({ code: "already-done" }, 409);
  return respond({ code: "unavailable" }, 503);
}

export async function GET() {
  try {
    const client = await createServerSupabase();
    const identity = await readIdentity(client);
    if (!client || identity.status !== 200) return respond({ code: "session-required" }, identity.status === 401 ? 401 : 503);
    // Paginate server-side and aggregate every page: the old single-shot
    // list hard-failed validation beyond 500 tasks, taking the whole panel
    // down. 50 pages x 200 is a sanity bound; past it we answer an honest
    // 503 rather than silently truncating her task history.
    const collected: SupportTask[] = [];
    const seen = new Set<string>();
    let cursor: { createdAt: string; id: string } | null = null;
    for (let page = 0; page < 50; page++) {
      const { data, error } = await client.rpc("prohor_support_tasks_page", {
        p_limit: 200, p_after_created_at: cursor?.createdAt ?? null, p_after_id: cursor?.id ?? null,
      });
      if (error?.code === "PGRST202" && page === 0) {
        // Migration 20261224110000 not applied yet: legacy single-shot list.
        const legacy = await client.rpc("prohor_support_tasks");
        if (legacy.error) return failure(legacy.error);
        const tasks = supportTaskListSchema.safeParse(legacy.data);
        return tasks.success ? respond({ tasks: tasks.data }) : respond({ code: "unavailable" }, 503);
      }
      if (error) return failure(error);
      const parsedPage = supportTaskPageSchema.safeParse(data);
      if (!parsedPage.success) return respond({ code: "unavailable" }, 503);
      for (const task of parsedPage.data.items) {
        if (!seen.has(task.id)) { seen.add(task.id); collected.push(task); }
      }
      cursor = parsedPage.data.nextCursor;
      if (!cursor) return respond({ tasks: collected });
    }
    return respond({ code: "unavailable" }, 503);
  } catch { return respond({ code: "unavailable" }, 503); }
}

export async function POST(request: Request) {
  const origin = siteOrigin(process.env.NEXT_PUBLIC_SITE_URL);
  if (!origin) return respond({ code: "unavailable" }, 503);
  if (!sameOriginPost(request, origin)) return respond({ code: "access-denied" }, 403);
  if (!request.headers.get("content-type")?.startsWith("application/json")) return respond({ code: "invalid-input" }, 400);
  let body: unknown;
  try { body = await boundedJson(request, 2048); } catch { return respond({ code: "invalid-input" }, 400); }
  const parsed = supportTaskActionSchema.safeParse(body);
  if (!parsed.success) return respond({ code: "invalid-input" }, 400);
  try {
    const client = await createServerSupabase();
    const identity = await readIdentity(client);
    if (!client || identity.status !== 200) return respond({ code: "session-required" }, identity.status === 401 ? 401 : 503);
    const action = parsed.data;
    // Note visibility and reassignment need migration 20261211183350; without it the database answers PGRST202 (503).
    // New actions need migration 20261224010000; without it the database
    // answers PGRST202 and the UI says "not switched on yet" (503).
    const { data, error } = action.action === "assign"
      ? action.clientKey || action.dueAt || action.priority
        ? await client.rpc("prohor_assign_support_task_v2", { p_connection: action.connectionId, p_kind: action.kind, p_note: action.note || null,
            p_note_visible: action.noteVisible ?? true, p_client_key: action.clientKey ?? null,
            p_due_at: action.dueAt ?? null, p_priority: action.priority ?? null })
        : action.noteVisible === undefined
          ? await client.rpc("prohor_assign_support_task", { p_connection: action.connectionId, p_kind: action.kind, p_note: action.note || null })
          : await client.rpc("prohor_assign_support_task", { p_connection: action.connectionId, p_kind: action.kind, p_note: action.note || null, p_note_visible: action.noteVisible })
      : action.action === "reassign"
        ? await client.rpc("prohor_reassign_support_task", { p_id: action.taskId, p_connection: action.connectionId })
        : action.action === "edit"
          ? await client.rpc("prohor_edit_support_task", { p_id: action.taskId, p_kind: action.kind, p_note: action.note || null,
              p_note_visible: action.noteVisible ?? true, p_due_at: action.dueAt ?? null, p_priority: action.priority ?? null })
          : action.action === "restore" || action.action === "delete" || action.action === "archive"
            ? await client.rpc(`prohor_${action.action}_support_task`, { p_id: action.taskId })
            : await client.rpc("prohor_update_support_task", { p_id: action.taskId, p_action: action.action });
    if (error && action.action === "assign" && error.code === "PGRST202") {
      // Migration not applied yet: fall back to the existing assign so
      // asking family for help never breaks (idempotency/due/priority
      // start working once the migration runs).
      const fallback = await client.rpc("prohor_assign_support_task",
        { p_connection: action.connectionId, p_kind: action.kind, p_note: action.note || null, p_note_visible: action.noteVisible ?? true });
      if (fallback.error) return failure(fallback.error);
      // The task really was assigned on this path too, so the assignee
      // gets the same generic task alert as the main path.
      if (typeof fallback.data === "string") {
        const taskId = fallback.data;
        after(() => notifyTaskCounterpart(taskId, identity.profile.user_id));
      }
      return respond({ id: fallback.data, status: "assigned", limited: true });
    }
    if (error) return failure(error);
    // Alert only for changes the other person must act on or would wait
    // for: assigned/reassigned, completed, cancelled. Minor bookkeeping
    // (acknowledge, edit, restore, delete, archive) stays visible inside
    // Bondhon without an SMS/push, so alerts never become spam — and the
    // task alert text is generic ("task updated"), never "new message".
    const alertWorthy = ["assign", "reassign", "complete", "cancel"].includes(action.action);
    const notifyTaskId = !alertWorthy
      ? null
      : action.action === "assign"
        ? typeof data === "string"
          ? data
          : null
        : action.taskId;
    // The task is saved; SMS/push must not hold the response (and her
    // "Saving…" button) hostage behind it.
    if (notifyTaskId) after(() => notifyTaskCounterpart(notifyTaskId, identity.profile.user_id));
    return respond(action.action === "assign" ? { id: data, status: "assigned" } : { status: data });
  } catch { return respond({ code: "unavailable" }, 503); }
}
