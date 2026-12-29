import type { Metadata } from "next";
import Link from "next/link";
import { z } from "zod";
import { requireAccount } from "@/lib/auth/require-workspace";
import { createServerSupabase } from "@/lib/supabase/server";
import { isAdminEmail } from "@/app/api/doctor-onboarding/logic";
import { AdminBusinessSection, AdminOverviewCards, AdminUsers } from "@/features/admin/AdminPanel";
import { DoctorOnboarding } from "@/features/bondhon/DoctorOnboarding";
import { FeedbackInbox } from "@/features/feedback/FeedbackInbox";
import styles from "@/features/bondhon/bondhon.module.css";

export const metadata: Metadata = { title: "অ্যাডমিন প্যানেল · Admin panel" };
export const dynamic = "force-dynamic";

const overviewSchema = z.object({
  totalUsers: z.number(), mothers: z.number(), doctors: z.number(),
  healthWorkers: z.number(), supporters: z.number(),
  pendingProviders: z.number(), feedbackNew: z.number(),
  feedbackTotal: z.number(), admins: z.number(),
});
const businessSchema = z.object({
  demoByPlan: z.record(z.string(), z.number()),
  demoActive: z.number(), demoEnded: z.number(),
});
const usersSchema = z.array(z.object({
  userId: z.string(), displayName: z.string(), email: z.string().nullable(),
  role: z.string(), roles: z.array(z.string()),
  providerKinds: z.array(z.string()), providerStatus: z.string().nullable(),
  isAdmin: z.boolean(), createdAt: z.string(), lastSignInAt: z.string().nullable(),
}));

/** Admin panel: the whole workspace of a platform admin account.
 *
 * Admin is separate from the four care roles (mother, doctor,
 * supporter/সহায়ক, health worker/স্বাস্থ্যকর্মী). Only an account registered
 * in public.prohor_admins gets in; ADMIN_EMAILS alone only explains the
 * missing registration. The panel manages the platform — overview, user
 * list (account metadata only), doctor/CHW approvals, user feedback,
 * system status — and never shows health records, diary or reports. */
export default async function AdminPage() {
  const profile = await requireAccount();
  const isAdmin = Boolean(profile.isAdmin);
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

  const db = isAdmin ? await createServerSupabase() : null;
  const [overviewResult, usersResult, businessResult] = db
    ? await Promise.all([
        db.rpc("prohor_admin_overview"),
        db.rpc("prohor_admin_users", { p_limit: 200 }),
        db.rpc("prohor_admin_business"),
      ])
    : [null, null, null];
  const overview = overviewSchema.safeParse(overviewResult?.data);
  const users = usersSchema.safeParse(usersResult?.data);
  const panelDataReady = overview.success && users.success;
  const business = businessSchema.safeParse(businessResult?.data);

  const commit = process.env.VERCEL_GIT_COMMIT_SHA;
  const version = commit && /^[0-9a-f]{40}$/.test(commit) ? commit : "unknown (local)";
  const environment = process.env.VERCEL_ENV ?? "local";
  return (
    <div className="grid gap-6">
      <section className={styles.panel} id="overview" aria-labelledby="admin-overview-title">
        <h2 id="admin-overview-title">অ্যাডমিন প্যানেল · Admin panel</h2>
        {!isAdmin ? (
          <p role="alert" className={styles.error}>
            Your email is in ADMIN_EMAILS, but this account is not registered
            in prohor_admins yet, so the admin panel stays locked until that
            insert is run on prahor-mvp (see docs/ADMIN_AND_ROLES.md).
          </p>
        ) : panelDataReady ? (
          <AdminOverviewCards overview={overview.data} />
        ) : (
          <p role="alert" className={styles.error}>
            Overview and user list are not switched on yet. Run migration
            20261229140000_admin_panel.sql on prahor-mvp, then reload.
          </p>
        )}
      </section>

      {isAdmin && panelDataReady && (
        <section className={styles.panel} id="users" aria-labelledby="admin-users-title">
          <h2 id="admin-users-title">ব্যবহারকারী · Users</h2>
          <AdminUsers users={users.data} />
        </section>
      )}

      {isAdmin && (
        <section className={styles.panel} id="business" aria-labelledby="admin-business-title">
          <h2 id="admin-business-title">ব্যবসার মডেল · Business model</h2>
          <AdminBusinessSection business={business.success ? business.data : null} />
        </section>
      )}

      <div id="approvals">
        <DoctorOnboarding adminOnly />
      </div>
      <div id="feedback">
        <FeedbackInbox />
      </div>

      <section className={styles.panel} id="system" aria-labelledby="admin-status-title">
        <h2 id="admin-status-title">সিস্টেমের অবস্থা · System status</h2>
        <div className={styles.notice} role="status">
          <p>Deployed commit: {version}</p>
          <p>Environment: {environment}</p>
          <p>
            Verify deployed = main at <Link className="underline" href="/api/version">/api/version</Link>.
            Migration applied-state: run the read-only SQL in
            {" "}<code>docs/MIGRATION_VERIFICATION.md</code> on prahor-mvp.
            Rollback steps: <code>docs/DEPLOYMENT_ROLLBACK_RUNBOOK.md</code>.
          </p>
        </div>
      </section>
    </div>
  );
}
