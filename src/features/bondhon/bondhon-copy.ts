import type { Accommodation } from "@/lib/contracts/coordination";
import type { ShareableRecord } from "@/lib/contracts/sharing";
export const words = (en: string, bn: string) => ({ en, bn });
export const accommodations: Record<Accommodation, { en: string; bn: string }> = {
  written: words("Written communication requested", "লিখিত যোগাযোগের অনুরোধ"),
  interpreter: words("Interpreter requested", "দোভাষীর অনুরোধ"),
  step_free: words("Step-free access requested", "সিঁড়িবিহীন প্রবেশের অনুরোধ"),
  quiet: words("Quiet appointment space requested", "শান্ত সাক্ষাতের জায়গার অনুরোধ"),
  easy_read: words("Plain-language explanations requested", "সহজ ভাষায় ব্যাখ্যার অনুরোধ"),
  support_person: words("Bring my chosen support person", "আমার বাছাই করা সহায়ককে সঙ্গে নেওয়া"),
};
export const recordNames: Record<ShareableRecord["type"], { en: string; bn: string }> = {
  pregnancy_record: words("Pregnancy record", "গর্ভাবস্থার রেকর্ড"), maternal_condition: words("Recorded condition", "লিপিবদ্ধ অবস্থার তথ্য"),
  maternal_observation: words("Mother’s observation", "মায়ের পর্যবেক্ষণ"), maternal_symptom_note: words("Symptom note", "উপসর্গের নোট"),
  baby_record: words("Baby’s record", "শিশুর রেকর্ড"), baby_observation: words("Baby’s observation", "শিশুর পর্যবেক্ষণ"),
  wellness_entry: words("Optional wellbeing entry", "ঐচ্ছিক ভালো থাকার নোট"),
};
export const fieldNames: Record<string, { en: string; bn: string }> = {
  label: words("Label", "নাম"), estimatedDueDate: words("Estimated due date", "সম্ভাব্য প্রসবের তারিখ"),
  lastMenstrualPeriodDate: words("Last menstrual period date", "শেষ মাসিকের তারিখ"), documentedAt: words("Recorded date", "নথিভুক্তির তারিখ"),
  measurement: words("Recorded measurement or note", "লিপিবদ্ধ পরিমাপ বা নোট"), observedAt: words("Observation date", "পর্যবেক্ষণের তারিখ"),
  provenance: words("Source and verification", "উৎস ও যাচাই"), note: words("Note", "নোট"), occurredAt: words("Entry date", "নোটের তারিখ"),
  birthDate: words("Birth date", "জন্মতারিখ"), mood: words("Mood", "মনের অবস্থা"), energy: words("Energy", "কর্মশক্তি"),
  activityNote: words("Activity note", "কাজের নোট"), restNote: words("Rest note", "বিশ্রামের নোট"),
};
export const statusNames = {
  submitted: words("Submitted", "জমা হয়েছে"), delivered: words("Delivered to demo queue", "ডেমো তালিকায় পৌঁছেছে"),
  acknowledged: words("Acknowledged by demo provider", "ডেমো সেবাদাতা গ্রহণ করেছেন"),
  responded: words("Demo response recorded", "ডেমো উত্তর লিপিবদ্ধ হয়েছে"), closed: words("Closed", "বন্ধ"),
};
export function permissionState(expiresAt: string, revokedAt: string | null, now = Date.now()) {
  if (revokedAt) return "revoked";
  return Date.parse(expiresAt) <= now ? "expired" : "active";
}

/** Her chosen answer method, named the same on the form, receipt and provider view. */
export const methodWords: Record<"text" | "aac" | "call", { en: string; bn: string }> = {
  text: words("Written reply inside PROHOR", "প্রহরের ভেতরে লিখিত উত্তর"),
  aac: words("Talking board", "কথা বলার বোর্ড"),
  call: words("Phone call (no call is placed from here)", "ফোন কল (এখান থেকে কল করা হয় না)"),
};

/** One wording for reply permission everywhere: a written preference is a
 * preference, never a promised reply; view-only stays view-only. */
export function replyPermissionWords(method: "text" | "aac" | "call", allowReplies: boolean) {
  if (allowReplies) return words(
    "View · reply about this request — a reply is allowed, not promised",
    "দেখা · এই অনুরোধ নিয়ে উত্তর — উত্তরের অনুমতি আছে, প্রতিশ্রুতি নয়");
  return method === "text" || method === "aac"
    ? words(
      "View only — no replies. The written-communication preference is recorded, but it does not authorize a reply to this request",
      "শুধু দেখা — উত্তর নয়। লিখিত যোগাযোগের পছন্দ লিপিবদ্ধ আছে, কিন্তু এতে এই অনুরোধে উত্তরের অনুমতি হয় না")
    : words("View only — no replies", "শুধু দেখা — উত্তর নয়");
}
