import "server-only";

import { readIdentity } from "@/lib/auth/access";
import { createServerSupabase } from "@/lib/supabase/server";

export type PothReviewerStatus =
  | { reviewer: true; reason: "reviewer" }
  | { reviewer: false; reason: "signed-out" | "not-reviewer" | "unavailable" };

/**
 * Who may use each part of the Poth review page. Reviewing access evidence
 * needs database reviewer membership; claiming a facility needs a provider
 * account. The two are independent: a provider who is not a reviewer can
 * still claim/edit/withdraw, and only the reviewer parts stay hidden.
 */
export type PothReviewPageAccess = PothReviewerStatus & { provider: boolean };

/**
 * Reviewer membership lives in the database (poth_access_reviewers), inserted
 * by a database administrator — never by the browser and never from a client
 * role claim. The reason lets the UI explain honestly why the form is absent
 * (signed out vs not a reviewer vs the check itself failed), instead of the
 * form silently never appearing. Provider-ness comes from the same verified
 * identity (active or approved provider role); the facility-claim RPC
 * re-checks it in the database on every write.
 */
export async function pothReviewPageAccess(): Promise<PothReviewPageAccess> {
  try {
    const db = await createServerSupabase();
    const identity = await readIdentity(db);
    if (!db || identity.status === 503) return { reviewer: false, reason: "unavailable", provider: false };
    if (identity.status !== 200) return { reviewer: false, reason: "signed-out", provider: false };
    const provider = identity.profile.role === "provider" ||
      (identity.profile.roles?.includes("provider") ?? false);
    const row = await db.from("poth_access_reviewers").select("user_id").eq("user_id", identity.profile.user_id).maybeSingle();
    // A failed reviewer check must not block a provider's claim: the claim
    // API/RPC re-checks the provider role itself.
    if (row.error) return { reviewer: false, reason: "unavailable", provider };
    return row.data !== null
      ? { reviewer: true, reason: "reviewer", provider }
      : { reviewer: false, reason: "not-reviewer", provider };
  } catch {
    return { reviewer: false, reason: "unavailable", provider: false };
  }
}

export async function pothReviewerStatus(): Promise<PothReviewerStatus> {
  const access = await pothReviewPageAccess();
  return access.reviewer
    ? { reviewer: true, reason: "reviewer" }
    : { reviewer: false, reason: access.reason };
}

export async function canReviewPothAccess(): Promise<boolean> {
  return (await pothReviewerStatus()).reviewer;
}
