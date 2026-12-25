"use client";
import { useLanguage } from "@/i18n/use-language";
import type { OwnProfile } from "@/lib/auth/access";
import {
  supportRequestSchema,
  type SupportRequest,
} from "@/lib/contracts/bondhon";
import {
  Accessibility,
  Activity,
  ArrowRight,
  Baby,
  ChevronRight,
  FolderOpen,
  HandHeart,
  Leaf,
  MapPin,
  MessageCircle,
  PhoneCall,
  RotateCw,
  ShieldCheck,
  Smile,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { accountJourney, accountDueDate } from "@/features/jibonrekha/account-journey";
import {
  deriveStageOn,
  type MotherhoodStageResult,
  type StageSensitivity,
} from "@/features/jibonrekha/motherhood-stage";
import { motherhoodStageBadgeText } from "@/features/jibonrekha/use-motherhood-stage";
import { useWallet } from "@/features/adapt/hooks/useWallet";
import { stageOn } from "@/features/jibonrekha/life-stage";
import {
  dhakaDateOf,
  dhakaTodayMs,
  visitOnOrAfterDhakaToday,
} from "./dashboard-dates";
import {
  useCallback,
  useEffect,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";

/* ── Shapes returned by /api/jibonrekha and /api/wellness (read-only here) ── */
type Observation = {
  id: string;
  subject: "mother" | "baby";
  kind: string;
  value: string;
  unit: string | null;
  observed_at: string;
  source: string;
};
type Pregnancy = {
  id: string;
  label?: string | null;
  estimated_due_date?: string | null;
  last_menstrual_period_date?: string | null;
  status?: string | null;
  outcome?: string | null;
  ended_on?: string | null;
};
type Visit = {
  id: string;
  subject: string;
  occurred_at: string;
  place_note?: string | null;
};
type Records = {
  pregnancies: Pregnancy[];
  babies: { id: string; pregnancy_id?: string | null; birth_date?: string | null }[];
  observations: Observation[];
  corrections: { old_observation_id: string }[];
  visits?: Visit[];
};
type CheckIn = { id: string; occurred_at: string; mood: string | null };
type Load<T> =
  | { state: "loading" }
  | { state: "error" }
  | { state: "ready"; data: T };
type Text = { en: string; bn: string };

const card =
  "rounded-card border border-pro-border bg-pro-elevated shadow-pro-1";

async function getJson<T>(url: string): Promise<T> {
  // Bounded wait: a hung request must reach the honest error/retry state
  // instead of leaving "Loading…" on screen indefinitely.
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15_000);
  try {
    const response = await fetch(url, {
      cache: "no-store",
      signal: controller.signal,
    });
    if (!response.ok) throw new Error(String(response.status));
    return (await response.json()) as T;
  } finally {
    clearTimeout(timer);
  }
}

const dhakaHour = () =>
  Number(
    new Intl.DateTimeFormat("en-GB", {
      hour: "numeric",
      hourCycle: "h23",
      timeZone: "Asia/Dhaka",
    }).format(new Date()),
  );
const subscribeNever = () => () => {};
const dateOnly = (value: string) =>
  Date.parse(`${value.slice(0, 10)}T00:00:00Z`);

type Dating =
  | { kind: "none" }
  | { kind: "no-date" }
  | { kind: "future-due"; due: number }
  | { kind: "past-due"; due: number }
  | {
      kind: "dated";
      weeks: number;
      days: number;
      trimester: 1 | 2 | 3;
      due: number;
    };

/** Educational estimate from the mother's own saved due date (or LMP + 280
 * days), computed by the one shared accountJourney so Home and Jibonrekha
 * can never show different weeks/due dates. Never invented. */
function datePregnancy(
  pregnancy: Pregnancy | undefined,
  today: number,
): Dating {
  if (!pregnancy) return { kind: "none" };
  const record = {
    estimated_due_date: pregnancy.estimated_due_date ?? null,
    last_menstrual_period_date: pregnancy.last_menstrual_period_date ?? null,
  };
  const dueDate = accountDueDate(record);
  if (!dueDate) return { kind: "no-date" };
  const due = dateOnly(dueDate);
  if (today > due) return { kind: "past-due", due };
  const journey = accountJourney(record, dhakaDateOf(today));
  // A saved due date more than 280 days away has not entered week counting
  // yet: say so instead of asking her to add the date she already saved.
  if (!journey) return { kind: "future-due", due };
  return {
    kind: "dated",
    weeks: journey.weeks,
    days: journey.days,
    trimester: journey.weeks < 14 ? 1 : journey.weeks < 28 ? 2 : 3,
    due,
  };
}

const measurement: Record<string, Text> = {
  weight: { en: "Weight", bn: "ওজন" },
  temperature: { en: "Temperature", bn: "তাপমাত্রা" },
  systolic_blood_pressure: {
    en: "Blood pressure (top)",
    bn: "রক্তচাপ (উপরের)",
  },
  diastolic_blood_pressure: {
    en: "Blood pressure (bottom)",
    bn: "রক্তচাপ (নিচের)",
  },
  hemoglobin: { en: "Hemoglobin", bn: "হিমোগ্লোবিন" },
  glucose: { en: "Glucose", bn: "গ্লুকোজ" },
  fetal_heart_rate: { en: "Baby's heart rate", bn: "শিশুর হৃৎস্পন্দন" },
  note: { en: "Note", bn: "নোট" },
};
const unitLabel = (unit: string | null) =>
  unit === "mm[Hg]"
    ? "mmHg"
    : unit === "Cel"
      ? "°C"
      : unit === "/min"
        ? "/min"
        : (unit ?? "");
const moodLabel: Record<string, Text> = {
  comfortable: { en: "comfortable", bn: "স্বস্তিতে" },
  mixed: { en: "mixed", bn: "মিশ্র" },
  difficult: { en: "difficult", bn: "কঠিন" },
  prefer_not_to_say: { en: "not shared", bn: "বলা হয়নি" },
};
const requestLabel: Record<SupportRequest["status"], Text> = {
  submitted: {
    en: "Saved to PROHOR, waiting",
    bn: "প্রহরে সংরক্ষিত, অপেক্ষমাণ",
  },
  delivered: {
    en: "Delivered to the demo care queue",
    bn: "ডেমো সেবা তালিকায় পৌঁছেছে",
  },
  acknowledged: { en: "A provider has seen it", bn: "একজন সেবাদাতা দেখেছেন" },
  responded: { en: "A provider responded", bn: "সেবাদাতা উত্তর দিয়েছেন" },
  closed: { en: "Closed", bn: "বন্ধ" },
};

// Last good responses, kept for this tab: coming back to Home paints instantly, then refreshes in the background.
let lastRecords: Records | undefined;
let lastCheckIns: CheckIn[] | undefined;
let lastDeclaredStage: { userId: string; value: string } | undefined;

export function MotherDashboard({
  profile,
  demoAccount,
}: {
  profile?: OwnProfile;
  demoAccount: boolean;
}) {
  const { t, language } = useLanguage();
  const { lifeStage } = useWallet();
  const [records, setRecords] = useState<Load<Records>>(() =>
    lastRecords ? { state: "ready", data: lastRecords } : { state: "loading" },
  );
  const [wellness, setWellness] = useState<Load<CheckIn[]>>(() =>
    lastCheckIns ? { state: "ready", data: lastCheckIns } : { state: "loading" },
  );
  const [requests, setRequests] = useState<Load<SupportRequest[]>>({
    state: "loading",
  });
  // Birth-preparation checklist progress from her saved Poth plan draft
  // (null = unknown: the S3 tile then prompts without a count, never a
  // guessed one) and the stage she declared at sign-up (only used to word
  // the no-records empty state honestly). Both reads are silent: failure
  // leaves exactly the previous dashboard.
  const [birthPlanDone, setBirthPlanDone] = useState<number | null>(null);
  const [declaredStage, setDeclaredStage] = useState<string | null>(
    profile && lastDeclaredStage?.userId === profile.user_id ? lastDeclaredStage.value : null,
  );
  const [declaredLoaded, setDeclaredLoaded] = useState(
    Boolean(profile && lastDeclaredStage?.userId === profile.user_id),
  );
  const hour = useSyncExternalStore(subscribeNever, dhakaHour, () => null);
  const today = useSyncExternalStore(subscribeNever, dhakaTodayMs, () => null);

  const locale = language === "bn" ? "bn-BD" : "en-GB";
  const num = (value: number) => new Intl.NumberFormat(locale).format(value);
  const day = (value: number | string, style: "medium" | "short" = "medium") =>
    new Intl.DateTimeFormat(locale, {
      ...(style === "short"
        ? { day: "numeric", month: "short" }
        : { dateStyle: "medium" }),
      timeZone: typeof value === "number" ? "UTC" : "Asia/Dhaka",
    }).format(new Date(value));

  const loadRecords = useCallback(() => {
    if (!lastRecords) setRecords({ state: "loading" });
    getJson<Records>("/api/jibonrekha").then(
      (data) => {
        lastRecords = data;
        setRecords({ state: "ready", data });
      },
      () => setRecords({ state: "error" }),
    );
  }, []);
  const loadRest = useCallback(() => {
    getJson<{ entries: CheckIn[] }>("/api/wellness").then(
      (data) => {
        lastCheckIns = data.entries;
        setWellness({ state: "ready", data: data.entries });
      },
      () => setWellness({ state: "error" }),
    );
    // One list read for the whole card: fetching every remembered request
    // one by one made the care-request card lag behind the rest of Home.
    // Status is always re-read from the server, never derived locally.
    getJson<{ drafts?: { module?: unknown; payload?: unknown }[] }>("/api/module-drafts").then(
      (body) => {
        const draft = (body.drafts ?? []).find((item) => item.module === "poth");
        const payload = draft?.payload as
          | { checklist?: unknown; demoSample?: unknown; demoSampleConfirmed?: unknown }
          | undefined;
        // Sample ticks are not her progress until she confirms the plan.
        if (!payload || (payload.demoSample === true && payload.demoSampleConfirmed !== true)) return;
        if (Array.isArray(payload.checklist) && payload.checklist.length === 8 &&
            payload.checklist.every((tick) => typeof tick === "boolean")) {
          setBirthPlanDone(payload.checklist.filter(Boolean).length);
        }
      },
      () => {},
    );
    getJson<{ account?: { userId?: unknown; details?: { careStage?: unknown } } }>("/auth/account").then(
      (body) => {
        const value = body.account?.details?.careStage;
        const declared = typeof value === "string" ? value : "";
        setDeclaredStage(declared);
        setDeclaredLoaded(true);
        if (typeof body.account?.userId === "string")
          lastDeclaredStage = { userId: body.account.userId, value: declared };
      },
      () => setDeclaredLoaded(true),
    );
    getJson<{ data?: { items?: unknown[] } | unknown[] }>("/api/care-requests?limit=50").then(
      (body) => {
        const raw = Array.isArray(body.data) ? body.data : body.data?.items ?? [];
        const items = raw.flatMap((item) => {
          const parsed = supportRequestSchema.safeParse(item);
          return parsed.success ? [parsed.data] : [];
        });
        setRequests({ state: "ready", data: items });
      },
      () => setRequests({ state: "error" }),
    );
  }, []);
  useEffect(() => {
    void Promise.resolve().then(() => {
      loadRecords();
      loadRest();
    });
  }, [loadRecords, loadRest]);

  // The pregnancy that covers today (same rule as Jibonrekha), then any with dates, then the first.
  const pregnancy = records.state === "ready" ? currentPregnancy(records.data, today) : undefined;
  const dating =
    records.state === "ready" && today !== null
      ? datePregnancy(pregnancy, today)
      : null;
  // Five-stage derivation from her own records (shared with every module).
  // After a recorded birth this outranks the pregnancy dating above, so the
  // card never keeps counting pregnancy weeks or a passed due date forever —
  // including an early birth recorded before the due date.
  // Her own Adapt wallet sensitivity mode (after loss / baby in hospital)
  // suppresses stage framing everywhere on this page: the greeting badge
  // and the JourneyCard alike. One derivation, with sensitivity applied,
  // feeds both, so they can never disagree.
  const stageSensitivity: StageSensitivity | null =
    lifeStage === "after_loss" || lifeStage === "baby_in_hospital"
      ? lifeStage
      : null;
  const motherhood =
    records.state === "ready" && today !== null
      ? deriveStageOn(dhakaDateOf(today), {
          pregnancies: records.data.pregnancies.map((item) => ({
            id: item.id,
            estimated_due_date: item.estimated_due_date ?? null,
            last_menstrual_period_date: item.last_menstrual_period_date ?? null,
            status: item.status ?? null,
            outcome: item.outcome ?? null,
            ended_on: item.ended_on ?? null,
          })),
          babies: records.data.babies.map((baby) => ({
            id: baby.id,
            pregnancy_id: baby.pregnancy_id ?? null,
            birth_date: baby.birth_date ?? null,
          })),
        }, { preferredPregnancyId: pregnancy?.id ?? null, sensitivity: stageSensitivity })
      : null;
  const stageBadge = motherhoodStageBadgeText(motherhood, language);
  // Wallet sensitivity OR a pregnancy recorded as ended without a birth:
  // either way, no pregnancy/baby framing anywhere on this page.
  const stageSuppressed = stageSensitivity !== null || Boolean(motherhood?.suppressed);
  const latestBirth =
    records.state === "ready" && today !== null
      ? [...records.data.babies.map((baby) => baby.birth_date),
         ...records.data.pregnancies
           .filter((item) => item.status === "ended" && item.outcome === "birth")
           .map((item) => item.ended_on)]
          .filter((value): value is string => Boolean(value))
          .map((value) => dateOnly(value))
          .filter((value) => Number.isFinite(value) && value <= today)
          .sort((a, b) => b - a)[0] ?? null
      : null;
  const babyDays =
    latestBirth !== null && today !== null
      ? Math.floor((today - latestBirth) / 86_400_000)
      : null;
  const lastCheckIn =
    wellness.state === "ready"
      ? [...wellness.data].sort((a, b) =>
          b.occurred_at.localeCompare(a.occurred_at),
        )[0]
      : undefined;
  const latestRequest =
    requests.state === "ready"
      ? [...requests.data].sort((a, b) =>
          b.updatedAt.localeCompare(a.updatedAt),
        )[0]
      : undefined;
  const nextVisit =
    records.state === "ready" && today !== null
      ? (records.data.visits ?? [])
          .filter((visit) => visitOnOrAfterDhakaToday(visit.occurred_at, today))
          .sort((a, b) => a.occurred_at.localeCompare(b.occurred_at))[0]
      : undefined;

  const name = profile?.display_name?.trim();
  const greeting: Text =
    hour === null
      ? { en: "Welcome back", bn: "স্বাগতম" }
      : hour >= 5 && hour < 12
        ? { en: "Good morning", bn: "শুভ সকাল" }
        : hour >= 12 && hour < 17
          ? { en: "Good afternoon", bn: "শুভ দুপুর" }
          : hour >= 17 && hour < 21
            ? { en: "Good evening", bn: "শুভ সন্ধ্যা" }
            : { en: "Good night", bn: "শুভ রাত্রি" };

  return (
    <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_21rem] lg:gap-8">
      {/* ════ Main column ════ */}
      <div className="grid min-w-0 gap-6">
        {/* The sidebar owns the account card, so Home only greets. */}
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="min-w-0 font-display text-xl font-normal leading-tight text-pro-text sm:text-2xl">
            {t(greeting)}{name ? `, ${name}` : ""}
          </h1>
          {stageBadge && (
            // Chip class copied verbatim from the shell module pill
            // (AuthShell.tsx) — this file has no text chip of its own.
            <span className="inline-flex max-w-full flex-wrap items-center gap-x-2 rounded-pill border border-pro-border bg-pro-surface px-3 py-1 text-sm font-semibold text-pro-primary">{stageBadge}</span>
          )}
        </div>

        <JourneyCard
          records={records}
          dating={dating}
          motherhood={motherhood}
          suppressed={stageSuppressed}
          babyDays={babyDays}
          babyBirth={latestBirth}
          pregnancy={pregnancy}
          declaredStage={declaredStage}
          declaredLoaded={declaredLoaded}
          onRetry={loadRecords}
          num={num}
          day={day}
        />

        <section aria-labelledby="dash-tasks" className="grid gap-3">
          <h2 id="dash-tasks" className="text-lg font-semibold text-pro-text">
            {t({ en: "What would you like to do?", bn: "আপনি কী করতে চান?" })}
          </h2>
          {/* Tiles by stage: the same four Tile slots, reordered and
              detail-swapped only — same component, classes and grid.
              S3 leads with her birth-preparation plan in Poth (progress
              from her saved checklist when it could be read); S4/S5 lead
              with recovery / baby records. Every destination stays one
              tap away here or in the modules grid below, and a suppressed
              or unknown stage keeps the original four exactly. */}
          <ul className="grid grid-cols-2 gap-3">
            {motherhood?.stage === "birth_preparation" ? (
              <>
                <Tile href="/app/poth" icon={MapPin} label={{ en: "Birth preparation plan", bn: "জন্মের প্রস্তুতির পরিকল্পনা" }} detail={birthPlanDone !== null
                  ? { en: `${birthPlanDone} of 8 checklist steps done`, bn: `চেকলিস্টের ${num(8)} ধাপের ${num(birthPlanDone)}টি শেষ` }
                  : { en: "Birth place, transport and bag", bn: "প্রসবের জায়গা, যাতায়াত ও ব্যাগ" }} />
                <Tile href="/app/ask" icon={MessageCircle} label={{ en: "Ask PROHOR", bn: "প্রহরকে জিজ্ঞাসা" }} detail={{ en: "Answers with sources", bn: "সূত্রসহ উত্তর" }} />
                <Tile href="/app/bujhi" icon={FolderOpen} label={{ en: "Understand a report", bn: "রিপোর্ট বুঝুন" }} detail={{ en: "Check, then save", bn: "যাচাই করে সংরক্ষণ" }} />
                <Tile href="/app/care" icon={HandHeart} label={{ en: "Talk to a care worker", bn: "সেবাকর্মীর সঙ্গে কথা" }} detail={{ en: "Ask for a human follow-up", bn: "মানুষের সাহায্য চান" }} />
              </>
            ) : motherhood?.stage === "postpartum_recovery" ? (
              <>
                <Tile href="/app/jibonrekha" icon={Activity} label={{ en: "Recovery & baby records", bn: "সেরে ওঠা ও শিশুর রেকর্ড" }} detail={{ en: "Your notes and baby's record", bn: "আপনার নোট ও শিশুর নথি" }} />
                <Tile href="/app/care" icon={HandHeart} label={{ en: "Talk to a care worker", bn: "সেবাকর্মীর সঙ্গে কথা" }} detail={{ en: "Ask for an after-birth follow-up", bn: "প্রসবের পরের ফলো-আপ চান" }} />
                <Tile href="/app/ask" icon={MessageCircle} label={{ en: "Ask PROHOR", bn: "প্রহরকে জিজ্ঞাসা" }} detail={{ en: "Answers with sources", bn: "সূত্রসহ উত্তর" }} />
                <Tile href="/app/bujhi" icon={FolderOpen} label={{ en: "Understand a report", bn: "রিপোর্ট বুঝুন" }} detail={{ en: "Check, then save", bn: "যাচাই করে সংরক্ষণ" }} />
              </>
            ) : motherhood?.stage === "early_motherhood" ? (
              <>
                <Tile href="/app/jibonrekha" icon={Activity} label={{ en: "Baby & health records", bn: "শিশু ও স্বাস্থ্যের রেকর্ড" }} detail={{ en: "Baby visits and your notes", bn: "শিশুর চেকআপ ও আপনার নোট" }} />
                <Tile href="/app/ask" icon={MessageCircle} label={{ en: "Ask PROHOR", bn: "প্রহরকে জিজ্ঞাসা" }} detail={{ en: "Answers with sources", bn: "সূত্রসহ উত্তর" }} />
                <Tile href="/app/bujhi" icon={FolderOpen} label={{ en: "Understand a report", bn: "রিপোর্ট বুঝুন" }} detail={{ en: "Check, then save", bn: "যাচাই করে সংরক্ষণ" }} />
                <Tile href="/app/care" icon={HandHeart} label={{ en: "Talk to a care worker", bn: "সেবাকর্মীর সঙ্গে কথা" }} detail={{ en: "Ask for a human follow-up", bn: "মানুষের সাহায্য চান" }} />
              </>
            ) : (
              <>
                <Tile href="/app/ask" icon={MessageCircle} label={{ en: "Ask PROHOR", bn: "প্রহরকে জিজ্ঞাসা" }} detail={{ en: "Answers with sources", bn: "সূত্রসহ উত্তর" }} />
                <Tile href="/app/jibonrekha" icon={Activity} label={{ en: "Log my health", bn: "স্বাস্থ্য তথ্য লিখুন" }} detail={{ en: "Mother and baby records", bn: "মা ও শিশুর রেকর্ড" }} />
                <Tile href="/app/bujhi" icon={FolderOpen} label={{ en: "Understand a report", bn: "রিপোর্ট বুঝুন" }} detail={{ en: "Check, then save", bn: "যাচাই করে সংরক্ষণ" }} />
                <Tile href="/app/care" icon={HandHeart} label={{ en: "Talk to a care worker", bn: "সেবাকর্মীর সঙ্গে কথা" }} detail={{ en: "Ask for a human follow-up", bn: "মানুষের সাহায্য চান" }} />
              </>
            )}
          </ul>
        </section>

        <div className="flex gap-3 rounded-card bg-pro-surface p-4">
          <span className="grid size-9 shrink-0 place-items-center rounded-pill bg-pro-elevated text-pro-primary">
            <Leaf size={16} aria-hidden="true" />
          </span>
          <p className="text-sm leading-relaxed text-pro-muted">
            <span className="block font-semibold text-pro-text">{t({ en: "A note for today", bn: "আজকের জন্য একটি কথা" })}</span>
            {t({ en: "Small moments of rest matter. Your questions and feelings matter too.", bn: "ছোট ছোট বিশ্রামও জরুরি। আপনার প্রশ্ন ও অনুভূতিরও মূল্য আছে।" })}
          </p>
        </div>

        <RecentRecords records={records} onRetry={loadRecords} day={day} />
        <Modules />
      </div>

      {/* ════ Side column ════ */}
      <div className="grid min-w-0 gap-5">
        <section aria-labelledby="dash-upcoming" className={`${card} grid gap-3 p-5`}>
          <CardHead id="dash-upcoming" title={{ en: "Upcoming care", bn: "আসন্ন চেকআপ" }} href="/app/jibonrekha" action={{ en: "View all", bn: "সব দেখুন" }} />
          {nextVisit ? (
            <div className="flex items-center gap-3">
              <DateChip value={nextVisit.occurred_at} locale={locale} />
              <div className="grid min-w-0">
                <p className="font-semibold text-pro-text">{t(nextVisit.subject === "baby" && !stageSuppressed
                  ? { en: "Baby visit you saved", bn: "শিশুর সংরক্ষিত চেকআপ" }
                  : motherhood?.stage === "postpartum_recovery"
                    ? { en: "Follow-up visit you saved", bn: "আপনার সংরক্ষিত ফলো-আপ চেকআপ" }
                    : { en: "Visit you saved", bn: "আপনার সংরক্ষিত চেকআপ" })}</p>
                <p className="break-words text-sm text-pro-muted">{nextVisit.place_note || t({ en: "No place added", bn: "স্থান যোগ করা হয়নি" })}</p>
              </div>
            </div>
          ) : (
            <p className="text-sm text-pro-muted">
              {records.state === "loading"
                ? t({ en: "Loading…", bn: "আনা হচ্ছে…" })
                : records.state === "error"
                  ? <>
                      {t({ en: "Your visits could not load.", bn: "চেকআপ আনা যায়নি।" })}{" "}
                      <button
                        type="button"
                        onClick={loadRecords}
                        className="min-h-11 font-semibold text-pro-primary underline"
                      >
                        {t({ en: "Try again", bn: "আবার চেষ্টা করুন" })}
                      </button>
                    </>
                  : t(!stageSuppressed && motherhood?.stage === "postpartum_recovery"
                      ? { en: "No follow-up visit saved. Add your next after-birth check-up to keep it on your timeline.", bn: "কোনো ফলো-আপ চেকআপ সংরক্ষিত নেই। টাইমলাইনে রাখতে প্রসবের পরের পরবর্তী চেকআপ যোগ করুন।" }
                      : !stageSuppressed && motherhood?.stage === "early_motherhood"
                        ? { en: "No baby visit saved. Add your baby's next check-up to keep it on your timeline.", bn: "শিশুর কোনো চেকআপ সংরক্ষিত নেই। টাইমলাইনে রাখতে শিশুর পরের চেকআপ যোগ করুন।" }
                        : { en: "No upcoming visit saved. Add your next check-up to keep it on your timeline.", bn: "পরের কোনো চেকআপ সংরক্ষিত নেই। টাইমলাইনে রাখতে পরের চেকআপ যোগ করুন।" })}
            </p>
          )}
          {(latestRequest || requests.state === "error") && (
            <ul>
              <Row
                href={latestRequest ? `/app/care/status?id=${encodeURIComponent(latestRequest.id)}` : "/app/care"}
                icon={HandHeart}
                title={{ en: "Your care request", bn: "আপনার সেবার অনুরোধ" }}
                detail={latestRequest ? requestLabel[latestRequest.status] : { en: "Could not check your requests — open to see", bn: "অনুরোধ যাচাই করা যায়নি — খুলে দেখুন" }}
              />
            </ul>
          )}
        </section>

        <section aria-labelledby="dash-help" className="grid gap-3 rounded-card border border-pro-danger/40 bg-pro-elevated p-5">
          <h2 id="dash-help" className="font-semibold text-pro-text">{t({ en: "Worried right now?", bn: "এখনই চিন্তা হচ্ছে?" })}</h2>
          <p className="text-sm text-pro-muted">{t({ en: "Don't wait for an app or a reply. Get care now.", bn: "অ্যাপ বা উত্তরের জন্য অপেক্ষা করবেন না। এখনই সেবা নিন।" })}</p>
          <a href="tel:999" className="inline-flex min-h-11 items-center justify-center gap-2 rounded-field bg-pro-danger px-4 font-semibold text-pro-on-primary focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-pro-focus">
            <PhoneCall size={16} aria-hidden="true" />
            {t({ en: "Call 999", bn: "৯৯৯-এ কল করুন" })}
          </a>
        </section>

        <ul className={`${card} px-5 py-1`}>
          <Row
            href="/app/wellbeing"
            icon={Smile}
            title={{ en: "How are you feeling?", bn: "আজ কেমন আছেন?" }}
            detail={
              lastCheckIn
                ? {
                    en: `Last check-in ${day(lastCheckIn.occurred_at, "short")}${lastCheckIn.mood ? `, ${moodLabel[lastCheckIn.mood]?.en ?? ""}` : ""}`,
                    bn: `শেষ চেক-ইন ${day(lastCheckIn.occurred_at, "short")}${lastCheckIn.mood ? `, ${moodLabel[lastCheckIn.mood]?.bn ?? ""}` : ""}`,
                  }
                : { en: "Private and optional", bn: "ব্যক্তিগত ও ঐচ্ছিক" }
            }
          />
        </ul>

        {demoAccount && (
          <p className="rounded-field bg-pro-surface/70 px-4 py-2 text-xs leading-relaxed text-pro-muted">
            {t({
              en: "Demo: fictional information only. No diagnosis or emergency response.",
              bn: "ডেমো: শুধু কাল্পনিক তথ্য দিন। রোগ নির্ণয় বা জরুরি সেবা নেই।",
            })}
          </p>
        )}
      </div>
    </div>
  );
}

