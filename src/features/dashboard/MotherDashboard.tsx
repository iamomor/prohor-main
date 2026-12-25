"use client";
/**
 * Mother overview (/app), redesigned exactly from the user-supplied
 * prototype (PROHOR_home__redesigned_-_Main.html): hero band + ring, stat
 * cards, mood/water, doctor-visit questions, module cards, safety footer.
 * The prototype's three preview tabs are not implemented — the state
 * (new user / pregnant / after birth) comes from her real records via the
 * same deriveStageOn derivation every module uses, and every value shown
 * is her own saved data or an honest empty state. Sidebar/topbar untouched.
 */
import { useLanguage } from "@/i18n/use-language";
import type { OwnProfile } from "@/lib/auth/access";
import {
  supportRequestSchema,
  type SupportRequest,
} from "@/lib/contracts/bondhon";
import { accountJourney, accountDueDate } from "@/features/jibonrekha/account-journey";
import { careForWeek } from "@/features/jibonrekha/care-guide-data";
import {
  deriveStageOn,
  type StageSensitivity,
} from "@/features/jibonrekha/motherhood-stage";
import { useWallet } from "@/features/adapt/hooks/useWallet";
import { stageOn } from "@/features/jibonrekha/life-stage";
import {
  addHydration,
  getHydration,
  saveWellnessEntry,
} from "@/features/shusthota/api";
import {
  dhakaDateOf,
  dhakaTodayMs,
  visitOnOrAfterDhakaToday,
} from "./dashboard-dates";
import {
  OverviewFooter,
  OverviewHero,
  OverviewModuleCards,
  OverviewQuestions,
  OverviewRoot,
  OverviewRow,
  OverviewStats,
  overviewStyles as styles,
  type OverviewModuleCard,
  type OverviewStat,
  type OverviewText,
} from "./OverviewPrototype";
import {
  useCallback,
  useEffect,
  useState,
  useSyncExternalStore,
} from "react";

/* ── Shapes returned by the existing APIs (read-only here) ── */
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
  babies: { id: string; pregnancy_id?: string | null; label?: string | null; birth_date?: string | null }[];
  observations: Observation[];
  corrections: { old_observation_id: string }[];
  visits?: Visit[];
};
type CheckIn = { id: string; occurred_at: string; mood: string | null };
type Load<T> =
  | { state: "loading" }
  | { state: "error" }
  | { state: "ready"; data: T };
type Text = OverviewText;

const subscribeNever = () => () => {};
const dateOnly = (value: string) =>
  Date.parse(`${value.slice(0, 10)}T00:00:00Z`);
/** One glass in the prototype = the 250 ml quick amount in Shusthota. */
const GLASS_ML = 250;

