import type { Metadata } from "next";
import Link from "next/link";
import { requireAccount } from "@/lib/auth/require-workspace";
import { createServerSupabase } from "@/lib/supabase/server";
import { isAdminEmail } from "@/app/api/doctor-onboarding/logic";
import { DoctorOnboarding } from "@/features/bondhon/DoctorOnboarding";
import { FeedbackInbox } from "@/features/feedback/FeedbackInbox";
import styles from "@/features/bondhon/bondhon.module.css";

export const metadata: Metadata = { title: "অ্যাডমিন · Admin" };
export const dynamic = "force-dynamic";

/** Admin workspace in the existing account shell/layout: the same
 * DoctorOnboarding panel (with its approval queue) plus system status.
 * Server-gated by prohor_admins (self-read policy) or ADMIN_EMAILS;
 * non-admins see only the denied notice, other roles' UI is unchanged. */
export default async function AdminPage() {
  const profile = await requireAccount();
  const db = await createServerSupabase();
  const adminRow = db
    ? await db.from("prohor_admins").select("user_id").eq("user_id", profile.user_id).maybeSingle()
    : null;
  const isAdmin = Boolean(adminRow?.data);
  const adminViaEnv = isAdminEmail(profile.email, process.env.ADMIN_EMAILS);
  if (!isAdmin && !adminViaEnv) {
    return (
      <section className={styles.panel}>
        <h2>Admin</h2>
        <p role="alert" className={styles.error}>
          This page is for registered PROHOR admins only. Your account does not
          have admin access, so nothing here is available to open.
        </p>
        <div className={styles.actions}>
          <Link className="pro-btn pro-btn-secondary" href="/account">Back to my account</Link>
        </div>
      </section>
    );
  }
  const commit = process.env.VERCEL_GIT_COMMIT_SHA;
  const version = commit && /^[0-9a-f]{40}$/.test(commit) ? commit : "unknown (local)";
  const environment = process.env.VERCEL_ENV ?? "local";
  return (
    <div className="grid gap-6">
      <section className={styles.panel} aria-labelledby="admin-status-title">
        <h2 id="admin-status-title">Admin</h2>
        <div className={styles.notice} role="status">
          <strong>System status</strong>
          <p>Deployed commit: {version}</p>
          <p>Environment: {environment}</p>
          <p>
            Verify deployed = main at <Link className="underline" href="/api/version">/api/version</Link>.
            Migration applied-state: run the read-only SQL in
            {" "}<code>docs/MIGRATION_VERIFICATION.md</code> on prahor-mvp.
            Rollback steps: <code>docs/DEPLOYMENT_ROLLBACK_RUNBOOK.md</code>.
          </p>
          {!isAdmin && (
            <p role="alert" className={styles.error}>
              Your email is in ADMIN_EMAILS, but this account is not registered
              in prohor_admins yet, so the approval queue below stays locked
              until the one insert in migration 20261224100000 is run.
            </p>
          )}
        </div>
      </section>
      <DoctorOnboarding />
      <FeedbackInbox />
    </div>
  );
}