/* ═══ Pregnancy journey (Jibonrekha) ═══ */

function JourneyCard({
  records,
  dating,
  motherhood,
  suppressed,
  babyDays,
  babyBirth,
  pregnancy,
  declaredStage,
  declaredLoaded,
  onRetry,
  num,
  day,
}: {
  records: Load<Records>;
  dating: Dating | null;
  motherhood: MotherhoodStageResult | null;
  /** Mother-set wallet sensitivity mode: no pregnancy/baby framing at all. */
  suppressed: boolean;
  babyDays: number | null;
  babyBirth: number | null;
  pregnancy?: Pregnancy;
  /** Stage she declared at sign-up; words the no-records state only. */
  declaredStage: string | null;
  /** False until the declared stage read settles: the no-records state
   * waits instead of flashing the wrong framing first. */
  declaredLoaded: boolean;
  onRetry: () => void;
  num: (n: number) => string;
  day: (v: number) => string;
}) {
  const { t } = useLanguage();
  const trimester: Text[] = [
    { en: "First trimester", bn: "প্রথম ত্রৈমাসিক" },
    { en: "Second trimester", bn: "দ্বিতীয় ত্রৈমাসিক" },
    { en: "Third trimester", bn: "তৃতীয় ত্রৈমাসিক" },
  ];
  // Exact class strings already used by this card's states (primary CTA from
  // the start/past-due state, secondary from the error state's retry button).
  const ctaPrimary =
    "inline-flex min-h-11 w-fit items-center gap-2 rounded-field bg-pro-primary px-5 font-semibold text-pro-on-primary hover:bg-pro-primary-hover focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-pro-focus";
  const ctaSecondary =
    "inline-flex min-h-11 w-fit items-center gap-2 rounded-field border border-pro-border bg-pro-elevated px-4 font-semibold text-pro-text focus-visible:outline-3 focus-visible:outline-pro-focus";
  const babyBornCta = (
    <Link href="/app/jibonrekha?open=new-baby" className={ctaPrimary}>
      {t({
        en: "My baby is born — add details",
        bn: "শিশু জন্মেছে — তথ্য লিখুন",
      })}
      <ArrowRight size={16} aria-hidden="true" />
    </Link>
  );
  // Same destination and words, secondary weight: a preterm birth before
  // 36 weeks must still have a transition path from Home.
  const babyBornCtaSecondary = (
    <Link href="/app/jibonrekha?open=new-baby" className={ctaSecondary}>
      {t({
        en: "My baby is born — add details",
        bn: "শিশু জন্মেছে — তথ্য লিখুন",
      })}
      <ArrowRight size={16} aria-hidden="true" />
    </Link>
  );
  const afterBirth =
    (motherhood?.stage === "postpartum_recovery" ||
      motherhood?.stage === "early_motherhood") &&
    motherhood.label !== null &&
    babyDays !== null
      ? motherhood
      : null;
  let body: ReactNode;

  if (records.state === "error") {
    body = (
      <div role="alert" className="grid gap-3">
        <p>
          {t({
            // Load failure means her stage is unknown here: never default
            // to pregnancy framing for an after-birth mother.
            en: "Your records could not load. Nothing was changed.",
            bn: "আপনার রেকর্ড আনা যায়নি। কিছুই বদলায়নি।",
          })}
        </p>
        <button
          type="button"
          onClick={onRetry}
          className="inline-flex min-h-11 w-fit items-center gap-2 rounded-field border border-pro-border bg-pro-elevated px-4 font-semibold text-pro-text focus-visible:outline-3 focus-visible:outline-pro-focus"
        >
          <RotateCw size={15} aria-hidden="true" />
          {t({ en: "Try again", bn: "আবার চেষ্টা করুন" })}
        </button>
      </div>
    );
  } else if (dating === null || (dating.kind === "none" && !declaredLoaded && !suppressed)) {
    body = (
      <div className="grid gap-4">
        <span role="status" className="sr-only">
          {t({ en: "Loading…", bn: "আনা হচ্ছে…" })}
        </span>
        <div aria-hidden="true" className="h-14 w-48 animate-pulse rounded-field bg-pro-surface-2 motion-reduce:animate-none" />
        <div aria-hidden="true" className="h-1.5 animate-pulse rounded-pill bg-pro-surface-2 motion-reduce:animate-none" />
      </div>
    );
  } else if (suppressed) {
    // Least-harm state: every other state of this card assumes a pregnancy
    // or a baby (week counting, due date passed, start a record, after
    // birth), so none of them is safe here. Same shell and the exact class
    // strings of the start/no-date state below; only the words are neutral
    // and the records stay one tap away. Nothing is hidden or removed.
    body = (
      <div className="grid gap-3">
        <p className="font-display text-2xl text-pro-text">
          {t({ en: "Your health records", bn: "আপনার স্বাস্থ্য রেকর্ড" })}
        </p>
        <p className="max-w-[52ch] text-sm leading-relaxed text-pro-muted">
          {t({
            en: "Your records are here when you need them. Nothing has been changed.",
            bn: "দরকার হলে আপনার রেকর্ড এখানেই আছে। কিছুই বদলায়নি।",
          })}
        </p>
        <Link href="/app/jibonrekha" className={ctaPrimary}>
          {t({ en: "Open my records", bn: "আমার রেকর্ড খুলুন" })}
          <ArrowRight size={16} aria-hidden="true" />
        </Link>
      </div>
    );
  } else if (afterBirth && babyDays !== null) {
    // Same shell and same big-number structure as the dated pregnancy state;
    // only the content state changes. Wording follows Jibonrekha's
    // PostpartumHero ("Recovery takes time…") without importing its
    // differently-styled hero into the dashboard.
    const weeks = Math.floor(babyDays / 7);
    const days = babyDays % 7;
    const recovery = afterBirth.stage === "postpartum_recovery";
    body = (
      <div className="grid gap-5">
        <div className="flex flex-wrap items-end justify-between gap-5">
          <div className="flex items-center gap-4">
            <span className="font-display text-6xl leading-none text-pro-text">
              {num(weeks < 1 ? babyDays : weeks)}
            </span>
            <span className="grid">
              <span className="text-lg font-semibold text-pro-text">
                {weeks < 1
                  ? t({
                      en: babyDays === 1 ? "day since birth" : "days since birth",
                      bn: "জন্মের পর দিন",
                    })
                  : t({ en: weeks === 1 ? "week since birth" : "weeks since birth", bn: "জন্মের পর সপ্তাহ" })}
                {weeks >= 1 && days > 0 && (
                  <span className="font-normal text-pro-muted">
                    {" "}
                    + {num(days)}{" "}
                    {t({ en: days === 1 ? "day" : "days", bn: "দিন" })}
                  </span>
                )}
              </span>
              <span className="text-sm text-pro-muted">
                {afterBirth.label ? t(afterBirth.label) : ""}
                {babyBirth !== null && (
                  <>
                    {" "}
                    · {t({ en: "born", bn: "জন্ম" })} {day(babyBirth)}
                  </>
                )}
              </span>
            </span>
          </div>
        </div>
        <p className="max-w-[52ch] text-sm leading-relaxed text-pro-muted">
          {recovery
            ? t({
                en: "Recovery takes time. Rest when you can, and keep your own health notes here alongside your baby's separate record.",
                bn: "সেরে উঠতে সময় লাগে। সুযোগ পেলে বিশ্রাম নিন, আর শিশুর আলাদা নথির পাশে নিজের স্বাস্থ্য নোটও এখানে রাখুন।",
              })
            : t({
                en: "Your baby is growing, and your own health still matters. Keep your notes and your baby's separate record together in Jibonrekha.",
                bn: "শিশু বড় হচ্ছে, আর আপনার নিজের স্বাস্থ্যও জরুরি। নিজের নোট ও শিশুর আলাদা নথি জীবনরেখায় একসঙ্গে রাখুন।",
              })}
        </p>
        <Link href="/app/jibonrekha" className={ctaPrimary}>
          {recovery
            ? t({
                en: "Open recovery & baby records",
                bn: "সেরে ওঠা ও শিশুর রেকর্ড খুলুন",
              })
            : t({
                en: "Open baby & health records",
                bn: "শিশু ও স্বাস্থ্যের রেকর্ড খুলুন",
              })}
          <ArrowRight size={16} aria-hidden="true" />
        </Link>
      </div>
    );
  } else if (dating.kind === "dated") {
    body = (
      <div className="grid gap-5">
        <div className="flex flex-wrap items-end justify-between gap-5">
          <div className="flex items-center gap-4">
            <span className="font-display text-6xl leading-none text-pro-text">
              {num(dating.weeks)}
            </span>
            <span className="grid">
              <span className="text-lg font-semibold text-pro-text">
                {t({ en: "weeks", bn: "সপ্তাহ" })}
                {dating.days > 0 && (
                  <span className="font-normal text-pro-muted">
                    {" "}
                    + {num(dating.days)}{" "}
                    {t({ en: dating.days === 1 ? "day" : "days", bn: "দিন" })}
                  </span>
                )}
              </span>
              <span className="text-sm text-pro-muted">
                {t(trimester[dating.trimester - 1])} ·{" "}
                {t({
                  en: `${dating.weeks} of 40 weeks`,
                  bn: `৪০ সপ্তাহের ${num(dating.weeks)}`,
                })}
              </span>
            </span>
          </div>
        </div>
        <div className="grid gap-1.5">
          <div
            className="h-1.5 overflow-hidden rounded-pill bg-pro-elevated"
            aria-hidden="true"
          >
            <div
              className="h-full rounded-pill bg-pro-primary"
              style={{
                width: `${Math.min(100, ((dating.weeks + dating.days / 7) / 40) * 100)}%`,
              }}
            />
          </div>
          <div className="flex justify-between gap-2 text-xs text-pro-muted">
            <span>{t({ en: "Week 1", bn: "সপ্তাহ ১" })}</span>
            <span>
              {t({ en: "Due", bn: "প্রত্যাশিত" })} {day(dating.due)}
            </span>
            <span>{t({ en: "Week 40", bn: "সপ্তাহ ৪০" })}</span>
          </div>
        </div>
        <p className="text-xs text-pro-muted">
          {t({
            en: "Estimated from the date you saved. Your clinician's dating comes first.",
            bn: "আপনার দেওয়া তারিখ থেকে আনুমানিক। চিকিৎসকের হিসাবই প্রধান।",
          })}
        </p>
        {dating.weeks >= 36 ? babyBornCta : babyBornCtaSecondary}
      </div>
    );
  } else {
    // No records yet, but she declared a stage at sign-up: acknowledge it
    // instead of contradicting her ("Start your pregnancy record" to a
    // mother who said her baby is here). Same shell, classes and CTA
    // patterns; the declared value only chooses the words and the existing
    // new-baby deep link. Suppressed mode never reaches this branch.
    const declaredAfterBirth =
      dating.kind === "none" &&
      (declaredStage === "postpartum" || declaredStage === "postpartum_recovery" ||
        declaredStage === "early_motherhood");
    const declaredPregnant =
      dating.kind === "none" &&
      (declaredStage === "pregnant" || declaredStage === "early_pregnancy" ||
        declaredStage === "pregnancy_continuity" || declaredStage === "birth_preparation");
    const declaredPlanning = dating.kind === "none" && declaredStage === "planning";
    const declaredPrivate = dating.kind === "none" && declaredStage === "prefer_not_to_say";
    const copy = declaredAfterBirth
      ? {
          title: {
            en: "You told us your baby is here",
            bn: "আপনি জানিয়েছেন, আপনার শিশু জন্মেছে",
          },
          cta: { en: "Add baby details", bn: "শিশুর তথ্য যোগ করুন" },
        }
      : dating.kind === "none"
        ? {
            title: declaredPregnant
              ? {
                  en: "You told us you are pregnant",
                  bn: "আপনি জানিয়েছেন, আপনি গর্ভবতী",
                }
              : declaredPlanning
                ? {
                    en: "You told us you are planning a pregnancy",
                    bn: "আপনি জানিয়েছেন, আপনি গর্ভধারণের পরিকল্পনা করছেন",
                  }
                : declaredPrivate
                  ? { en: "Your health records", bn: "আপনার স্বাস্থ্য রেকর্ড" }
                  : {
                      en: "Start your pregnancy record",
                      bn: "গর্ভাবস্থার রেকর্ড শুরু করুন",
                    },
            cta: declaredPrivate
              ? { en: "Open my records", bn: "আমার রেকর্ড খুলুন" }
              : { en: "Create my record", bn: "রেকর্ড তৈরি করুন" },
          }
        : dating.kind === "future-due"
          ? {
              title: {
                en: "Your saved due date is more than 40 weeks away",
                bn: "সংরক্ষিত প্রসবের তারিখ ৪০ সপ্তাহেরও বেশি দূরে",
              },
              cta: { en: "Update my records", bn: "রেকর্ড হালনাগাদ করুন" },
            }
        : dating.kind === "no-date"
          ? {
              title: {
                en: "Add your due date to follow your weeks",
                bn: "সপ্তাহ দেখতে প্রত্যাশিত তারিখ যোগ করুন",
              },
              cta: { en: "Add due date", bn: "তারিখ যোগ করুন" },
            }
          : {
              title: {
                en: "Your saved due date has passed",
                bn: "সংরক্ষিত প্রসবের তারিখ পার হয়েছে",
              },
              cta: { en: "Update my records", bn: "রেকর্ড হালনাগাদ করুন" },
            };
    body = (
      <div className="grid gap-3">
        <p className="font-display text-2xl text-pro-text">{t(copy.title)}</p>
        <p className="max-w-[52ch] text-sm leading-relaxed text-pro-muted">
          {declaredAfterBirth
            ? t({
                en: "Add your baby's birth date so PROHOR can follow your recovery and your baby's visits. What you told us at sign-up is kept.",
                bn: "শিশুর জন্মতারিখ যোগ করুন, যাতে প্রহর আপনার সেরে ওঠা ও শিশুর চেকআপের হিসাব রাখতে পারে। সাইন আপের সময় যা জানিয়েছেন, তা রাখা আছে।",
              })
            : dating.kind === "past-due"
            ? t({
                en: "If your baby has arrived, you can add your baby's own record. Follow your clinician's advice.",
                bn: "শিশু জন্মালে শিশুর আলাদা রেকর্ড যোগ করতে পারেন। চিকিৎসকের পরামর্শ মেনে চলুন।",
              })
            : declaredPlanning
            ? t({
                en: "When you are ready, you can start your record here. Nothing is counted until you add your own dates.",
                bn: "আপনি প্রস্তুত হলে এখান থেকে রেকর্ড শুরু করতে পারেন। নিজের তারিখ না দেওয়া পর্যন্ত কিছুই গোনা হয় না।",
              })
            : declaredPrivate
            ? t({
                en: "Your records are here when you need them. Nothing has been changed.",
                bn: "দরকার হলে আপনার রেকর্ড এখানেই আছে। কিছুই বদলায়নি।",
              })
            : dating.kind === "future-due"
            ? t({
                en: `Your saved due date is ${day(dating.due)}. Week counting starts 40 weeks before that date; if the date is not right, you can correct it in your records.`,
                bn: `সংরক্ষিত প্রসবের তারিখ ${day(dating.due)}। সেই তারিখের ৪০ সপ্তাহ আগে থেকে সপ্তাহ গোনা শুরু হয়; তারিখ ঠিক না থাকলে রেকর্ডে বদলে নিতে পারেন।`,
              })
            : t({
                en: "Add the due date your clinician gave you, or the first day of your last period. PROHOR then shows your week and keeps your notes in one timeline.",
                bn: "চিকিৎসকের দেওয়া প্রত্যাশিত তারিখ বা শেষ মাসিকের প্রথম দিন দিন। প্রহর তখন আপনার সপ্তাহ দেখাবে ও সব তথ্য এক টাইমলাইনে রাখবে।",
              })}
        </p>
        {dating.kind === "past-due" ? (
          <div className="flex flex-wrap gap-3">
            {babyBornCta}
            <Link href="/app/jibonrekha" className={ctaSecondary}>
              {t(copy.cta)}
              <ArrowRight size={16} aria-hidden="true" />
            </Link>
          </div>
        ) : dating.kind === "no-date" ? (
          <div className="flex flex-wrap gap-3">
            <Link href="/app/jibonrekha" className={ctaPrimary}>
              {t(copy.cta)}
              <ArrowRight size={16} aria-hidden="true" />
            </Link>
            {babyBornCtaSecondary}
          </div>
        ) : (
          <Link
            href={declaredAfterBirth ? "/app/jibonrekha?open=new-baby" : "/app/jibonrekha"}
            className={ctaPrimary}
          >
            {t(copy.cta)}
            <ArrowRight size={16} aria-hidden="true" />
          </Link>
        )}
      </div>
    );
  }

  return (
    <section
      aria-labelledby="dash-journey"
      aria-busy={records.state === "loading"}
      className="relative grid gap-5 overflow-hidden rounded-hero border border-pro-border bg-pro-surface p-5 sm:p-6"
    >
      <JourneyArt />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="dash-journey" className="text-sm font-semibold text-pro-text">
          {records.state === "loading" || records.state === "error" || (dating?.kind === "none" && !declaredLoaded && !suppressed)
            ? t({ en: "Your journey", bn: "আপনার যাত্রা" })
            : suppressed
            ? t({ en: "Your records", bn: "আপনার রেকর্ড" })
            : afterBirth ||
                (dating?.kind === "none" &&
                  (declaredStage === "postpartum" ||
                    declaredStage === "postpartum_recovery" ||
                    declaredStage === "early_motherhood"))
              ? t({ en: "Your journey after birth", bn: "জন্মের পরের যাত্রা" })
              : dating?.kind === "none" &&
                  (declaredStage === "planning" || declaredStage === "prefer_not_to_say")
                ? t({ en: "Your journey", bn: "আপনার যাত্রা" })
                : t({ en: "Your pregnancy journey", bn: "আপনার গর্ভকালীন যাত্রা" })}
          {!suppressed && !afterBirth && pregnancy?.label && (
            <span className="font-normal text-pro-muted">
              {" "}
              · {pregnancy.label}
            </span>
          )}
        </h2>
        <Link
          href="/app/jibonrekha"
          className="inline-flex min-h-11 items-center gap-1 text-sm font-semibold text-pro-primary underline underline-offset-4"
        >
          {t({ en: "View journey", bn: "পুরো যাত্রা দেখুন" })}
          <ArrowRight size={14} aria-hidden="true" />
        </Link>
      </div>
      {body}
    </section>
  );
}

