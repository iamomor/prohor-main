import { jsonNoStore } from "@/lib/api-response";
import { boundedJson, sameOriginPost, siteOrigin } from "@/lib/auth/validation";
import { safetyCardsSchema, shareSafetyCardSchema } from "@/lib/contracts/shonket-safety-card";
import { createServerSupabase } from "@/lib/supabase/server";

/** Structural equality: stored JSON key order must never false-fail. */
function samePlan(a: unknown, b: unknown): boolean {
  const canon = (v: unknown): string => Array.isArray(v) ? `[${v.map(canon).join(",")}]`
    : v && typeof v === "object" ? `{${Object.keys(v as object).sort().map(k => `${JSON.stringify(k)}:${canon((v as Record<string, unknown>)[k])}`).join(",")}}`
    : JSON.stringify(v) ?? "null";
  return canon(a) === canon(b);
}

function failure(code: string | undefined) {
  // Server log only (error code, never card contents): a live all-role
  // failure was undiagnosable because the RPC code was swallowed here.
  if (code !== "42501" && code !== "22023") console.error("shonket safety-cards unavailable", code ?? "unknown");
  if (code === "42501") return jsonNoStore({ code: "access-denied" }, 403);
  if (code === "22023") return jsonNoStore({ code: "invalid-input" }, 400);
  // Transient unavailability: tell the client when a retry is worthwhile
  // instead of leaving the supporter with a dead error.
  const response = jsonNoStore({ code: "unavailable" }, 503);
  response.headers.set("Retry-After", "5");
  return response;
}

export async function GET() {
  try {
    const client = await createServerSupabase();
    if (!client) return failure(undefined);
    if (!(await client.auth.getUser()).data.user) return jsonNoStore({ code: "session-required" }, 401);
    const { data, error } = await client.rpc("prohor_shonket_safety_cards");
    if (error) return failure(error.code);
    const cards = safetyCardsSchema.safeParse(data);
    return cards.success ? jsonNoStore({ cards: cards.data }, 200) : failure("dto-mismatch");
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
    const user = (await client.auth.getUser()).data.user;
    if (!user) return jsonNoStore({ code: "session-required" }, 401);
    // Account binding (same pattern as /api/module-drafts): a tab whose
    // session cookie was replaced by another account must not share/stop
    // cards as the wrong mother.
    const claimed = request.headers.get("X-Prohor-Account");
    if (claimed && claimed !== user.id) return jsonNoStore({ code: "account-changed" }, 409);
    // Window limit (migration 20261224060000). Missing RPC pre-migration:
    // log and allow the existing flow; never pretend a limit was applied.
    try {
      const limited = await client.rpc("mvp_shonket_rate_limit", { p_action: "safety-card" });
      if (limited.error) console.warn("shonket rate limit unavailable; allowing existing flow", limited.error.code ?? "unknown");
      else if (limited.data === false) return jsonNoStore({ code: "rate-limited",
        message: "Too many changes in a short time. Please wait a little and try again. / অল্প সময়ে অনেক পরিবর্তন হয়েছে। একটু অপেক্ষা করে আবার চেষ্টা করুন।" }, 429);
    } catch { console.warn("shonket rate limit check failed; allowing existing flow"); }
    const { error } = await client.rpc("prohor_shonket_share_safety_card", {
      p_connection: input.data.connectionId, p_plan: input.data.plan,
    });
    if (error) return failure(error.code);
    // Read back before claiming success: the stored card must match what she
    // reviewed (or be gone, when stopping). A mismatch is an honest failure.
    const readBack = await client.rpc("prohor_shonket_safety_cards");
    const cards = safetyCardsSchema.safeParse(readBack.error ? null : readBack.data);
    if (!cards.success) return failure(undefined);
    const stored = cards.data.find(card => card.connectionId === input.data.connectionId);
    const matches = input.data.plan === null ? stored === undefined
      : stored !== undefined && samePlan(stored.plan, input.data.plan);
    return matches ? jsonNoStore({ saved: true, verified: true }, 200) : failure(undefined);
  } catch { return failure(undefined); }
}
