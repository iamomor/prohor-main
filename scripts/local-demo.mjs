#!/usr/bin/env node
/**
 * Local sign-in in one command: `npm run local:demo`.
 *
 * Starts the local Supabase stack in Docker (all migrations apply), writes .env.local only
 * when the file does not exist yet, and creates synthetic demo accounts in that LOCAL stack.
 * It refuses any Supabase URL that is not on this computer, so it can never touch a hosted
 * project. Nothing here ships to production: it is a developer script, not app code.
 */
import { execFileSync, spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";

const LOCAL = /^http:\/\/(127\.0\.0\.1|localhost):\d+\/?$/u;
// A random password made on this computer and kept in the git-ignored supabase/.temp folder,
// so no password sits in the repository and reruns reuse the same one.
const PASSWORD_FILE = "supabase/.temp/prohor-demo-password";
function demoPassword() {
  if (existsSync(PASSWORD_FILE)) return readFileSync(PASSWORD_FILE, "utf8").trim();
  const made = `Prohor-${randomBytes(9).toString("base64url")}`;
  mkdirSync("supabase/.temp", { recursive: true });
  writeFileSync(PASSWORD_FILE, made, { mode: 0o600 });
  return made;
}
const ACCOUNTS = [
  { email: "mother@prohor.local", displayName: "Demo Mother (synthetic)", purposes: ["mother"] },
  { email: "supporter@prohor.local", displayName: "Demo Supporter (synthetic)", purposes: ["supporter"] },
];
const supabase = (args, inherit = false) =>
  spawnSync("npx", ["-y", "supabase@latest", ...args], { stdio: inherit ? "inherit" : "pipe", encoding: "utf8" });

function status() {
  const result = supabase(["status", "-o", "json"]);
  if (result.status !== 0) return null;
  try { return JSON.parse(result.stdout.slice(result.stdout.indexOf("{"))); } catch { return null; }
}

try { execFileSync("docker", ["info"], { stdio: "ignore" }); } catch {
  console.error("Docker is not running. Install Docker Desktop, start it, then run `npm run local:demo` again.");
  process.exit(1);
}

let local = status();
if (!local) {
  console.log("Starting the local Supabase stack (the first run downloads images and takes a few minutes)…");
  if (supabase(["start"], true).status !== 0) process.exit(1);
  local = status();
}
const url = local?.API_URL;
const key = local?.PUBLISHABLE_KEY ?? local?.ANON_KEY;
if (!url || !key || !LOCAL.test(url)) {
  console.error("Could not read the local Supabase address. Run `npx supabase status` and check the output.");
  process.exit(1);
}

const env = `NEXT_PUBLIC_SUPABASE_URL=${url}\nNEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=${key}\nNEXT_PUBLIC_SITE_URL=http://localhost:3000\n`;
if (!existsSync(".env.local")) {
  writeFileSync(".env.local", env);
  console.log("Wrote .env.local for the local stack.");
} else if (!readFileSync(".env.local", "utf8").includes(`NEXT_PUBLIC_SUPABASE_URL=${url}`)) {
  console.log("\n.env.local already exists and points somewhere else, so it was not changed.");
  console.log("To use the local stack, set these three lines in it (keep your other keys):\n");
  console.log(env);
}

const PASSWORD = demoPassword();
for (const account of ACCOUNTS) {
  const client = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  let { error } = await client.auth.signUp({ email: account.email, password: PASSWORD });
  if (error && !["user_already_exists", "email_exists"].includes(error.code ?? "")) {
    console.error(`Could not create ${account.email}: ${error.message}`);
    process.exit(1);
  }
  ({ error } = await client.auth.signInWithPassword({ email: account.email, password: PASSWORD }));
  if (error) { console.error(`Could not sign in ${account.email}: ${error.message}`); process.exit(1); }
  const saved = await client.rpc("prohor_save_role_profile", {
    p_name: account.displayName, p_purposes: account.purposes, p_organization: "", p_registration: "", p_details: {},
  });
  // An existing account keeps its profile; only a brand-new one needs this step.
  if (saved.error && !/already|exists|duplicate/i.test(saved.error.message)) {
    console.error(`Could not save the profile for ${account.email}: ${saved.error.message}`);
    process.exit(1);
  }
}

console.log(`
Local sign-in is ready. Run \`npm run dev\`, open http://localhost:3000/sign-in and use:
  Mother:    mother@prohor.local     / ${PASSWORD}
  Supporter: supporter@prohor.local  / ${PASSWORD}
The password is saved in ${PASSWORD_FILE} (not in git). Stop the stack later with \`npx supabase stop\`.
These accounts exist only on this computer.`);