/* ═══ Recent records (Jibonrekha), real values only ═══ */

function RecentRecords({
  records,
  onRetry,
  day,
}: {
  records: Load<Records>;
  onRetry: () => void;
  day: (v: string, s?: "medium" | "short") => string;
}) {
  const { t } = useLanguage();
  if (records.state === "loading") {
    // Visible honest loading state in the same card: an sr-only note made
    // the whole section vanish, which read as "nothing saved" (false-empty).
    return (
      <ListCard
        title={{ en: "Latest readings and notes", bn: "সাম্প্রতিক তথ্য ও নোট" }}
        href="/app/jibonrekha"
        action={{ en: "See timeline", bn: "টাইমলাইন দেখুন" }}
      >
        <li className="py-3 text-sm text-pro-muted" role="status" aria-busy="true">
          {t({ en: "Loading your readings and notes…", bn: "আপনার তথ্য ও নোট আনা হচ্ছে…" })}
        </li>
      </ListCard>
    );
  }
  if (records.state === "error") {
    return (
      <p className="text-sm text-pro-muted">
        {t({
          en: "Recent records could not load.",
          bn: "সাম্প্রতিক রেকর্ড আনা যায়নি।",
        })}{" "}
        <button
          type="button"
          onClick={onRetry}
          className="min-h-11 font-semibold text-pro-primary underline"
        >
          {t({ en: "Try again", bn: "আবার চেষ্টা করুন" })}
        </button>
      </p>
    );
  }
  const superseded = new Set(
    records.data.corrections.map((item) => item.old_observation_id),
  );
  const latest = records.data.observations
    .filter((item) => !superseded.has(item.id))
    .slice(0, 3);
  return (
    <ListCard
      title={{ en: "Latest readings and notes", bn: "সাম্প্রতিক তথ্য ও নোট" }}
      href="/app/jibonrekha"
      action={{ en: "See timeline", bn: "টাইমলাইন দেখুন" }}
    >
      {latest.length === 0 ? (
        <li className="py-3 text-sm text-pro-muted">
          {t({
            en: "Nothing saved yet. Your readings and notes will appear here with their date and unit.",
            bn: "এখনও কিছু সংরক্ষিত নেই। আপনার তথ্য ও নোট তারিখ ও এককসহ এখানে দেখাবে।",
          })}
        </li>
      ) : (
        latest.map((item) => (
          <li key={item.id} className="flex items-center gap-3 py-3">
            <span className="grid size-9 shrink-0 place-items-center rounded-pill bg-pro-surface text-pro-primary">
              {item.subject === "baby" ? (
                <Baby size={16} aria-hidden="true" />
              ) : (
                <Activity size={16} aria-hidden="true" />
              )}
            </span>
            <span className="grid min-w-0 flex-1">
              <span className="font-semibold text-pro-text">
                {item.subject === "baby"
                  ? t({ en: "Baby · ", bn: "শিশু · " })
                  : ""}
                {t(
                  measurement[item.kind] ?? {
                    en: item.kind.replaceAll("_", " "),
                    bn: item.kind.replaceAll("_", " "),
                  },
                )}
                {item.kind !== "note" && (
                  <span className="font-normal">
                    {" "}
                    · {item.value} {unitLabel(item.unit)}
                  </span>
                )}
              </span>
              <span className="text-sm text-pro-muted">
                {day(item.observed_at, "short")} ·{" "}
                {item.source === "document_extracted"
                  ? t({
                      en: "from a report you checked",
                      bn: "রিপোর্ট থেকে, আপনি যাচাই করেছেন",
                    })
                  : t({ en: "recorded by you", bn: "আপনি লিখেছেন" })}
              </span>
            </span>
          </li>
        ))
      )}
    </ListCard>
  );
}

