/** Doctor onboarding: pure validation/status logic shared by the API routes
 * and the DoctorOnboarding panel. No imports, no fetch, no React, so unit
 * tests can load it directly. The database RPCs re-validate everything;
 * this layer only gives fast, plain-language feedback and one definition
 * of each status. */

/** What the applicant sees. `rejected` and `revoked` are both stored as
 * provider_applications.status='revoked' (the account contract only knows
 * pending/approved/revoked); a stored rejection reason means `rejected`. */
export type DoctorApplicationStatus = "none" | "pending" | "approved" | "rejected" | "revoked";

export type DoctorApplicationFields = {
  fullName: string;
  qualification: string;
  specialty: string;
  organization: string;
  licenseAuthority: string;
  registrationNumber: string;
  serviceArea: string;
  phone: string;
  statement: string;
};

export const emptyDoctorApplication: DoctorApplicationFields = {
  fullName: "", qualification: "", specialty: "", organization: "",
  licenseAuthority: "", registrationNumber: "", serviceArea: "", phone: "", statement: "",
};

/** Field limits mirror supabase/migrations/20261224100000_doctor_onboarding.sql. */
export const doctorFieldLimits: Record<keyof DoctorApplicationFields, { min: number; max: number }> = {
  fullName: { min: 2, max: 120 },
  qualification: { min: 2, max: 160 },
  specialty: { min: 0, max: 120 },
  organization: { min: 2, max: 160 },
  licenseAuthority: { min: 2, max: 120 },
  registrationNumber: { min: 3, max: 100 },
  serviceArea: { min: 0, max: 160 },
  phone: { min: 0, max: 32 },
  statement: { min: 0, max: 1000 },
};

const registrationPattern = /^[A-Za-z0-9][A-Za-z0-9/-]*$/;
const phonePattern = /^[0-9+() -]*$/;

export type DoctorFieldError = "required" | "too_long" | "invalid";

export function validateDoctorApplication(input: unknown):
  | { ok: true; value: DoctorApplicationFields }
  | { ok: false; errors: Partial<Record<keyof DoctorApplicationFields, DoctorFieldError>> } {
  const source = input !== null && typeof input === "object" && !Array.isArray(input)
    ? input as Record<string, unknown> : {};
  const value = { ...emptyDoctorApplication };
  const errors: Partial<Record<keyof DoctorApplicationFields, DoctorFieldError>> = {};
  for (const field of Object.keys(doctorFieldLimits) as (keyof DoctorApplicationFields)[]) {
    const raw = source[field];
    if (raw !== undefined && typeof raw !== "string") { errors[field] = "invalid"; continue; }
    const text = (raw ?? "").trim();
    value[field] = text;
    const { min, max } = doctorFieldLimits[field];
    if (text.length < min) errors[field] = "required";
    else if (text.length > max) errors[field] = "too_long";
  }
  if (!errors.registrationNumber && !registrationPattern.test(value.registrationNumber))
    errors.registrationNumber = "invalid";
  if (!errors.phone && value.phone && !phonePattern.test(value.phone)) errors.phone = "invalid";
  return Object.keys(errors).length ? { ok: false, errors } : { ok: true, value };
}

export function deriveDoctorStatus(row: { status?: unknown; rejectionReason?: unknown; kinds?: unknown } | null | undefined):
  DoctorApplicationStatus {
  if (!row || typeof row.status !== "string") return "none";
  // A health-worker-only application is not a doctor application.
  if (Array.isArray(row.kinds) && !row.kinds.includes("doctor")) return "none";
  if (row.status === "pending" || row.status === "approved") return row.status;
  if (row.status === "revoked")
    return typeof row.rejectionReason === "string" && row.rejectionReason.trim() ? "rejected" : "revoked";
  return "none";
}

/** Applying is open unless already approved (approved doctors use /provider). */
export function canApply(status: DoctorApplicationStatus): boolean {
  return status !== "approved";
}

/** Only a registered admin reviews, never their own application, only while pending. */
export function canReview(input: { isAdmin: boolean; actorId: string; applicantId: string;
  status: DoctorApplicationStatus }): boolean {
  return input.isAdmin && input.actorId !== input.applicantId && input.status === "pending";
}

