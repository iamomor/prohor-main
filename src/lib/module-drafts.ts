import "server-only";
import { createServerSupabase } from "@/lib/supabase/server";
import { moduleDraftSchema, type ModuleDraft } from "@/lib/contracts/module-drafts";

export async function loadModuleDraft(userId: string, module: ModuleDraft["module"]) {
  const db = await createServerSupabase();
  const result = await db?.from("account_module_drafts").select("module,payload").eq("user_id", userId).eq("module", module).maybeSingle();
  if (!result || result.error) throw new Error("Account draft could not be loaded. Reload before editing.");
  if (!result.data) return null;
  const parsed = moduleDraftSchema.safeParse(result?.data);
  if (!parsed.success) throw new Error("Account draft needs review before editing.");
  return parsed.data;
}
