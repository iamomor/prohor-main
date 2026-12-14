import { requireAccount } from "@/lib/auth/require-workspace";
import { RoleDemoData } from "./RoleDemoData";
import { isDemoAccount } from "@/lib/demo-accounts";

export async function ShowcaseAccount() {
  const profile = await requireAccount();
  return isDemoAccount(profile.user_id) ? <RoleDemoData role={profile.role} /> : null;
}