/* ═══ Small building blocks ═══ */

function CardHead({
  id,
  title,
  href,
  action,
}: {
  id: string;
  title: Text;
  href: string;
  action: Text;
}) {
  const { t } = useLanguage();
  return (
    <div className="flex items-center justify-between gap-2">
      <h2 id={id} className="font-semibold text-pro-text">
        {t(title)}
      </h2>
      <Link
        href={href}
        className="inline-flex min-h-11 items-center gap-1 text-sm font-semibold text-pro-primary underline underline-offset-4"
      >
        {t(action)}
        <ArrowRight size={14} aria-hidden="true" />
      </Link>
    </div>
  );
}

function ListCard({
  title,
  href,
  action,
  children,
}: {
  title: Text;
  href?: string;
  action?: Text;
  children: ReactNode;
}) {
  const { t } = useLanguage();
  const id = `dash-${title.en.toLowerCase().replace(/[^a-z]+/g, "-")}`;
  return (
    <section aria-labelledby={id} className={`${card} px-5 pb-2 pt-4`}>
      {href && action ? (
        <CardHead id={id} title={title} href={href} action={action} />
      ) : (
        <h2 id={id} className="font-semibold text-pro-text">
          {t(title)}
        </h2>
      )}
      <ul className="mt-1 divide-y divide-pro-border">{children}</ul>
    </section>
  );
}

