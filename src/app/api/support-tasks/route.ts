import { jsonNoStore } from "@/lib/api-response";
import { boundedJson, sameOriginPost, siteOrigin } from "@/lib/auth/validation";
import { readIdentity } from "@/lib/auth/access";
import { supportTaskActionSchema, supportTaskListSchema } from "@/lib/contracts/support-tasks";
import { createServerSupabase } from "@/lib/supabase/server";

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
  return respond({ code: "unavailable" }, 503);
}

export async function GET() {
  try {
    const client = await createServerSupabase();
    const identity = await readIdentity(client);
    if (!client || identity.status !== 200) return respond({ code: "session-required" }, identity.status === 401 ? 401 : 503);
    const { data, error } = await client.rpc("prohor_support_tasks");
    if (error) return failure(error);
    const tasks = supportTaskListSchema.safeParse(data);
    return tasks.success ? respond({ tasks: tasks.data }) : respond({ code: "unavailable" }, 503);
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
    // Note visibility and reassignment need migration 20261212090000; without it the database answers PGRST202 (503).
    const { data, error } = action.action === "assign"
      ? action.noteVisible === undefined
        ? await client.rpc("prohor_assign_support_task", { p_connection: action.connectionId, p_kind: action.kind, p_note: action.note || null })
        : await client.rpc("prohor_assign_support_task", { p_connection: action.connectionId, p_kind: action.kind, p_note: action.note || null, p_note_visible: action.noteVisible })
      : action.action === "reassign"
        ? await client.rpc("prohor_reassign_support_task", { p_id: action.taskId, p_connection: action.connectionId })
        : await client.rpc("prohor_update_support_task", { p_id: action.taskId, p_action: action.action });
    if (error) return failure(error);
    return respond(action.action === "assign" ? { id: data, status: "assigned" } : { status: data });
  } catch { return respond({ code: "unavailable" }, 503); }
}
