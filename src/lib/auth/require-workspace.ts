import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { readIdentity, readIsAdmin, signInPath, type WorkspaceRole } from "./access";
import { createServerSupabase } from "../supabase/server";

/** One identity lookup per request: layout and page share it instead of each hitting Supabase. */
const currentIdentity = cache(async () => readIdentity(await createServerSupabase()));
const currentIsAdmin = cache(async (userId: string) =>
  readIsAdmin(await createServerSupabase(), userId));

/** Defense in depth: layouts/pages never rely solely on the proxy. */
export async function requireWorkspace(role: WorkspaceRole) {
  const identity = await currentIdentity();
  if (identity.status === 401) redirect(signInPath(role === "mother" ? "/app" : role === "supporter" ? "/supporter" : "/provider"));
  if (identity.status === 503) redirect("/sign-in?error=profile-unavailable");
  // Admin accounts never enter a care workspace (mother/provider/supporter).
  if (await currentIsAdmin(identity.profile.user_id)) redirect("/account/admin");
  if (identity.profile.role !== role) redirect(`/account?notice=${role}`);
  return identity.profile;
}

export async function requireAccount() {
  const identity = await currentIdentity();
  if (identity.status === 401) redirect(signInPath("/account"));
  if (identity.status !== 200) redirect("/sign-in?error=profile-unavailable");
  return { ...identity.profile, isAdmin: await currentIsAdmin(identity.profile.user_id) };
}
