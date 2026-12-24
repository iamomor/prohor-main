"use client";
import Link from "next/link";
import { useCallback, useEffect, useId, useState } from "react";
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

export function DoctorOnboarding() {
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
  const [reviewing, setReviewing] = useState("");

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
    setQueueError("");
    const response = await fetch(`/api/doctor-onboarding/queue?status=${filter}`,
      { credentials: "same-origin", cache: "no-store" });
    const body = await readJson(response);
    if (!response.ok) {
      setQueue(null);
      setQueueError(errorCode(body) === "admin_not_registered" ? "admin_not_registered" : "error");
      return;
    }
    setQueue((body.data as { items: Application[] }).items);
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
      return;
    }
    setReviewing(item.userId); setQueueError("");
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
    } finally { setReviewing(""); }
  }

  if (state === "loading") return (
    <section className={styles.panel} aria-busy="true">
      <h2>{t("Join as a doctor", "ডাক্তার হিসেবে যোগ দিন")}</h2>
      <p role="status" className={styles.meta}>{t("Loading…", "লোড হচ্ছে…")}</p>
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
      <h2 id={`${uid}-title`}>{t("Join as a doctor", "ডাক্তার হিসেবে যোগ দিন")}</h2>
      <div className={styles.notice} role="status">
        <strong>{copy.title}</strong>
        <p>{copy.body}</p>
        {status === "pending" && application?.appliedAt &&
          <p className={styles.meta}>{t(`Applied ${date(application.appliedAt)}`, `আবেদন ${date(application.appliedAt)}`)}</p>}
        {status === "rejected" && application?.rejectionReason &&
          <p>{t("Reason: ", "কারণ: ")}{application.rejectionReason}</p>}
        {chwOnly && <p>{t("This account already has a health-worker application. Applying below adds a doctor application for review.",
          "এই অ্যাকাউন্টে ইতিমধ্যে স্বাস্থ্যকর্মীর আবেদন আছে। নিচে আবেদন করলে যাচাইয়ের জন্য ডাক্তার আবেদন যোগ হবে।")}</p>}
      </div>
      {message && <p role="status" className={styles.notice}>{message}</p>}
      {status === "approved" && (
        <div className={styles.actions}>
          <Link className="pro-btn pro-btn-primary" href="/provider">{t("Open provider workspace", "সেবাদাতা কর্মক্ষেত্র খুলুন")}</Link>
          <Link className="pro-btn pro-btn-secondary" href="/provider/bondhon">{t("Open Bondhon queue", "বন্ধন তালিকা খুলুন")}</Link>
        </div>
      )}

      {canApply(status) && (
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
                    aria-describedby={fieldErrors[key] ? `${uid}-${key}-error` : undefined}
                    onChange={event => setForm(previous => ({ ...previous, [key]: event.target.value }))} />
                : <input id={`${uid}-${key}`} className="pro-input" autoComplete={autoComplete}
                    maxLength={doctorFieldLimits[key].max} value={form[key]}
                    aria-invalid={Boolean(fieldErrors[key])}
                    aria-describedby={fieldErrors[key] ? `${uid}-${key}-error` : undefined}
                    onChange={event => setForm(previous => ({ ...previous, [key]: event.target.value }))} />}
              {(hintEn || hintBn) && <span className={styles.meta}>{t(hintEn ?? "", hintBn ?? "")}</span>}
              {fieldErrors[key] && <span id={`${uid}-${key}-error`} role="alert" className={styles.error}>{fieldErrors[key]}</span>}
            </div>
          ))}
          <p className={styles.meta}>{t(
            "Your registration number and phone are shown only to the PROHOR review team, never to mothers. Mothers see your name only after approval.",
            "আপনার নিবন্ধন নম্বর ও ফোন শুধু প্রহর যাচাই টিম দেখবে, মায়েরা কখনো নয়। অনুমোদনের পর মায়েরা শুধু আপনার নাম দেখবেন।")}</p>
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
          <h3>{t("Doctor approval queue (admin)", "ডাক্তার অনুমোদনের তালিকা (অ্যাডমিন)")}</h3>
          {!isAdmin && (
            <p role="alert" className={styles.error}>{t(
              "Your email is in ADMIN_EMAILS, but this account is not registered in prohor_admins yet, so the queue stays locked. Run the one insert shown at the top of migration 20261224100000, then reload this page.",
              "আপনার ইমেল ADMIN_EMAILS-এ আছে, কিন্তু এই অ্যাকাউন্ট এখনো prohor_admins-এ নিবন্ধিত নয়, তাই তালিকা বন্ধ আছে। মাইগ্রেশন 20261224100000-এর শুরুতে দেওয়া একটি insert চালিয়ে পাতাটি নতুন করে খুলুন।")}</p>
          )}
          {isAdmin && (<>
            <div className={styles.actions} role="group" aria-label={t("Queue filter", "তালিকার ছাঁকনি")}>
              {(["pending", "approved", "rejected", "all"] as DoctorQueueFilter[]).map(filter => (
                <button key={filter} type="button" className="pro-btn pro-btn-secondary"
                  aria-pressed={queueFilter === filter} onClick={() => setQueueFilter(filter)}>
                  {filter === "pending" ? t("Waiting", "অপেক্ষমাণ")
                    : filter === "approved" ? t("Approved", "অনুমোদিত")
                      : filter === "rejected" ? t("Rejected", "প্রত্যাখ্যাত") : t("All", "সব")}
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
                  {item.status === "pending" && item.userId && (
                    <div className={styles.values}>
                      <div className={styles.field}>
                        <label className={styles.fieldLabel} htmlFor={`${uid}-reason-${item.userId}`}>
                          {t("Reason if rejecting (the applicant reads this)", "প্রত্যাখ্যান করলে কারণ (আবেদনকারী পড়বেন)")}
                        </label>
                        <textarea id={`${uid}-reason-${item.userId}`} className="pro-input" rows={2} maxLength={500}
                          value={reasons[item.userId] ?? ""}
                          onChange={event => setReasons(previous => ({ ...previous, [item.userId!]: event.target.value }))} />
                      </div>
                      <div className={styles.actions}>
                        <button type="button" className="pro-btn pro-btn-primary" disabled={Boolean(reviewing)}
                          onClick={() => void review(item, "approve")}>
                          {reviewing === item.userId ? t("Working…", "কাজ চলছে…") : t("Approve as doctor", "ডাক্তার হিসেবে অনুমোদন করুন")}
                        </button>
                        <button type="button" className="pro-btn pro-btn-secondary" disabled={Boolean(reviewing)}
                          onClick={() => void review(item, "reject")}>
                          {t("Reject with reason", "কারণসহ প্রত্যাখ্যান করুন")}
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
