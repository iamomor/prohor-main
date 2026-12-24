import type { SupabaseClient } from "@supabase/supabase-js";
import type { AiConsent, AiConsentFeature } from "./ai-route-auth";

/**
 * Persist her AI consent without an upsert.
 *
 * Why not upsert: PostgREST merge-duplicates generates
 * INSERT ... ON CONFLICT (user_id) DO UPDATE SET user_id = EXCLUDED.user_id,
 * reflection = ..., so the conflict path also tries to UPDATE user_id.
 * The consent migration grants UPDATE only on the five feature columns
 * (user_id is her identity, never hers to change), so once a consent row
 * exists every later toggle write failed with permission denied — the UI
 * showed ON while the server kept enforcing the first saved row (all OFF).
 * Live-found 2026-12-24: "আপনার সেটিংসে এই এআই পছন্দ বন্ধ আছে" right after
 * she turned the finder on.
 *
 * Update-first (feature columns only, own row), insert when no row exists,
 * and retry the update once if a concurrent first write won the insert race.
 * Never report a save the server did not confirm (RLS refusal returns no
 * row rather than an error, so that is a failure too).
 *
 * Race safety: a per-feature PATCH updates only that one column, so two
 * devices toggling different features cannot clobber each other the way a
 * full-set PUT from a stale snapshot could. Both writes also accept an
 * expectedUpdatedAt precondition: when the row moved since the client read
 * it, the write is a conflict (409) and the client re-pulls the truth
 * instead of silently overwriting the other device's choice.
 */
// Same defaults as ai-route-auth (kept local so this module stays loadable
// without the server-only auth module): every feature OFF.
const CONSENT_DEFAULTS: AiConsent = { reflection: false, finder: false, outdoor: false, stage: false, voice: false };
const COLUMNS = "user_id, reflection, finder, outdoor, stage, voice, updated_at";

type ConsentRow = {
  user_id: string;
  reflection: boolean | null;
  finder: boolean | null;
  outdoor: boolean | null;
  stage: boolean | null;
  voice: boolean | null;
  updated_at: string | null;
};

export type ConsentWriteResult =
  | { ok: true; consent: AiConsent; updatedAt: string | null }
  | { ok: false; conflict: boolean };

function toResult(row: ConsentRow, userId: string): ConsentWriteResult {
  if (row.user_id !== userId) return { ok: false, conflict: false };
  return {
    ok: true,
    consent: {
      reflection: row.reflection === true,
      finder: row.finder === true,
      outdoor: row.outdoor === true,
      stage: row.stage === true,
      voice: row.voice === true,
    },
    updatedAt: typeof row.updated_at === "string" ? row.updated_at : null,
  };
}

async function writeColumns(
  db: SupabaseClient,
  userId: string,
  columns: Partial<AiConsent>,
  insertConsent: AiConsent,
  expectedUpdatedAt?: string | null,
): Promise<ConsentWriteResult> {
  const update = async (expected?: string | null): Promise<{ result: ConsentWriteResult | null; error: boolean }> => {
    let query = db.from("shusthota_ai_consent").update({ ...columns }).eq("user_id", userId);
    if (expected) query = query.eq("updated_at", expected);
    const result = await query.select(COLUMNS).maybeSingle();
    if (result.error) return { result: null, error: true };
    if (!result.data) return { result: null, error: false };
    return { result: toResult(result.data as ConsentRow, userId), error: false };
  };

  if (expectedUpdatedAt === null) {
    // Precondition "no row existed when I read": insert only. If a row
    // appeared since (another device's first save), that is a conflict to
    // re-pull, never a silent full-set overwrite of their choices.
    const insertedOnly = await db
      .from("shusthota_ai_consent")
      .insert({ user_id: userId, ...insertConsent })
      .select(COLUMNS)
      .single();
    if (!insertedOnly.error && insertedOnly.data) return toResult(insertedOnly.data as ConsentRow, userId);
    if (insertedOnly.error?.code === "23505") return { ok: false, conflict: true };
    return { ok: false, conflict: false };
  }
  const first = await update(expectedUpdatedAt);
  if (first.result) return first.result;
  if (first.error) return { ok: false, conflict: false };
  if (expectedUpdatedAt) {
    // No row matched the precondition: either the row moved (conflict — the
    // client re-pulls) or it never existed (also a conflict with what the
    // client believed it read).
    return { ok: false, conflict: true };
  }

  const inserted = await db
    .from("shusthota_ai_consent")
    .insert({ user_id: userId, ...insertConsent })
    .select(COLUMNS)
    .single();
  if (!inserted.error && inserted.data) return toResult(inserted.data as ConsentRow, userId);

  // A concurrent first write created the row between our update and insert:
  // the row exists now, so the feature-only update is the way through.
  if (inserted.error?.code === "23505") {
    const retry = await update();
    return retry.result ?? { ok: false, conflict: false };
  }
  return { ok: false, conflict: false };
}

/** Full-set write (PUT), optionally preconditioned on the row version read. */
export async function writeAiConsent(
  db: SupabaseClient,
  userId: string,
  consent: AiConsent,
  expectedUpdatedAt?: string | null,
): Promise<ConsentWriteResult> {
  return writeColumns(db, userId, { ...consent }, consent, expectedUpdatedAt);
}

/** One-feature write (PATCH): touches only that column, nothing else. */
export async function patchAiConsentFeature(
  db: SupabaseClient,
  userId: string,
  feature: AiConsentFeature,
  enabled: boolean,
  expectedUpdatedAt?: string | null,
): Promise<ConsentWriteResult> {
  return writeColumns(
    db, userId, { [feature]: enabled },
    { ...CONSENT_DEFAULTS, [feature]: enabled }, expectedUpdatedAt,
  );
}
