import { BartaChatStarter } from "@/features/barta/BartaChatStarter";
import { requireAccount } from "@/lib/auth/require-workspace";
import { loadModuleDraft } from "@/lib/module-drafts";

export const metadata = { title: "My Barta | PROHOR" };

export default async function AccountBartaPage() {
  const profile = await requireAccount();
  const draft = await loadModuleDraft(profile.user_id, "barta");
  return <section className="grid gap-5" aria-labelledby="account-barta-title">
    <h1 id="account-barta-title" className="text-2xl font-bold">My Barta · <span lang="bn">আমার বার্তা</span></h1>
    <p>Educational information only · শুধু শিক্ষামূলক তথ্য</p>
    <BartaChatStarter key={profile.user_id} mode="education" account={profile.user_id}
      initialQuestion={draft?.module === "barta" ? draft.payload.question : ""} />
  </section>;
}
