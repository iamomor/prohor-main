"use client";
import Link from "next/link";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { useLanguage } from "@/i18n/use-language";
import {
  canApply, doctorFieldLimits, doctorStatusCopy, emptyDoctorApplication,
  validateDoctorApplication, type DoctorApplicationFields, type DoctorApplicationStatus,
  type DoctorQueueFilter,
} from "@/app/api/doctor-onboarding/logic";
import styles from "./bondhon.module.css";

/** Doctor onboarding on the account page: apply with credentials, see the
 * honest status (pending / approved / rejected with its reason), and — for
 * a registered admin — work the approval queue. Approval is what puts the
 * doctor in a mother's Bondhon recipient list; applying alone never does.
 * Existing Bondhon design only (panel/field/notice + pro-btn/pro-input). */

type Application = Partial<DoctorApplicationFields> & {
  userId?: string; displayName?: string; email?: string; kinds?: string[];
  status?: string; rejectionReason?: string | null;
  appliedAt?: string | null; reviewedAt?: string | null;
};
type LoadState = "loading" | "ready" | "signin" | "migration" | "error";

const fieldOrder: { key: keyof DoctorApplicationFields; en: string; bn: string;
  autoComplete?: string; rows?: number; hintEn?: string; hintBn?: string }[] = [
  { key: "fullName", en: "Full name", bn: "পুরো নাম", autoComplete: "name" },
  { key: "qualification", en: "Qualification (for example MBBS, FCPS)", bn: "যোগ্যতা (যেমন MBBS, FCPS)" },
  { key: "specialty", en: "Specialty (optional)", bn: "বিশেষত্ব (ঐচ্ছিক)" },
  { key: "organization", en: "Hospital, clinic or practice", bn: "হাসপাতাল, ক্লিনিক বা চেম্বার", autoComplete: "organization" },
  { key: "licenseAuthority", en: "Licensing authority (for example BMDC)", bn: "লাইসেন্স দেওয়া কর্তৃপক্ষ (যেমন BMDC)" },
  { key: "registrationNumber", en: "Registration / licence number", bn: "নিবন্ধন / লাইসেন্স নম্বর",
    hintEn: "Exactly as printed on your registration card.", hintBn: "নিবন্ধন কার্ডে যেভাবে ছাপা আছে ঠিক সেভাবে।" },
  { key: "serviceArea", en: "Service area (optional)", bn: "সেবার এলাকা (ঐচ্ছিক)" },
  { key: "phone", en: "Phone (optional, for the review team only)", bn: "ফোন (ঐচ্ছিক, শুধু যাচাই টিমের জন্য)", autoComplete: "tel" },
  { key: "statement", en: "Anything the review team should know (optional)", bn: "যাচাই টিমের জানা দরকার এমন কিছু (ঐচ্ছিক)", rows: 3 },
];

async function readJson(response: Response): Promise<Record<string, unknown>> {
  try { return await response.json() as Record<string, unknown>; } catch { return {}; }
}
function errorCode(body: Record<string, unknown>): string {
  const error = body.error as { code?: unknown } | undefined;
  return typeof error?.code === "string" ? error.code : "";
}

