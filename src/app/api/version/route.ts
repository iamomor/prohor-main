import { jsonNoStore } from "@/lib/api-response";

// Deployment identity probe: which commit is actually serving traffic?
// Backend-only, public by design, and deliberately boring: it returns the
// build's commit/branch/environment and nothing else — no secrets, no env
// dump, no user data, no database access. Off Vercel (local dev, CI) the
// platform variables are absent and the honest answer is "unknown"/"local",
// never a guessed SHA. Compare `commit` with GitHub `main` before judging
// or demoing; see docs/DEPLOYMENT_ROLLBACK_RUNBOOK.md.
export const dynamic = "force-dynamic";

const UNKNOWN = "unknown";

function commitSha(value: string | undefined): string {
  // Only ever echo a full lowercase git SHA; anything else is not a commit.
  return value && /^[0-9a-f]{40}$/.test(value) ? value : UNKNOWN;
}

function branchName(value: string | undefined): string {
  return value && value.length <= 200 && /^[\w./-]+$/.test(value) ? value : UNKNOWN;
}

function environment(value: string | undefined): string {
  if (!value) return "local";
  return ["production", "preview", "development"].includes(value) ? value : UNKNOWN;
}

function deploymentUrl(value: string | undefined): string | null {
  // VERCEL_URL is a bare hostname (no scheme). Only echo hostname-shaped
  // values so a mis-set variable can never smuggle arbitrary text out.
  return value && value.length <= 300 && /^[a-z0-9.-]+$/i.test(value)
    ? `https://${value}`
    : null;
}

export async function GET() {
  return jsonNoStore(
    {
      service: "prohor",
      commit: commitSha(process.env.VERCEL_GIT_COMMIT_SHA),
      branch: branchName(process.env.VERCEL_GIT_COMMIT_REF),
      environment: environment(process.env.VERCEL_ENV),
      deploymentUrl: deploymentUrl(process.env.VERCEL_URL),
    },
    200,
  );
}