async function getJson<T>(url: string): Promise<T> {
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

type Dating =
  | { kind: "none" }
  | { kind: "no-date" }
  | { kind: "future-due"; due: number }
  | { kind: "past-due"; due: number }
  | { kind: "dated"; weeks: number; days: number; due: number };

/** Same shared accountJourney dating as Jibonrekha; never invented. */
function datePregnancy(pregnancy: Pregnancy | undefined, today: number): Dating {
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
  if (!journey) return { kind: "future-due", due };
  return { kind: "dated", weeks: journey.weeks, days: journey.days, due };
}

const moodLabel: Record<string, Text> = {
  comfortable: { en: "Good", bn: "ভালো" },
  mixed: { en: "Mixed", bn: "মিশ্র" },
  difficult: { en: "Difficult", bn: "কঠিন" },
  prefer_not_to_say: { en: "Not shared", bn: "বলা হয়নি" },
};
const moodOptions = [
  { value: "comfortable", label: moodLabel.comfortable },
  { value: "mixed", label: moodLabel.mixed },
  { value: "difficult", label: moodLabel.difficult },
] as const;
type MoodValue = (typeof moodOptions)[number]["value"];

const requestLabel: Record<SupportRequest["status"], Text> = {
  submitted: { en: "Care request saved, waiting", bn: "কেয়ার অনুরোধ সংরক্ষিত, অপেক্ষমাণ" },
  delivered: { en: "Care request delivered", bn: "কেয়ার অনুরোধ পৌঁছেছে" },
  acknowledged: { en: "A provider has seen your request", bn: "সেবাদাতা আপনার অনুরোধ দেখেছেন" },
  responded: { en: "A provider responded", bn: "সেবাদাতা উত্তর দিয়েছেন" },
  closed: { en: "Care request closed", bn: "কেয়ার অনুরোধ বন্ধ" },
};

const questionsFor = {
  pregnant: [
    { en: "My legs cramp at night, what can I do?", bn: "রাতে পায়ে টান ধরে, কী করব?" },
    { en: "How long should I take iron tablets?", bn: "আয়রন ট্যাবলেট কতদিন খাব?" },
  ],
  postpartum: [
    { en: "How is my blood pressure?", bn: "আমার রক্তচাপ কেমন আছে?" },
    { en: "How do I hold my baby to breastfeed?", bn: "বাচ্চাকে কীভাবে ধরে দুধ খাওয়াব?" },
  ],
  setup: [
    { en: "Which check-up do I need?", bn: "আমার কোন চেকআপ দরকার?" },
    { en: "Which reports should I take with me?", bn: "কোন রিপোর্ট সাথে নেব?" },
  ],
} satisfies Record<string, Text[]>;

// Last good responses, kept for this tab: coming back paints instantly.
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
  void demoAccount; // The prototype footer carries the experimental note.
  const { t, language } = useLanguage();
  const { lifeStage } = useWallet();
  const [records, setRecords] = useState<Load<Records>>(() =>
    lastRecords ? { state: "ready", data: lastRecords } : { state: "loading" },
  );
  const [wellness, setWellness] = useState<Load<CheckIn[]>>(() =>
    lastCheckIns ? { state: "ready", data: lastCheckIns } : { state: "loading" },
  );
  const [requests, setRequests] = useState<Load<SupportRequest[]>>({ state: "loading" });
  const [birthPlanDone, setBirthPlanDone] = useState<number | null>(null);
  const [declaredStage, setDeclaredStage] = useState<string | null>(
    profile && lastDeclaredStage?.userId === profile.user_id ? lastDeclaredStage.value : null,
  );
  const [declaredLoaded, setDeclaredLoaded] = useState(
    Boolean(profile && lastDeclaredStage?.userId === profile.user_id),
  );
  const [supporterActive, setSupporterActive] = useState<boolean | null>(null);
  const [waterMl, setWaterMl] = useState<number | null>(null);
  const [sleep, setSleep] = useState<{ minutes: number; date: string } | null>(null);
  const [watchLinked, setWatchLinked] = useState<boolean | null>(null);
  const [googleHealth, setGoogleHealth] = useState<
    { connected: boolean; lastSyncAt: string | null } | null
  >(null);
  const [moodOverride, setMoodOverride] = useState<MoodValue | null>(null);
  const [moodBusy, setMoodBusy] = useState(false);
  const [waterBusy, setWaterBusy] = useState(false);
  const [saveError, setSaveError] = useState("");
  const today = useSyncExternalStore(subscribeNever, dhakaTodayMs, () => null);

  const locale = language === "bn" ? "bn-BD" : "en-GB";
  const num = useCallback(
    (value: number) => new Intl.NumberFormat(locale).format(value),
    [locale],
  );
  const day = (value: number | string, style: "medium" | "short" = "medium") =>
    new Intl.DateTimeFormat(locale, {
      ...(style === "short"
        ? { day: "numeric", month: "short" }
        : { dateStyle: "medium" }),
      timeZone: typeof value === "number" ? "UTC" : "Asia/Dhaka",
    }).format(new Date(value));
  const timeOf = (value: string) =>
    new Intl.DateTimeFormat(locale, {
      hour: "numeric",
      minute: "2-digit",
      timeZone: "Asia/Dhaka",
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

  const loadWater = useCallback(() => {
    getHydration("today").then(
      (entries) => setWaterMl(entries.reduce((sum, entry) => sum + entry.amount_ml, 0)),
      () => setWaterMl(null),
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
    getJson<{ drafts?: { module?: unknown; payload?: unknown }[] }>("/api/module-drafts").then(
      (body) => {
        const draft = (body.drafts ?? []).find((item) => item.module === "poth");
        const payload = draft?.payload as
          | { checklist?: unknown; demoSample?: unknown; demoSampleConfirmed?: unknown }
          | undefined;
        if (!payload || (payload.demoSample === true && payload.demoSampleConfirmed !== true)) return;
        if (Array.isArray(payload.checklist) && payload.checklist.length === 8 &&
            payload.checklist.every((tick) => typeof tick === "boolean")) {
          setBirthPlanDone(payload.checklist.filter(Boolean).length);
        }
      },
      () => {},
    );
    getJson<{
      account?: { userId?: unknown; details?: { careStage?: unknown } };
      connections?: { status?: unknown }[];
    }>("/auth/account").then(
      (body) => {
        const value = body.account?.details?.careStage;
        const declared = typeof value === "string" ? value : "";
        setDeclaredStage(declared);
        setDeclaredLoaded(true);
        if (typeof body.account?.userId === "string")
          lastDeclaredStage = { userId: body.account.userId, value: declared };
        setSupporterActive(
          Array.isArray(body.connections)
            ? body.connections.some((item) => item.status === "active")
            : null,
        );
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
    loadWater();
    // Latest sleep from her daily entries / phone metrics (last 14 days).
    const todayMs = dhakaTodayMs();
    const from = dhakaDateOf(todayMs - 13 * 86_400_000);
    const to = dhakaDateOf(todayMs);
    getJson<{
      entries?: { local_date: string; metric: string; value: number }[];
      phoneMetrics?: { local_date: string; metric: string; value: number }[];
    }>(`/api/jibonrekha/daily?from=${from}&to=${to}`).then(
      (body) => {
        const rows = [
          ...(body.entries ?? [])
            .filter((row) => row.metric === "sleep_minutes")
            .map((row) => ({ minutes: row.value, date: row.local_date })),
          ...(body.phoneMetrics ?? [])
            .filter((row) => row.metric === "sleep")
            .map((row) => ({ minutes: row.value, date: row.local_date })),
        ].sort((a, b) => b.date.localeCompare(a.date));
        setSleep(rows[0] ?? null);
      },
      () => setSleep(null),
    );
    getJson<{ configured?: boolean; connection?: { state?: string } | null }>(
      "/api/jibonrekha/phone-sync",
    ).then(
      (body) => setWatchLinked(body.connection?.state === "linked"),
      () => setWatchLinked(null),
    );
    getJson<{
      configured?: boolean;
      connection?: { last_sync_at?: string | null } | null;
    }>("/api/google-health/connection").then(
      (body) =>
        setGoogleHealth({
          connected: Boolean(body.connection),
          lastSyncAt: body.connection?.last_sync_at ?? null,
        }),
      () => setGoogleHealth(null),
    );
  }, [loadWater]);

  useEffect(() => {
    void Promise.resolve().then(() => {
      loadRecords();
      loadRest();
    });
  }, [loadRecords, loadRest]);

  /* ── Stage derivation: identical inputs to the previous dashboard ── */
  const pregnancy = records.state === "ready" ? currentPregnancy(records.data, today) : undefined;
  const dating =
    records.state === "ready" && today !== null ? datePregnancy(pregnancy, today) : null;
  const stageSensitivity: StageSensitivity | null =
    lifeStage === "after_loss" || lifeStage === "baby_in_hospital" ? lifeStage : null;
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
  const stageSuppressed = stageSensitivity !== null || Boolean(motherhood?.suppressed);
  const latestBaby =
    records.state === "ready" && today !== null
      ? [...records.data.babies]
          .filter((baby) => baby.birth_date && dateOnly(baby.birth_date) <= today)
          .sort((a, b) => dateOnly(b.birth_date!) - dateOnly(a.birth_date!))[0]
      : undefined;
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
  const afterBirth =
    !stageSuppressed &&
    (motherhood?.stage === "postpartum_recovery" || motherhood?.stage === "early_motherhood") &&
    babyDays !== null;

  const lastCheckIn =
    wellness.state === "ready"
      ? [...wellness.data].sort((a, b) => b.occurred_at.localeCompare(a.occurred_at))[0]
      : undefined;
  const todayMood: MoodValue | null =
    moodOverride ??
    (wellness.state === "ready" && today !== null
      ? (([...wellness.data]
          .sort((a, b) => b.occurred_at.localeCompare(a.occurred_at))
          .find(
            (entry) =>
              entry.mood &&
              dhakaDateOf(Date.parse(entry.occurred_at)) === dhakaDateOf(today),
          )?.mood as MoodValue | undefined) ?? null)
      : null);
  const latestRequest =
    requests.state === "ready"
      ? [...requests.data].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0]
      : undefined;
  const nextVisit =
    records.state === "ready" && today !== null
      ? (records.data.visits ?? [])
          .filter((visit) => visitOnOrAfterDhakaToday(visit.occurred_at, today))
          .sort((a, b) => a.occurred_at.localeCompare(b.occurred_at))[0]
      : undefined;

  /* ── Real latest readings for the stat cards ── */
  const observations =
    records.state === "ready"
      ? records.data.observations.filter(
          (item) =>
            item.subject === "mother" &&
            !records.data.corrections.some((c) => c.old_observation_id === item.id),
        )
      : [];
  const latestOf = (kind: string) =>
    observations
      .filter((item) => item.kind === kind)
      .sort((a, b) => b.observed_at.localeCompare(a.observed_at))[0];
  const systolic = latestOf("systolic_blood_pressure");
  const diastolic = systolic
    ? observations.find(
        (item) =>
          item.kind === "diastolic_blood_pressure" &&
          item.observed_at === systolic.observed_at,
      )
    : undefined;
  const weight = latestOf("weight");
  const writeIf = { en: "Write it if you like", bn: "চাইলে লিখুন" };
  const bpStat = (withDate: boolean): OverviewStat => ({
    label: t(
      withDate && systolic
        ? { en: `Blood pressure, ${day(systolic.observed_at, "short")}`, bn: `রক্তচাপ, ${day(systolic.observed_at, "short")}` }
        : { en: "Blood pressure", bn: "রক্তচাপ" },
    ),
    value: systolic
      ? diastolic
        ? `${num(Number(systolic.value))}/${num(Number(diastolic.value))}`
        : num(Number(systolic.value))
      : "—",
    note: systolic
      ? diastolic
        ? t(
            systolic.source === "document_extracted"
              ? { en: "From a report you checked", bn: "রিপোর্ট থেকে, আপনি যাচাই করেছেন" }
              : { en: "Written by you", bn: "আপনার লেখা" },
          )
        : t({ en: "Top number only", bn: "শুধু উপরের সংখ্যা" })
      : t(writeIf),
    href: "/app/jibonrekha",
  });
  const weightStat: OverviewStat = {
    label: t({ en: "Weight", bn: "ওজন" }),
    value: weight ? `${num(Number(weight.value))} ${weight.unit ?? "kg"}` : "—",
    note: weight ? day(weight.observed_at, "short") : t(writeIf),
    href: "/app/jibonrekha",
  };
  const sleepStat: OverviewStat = {
    label: t({ en: "Sleep", bn: "ঘুম" }),
    value: sleep
      ? t({
          en: `${Math.floor(sleep.minutes / 60)}h ${sleep.minutes % 60}m`,
          bn: `${num(Math.floor(sleep.minutes / 60))} ঘণ্টা ${num(sleep.minutes % 60)} মি.`,
        })
      : "—",
    note: sleep ? day(sleep.date, "short") : t(writeIf),
    href: "/app/jibonrekha",
  };
  const watchStat: OverviewStat = {
    label: t({ en: "Smartwatch", bn: "স্মার্টওয়াচ" }),
    value:
      watchLinked === null
        ? "—"
        : watchLinked
          ? t({ en: "Connected", bn: "যুক্ত" })
          : "—",
    note: nextVisit
      ? t({
          en: `Next check-up ${day(nextVisit.occurred_at, "short")}`,
          bn: `পরের চেকআপ ${day(nextVisit.occurred_at, "short")}`,
        })
      : watchLinked
        ? t({ en: "See your current pulse", bn: "চলতি নাড়ি দেখুন" })
        : t({ en: "Open to connect", bn: "যুক্ত করতে খুলুন" }),
    href: "/app/jibonrekha",
  };

  async function pickMood(value: MoodValue) {
    if (moodBusy || value === todayMood) return;
    setMoodBusy(true);
    setSaveError("");
    try {
      await saveWellnessEntry({ mood: value });
      setMoodOverride(value);
    } catch {
      setSaveError(
        t({
          en: "Your mood could not be saved. Try again.",
          bn: "অনুভূতি সংরক্ষণ করা যায়নি। আবার চেষ্টা করুন।",
        }),
      );
    } finally {
      setMoodBusy(false);
    }
  }

  async function drink() {
    if (waterBusy) return;
    setWaterBusy(true);
    setSaveError("");
    try {
      await addHydration(GLASS_ML);
      setWaterMl((previous) => (previous ?? 0) + GLASS_ML);
      loadWater();
    } catch {
      setSaveError(
        t({
          en: "The glass could not be saved. Try again.",
          bn: "গ্লাসটি সংরক্ষণ করা যায়নি। আবার চেষ্টা করুন।",
        }),
      );
    } finally {
      setWaterBusy(false);
    }
  }

  const moodWater = (
    <div className={`${styles.card} ${styles.moodCard}`}>
      <h2>{t({ en: "How are you today?", bn: "আজ কেমন আছেন?" })}</h2>
      <div className={styles.moodPills}>
        {moodOptions.map((option) => (
          <button
            key={option.value}
            type="button"
            className={styles.pill}
            aria-pressed={todayMood === option.value}
            disabled={moodBusy}
            onClick={() => void pickMood(option.value)}
          >
            {t(option.label)}
          </button>
        ))}
      </div>
      <p className={styles.water}>
        {t({ en: "Water: ", bn: "পানি: " })}
        <b>
          {waterMl === null
            ? "—"
            : new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(
                waterMl / GLASS_ML,
              )}
        </b>{" "}
        {t({ en: "glasses", bn: "গ্লাস" })}{" "}
        <button type="button" className={styles.pill} disabled={waterBusy} onClick={() => void drink()}>
          + {num(1)}
        </button>
      </p>
      {saveError && (
        <p role="alert" className={styles.statusError}>
          {saveError}
        </p>
      )}
    </div>
  );

  /* ── Hero + stats + cards per real state ── */
  let hero: React.ReactNode;
  let stats: OverviewStat[];
  let cards: OverviewModuleCard[];
  let questions: Text[];

  const bujhiCard: OverviewModuleCard = {
    mod: "Bujhi",
    main: t({ en: "Understand a report", bn: "রিপোর্ট বুঝুন" }),
    note: t({ en: "Add it, check it, save it", bn: "যোগ করুন, মিলিয়ে সেভ করুন" }),
    href: "/app/bujhi",
  };

  if (records.state === "error") {
    hero = (
      <OverviewHero
        title={t({ en: "Your records could not load", bn: "আপনার রেকর্ড আনা যায়নি" })}
        sub={t({ en: "Nothing was changed.", bn: "কিছুই বদলায়নি।" })}
        cta={{ label: t({ en: "Try again", bn: "আবার চেষ্টা করুন" }), onClick: loadRecords }}
        ringNum="—"
        ringUnit=""
        ringPct={0}
      />
    );
    stats = [bpStat(false), weightStat, sleepStat, watchStat];
    cards = [bujhiCard];
    questions = questionsFor.setup;
  } else if (dating === null || (dating.kind === "none" && !declaredLoaded && !stageSuppressed)) {
    hero = (
      <OverviewHero
        title={t({ en: "Loading…", bn: "আনা হচ্ছে…" })}
        sub={t({ en: "Loading your readings and notes…", bn: "আপনার রিডিং ও নোট আনা হচ্ছে…" })}
        ringNum="—"
        ringUnit=""
        ringPct={0}
      />
    );
    stats = [bpStat(false), weightStat, sleepStat, watchStat];
    cards = [bujhiCard];
    questions = questionsFor.setup;
  } else if (stageSuppressed) {
    hero = (
      <OverviewHero
        title={t({ en: "Your health records", bn: "আপনার স্বাস্থ্য রেকর্ড" })}
        sub={t({
          en: "Your records are here when you need them. Nothing has been changed.",
          bn: "দরকার হলে আপনার রেকর্ড এখানেই আছে। কিছুই বদলায়নি।",
        })}
        cta={{ label: t({ en: "Open my records", bn: "আমার রেকর্ড খুলুন" }), href: "/app/jibonrekha" }}
        ringNum="—"
        ringUnit=""
        ringPct={0}
      />
    );
    stats = [bpStat(false), weightStat, sleepStat, watchStat];
    cards = [
      { mod: "Barta", main: t({ en: "Ask your first question", bn: "প্রথম প্রশ্ন করুন" }), note: t({ en: "Answers with sources", bn: "উৎসসহ উত্তর" }), href: "/app/ask" },
      { mod: "Poth", main: t({ en: "Find care near you", bn: "কাছের সেবা খুঁজুন" }), note: t({ en: "Prepare before you go", bn: "যাওয়ার আগে প্রস্তুতি" }), href: "/app/poth" },
      { mod: "Adapt", main: t({ en: "Make it yours", bn: "নিজের মতো সাজান" }), note: t({ en: "Language, larger text, read aloud", bn: "ভাষা, বড় লেখা, পড়ে শোনানো" }), href: "/app/accessibility" },
    ];
    questions = questionsFor.setup;
  } else if (afterBirth && babyDays !== null) {
    const babyName = latestBaby?.label?.trim();
    hero = (
      <OverviewHero
        title={
          babyName
            ? t({
                en: `${babyName}, baby is ${babyDays} days old`,
                bn: `${babyName}, বাচ্চার বয়স ${num(babyDays)} দিন`,
              })
            : t({
                en: `Your baby is ${babyDays} days old`,
                bn: `বাচ্চার বয়স ${num(babyDays)} দিন`,
              })
        }
        sub={t({
          en: "Rest. Your feelings matter too.",
          bn: "বিশ্রাম নিন। আপনার অনুভূতিও গুরুত্বপূর্ণ।",
        })}
        cta={{
          label: t({ en: "Your and your baby's records", bn: "আপনার ও শিশুর রেকর্ড" }),
          href: "/app/jibonrekha",
        }}
        ringNum={num(babyDays)}
        ringUnit={t({ en: "days", bn: "দিন" })}
        ringPct={(babyDays / 42) * 100}
      />
    );
    stats = [
      bpStat(true),
      {
        label: t({ en: "Last feeling", bn: "শেষ অনুভূতি" }),
        value: lastCheckIn?.mood ? t(moodLabel[lastCheckIn.mood] ?? { en: lastCheckIn.mood, bn: lastCheckIn.mood }) : "—",
        note: lastCheckIn ? day(lastCheckIn.occurred_at, "short") : t(writeIf),
        href: "/app/shusthota",
      },
      {
        label: t({ en: "Next check-up", bn: "পরের চেকআপ" }),
        value: nextVisit ? day(nextVisit.occurred_at, "short") : "—",
        note: nextVisit
          ? nextVisit.place_note || t({ en: "Visit you saved", bn: "আপনার সংরক্ষিত চেকআপ" })
          : t({ en: "Add a visit", bn: "ভিজিট যোগ করুন" }),
        href: "/app/jibonrekha",
      },
    ];
    cards = [
      latestRequest
        ? {
            mod: "Poth",
            main: t(requestLabel[latestRequest.status]),
            note: day(latestRequest.updatedAt, "short"),
            href: `/app/care/status?id=${encodeURIComponent(latestRequest.id)}`,
          }
        : {
            mod: "Poth",
            main: t({ en: "Find care near you", bn: "কাছের সেবা খুঁজুন" }),
            note: t({ en: "Prepare before you go", bn: "যাওয়ার আগে প্রস্তুতি" }),
            href: "/app/poth",
          },
      bujhiCard,
      {
        mod: "Shusthota",
        main: t({ en: "Write today's diary", bn: "আজকের ডায়েরি লিখুন" }),
        note: t({ en: "Only for you", bn: "শুধু আপনার জন্য" }),
        href: "/app/shusthota",
      },
    ];
    questions = questionsFor.postpartum;
  } else if (dating.kind === "dated" || dating.kind === "past-due") {
    const pastDue = dating.kind === "past-due";
    const week = pastDue ? 40 : dating.weeks;
    const topic = pastDue
      ? null
      : careForWeek(Math.min(41, Math.max(1, week)))[0];
    hero = (
      <OverviewHero
        title={
          pastDue
            ? t({ en: "Your saved due date has passed", bn: "সংরক্ষিত প্রসবের তারিখ পার হয়েছে" })
            : t({
                en: `Your pregnancy, week ${week}`,
                bn: `আপনার গর্ভাবস্থা, সপ্তাহ ${num(week)}`,
              })
        }
        sub={
          pastDue
            ? t({
                en: "If your baby has arrived, you can add your baby's own record. Follow your clinician's advice.",
                bn: "শিশু জন্মালে শিশুর আলাদা রেকর্ড যোগ করতে পারেন। চিকিৎসকের পরামর্শ মেনে চলুন।",
              })
            : topic
              ? t({
                  en: `This week's topic: ${topic.titleEn}.`,
                  bn: `এই সপ্তাহের আলোচনা: ${topic.title}।`,
                })
              : t({
                  en: `Due ${day(dating.due)}. Estimated from the date you saved.`,
                  bn: `প্রত্যাশিত ${day(dating.due)}। আপনার দেওয়া তারিখ থেকে আনুমানিক।`,
                })
        }
        cta={
          pastDue
            ? {
                label: t({ en: "My baby is born — add details", bn: "শিশু জন্মেছে — তথ্য লিখুন" }),
                href: "/app/jibonrekha?open=new-baby",
              }
            : {
                label: t({ en: "Full care guide", bn: "পুরো যত্নের গাইড" }),
                href: "/app/jibonrekha",
              }
        }
        secondaryCta={
          pastDue
            ? { label: t({ en: "Update my records", bn: "রেকর্ড হালনাগাদ করুন" }), href: "/app/jibonrekha" }
            : week >= 36
              ? {
                  label: t({ en: "My baby is born — add details", bn: "শিশু জন্মেছে — তথ্য লিখুন" }),
                  href: "/app/jibonrekha?open=new-baby",
                }
              : undefined
        }
        ringNum={pastDue ? `${num(40)}+` : num(week)}
        ringUnit={t({ en: "of 40 weeks", bn: "৪০ সপ্তাহের" })}
        ringPct={(week / 40) * 100}
      />
    );
    stats = [bpStat(false), weightStat, sleepStat, watchStat];
    cards = [
      {
        mod: "Jibonrekha",
        main:
          googleHealth === null
            ? "Google Health"
            : googleHealth.connected
              ? t({ en: "Google Health connected", bn: "Google Health যুক্ত" })
              : t({ en: "Connect Google Health", bn: "Google Health যুক্ত করুন" }),
        note:
          googleHealth?.connected && googleHealth.lastSyncAt
            ? t({
                en: `Last sync ${day(googleHealth.lastSyncAt, "short")} ${timeOf(googleHealth.lastSyncAt)}`,
                bn: `শেষ সিঙ্ক ${day(googleHealth.lastSyncAt, "short")} ${timeOf(googleHealth.lastSyncAt)}`,
              })
            : googleHealth === null
              ? t({ en: "Status unavailable", bn: "অবস্থা জানা যায়নি" })
              : t({ en: "Connect if you like", bn: "চাইলে যুক্ত করুন" }),
        href: "/app/jibonrekha",
      },
      bujhiCard,
      motherhood?.stage === "birth_preparation"
        ? {
            mod: "Poth",
            main: t({ en: "Birth preparation plan", bn: "জন্মের প্রস্তুতির পরিকল্পনা" }),
            note:
              birthPlanDone !== null
                ? t({
                    en: `${birthPlanDone} of 8 checklist steps done`,
                    bn: `চেকলিস্টের ${num(8)} ধাপের ${num(birthPlanDone)}টি শেষ`,
                  })
                : t({ en: "Birth place, transport and bag", bn: "প্রসবের জায়গা, যাতায়াত ও ব্যাগ" }),
            href: "/app/poth",
          }
        : {
            mod: "Bondhon",
            main: t({ en: "Connect someone close", bn: "কাছের মানুষকে যুক্ত করুন" }),
            note: latestRequest
              ? t(requestLabel[latestRequest.status])
              : t({ en: "You decide what they see", bn: "কী দেখবে আপনি ঠিক করবেন" }),
            href: "/app/bondhon",
          },
    ];
    questions = questionsFor.pregnant;
  } else {
    // New user / setup: no covering pregnancy or birth record yet. The
    // declared stage only chooses honest words; steps count real data.
    const declaredAfterBirth =
      declaredStage === "postpartum" ||
      declaredStage === "postpartum_recovery" ||
      declaredStage === "early_motherhood";
    const declaredPregnant =
      declaredStage === "pregnant" ||
      declaredStage === "early_pregnancy" ||
      declaredStage === "pregnancy_continuity" ||
      declaredStage === "birth_preparation";
    const step1 = Boolean(declaredStage) || Boolean(pregnancy) || Boolean(latestBaby);
    const step2 = observations.length > 0 || (wellness.state === "ready" && wellness.data.length > 0);
    const step3 = supporterActive === true;
    const stepsDone = [step1, step2, step3].filter(Boolean).length;
    hero = (
      <OverviewHero
        title={
          declaredAfterBirth
            ? t({ en: "You told us your baby is here", bn: "আপনি জানিয়েছেন, আপনার শিশু জন্মেছে" })
            : declaredPregnant
              ? t({ en: "You told us you are pregnant", bn: "আপনি জানিয়েছেন, আপনি গর্ভবতী" })
              : dating.kind === "no-date"
                ? t({ en: "Add your due date to follow your weeks", bn: "সপ্তাহ দেখতে প্রত্যাশিত তারিখ যোগ করুন" })
                : dating.kind === "future-due"
                  ? t({ en: "Your saved due date is more than 40 weeks away", bn: "সংরক্ষিত প্রসবের তারিখ ৪০ সপ্তাহেরও বেশি দূরে" })
                  : t({ en: "Welcome to PROHOR", bn: "প্রহরে স্বাগতম" })
        }
        sub={
          declaredAfterBirth
            ? t({
                en: "Add your baby's birth date so PROHOR can follow your recovery and your baby's visits.",
                bn: "শিশুর জন্মতারিখ যোগ করুন, যাতে প্রহর আপনার সেরে ওঠা ও শিশুর চেকআপের হিসাব রাখতে পারে।",
              })
            : declaredPregnant || dating.kind === "no-date"
              ? t({
                  en: "Add the due date your clinician gave you, or the first day of your last period.",
                  bn: "চিকিৎসকের দেওয়া প্রত্যাশিত তারিখ বা শেষ মাসিকের প্রথম দিন দিন।",
                })
              : dating.kind === "future-due"
                ? t({
                    en: `Your saved due date is ${day(dating.due)}. Week counting starts 40 weeks before that date.`,
                    bn: `সংরক্ষিত প্রসবের তারিখ ${day(dating.due)}। সেই তারিখের ৪০ সপ্তাহ আগে থেকে সপ্তাহ গোনা শুরু হয়।`,
                  })
                : t({
                    en: "Tell us where you are, and your overview will arrange itself around you.",
                    bn: "আপনি কোন অবস্থায় আছেন জানালে ওভারভিউ সেই অনুযায়ী সাজবে।",
                  })
        }
        cta={
          declaredAfterBirth
            ? { label: t({ en: "Add baby details", bn: "শিশুর তথ্য যোগ করুন" }), href: "/app/jibonrekha?open=new-baby" }
            : declaredPregnant || dating.kind !== "none"
              ? { label: t({ en: "Add my dates", bn: "আমার তারিখ যোগ করুন" }), href: "/app/jibonrekha" }
              : { label: t({ en: "Tell us where you are", bn: "আমার অবস্থা জানান" }), href: "/app/account" }
        }
        ringNum={`${num(stepsDone)}/${num(3)}`}
        ringUnit={t({ en: "steps done", bn: "ধাপ হয়েছে" })}
        ringPct={(stepsDone / 3) * 100}
      />
    );
    stats = [
      {
        label: t({ en: "Step 1", bn: "ধাপ ১" }),
        value: t({ en: "Where you are", bn: "অবস্থা" }),
        note: step1
          ? t({ en: "Done", bn: "হয়েছে" })
          : t({ en: "Pregnant, after birth, or other", bn: "গর্ভবতী, প্রসবের পর বা অন্য" }),
        href: "/app/account",
      },
      {
        label: t({ en: "Step 2", bn: "ধাপ ২" }),
        value: t({ en: "First information", bn: "প্রথম তথ্য" }),
        note: step2
          ? t({ en: "Done", bn: "হয়েছে" })
          : t({ en: "Blood pressure, weight or sleep", bn: "রক্তচাপ, ওজন বা ঘুম" }),
        href: "/app/jibonrekha",
      },
      {
        label: t({ en: "Step 3", bn: "ধাপ ৩" }),
        value: t({ en: "Supporter", bn: "সহায়ক" }),
        note: step3
          ? t({ en: "Done", bn: "হয়েছে" })
          : t({ en: "Connect someone if you like", bn: "চাইলে কাউকে যুক্ত করুন" }),
        href: "/app/bondhon",
      },
    ];
    cards = [
      { mod: "Barta", main: t({ en: "Ask your first question", bn: "প্রথম প্রশ্ন করুন" }), note: t({ en: "Answers with sources", bn: "উৎসসহ উত্তর" }), href: "/app/ask" },
      { mod: "Poth", main: t({ en: "Find care near you", bn: "কাছের সেবা খুঁজুন" }), note: t({ en: "Prepare before you go", bn: "যাওয়ার আগে প্রস্তুতি" }), href: "/app/poth" },
      { mod: "Adapt", main: t({ en: "Make it yours", bn: "নিজের মতো সাজান" }), note: t({ en: "Language, larger text, read aloud", bn: "ভাষা, বড় লেখা, পড়ে শোনানো" }), href: "/app/accessibility" },
    ];
    questions = questionsFor.setup;
  }

  return (
    <OverviewRoot>
      {hero}
      <OverviewStats stats={stats} />
      <OverviewRow>
        {moodWater}
        <OverviewQuestions questions={questions} />
        <OverviewModuleCards cards={cards} />
      </OverviewRow>
      <OverviewFooter safetyHref="/app/safety" />
    </OverviewRoot>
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
