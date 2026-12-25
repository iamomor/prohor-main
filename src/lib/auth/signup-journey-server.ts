import { createHash } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { signupJourneyIsValid, signupJourneyRecord, type SignupJourney } from "../contracts/signup-journey";

/**
 * Stable jr_save idempotency key for one account's sign-up date. The
 * profile-pending retry re-posts onboarding; deriving the key from the
 * account + kind + date means a retry returns the same record instead of
 * creating a duplicate pregnancy/baby.
 */
export function signupJourneyKey(accountId: string, journey: SignupJourney): string {
  const bytes = createHash("sha256")
    .update(`prohor-signup-journey:${accountId}:${journey.kind}:${journey.date}`)
    .digest()
    .subarray(0, 16);
  bytes[6] = (bytes[6] & 0x0f) | 0x50; // version 5 shape
  bytes[8] = (bytes[8] & 0x3f) | 0x80; // RFC 4122 variant
  const hex = bytes.toString("hex");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/**
 * Best-effort: create the pregnancy/baby record for a date captured at
 * sign-up. Call ONLY after prohor_save_role_profile succeeds (the mother
 * membership jr_save gates on exists from that point) and a session exists.
 * Never throws and never blocks sign-up — on any failure the account stands
 * and the mother can add the date later in Jibonrekha.
 */
export async function saveSignupJourney(
  client: SupabaseClient,
  accountId: string | undefined,
  purposes: readonly string[],
  careStage: string,
  journey: SignupJourney | undefined,
): Promise<void> {
  try {
    if (!accountId || !journey || purposes.length !== 1 || purposes[0] !== "mother") return;
    if (!signupJourneyIsValid(journey, careStage)) return;
    const record = signupJourneyRecord(journey);
    if (!record) return;
    await client.rpc("jr_save", {
      p_action: record.action,
      p_data: record.data,
      p_key: signupJourneyKey(accountId, journey),
    });
  } catch {
    // Silent by design: sign-up must succeed regardless.
  }
}
