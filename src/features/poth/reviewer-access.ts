import "server-only";

import { readIdentity } from "@/lib/auth/access";
import { createServerSupabase } from "@/lib/supabase/server";

export type PothReviewerStatus =
  | { reviewer: true; reason: "reviewer" }
  | { reviewer: false; reason: "signed-out" | "not-reviewer" | "unavailable" };

/**
 * Reviewer membership lives in the database (poth_access_reviewers), inserted
 * by a database administrator — never by the browser and never from a client
 * role claim. The reason lets the UI explain honestly why the form is absent
 * (signed out vs not a reviewer vs the check itself failed), instead of the
 * form silently never appearing.
 */
export async function pothReviewerStatus(): Promise<PothReviewerStatus> {
  try {
    const db = await createServerSupabase();
    const identity = await readIdentity(db);
    if (!db || identity.status === 503) return { reviewer: false, reason: "unavailable" };
    if (identity.status !== 200) return { reviewer: false, reason: "signed-out" };
    const row = await db.from("poth_access_reviewers").select("user_id").eq("user_id", identity.profile.user_id).maybeSingle();
    if (row.error) return { reviewer: false, reason: "unavailable" };
    return row.data !== null
      ? { reviewer: true, reason: "reviewer" }
      : { reviewer: false, reason: "not-reviewer" };
  } catch {
    return { reviewer: false, reason: "unavailable" };
  }
}

export async function canReviewPothAccess(): Promise<boolean> {
  return (await pothReviewerStatus()).reviewer;
}
