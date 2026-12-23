import type { SupabaseClient } from "@supabase/supabase-js";
import type { AiConsent } from "./ai-route-auth";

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
 * Returns the stored consent, or null when the write could not be confirmed
 * (RLS refusal returns no row rather than an error, so that is null too —
 * never report a save the server did not confirm).
 */
const COLUMNS = "user_id, reflection, finder, outdoor, stage, voice";

type ConsentRow = {
  user_id: string;
  reflection: boolean | null;
  finder: boolean | null;
  outdoor: boolean | null;
  stage: boolean | null;
  voice: boolean | null;
};

function toConsent(row: ConsentRow, userId: string): AiConsent | null {
  if (row.user_id !== userId) return null;
  return {
    reflection: row.reflection === true,
    finder: row.finder === true,
    outdoor: row.outdoor === true,
    stage: row.stage === true,
    voice: row.voice === true,
  };
}

export async function writeAiConsent(
  db: SupabaseClient,
  userId: string,
  consent: AiConsent,
): Promise<AiConsent | null> {
  const update = async (): Promise<{ consent: AiConsent | null; error: boolean }> => {
    const result = await db
      .from("shusthota_ai_consent")
      .update({ ...consent })
      .eq("user_id", userId)
      .select(COLUMNS)
      .maybeSingle();
    if (result.error) return { consent: null, error: true };
    if (!result.data) return { consent: null, error: false };
    return { consent: toConsent(result.data as ConsentRow, userId), error: false };
  };

  const first = await update();
  if (first.consent) return first.consent;
  if (first.error) return null;

  const inserted = await db
    .from("shusthota_ai_consent")
    .insert({ user_id: userId, ...consent })
    .select(COLUMNS)
    .single();
  if (!inserted.error && inserted.data) return toConsent(inserted.data as ConsentRow, userId);

  // A concurrent first write created the row between our update and insert:
  // the row exists now, so the feature-only update is the way through.
  if (inserted.error?.code === "23505") {
    const retry = await update();
    return retry.consent;
  }
  return null;
}