function Tile({
  href,
  icon: Icon,
  label,
  detail,
}: {
  href: string;
  icon: LucideIcon;
  label: Text;
  detail: Text;
}) {
  const { t } = useLanguage();
  return (
    <li>
      <Link
        href={href}
        className={`${card} group grid h-full min-h-32 content-between gap-4 p-4 transition-[border-color,box-shadow] duration-200 hover:border-pro-primary/50 hover:shadow-pro-3 focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-pro-focus motion-reduce:transition-none`}
      >
        <span className="flex items-start justify-between">
          <span className="grid size-10 place-items-center rounded-field bg-pro-surface text-pro-primary">
            <Icon size={20} strokeWidth={1.75} aria-hidden="true" />
          </span>
          <ArrowRight
            size={17}
            aria-hidden="true"
            className="text-pro-muted transition-transform duration-200 group-hover:translate-x-0.5 group-hover:text-pro-primary motion-reduce:transition-none"
          />
        </span>
        <span className="grid gap-0.5">
          <span className="font-semibold leading-snug text-pro-text">{t(label)}</span>
          <span className="text-sm text-pro-muted">{t(detail)}</span>
        </span>
      </Link>
    </li>
  );
}

/** One place that names every PROHOR module, so each connected page is discoverable from Home. */
const modules: { href: string; name: string; icon: LucideIcon; text: Text }[] = [
  { href: "/app/ask", name: "Barta", icon: MessageCircle, text: { en: "Learn with sources", bn: "সূত্রসহ জানুন" } },
  { href: "/app/bujhi", name: "Bujhi", icon: FolderOpen, text: { en: "Understand reports", bn: "রিপোর্ট বুঝুন" } },
  { href: "/app/jibonrekha", name: "Jibonrekha", icon: Activity, text: { en: "Mother & baby records", bn: "মা ও শিশুর রেকর্ড" } },
  { href: "/app/wellbeing", name: "Shusthota", icon: Smile, text: { en: "Rest, mood, diary", bn: "বিশ্রাম, মন, ডায়েরি" } },
  { href: "/app/poth", name: "Poth", icon: MapPin, text: { en: "Find care", bn: "সেবা খুঁজুন" } },
  { href: "/app/bondhon", name: "Bondhon", icon: HandHeart, text: { en: "Share with consent", bn: "সম্মতিতে শেয়ার" } },
  { href: "/app/safety", name: "Shonket", icon: ShieldCheck, text: { en: "Warning signs", bn: "সতর্কতার লক্ষণ" } },
  { href: "/app/accessibility", name: "Adapt", icon: Accessibility, text: { en: "Your preferences", bn: "আপনার পছন্দ" } },
];

