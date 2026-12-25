/** Delete one own maternal/baby observation through the account API, which
 * calls the jr_delete_observation RPC (migration 20261225040000). Until that
 * migration is applied the API answers code "not-enabled" and the caller
 * shows an honest message — never a fake success. */

export type ObservationDeleteResult =
  | { ok: true }
  | { ok: false; reason: "not-enabled" | "linked" | "not-found" | "failed" };

export async function deleteObservation(subject: "mother" | "baby", id: string): Promise<ObservationDeleteResult> {
  try {
    const response = await fetch("/api/jibonrekha", {
      method: "DELETE", credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ subject, id }),
    });
    if (response.ok) return { ok: true };
    const result = (await response.json().catch(() => null)) as { code?: string } | null;
    if (result?.code === "not-enabled") return { ok: false, reason: "not-enabled" };
    if (response.status === 409) return { ok: false, reason: "linked" };
    if (response.status === 404) return { ok: false, reason: "not-found" };
    return { ok: false, reason: "failed" };
  } catch {
    return { ok: false, reason: "failed" };
  }
}

/** Honest Bangla/English copy for a failed delete; nothing was removed. */
export function observationDeleteError(reason: Exclude<ObservationDeleteResult, { ok: true }>["reason"], bangla = true): string {
  const L = (en: string, bn: string) => (bangla ? bn : en);
  if (reason === "not-enabled")
    return L("Deleting is not switched on yet, so nothing was deleted. The entry is still in your record.",
      "মুছে ফেলার সুবিধা এখনও চালু হয়নি, তাই কিছুই মোছা হয়নি। তথ্যটি আপনার নথিতেই আছে।");
  if (reason === "linked")
    return L("This entry is linked to a report or a shared record, so it was not deleted. Delete it from there instead.",
      "এই তথ্যটি কোনো রিপোর্ট বা শেয়ার করা নথির সঙ্গে যুক্ত, তাই মোছা হয়নি। সেখান থেকে মুছে ফেলুন।");
  if (reason === "not-found")
    return L("This entry is no longer in your account, so nothing was deleted.",
      "এই তথ্যটি আর আপনার অ্যাকাউন্টে নেই, তাই কিছু মোছা হয়নি।");
  return L("It could not be deleted. Nothing was removed — check your connection and try again.",
    "মোছা যায়নি। কিছুই সরানো হয়নি — সংযোগ দেখে আবার চেষ্টা করুন।");
}
