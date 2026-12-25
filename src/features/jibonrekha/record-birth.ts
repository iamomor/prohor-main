/**
 * Baby creation with the Batch 5 jr_record_birth transaction, feature-
 * detected so it can never break the existing creation path.
 *
 * jr_record_birth arrives with migration
 * 20261225101043_five_motherhood_stages.sql, which the owner runs by hand.
 * Before that, calling it fails with a "function does not exist" class of
 * error and NOTHING was written (the call is one transaction), so falling
 * back to the exact existing jr_save('baby', ...) call with the same
 * idempotency key is safe: the key was never consumed.
 *
 * Any other error (not owned, pregnancy already ended with another outcome,
 * future date, key reused) is a real refusal and must surface as-is —
 * falling back would create the baby while bypassing that guard.
 */

export type BabySaveData = {
  label: string;
  pregnancyId: string | null;
  birthDate: string | null;
};

export type RpcResult = {
  data: unknown;
  error: { code?: string | null } | null;
};

export type BabyRpc = (
  fn: "jr_record_birth" | "jr_save",
  args: Record<string, unknown>,
) => Promise<RpcResult>;

/**
 * Errors that mean "the Batch 5 migration is not applied (yet)":
 * PGRST202 function not in PostgREST schema cache, 42883 undefined
 * function, 42P01 undefined table, 42703 undefined column (a partially
 * applied migration). In every case the transaction rolled back, so the
 * fallback cannot duplicate the baby.
 */
export function isRecordBirthUnavailable(code: string | null | undefined): boolean {
  return code === "PGRST202" || code === "42883" || code === "42P01" || code === "42703";
}

export async function saveBabyWithBirthFallback(
  rpc: BabyRpc,
  data: BabySaveData,
  key: string,
): Promise<RpcResult & { via: "jr_record_birth" | "jr_save" }> {
  const notifyStageChanged = () => {
    if (typeof window !== "undefined") window.dispatchEvent(new Event("prohor:records-changed"));
  };
  const result = await rpc("jr_record_birth", { p_data: data, p_key: key });
  if (!result.error) {
    notifyStageChanged();
    return { ...result, via: "jr_record_birth" };
  }
  if (!isRecordBirthUnavailable(result.error.code)) {
    return { ...result, via: "jr_record_birth" };
  }
  const fallback = await rpc("jr_save", { p_action: "baby", p_data: data, p_key: key });
  if (!fallback.error) notifyStageChanged();
  return { ...fallback, via: "jr_save" };
}