function Modules() {
  const { t } = useLanguage();
  return (
    <section aria-labelledby="dash-modules" className="grid gap-3">
      <h2 id="dash-modules" className="text-lg font-semibold text-pro-text">
        {t({ en: "Everything in PROHOR", bn: "প্রহরের সবকিছু" })}
      </h2>
      <ul className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {modules.map(({ href, name, icon: Icon, text }) => (
          <li key={name}>
            <Link
              href={href}
              className="flex min-h-14 items-center gap-2.5 rounded-field border border-pro-border bg-pro-elevated px-3 py-2 hover:border-pro-primary/50 hover:bg-pro-surface/50 focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-pro-focus"
            >
              <Icon size={17} strokeWidth={1.75} aria-hidden="true" className="shrink-0 text-pro-primary" />
              <span className="grid min-w-0 leading-tight">
                <span lang="en" className="text-sm font-semibold text-pro-text">{name}</span>
                <span className="break-words text-xs text-pro-muted">{t(text)}</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Row({
  href,
  icon: Icon,
  title,
  detail,
}: {
  href: string;
  icon: LucideIcon;
  title: Text;
  detail: Text;
}) {
  const { t } = useLanguage();
  return (
    <li>
      <Link
        href={href}
        className="group -mx-2 flex min-h-16 items-center gap-3 rounded-field px-2 py-2.5 hover:bg-pro-surface/50 focus-visible:outline-3 focus-visible:outline-pro-focus"
      >
        <Icon
          size={19}
          strokeWidth={1.75}
          aria-hidden="true"
          className="shrink-0 text-pro-primary"
        />
        <span className="grid min-w-0 flex-1">
          <span className="font-semibold text-pro-text">{t(title)}</span>
          <span className="text-sm text-pro-muted">{t(detail)}</span>
        </span>
        <ChevronRight
          size={18}
          aria-hidden="true"
          className="shrink-0 text-pro-muted group-hover:text-pro-primary"
        />
      </Link>
    </li>
  );
}

function DateChip({ value, locale }: { value: string; locale: string }) {
  const date = new Date(value);
  const part = (options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat(locale, {
      ...options,
      timeZone: "Asia/Dhaka",
    }).format(date);
  return (
    <span className="grid w-14 shrink-0 justify-items-center rounded-field bg-pro-surface py-1.5 text-pro-primary">
      <span className="font-display text-xl font-semibold leading-none">
        {part({ day: "numeric" })}
      </span>
      <span className="text-xs font-semibold">{part({ month: "short" })}</span>
    </span>
  );
}

/** Original decorative arcs behind the journey card (theme tokens only; carries no meaning). */
function JourneyArt() {
  return (
    <svg viewBox="0 0 200 200" aria-hidden="true" className="pointer-events-none absolute -bottom-16 -right-12 h-56 w-56 opacity-50">
      <circle cx="130" cy="70" r="64" fill="var(--pro-accent)" opacity="0.22" />
      <circle cx="130" cy="70" r="44" fill="none" stroke="var(--pro-primary)" strokeWidth="1.5" opacity="0.25" />
      <circle cx="130" cy="70" r="84" fill="none" stroke="var(--pro-primary)" strokeWidth="1.5" opacity="0.15" />
    </svg>
  );
}

function currentPregnancy(data: Records, today: number | null): Pregnancy | undefined {
  const list = data.pregnancies;
  const pick = (id: string | null) => (id ? list.find((item) => item.id === id) : undefined);
  const covering = today
    ? stageOn(dhakaDateOf(today), {
        pregnancies: list.map((item) => ({ id: item.id, estimated_due_date: item.estimated_due_date ?? null, last_menstrual_period_date: item.last_menstrual_period_date ?? null, status: item.status ?? null, outcome: item.outcome ?? null, ended_on: item.ended_on ?? null })),
        babies: data.babies.map((baby) => ({ id: baby.id, pregnancy_id: baby.pregnancy_id ?? null, birth_date: baby.birth_date ?? null })),
      }).pregnancyId
    : null;
  return pick(covering) ?? list.find((item) => item.estimated_due_date || item.last_menstrual_period_date) ?? list[0];
}