export function validateReview(input: unknown):
  | { ok: true; value: { userId: string; decision: "approve" | "reject"; reason: string } }
  | { ok: false; error: "invalid" | "reason_required" | "reason_too_long" } {
  const source = input !== null && typeof input === "object" && !Array.isArray(input)
    ? input as Record<string, unknown> : {};
  const userId = typeof source.userId === "string" ? source.userId.trim() : "";
  const decision = source.decision;
  const reason = typeof source.reason === "string" ? source.reason.trim() : "";
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(userId)
    || (decision !== "approve" && decision !== "reject")) return { ok: false, error: "invalid" };
  if (decision === "reject" && reason.length < 3) return { ok: false, error: "reason_required" };
  if (reason.length > 500) return { ok: false, error: "reason_too_long" };
  return { ok: true, value: { userId, decision, reason: decision === "approve" ? "" : reason } };
}

export const doctorQueueFilters = ["pending", "approved", "rejected", "all"] as const;
export type DoctorQueueFilter = (typeof doctorQueueFilters)[number];
export function parseQueueFilter(value: string | null): DoctorQueueFilter | null {
  if (value === null || value === "") return "pending";
  return (doctorQueueFilters as readonly string[]).includes(value) ? value as DoctorQueueFilter : null;
}

/** ADMIN_EMAILS is a server-only allowlist (comma/space separated). It marks
 * the owner in the API/UI, but queue/review still require the account to be
 * registered in public.prohor_admins — an env value can never be checked by
 * a database RPC the browser could call directly. */
export function parseAdminEmails(env: string | undefined | null): string[] {
  if (!env) return [];
  return [...new Set(env.split(/[\s,;]+/).map(item => item.trim().toLowerCase()).filter(Boolean))];
}

export function isAdminEmail(email: string | null | undefined, env: string | undefined | null): boolean {
  if (!email) return false;
  return parseAdminEmails(env).includes(email.trim().toLowerCase());
}

/** Honest status wording: pending is not approved, approved is what puts the
 * doctor in a mother's Bondhon recipient list, rejection keeps its reason. */
export function doctorStatusCopy(status: DoctorApplicationStatus, language: "bn" | "en"):
  { title: string; body: string } {
  const copy: Record<DoctorApplicationStatus, { en: { title: string; body: string }; bn: { title: string; body: string } }> = {
    none: {
      en: { title: "Apply to join as a doctor", body: "Send your credentials for review. You can receive mothers' Bondhon requests only after the PROHOR team approves your application." },
      bn: { title: "ডাক্তার হিসেবে যোগ দিতে আবেদন করুন", body: "যাচাইয়ের জন্য আপনার যোগ্যতার তথ্য পাঠান। প্রহর টিম আবেদন অনুমোদন করলেই কেবল মায়েদের বন্ধন অনুরোধ পাবেন।" },
    },
    pending: {
      en: { title: "Application waiting for review", body: "Your application is with the PROHOR team. You cannot receive mothers' requests yet. You may correct your details below while it waits." },
      bn: { title: "আবেদন যাচাইয়ের অপেক্ষায়", body: "আপনার আবেদন প্রহর টিমের কাছে আছে। এখনো মায়েদের অনুরোধ পাবেন না। অপেক্ষার মধ্যে নিচে তথ্য ঠিক করতে পারেন।" },
    },
    approved: {
      en: { title: "Approved doctor", body: "Mothers can now choose you in Bondhon and send you care requests. Open your provider workspace to see them." },
      bn: { title: "অনুমোদিত ডাক্তার", body: "মায়েরা এখন বন্ধনে আপনাকে বেছে নিয়ে যত্নের অনুরোধ পাঠাতে পারবেন। সেগুলো দেখতে আপনার সেবাদাতা কর্মক্ষেত্র খুলুন।" },
    },
    rejected: {
      en: { title: "Application not approved", body: "The PROHOR team did not approve this application. The reason is shown below. You may correct your details and apply again." },
      bn: { title: "আবেদন অনুমোদিত হয়নি", body: "প্রহর টিম এই আবেদন অনুমোদন করেনি। কারণ নিচে দেওয়া আছে। তথ্য ঠিক করে আবার আবেদন করতে পারেন।" },
    },
    revoked: {
      en: { title: "Doctor access removed", body: "Your approved doctor access was removed, so mothers cannot choose you in Bondhon now. You may apply again for a new review." },
      bn: { title: "ডাক্তারের প্রবেশাধিকার সরানো হয়েছে", body: "আপনার অনুমোদিত ডাক্তার প্রবেশাধিকার সরানো হয়েছে, তাই মায়েরা এখন বন্ধনে আপনাকে বেছে নিতে পারবেন না। নতুন যাচাইয়ের জন্য আবার আবেদন করতে পারেন।" },
    },
  };
  return copy[status][language];
}
