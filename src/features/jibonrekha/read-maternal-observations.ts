const maternalFields = "id,pregnancy_id,kind,value,unit,observed_at,source,verification,source_note";
const pairedMaternalFields = `${maternalFields},bp_pair_id` as const;

export type MaternalObservationRow = {
  id: string;
  pregnancy_id: string | null;
  kind: string;
  value: string;
  unit: string | null;
  observed_at: string;
  source: string;
  verification: string;
  source_note: string | null;
  bp_pair_id?: string | null;
};

export async function readMaternalObservations<Result extends {
  error: { code: string; message: string } | null;
}>(query: (fields: typeof maternalFields | typeof pairedMaternalFields) => PromiseLike<Result>): Promise<Result> {
  const result = await query(pairedMaternalFields);
  // Keep reads available while the web release and additive migration roll out.
  if (result.error?.code === "42703" && /\bbp_pair_id\b/u.test(result.error.message)) {
    return await query(maternalFields);
  }
  return result;
}
