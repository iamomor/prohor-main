import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { PricingAudience } from "./catalog";
import { membershipSnapshot, resolveMembership } from "./entitlements";

type Operation =
  | { action: "read" | "downgrade" }
  | { action: "activate"; planId: string; confirmed: true };

/** Call with the authenticated, cookie-bound client. Clinical gates still run independently. */
export async function readEffectiveMembership(db: SupabaseClient, audience: PricingAudience, operation: Operation = { action: "read" }) {
  const args = operation.action === "activate" ? { p_plan: operation.planId, p_confirmed: operation.confirmed } : {};
  const { data, error } = await db.rpc("prohor_membership", { p_audience: audience, p_operation: operation.action, ...args });
  if (error) return { error: error.code, message: error.message };
  const parsed = membershipSnapshot.safeParse(data);
  if (!parsed.success) return { error: "unavailable" };
  return { membership: resolveMembership(audience, parsed.data) };
}
