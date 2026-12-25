import type { Metadata } from "next";
import { DoctorInvitationLanding } from "@/features/bondhon/DoctorInvitationLanding";
import { AuthShell } from "@/features/auth/AuthShell";
import { InitialLanguage } from "@/i18n/initial-language";
import { readIdentity } from "@/lib/auth/access";
import { createServerSupabase } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: "Doctor invitation · PROHOR",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};
export const dynamic = "force-dynamic";

export default async function DoctorInvitePage() {
  const identity = await createServerSupabase().then(readIdentity).catch(() => ({ status: 503 as const }));
  return <InitialLanguage><AuthShell entry>
    <DoctorInvitationLanding
      key={identity.status === 200 ? identity.profile.user_id : identity.status}
      account={identity.status === 200 ? { id: identity.profile.user_id, name: identity.profile.display_name } : null}
      unavailable={identity.status === 503}
    />
  </AuthShell></InitialLanguage>;
}
