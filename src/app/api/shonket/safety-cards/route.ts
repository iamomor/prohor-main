import { jsonNoStore } from "@/lib/api-response";
import { boundedJson, sameOriginPost, siteOrigin } from "@/lib/auth/validation";
import { safetyCardsSchema, shareSafetyCardSchema } from "@/lib/contracts/shonket-safety-card";
import { createServerSupabase } from "@/lib/supabase/server";

function failure(code: string | undefined) {
  if (code === "42501") return jsonNoStore({ code: "access-denied" }, 403);
  if (code === "22023") return jsonNoStore({ code: "invalid-input" }, 400);
  return jsonNoStore({ code: "unavailable" }, 503);
}

export async function GET() {
  try {
    const client = await createServerSupabase();
    if (!client) return failure(undefined);
    if (!(await client.auth.getUser()).data.user) return jsonNoStore({ code: "session-required" }, 401);
    const { data, error } = await client.rpc("prohor_shonket_safety_cards");
    if (error) return failure(error.code);
    const cards = safetyCardsSchema.safeParse(data);
    return cards.success ? jsonNoStore({ cards: cards.data }, 200) : failure(undefined);
  } catch { return failure(undefined); }
}

export async function POST(request: Request) {
  const origin = siteOrigin(process.env.NEXT_PUBLIC_SITE_URL);
  if (!origin) return failure(undefined);
  if (!sameOriginPost(request, origin)) return failure("42501");
  if (!request.headers.get("content-type")?.startsWith("application/json")) return failure("22023");
  let body: unknown;
  try { body = await boundedJson(request, 4096); } catch { return failure("22023"); }
  const input = shareSafetyCardSchema.safeParse(body);
  if (!input.success) return failure("22023");
  try {
    const client = await createServerSupabase();
    if (!client) return failure(undefined);
    if (!(await client.auth.getUser()).data.user) return jsonNoStore({ code: "session-required" }, 401);
    const { error } = await client.rpc("prohor_shonket_share_safety_card", {
      p_connection: input.data.connectionId, p_plan: input.data.plan,
    });
    return error ? failure(error.code) : jsonNoStore({ saved: true }, 200);
  } catch { return failure(undefined); }
}