export function DoctorOnboarding({ adminOnly = false }: { adminOnly?: boolean } = {}) {
  const { language } = useLanguage();
  const t = useCallback((en: string, bn: string) => (language === "bn" ? bn : en), [language]);
  const uid = useId();
  const [state, setState] = useState<LoadState>("loading");
  const [application, setApplication] = useState<Application | null>(null);
  const [status, setStatus] = useState<DoctorApplicationStatus>("none");
  const [isAdmin, setIsAdmin] = useState(false);
  const [adminViaEnv, setAdminViaEnv] = useState(false);
  const [form, setForm] = useState<DoctorApplicationFields>(emptyDoctorApplication);
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<keyof DoctorApplicationFields, string>>>({});
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [queue, setQueue] = useState<Application[] | null>(null);
  const [queueFilter, setQueueFilter] = useState<DoctorQueueFilter>("pending");
  const [queueError, setQueueError] = useState("");
  const [reasons, setReasons] = useState<Record<string, string>>({});
  // Which action is working, so only that button says "Working…".
  const [reviewing, setReviewing] = useState<{ userId: string; decision: "approve" | "reject" } | null>(null);
  const [queueCounts, setQueueCounts] = useState<Record<DoctorQueueFilter, number> | null>(null);
  // Sequence guard: a slow earlier filter response must never overwrite a
  // newer filter's list (filter race).
  const queueSeq = useRef(0);
  const num = useCallback((value: number) =>
    new Intl.NumberFormat(language === "bn" ? "bn-BD" : "en-GB").format(value), [language]);

  const load = useCallback(async (signal?: AbortSignal) => {
    const response = await fetch("/api/doctor-onboarding",
      { credentials: "same-origin", cache: "no-store", signal });
    const body = await readJson(response);
    if (response.status === 401) { setState("signin"); return; }
    if (!response.ok) { setState(errorCode(body) === "migration_pending" ? "migration" : "error"); return; }
    const data = body.data as { application: Application | null; status: DoctorApplicationStatus;
      isAdmin: boolean; adminViaEnv: boolean };
    setApplication(data.application);
    setStatus(data.status);
    setIsAdmin(data.isAdmin);
    setAdminViaEnv(data.adminViaEnv);
    if (data.application) setForm(previous => previous.fullName ? previous : {
      ...emptyDoctorApplication,
      ...Object.fromEntries(fieldOrder.map(({ key }) =>
        [key, typeof data.application?.[key] === "string" ? data.application[key] : ""])),
    });
    setState("ready");
  }, []);

  const loadQueue = useCallback(async (filter: DoctorQueueFilter) => {
    const seq = ++queueSeq.current;
    setQueueError("");
    // List for this filter + the full list for filter counts, in parallel.
    const [response, allResponse] = await Promise.all([
      fetch(`/api/doctor-onboarding/queue?status=${filter}`,
        { credentials: "same-origin", cache: "no-store" }),
      fetch(`/api/doctor-onboarding/queue?status=all`,
        { credentials: "same-origin", cache: "no-store" }),
    ]);
    const body = await readJson(response);
    if (seq !== queueSeq.current) return; // a newer filter already won
    if (!response.ok) {
      setQueue(null);
      setQueueError(errorCode(body) === "admin_not_registered" ? "admin_not_registered" : "error");
      return;
    }
    setQueue((body.data as { items: Application[] }).items);
    if (allResponse.ok) {
      const all = (await readJson(allResponse)).data as { items: Application[] } | undefined;
      if (seq === queueSeq.current && all?.items) {
        const count = (status: string) => all.items.filter(item => item.status === status).length;
        setQueueCounts({ pending: count("pending"), approved: count("approved"),
          rejected: count("rejected") + count("revoked"), all: all.items.length });
      }
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void Promise.resolve().then(() => load(controller.signal))
      .catch(() => { if (!controller.signal.aborted) setState("error"); });
    return () => controller.abort();
  }, [load]);
  useEffect(() => {
    if (isAdmin) void Promise.resolve().then(() => loadQueue(queueFilter));
  }, [isAdmin, queueFilter, loadQueue]);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (busy) return;
    const parsed = validateDoctorApplication(form);
    if (!parsed.ok) {
      setFieldErrors(Object.fromEntries(Object.entries(parsed.errors).map(([key, code]) => [key,
        code === "required" ? t("This field is required.", "এই ঘরটি পূরণ করা দরকার।")
          : code === "too_long" ? t("This is too long. Shorten it.", "এটি অনেক লম্বা। ছোট করুন।")
            : t("Check this value and try again.", "এই মানটি দেখে আবার চেষ্টা করুন।")])));
      setMessage(t("Some fields need attention before sending.", "পাঠানোর আগে কিছু ঘর ঠিক করা দরকার।"));
      const first = fieldOrder.find(({ key }) => parsed.errors[key]);
      if (first) requestAnimationFrame(() =>
        document.getElementById(`${uid}-${first.key}`)?.focus());
      return;
    }
    setBusy(true); setMessage(""); setFieldErrors({});
    try {
      const response = await fetch("/api/doctor-onboarding", {
        method: "POST", credentials: "same-origin",
        headers: { "Content-Type": "application/json" }, body: JSON.stringify(parsed.value),
      });
      const body = await readJson(response);
      if (!response.ok) throw new Error(errorCode(body) || "error");
      const data = body.data as { application: Application; status: DoctorApplicationStatus };
      setApplication(data.application); setStatus(data.status);
      setMessage(t("Application sent. It is waiting for review — you cannot receive mothers' requests yet.",
        "আবেদন পাঠানো হয়েছে। এটি যাচাইয়ের অপেক্ষায় — এখনো মায়েদের অনুরোধ পাবেন না।"));
      if (isAdmin) void loadQueue(queueFilter);
    } catch (error) {
      setMessage(error instanceof Error && error.message === "conflict"
        ? t("This account is already an approved provider, so a new doctor application cannot be sent from here. Contact the PROHOR team to change your provider kind.",
          "এই অ্যাকাউন্ট ইতিমধ্যে অনুমোদিত সেবাদাতা, তাই এখান থেকে নতুন ডাক্তার আবেদন পাঠানো যাবে না। সেবাদাতার ধরন বদলাতে প্রহর টিমের সঙ্গে যোগাযোগ করুন।")
        : t("Your application could not be confirmed. Nothing was approved. Check your connection and send it again.",
          "আপনার আবেদন নিশ্চিত করা যায়নি। কিছুই অনুমোদিত হয়নি। সংযোগ দেখে আবার পাঠান।"));
    } finally { setBusy(false); }
  }

  async function review(item: Application, decision: "approve" | "reject") {
    if (!item.userId || reviewing) return;
    const reason = (reasons[item.userId] ?? "").trim();
    if (decision === "reject" && reason.length < 3) {
      setQueueError(t("Write the reason for rejection first; the applicant will read it.",
        "আগে প্রত্যাখ্যানের কারণ লিখুন; আবেদনকারী তা পড়বেন।"));
      document.getElementById(`${uid}-reason-${item.userId}`)?.focus();
      return;
    }
    if (decision === "approve" && !window.confirm(t(
      `Approve ${item.fullName || item.displayName || "this applicant"} as a doctor? Mothers will be able to choose them in Bondhon straight away. There is no revoke or re-review button in this panel yet.`,
      `${item.fullName || item.displayName || "এই আবেদনকারী"}কে ডাক্তার হিসেবে অনুমোদন করবেন? মায়েরা সঙ্গে সঙ্গে বন্ধনে তাঁকে বেছে নিতে পারবেন। এই প্যানেলে এখনো অনুমোদন সরানো বা আবার যাচাইয়ের বোতাম নেই।`))) return;
    setReviewing({ userId: item.userId, decision }); setQueueError("");
    try {
      const response = await fetch("/api/doctor-onboarding/review", {
        method: "POST", credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId: item.userId, decision, reason }),
      });
      const body = await readJson(response);
      if (!response.ok) throw new Error(errorCode(body) || "error");
      setMessage(decision === "approve"
        ? t("Approved. This doctor can now be chosen by mothers in Bondhon.",
          "অনুমোদিত হয়েছে। মায়েরা এখন বন্ধনে এই ডাক্তারকে বেছে নিতে পারবেন।")
        : t("Rejected with your reason. The applicant can read it and apply again.",
          "আপনার কারণসহ প্রত্যাখ্যান করা হয়েছে। আবেদনকারী তা পড়ে আবার আবেদন করতে পারবেন।"));
      await loadQueue(queueFilter);
      void load();
    } catch {
      setQueueError(t("That decision could not be confirmed. Reload the queue before trying again.",
        "সেই সিদ্ধান্ত নিশ্চিত করা যায়নি। আবার চেষ্টার আগে তালিকাটি নতুন করে খুলুন।"));
    } finally { setReviewing(null); }
  }

  if (state === "loading") return (
    <section className={styles.panel} aria-busy="true">
      {/* Neutral until role/application state is known: never flash
          "Join as a doctor" at someone already approved/pending. */}
      <h2>{adminOnly ? t("Doctor & CHW approvals", "ডাক্তার ও স্বাস্থ্যকর্মী অনুমোদন") : t("Doctor application", "ডাক্তার আবেদন")}</h2>
      <p role="status" className={styles.meta}>{t("Checking your application status…", "আপনার আবেদনের অবস্থা যাচাই হচ্ছে…")}</p>
    </section>
  );
  if (state === "signin") return (
    <section className={styles.panel}>
      <h2>{t("Join as a doctor", "ডাক্তার হিসেবে যোগ দিন")}</h2>
      <p>{t("Sign in first, then apply with your credentials.", "আগে সাইন ইন করুন, তারপর যোগ্যতার তথ্য দিয়ে আবেদন করুন।")}</p>
      <div className={styles.actions}><Link className="pro-btn pro-btn-primary" href="/sign-in">{t("Sign in", "সাইন ইন")}</Link></div>
    </section>
  );
  if (state === "migration" || state === "error") return (
    <section className={styles.panel}>
      <h2>{t("Join as a doctor", "ডাক্তার হিসেবে যোগ দিন")}</h2>
      <p role="alert" className={styles.error}>{state === "migration"
        ? t("Doctor onboarding is not switched on yet. The owner still needs to run its database migration, so applications cannot be sent or reviewed here yet.",
          "ডাক্তার যোগদান এখনো চালু হয়নি। মালিককে এর ডেটাবেস মাইগ্রেশন চালাতে হবে, তাই এখানে এখনো আবেদন পাঠানো বা যাচাই করা যাবে না।")
        : t("Doctor onboarding could not be opened. Nothing was changed. Try again.",
          "ডাক্তার যোগদান খোলা যায়নি। কিছুই বদলায়নি। আবার চেষ্টা করুন।")}</p>
      <div className={styles.actions}>
        <button type="button" className="pro-btn pro-btn-secondary" onClick={() => { setState("loading"); void load().catch(() => setState("error")); }}>
          {t("Try again", "আবার চেষ্টা করুন")}
        </button>
      </div>
    </section>
  );

  const copy = doctorStatusCopy(status, language);
  const chwOnly = application?.kinds?.length === 1 && application.kinds[0] === "chw";
  const date = (value?: string | null) => value
    ? new Intl.DateTimeFormat(language === "bn" ? "bn-BD" : "en-GB", { dateStyle: "medium" }).format(new Date(value)) : "";

  return (
    <section className={styles.panel} aria-labelledby={`${uid}-title`}>
      <h2 id={`${uid}-title`}>{adminOnly
        ? t("Doctor & CHW approvals", "ডাক্তার ও স্বাস্থ্যকর্মী অনুমোদন")
        : t("Join as a doctor", "ডাক্তার হিসেবে যোগ দিন")}</h2>
      {!adminOnly && <div className={styles.notice} role="status">
        <strong>{copy.title}</strong>
        <p>{copy.body}</p>
        {status === "pending" && application?.appliedAt &&
          <p className={styles.meta}>{t(`Applied ${date(application.appliedAt)}`, `আবেদন ${date(application.appliedAt)}`)}</p>}
        {status === "rejected" && application?.rejectionReason &&
          <p>{t("Reason: ", "কারণ: ")}{application.rejectionReason}</p>}
        {chwOnly && <p>{t("This account already has a health-worker application. Applying below adds a doctor application for review.",
          "এই অ্যাকাউন্টে ইতিমধ্যে স্বাস্থ্যকর্মীর আবেদন আছে। নিচে আবেদন করলে যাচাইয়ের জন্য ডাক্তার আবেদন যোগ হবে।")}</p>}
      </div>}
      {message && <p role="status" className={styles.notice}>{message}</p>}
      {!adminOnly && status === "approved" && (<>
        <p className={styles.meta}>{t(
          "Mothers choosing a doctor in Bondhon see your name only — your qualification is not shown to them yet, because the recipient list carries no qualification field. Approved details cannot be updated or withdrawn from this page yet; contact the PROHOR team to correct your details or stop receiving requests.",
          "বন্ধনে ডাক্তার বাছার সময় মায়েরা শুধু আপনার নাম দেখেন — আপনার যোগ্যতা এখনো তাঁদের দেখানো হয় না, কারণ প্রাপক তালিকায় যোগ্যতার কোনো ক্ষেত্র নেই। অনুমোদিত তথ্য এই পাতা থেকে এখনো হালনাগাদ বা প্রত্যাহার করা যায় না; তথ্য ঠিক করতে বা অনুরোধ পাওয়া বন্ধ করতে প্রহর টিমের সঙ্গে যোগাযোগ করুন।")}</p>
        <div className={styles.actions}>
          <Link className="pro-btn pro-btn-primary" href="/provider">{t("Open provider workspace", "সেবাদাতা কর্মক্ষেত্র খুলুন")}</Link>
          <Link className="pro-btn pro-btn-secondary" href="/provider/bondhon">{t("Open Bondhon queue", "বন্ধন তালিকা খুলুন")}</Link>
        </div>
      </>)}

      {!adminOnly && canApply(status) && (
        <form className={styles.values} onSubmit={submit} noValidate>
          {fieldOrder.map(({ key, en, bn, autoComplete, rows, hintEn, hintBn }) => (
            <div className={styles.field} key={key}>
              <label className={styles.fieldLabel} htmlFor={`${uid}-${key}`}>
                {t(en, bn)}{doctorFieldLimits[key].min > 0 ? " *" : ""}
              </label>
              {rows
                ? <textarea id={`${uid}-${key}`} className="pro-input" rows={rows}
                    maxLength={doctorFieldLimits[key].max} value={form[key]}
                    aria-invalid={Boolean(fieldErrors[key])}
                    aria-describedby={[hintEn ? `${uid}-${key}-hint` : "", fieldErrors[key] ? `${uid}-${key}-error` : "", `${uid}-${key}-count`].filter(Boolean).join(" ")}
                    onChange={event => { setFieldErrors(previous => ({ ...previous, [key]: undefined })); setForm(previous => ({ ...previous, [key]: event.target.value })); }} />
                : <input id={`${uid}-${key}`} className="pro-input" autoComplete={autoComplete}
                    maxLength={doctorFieldLimits[key].max} value={form[key]}
                    aria-invalid={Boolean(fieldErrors[key])}
                    aria-describedby={[hintEn ? `${uid}-${key}-hint` : "", fieldErrors[key] ? `${uid}-${key}-error` : "", `${uid}-${key}-count`].filter(Boolean).join(" ")}
                    onChange={event => { setFieldErrors(previous => ({ ...previous, [key]: undefined })); setForm(previous => ({ ...previous, [key]: event.target.value })); }} />}
              {(hintEn || hintBn) && <span id={`${uid}-${key}-hint`} className={styles.meta}>{t(hintEn ?? "", hintBn ?? "")}</span>}
              <span id={`${uid}-${key}-count`} className={styles.meta}>{t(
                `${num(form[key].length)} of ${num(doctorFieldLimits[key].max)} characters`,
                `${num(doctorFieldLimits[key].max)} অক্ষরের মধ্যে ${num(form[key].length)}টি`)}</span>
              {fieldErrors[key] && <span id={`${uid}-${key}-error`} role="alert" className={styles.error}>{fieldErrors[key]}</span>}
            </div>
          ))}
          <p className={styles.meta}>{t(
            "Your registration number and phone are shown only to the PROHOR review team, never to mothers. After approval mothers see your name only — your qualification is not shown to them yet.",
            "আপনার নিবন্ধন নম্বর ও ফোন শুধু প্রহর যাচাই টিম দেখবে, মায়েরা কখনো নয়। অনুমোদনের পর মায়েরা শুধু আপনার নাম দেখবেন — আপনার যোগ্যতা এখনো তাঁদের দেখানো হয় না।")}</p>
          <div className={styles.actions}>
            <button type="submit" className="pro-btn pro-btn-primary" disabled={busy}>
              {busy ? t("Sending…", "পাঠানো হচ্ছে…")
                : status === "pending" ? t("Update application", "আবেদন হালনাগাদ করুন")
                  : status === "none" ? t("Send application for review", "যাচাইয়ের জন্য আবেদন পাঠান")
                    : t("Apply again", "আবার আবেদন করুন")}
            </button>
          </div>
        </form>
      )}

      {(isAdmin || adminViaEnv) && (
        <div className={styles.values}>
          {!adminOnly && <h3>{t("Doctor approval queue (admin)", "ডাক্তার অনুমোদনের তালিকা (অ্যাডমিন)")}</h3>}
          {!adminOnly && <div className={styles.actions}><Link className="pro-btn pro-btn-secondary" href="/account/admin">{t("Open admin page", "অ্যাডমিন পাতা খুলুন")}</Link></div>}
          {!isAdmin && (
            <p role="alert" className={styles.error}>{t(
              "Your email is in ADMIN_EMAILS, but this account is not registered in prohor_admins yet, so the queue stays locked. Run the one insert shown at the top of migration 20261224100000, then reload this page.",
              "আপনার ইমেল ADMIN_EMAILS-এ আছে, কিন্তু এই অ্যাকাউন্ট এখনো prohor_admins-এ নিবন্ধিত নয়, তাই তালিকা বন্ধ আছে। মাইগ্রেশন ২০২৬১২২৪১০০০০০-এর শুরুতে দেওয়া একটি insert চালিয়ে পাতাটি নতুন করে খুলুন।")}</p>
          )}
          {isAdmin && (<>
            <div className={styles.actions} role="group" aria-label={t("Queue filter", "তালিকার ছাঁকনি")}>
              {(["pending", "approved", "rejected", "all"] as DoctorQueueFilter[]).map(filter => (
                <button key={filter} type="button" className="pro-btn pro-btn-secondary"
                  aria-pressed={queueFilter === filter} onClick={() => setQueueFilter(filter)}>
                  {filter === "pending" ? t("Waiting", "অপেক্ষমাণ")
                    : filter === "approved" ? t("Approved", "অনুমোদিত")
                      : filter === "rejected" ? t("Rejected", "প্রত্যাখ্যাত") : t("All", "সব")}
                  {queueCounts ? ` (${num(queueCounts[filter])}${queueCounts.all >= 50 ? "+" : ""})` : ""}
                </button>
              ))}
            </div>
            {queueError && <p role="alert" className={styles.error}>{queueError === "admin_not_registered"
              ? t("This account is not registered in prohor_admins yet.", "এই অ্যাকাউন্ট এখনো prohor_admins-এ নিবন্ধিত নয়।")
              : queueError}</p>}
            {queue === null && !queueError && <p role="status" className={styles.meta}>{t("Loading queue…", "তালিকা লোড হচ্ছে…")}</p>}
            {queue?.length === 0 && <p className={styles.meta}>{t("No applications in this list.", "এই তালিকায় কোনো আবেদন নেই।")}</p>}
            <ul className={styles.list}>
              {queue?.map(item => (
                <li key={item.userId} className={styles.record}>
                  <strong>{item.fullName || item.displayName || t("Unnamed applicant", "নামহীন আবেদনকারী")}</strong>
                  <span className={styles.meta}> · {item.status === "pending" ? t("waiting", "অপেক্ষমাণ")
                    : item.status === "approved" ? t("approved", "অনুমোদিত")
                      : item.rejectionReason ? t("rejected", "প্রত্যাখ্যাত") : t("revoked", "সরানো হয়েছে")}
                    {item.appliedAt ? ` · ${t(`applied ${date(item.appliedAt)}`, `আবেদন ${date(item.appliedAt)}`)}` : ""}</span>
                  <dl className={styles.values}>
                    {([
                      [t("Email", "ইমেল"), item.email], [t("Qualification", "যোগ্যতা"), item.qualification],
                      [t("Specialty", "বিশেষত্ব"), item.specialty], [t("Organization", "প্রতিষ্ঠান"), item.organization],
                      [t("Licensing authority", "লাইসেন্স কর্তৃপক্ষ"), item.licenseAuthority],
                      [t("Registration number", "নিবন্ধন নম্বর"), item.registrationNumber],
                      [t("Service area", "সেবার এলাকা"), item.serviceArea], [t("Phone", "ফোন"), item.phone],
                      [t("Statement", "বক্তব্য"), item.statement],
                      [t("Rejection reason", "প্রত্যাখ্যানের কারণ"), item.rejectionReason ?? undefined],
                    ] as [string, string | undefined][]).filter(([, value]) => value).map(([label, value]) => (
                      <div key={label}><dt>{label}</dt><dd>{value}</dd></div>
                    ))}
                  </dl>
                  {item.status !== "pending" && (
                    <p className={styles.meta}>{item.status === "approved"
                      ? t("No revoke or re-review button exists here yet — approval cannot be undone from this panel. Escalate to the PROHOR owner if access must be removed.",
                          "এখানে এখনো অনুমোদন সরানো বা আবার যাচাইয়ের বোতাম নেই — এই প্যানেল থেকে অনুমোদন ফেরানো যায় না। প্রবেশাধিকার সরাতে হলে প্রহরের মালিকের কাছে জানান।")
                      : t("No re-review button exists here yet — the applicant can correct their details and apply again, which returns them to Waiting.",
                          "এখানে এখনো আবার যাচাইয়ের বোতাম নেই — আবেদনকারী তথ্য ঠিক করে আবার আবেদন করতে পারেন, তাতে তিনি আবার ‘অপেক্ষমাণ’ তালিকায় আসবেন।")}</p>
                  )}
                  {item.status === "pending" && item.userId && (
                    <div className={styles.values}>
                      <div className={styles.field}>
                        <label className={styles.fieldLabel} htmlFor={`${uid}-reason-${item.userId}`}>
                          {t("Reason if rejecting (the applicant reads this)", "প্রত্যাখ্যান করলে কারণ (আবেদনকারী পড়বেন)")}
                        </label>
                        <textarea id={`${uid}-reason-${item.userId}`} className="pro-input" rows={2} maxLength={500}
                          value={reasons[item.userId] ?? ""}
                          aria-describedby={`${uid}-reason-${item.userId}-count`}
                          onChange={event => { setQueueError(""); setReasons(previous => ({ ...previous, [item.userId!]: event.target.value })); }} />
                        <span id={`${uid}-reason-${item.userId}-count`} className={styles.meta}>{t(
                          `${num((reasons[item.userId] ?? "").length)} of ${num(500)} characters`,
                          `${num(500)} অক্ষরের মধ্যে ${num((reasons[item.userId] ?? "").length)}টি`)}</span>
                      </div>
                      <div className={styles.actions}>
                        <button type="button" className="pro-btn pro-btn-primary" disabled={Boolean(reviewing)}
                          onClick={() => void review(item, "approve")}>
                          {reviewing?.userId === item.userId && reviewing.decision === "approve" ? t("Working…", "কাজ চলছে…") : t("Approve as doctor", "ডাক্তার হিসেবে অনুমোদন করুন")}
                        </button>
                        <button type="button" className="pro-btn pro-btn-secondary" disabled={Boolean(reviewing)}
                          onClick={() => void review(item, "reject")}>
                          {reviewing?.userId === item.userId && reviewing.decision === "reject" ? t("Working…", "কাজ চলছে…") : t("Reject with reason", "কারণসহ প্রত্যাখ্যান করুন")}
                        </button>
                      </div>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          </>)}
        </div>
      )}
    </section>
  );
}
