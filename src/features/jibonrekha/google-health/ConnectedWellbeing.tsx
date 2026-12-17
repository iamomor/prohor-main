"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Activity, ArrowUpRight, Dumbbell, Flame, Footprints, HeartPulse, Moon, RefreshCw, Scale } from "lucide-react";
import { Watch, Check } from "../studio/PrototypeIcons";
import { useL } from "../use-l";
import { ui } from "../jibonrekha-ui";
import type { SleepDay } from "./sleep";
import { DailyBars } from "./TrendBars";
import { localDateIn } from "../day-status";
import { Switch } from "@/components/ui/switch";
import { Checkbox } from "@/components/ui/checkbox";
import * as PrototypeIcons from "../studio/PrototypeIcons";
import { ReadAloudButton } from "@/features/adapt";
import { GoogleHealthHeader } from "./GoogleHealthDrawer";

type Connection = { granted_scopes: string[]; last_sync_at: string | null };

async function api(path: string, init?: RequestInit) {
    const response = await fetch(`/api/google-health/${path}`, { cache: "no-store", ...init });
    if (!response.ok) throw Object.assign(new Error("Google Health request failed"), { status: response.status });
    return response.json();
}

type Extra = {
    resting: { date: string; bpm: number }[];
    hrv: { date: string; averageMs?: number; deepSleepRmssdMs?: number }[];
    exercise: { date: string; minutes: number; sessions: { type: string; minutes: number; start: string; end: string }[] }[];
    energy: { date: string; activeKcal: number }[];
    latestHeart: { date: string; bpm: number; measuredAt: string } | null;
};
const emptyExtra: Extra = { resting: [], hrv: [], exercise: [], energy: [], latestHeart: null };

const outcomes: Record<string, [string, string]> = {
    connected: ["Google Health was verified and the initial import finished.", "Google Health যাচাই হয়েছে এবং প্রথম আমদানি শেষ হয়েছে।"],
    "connected-import-pending": ["Google Health was verified. The initial import did not finish. Try Sync now.", "Google Health যাচাই হয়েছে। প্রথম আমদানি শেষ হয়নি। এখন সিঙ্ক করুন।"],
    "connected-import-partial": ["Google Health was verified. Some categories could not be imported.", "Google Health যাচাই হয়েছে। কিছু বিভাগের তথ্য আমদানি করা যায়নি।"],
    "connected-partial-consent": ["Import finished for the permissions you granted.", "আপনি যে অনুমতি দিয়েছেন তার তথ্য আমদানি শেষ হয়েছে।"],
    "connected-partial-consent-pending": ["Google Health was verified with limited permissions. The initial import did not finish.", "সীমিত অনুমতিতে Google Health যাচাই হয়েছে। প্রথম আমদানি শেষ হয়নি।"],
    "profile-required": ["Open the Google Health mobile app and sign in with the same Google Account to create a profile. If you use a legacy Fitbit account, move it to your Google Account first. Then return here and connect again.", "Google Health মোবাইল অ্যাপে একই Google অ্যাকাউন্ট দিয়ে সাইন ইন করে প্রোফাইল তৈরি করুন। পুরোনো Fitbit অ্যাকাউন্ট থাকলে আগে সেটি Google অ্যাকাউন্টে স্থানান্তর করুন। তারপর এখানে ফিরে আবার সংযোগ করুন।"],
    "permission-required": ["No selected measurement permission was granted. Choose which measurements to share and try again.", "নির্বাচিত কোনো তথ্যের অনুমতি দেওয়া হয়নি। কোন তথ্য শেয়ার করবেন বেছে নিয়ে আবার চেষ্টা করুন।"],
    "refresh-required": ["Google did not grant offline access. Try connecting again and complete the consent screen.", "Google অফলাইন অ্যাক্সেস দেয়নি। আবার সংযোগ করে সম্মতির ধাপটি সম্পন্ন করুন।"],
    "authorization-required": ["Google Health access has expired or was revoked. Connect again to resume syncing.", "Google Health-এর অনুমতির মেয়াদ শেষ হয়েছে বা তা প্রত্যাহার করা হয়েছে। আবার সংযোগ করে সিঙ্ক চালু করুন।"],
    "session-expired": ["Your PROHOR session expired. Sign in and start a new connection.", "প্রহরের সেশনের মেয়াদ শেষ হয়েছে। সাইন ইন করে নতুন সংযোগ শুরু করুন।"],
    expired: ["This authorization request expired or was already used. Start a new connection.", "অনুমতির অনুরোধটির মেয়াদ শেষ হয়েছে বা আগে ব্যবহার করা হয়েছে। নতুন সংযোগ শুরু করুন।"],
    cancelled: ["Google authorization was cancelled.", "Google-এর অনুমতি বাতিল হয়েছে।"],
    configuration: ["Google rejected the app configuration. Contact PROHOR support.", "Google অ্যাপের কনফিগারেশন প্রত্যাখ্যান করেছে। প্রহরের সহায়তা দলের সঙ্গে যোগাযোগ করুন।"],
    unavailable: ["Google Health could not complete the connection. Try again.", "Google Health সংযোগ সম্পন্ন করতে পারেনি। আবার চেষ্টা করুন।"],
    "too-many-attempts": ["Several connection attempts are already open. Wait about 10 minutes, then try again.", "কয়েকটি সংযোগের চেষ্টা এখনও খোলা আছে। প্রায় ১০ মিনিট অপেক্ষা করে আবার চেষ্টা করুন।"],
    "rate-limited": ["Google Health asked PROHOR to slow down. Your earlier imports are kept; try Sync now again later.", "Google Health প্রহরকে একটু থামতে বলেছে। আগের আমদানি রাখা আছে; কিছুক্ষণ পরে আবার সিঙ্ক করুন।"],
    browser: ["Open PROHOR in your regular browser and try connecting again.", "প্রহর আপনার নিয়মিত ব্রাউজারে খুলে আবার সংযোগ করার চেষ্টা করুন।"],
};

export function ConnectedWellbeing({ automatic, initialResult, onConnectionLabel, beforeAuthorize, permissionRequest = 0 }: {
    automatic: boolean;
    initialResult?: string;
    onConnectionLabel?: (label: string) => void;
    beforeAuthorize?: () => Promise<boolean>;
    permissionRequest?: number;
}) {
    const t = useL();
    const id = useId();
    const [connection, setConnection] = useState<Connection | null>();
    const [consent, setConsent] = useState(false);
    const [allowSleep, setAllowSleep] = useState(true);
    const [allowSteps, setAllowSteps] = useState(true);
    const [allowHeart, setAllowHeart] = useState(false);
    const [manage, setManage] = useState(Boolean(beforeAuthorize || permissionRequest));
    const [reconnect, setReconnect] = useState(false);
    const [asTable, setAsTable] = useState(false);
    const [range, setRange] = useState("7");
    const [days, setDays] = useState<SleepDay[] | null>(null);
    const [stepDays, setStepDays] = useState<{ date: string; steps?: number; activeMinutes?: number }[]>([]);
    const [heartDays, setHeartDays] = useState<{ date: string; average: number; min?: number; max?: number }[]>([]);
    const [weightDays, setWeightDays] = useState<{ date: string; kilograms: number; measuredAt: string }[]>([]);
    const [extra, setExtra] = useState<Extra>(emptyExtra);
    const [revision, refresh] = useState(0);
    const [busy, setBusy] = useState(false);
    const [message, setMessage] = useState(initialResult && Object.hasOwn(outcomes, initialResult) ? initialResult : "");
    const [confirm, setConfirm] = useState<"disconnect" | "delete" | null>(null);
    const [openedAt] = useState(() => Date.now());
    const [working, setWorking] = useState<"connect" | "sync" | "disconnect" | "delete" | null>(null);
    const authorization = useRef<AbortController | null>(null);
    const confirmRef = useRef<HTMLDivElement>(null);
    const confirmOpener = useRef<HTMLElement | null>(null);
    const management = useRef<HTMLDetailsElement>(null);
    const permissionForm = useRef<HTMLFormElement>(null);
    useEffect(() => {
        if (!permissionRequest) return;
        let cancelled = false;
        void Promise.resolve().then(() => {
            if (cancelled) return;
            setManage(true);
            requestAnimationFrame(() => { if (!cancelled) permissionForm.current?.focus(); });
        });
        return () => { cancelled = true; };
    }, [permissionRequest]);
    const permissionOpener = useRef<HTMLElement | null>(null);
    useEffect(() => () => authorization.current?.abort(), []);
    // The confirmation takes focus when it opens and gives it back when it closes.
    useEffect(() => {
        if (confirm) confirmRef.current?.focus();
        else if (confirmOpener.current) { confirmOpener.current.focus(); confirmOpener.current = null; }
    }, [confirm]);
    useEffect(() => {
        if (manage) permissionForm.current?.focus();
        else if (permissionOpener.current) {
            permissionOpener.current.focus();
            permissionOpener.current = null;
        }
    }, [manage]);
    function openConfirm(kind: "disconnect" | "delete", opener: HTMLElement) { confirmOpener.current = opener; setConfirm(kind); }
    const locale = t.bn ? "bn-BD" : "en-BD";
    const number = new Intl.NumberFormat(locale, { maximumFractionDigits: 1 });
    const minutes = (value: number) => t(`${number.format(value)} min`, `${number.format(value)} মিনিট`);

    useEffect(() => {
        const controller = new AbortController();
        void api("connection", { signal: controller.signal }).then(result => { setConnection(result.connection ?? null); setReconnect(result.reconnect === true); })
            .catch(() => { if (!controller.signal.aborted) setMessage("error"); });
        return () => controller.abort();
    }, [revision]);

    useEffect(() => {
        const controller = new AbortController();
        void api(`wellbeing?days=${range}`, { signal: controller.signal }).then(result => {
            setDays(result.days);
            setStepDays(result.steps);
            setHeartDays(result.heart);
            setWeightDays(result.weight ?? []);
            setExtra({ resting: result.resting ?? [], hrv: result.hrv ?? [], exercise: result.exercise ?? [], energy: result.energy ?? [], latestHeart: result.latestHeart ?? null });
        })
            .catch(() => { if (!controller.signal.aborted) setMessage("error"); });
        return () => controller.abort();
    }, [range, revision]);

    async function submit(action: "connect" | "sync" | "disconnect" | "delete") {
        setBusy(true);
        setWorking(action);
        setMessage("");
        try {
            if (action === "connect") {
                if (!allowSleep && !allowSteps && !allowHeart) { setMessage("choose"); return; }
                if (!consent) { setMessage("consent"); return; }
                if (window.self !== window.top) {
                    setMessage("browser");
                    return;
                }
                const request = new AbortController();
                authorization.current = request;
                const { authorize } = await api("connection", {
                    method: "POST", headers: { "Content-Type": "application/json" },
                    signal: request.signal,
                    body: JSON.stringify({ consent, categories: [
                        ...(allowSleep ? ["sleep"] : []),
                        ...(allowSteps ? ["activity"] : []),
                        ...(allowHeart ? ["measurements"] : []),
                    ] }),
                });
                const target = new URL(authorize);
                if (target.origin !== "https://accounts.google.com" || target.pathname !== "/o/oauth2/v2/auth")
                    throw new Error("Unexpected authorization URL");
                if (request.signal.aborted) return;
                if (beforeAuthorize && !await beforeAuthorize()) return;
                if (!request.signal.aborted) window.location.assign(target.href);
                return;
            }
            const result = await api(action === "disconnect" ? "connection" : "wellbeing",
                { method: action === "sync" ? "POST" : "DELETE" });
            setMessage(action === "disconnect" && result.providerRevoked === false ? "revoke-failed"
                : result.status === "partial" || result.status === "authorization-required" ? result.status : action);
            refresh(value => value + 1);
        } catch (error) {
            if (action === "connect" && authorization.current?.signal.aborted) return;
            const status = (error as { status?: number }).status;
            setMessage(status === 429 ? (action === "connect" ? "too-many-attempts" : "rate-limited") : "error");
        } finally {
            setConfirm(null);
            setBusy(false);
            setWorking(null);
        }
    }

    const dateTime = new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Dhaka" });
    const dayLabel = (date: string) => new Intl.DateTimeFormat(locale, { day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(date));
    const showOutcome = Object.hasOwn(outcomes, message) && (!message.startsWith("connected") ||
        (Boolean(connection) && (message.endsWith("pending") || Boolean(connection?.last_sync_at))));
    const problem = message === "error" || message === "consent" || message === "choose" ||
        (showOutcome && !message.startsWith("connected"));
    const hasImported = Boolean(days?.length || stepDays.length || heartDays.length || weightDays.length || extra.resting.length || extra.hrv.length || extra.exercise.length || extra.energy.length || extra.latestHeart);
    // Which groups the person allowed on Google's consent screen; a tile without permission says so instead of looking empty.
    const granted = {
        sleep: Boolean(connection?.granted_scopes.some(scope => scope.endsWith(".sleep.readonly"))),
        activity: Boolean(connection?.granted_scopes.some(scope => scope.endsWith(".activity_and_fitness.readonly"))),
        heart: Boolean(connection?.granted_scopes.some(scope => scope.endsWith(".health_metrics_and_measurements.readonly"))),
    };
    const tileScope = ["sleep", "activity", "heart", "heart", "heart", "heart", "activity", "activity", "heart", "activity"] as const;
    const missingGroups = [
        !granted.sleep && t("sleep", "ঘুম"), !granted.activity && t("activity", "কার্যকলাপ"), !granted.heart && t("heart rate and weight", "হৃদ্‌স্পন্দন ও ওজন"),
    ].filter(Boolean).join(t(", ", ", "));
    const latestWeight = [...weightDays].sort((a, b) => b.measuredAt.localeCompare(a.measuredAt))[0];
    const average = (values: number[]) => values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null;
    const sleepAverage = average(days?.map(day => day.minutes) ?? []);
    const stepsAverage = average(stepDays.flatMap(day => day.steps === undefined ? [] : [day.steps]));
    const activeAverage = average(stepDays.flatMap(day => day.activeMinutes === undefined ? [] : [day.activeMinutes]));
    const restingAverage = average(extra.resting.map(day => day.bpm));
    const heartAverage = average(heartDays.map(day => day.average));
    const statusText = working === "sync" ? t("Syncing with Google Health…", "Google Health-এর সঙ্গে সিঙ্ক হচ্ছে…")
        : working === "disconnect" ? t("Disconnecting…", "সংযোগ বিচ্ছিন্ন হচ্ছে…")
        : working === "delete" ? t("Deleting imported records…", "আমদানি করা রেকর্ড মোছা হচ্ছে…")
        : showOutcome ? t(...outcomes[message])
        : message === "consent" ? t("Tick the consent box to continue.", "এগিয়ে যেতে সম্মতির ঘরে টিক দিন।")
        : message === "choose" ? t("Choose at least one measurement.", "অন্তত একটি তথ্য বেছে নিন।")
        : message === "error" ? t("Google Health could not complete the request. Try again.", "Google Health অনুরোধটি সম্পন্ন করতে পারেনি। আবার চেষ্টা করুন।")
        : message === "revoke-failed" ? t("Disconnected here. Remove access in your Google Account to finish revocation.", "এখানে সংযোগ বিচ্ছিন্ন হয়েছে। অনুমতি প্রত্যাহার সম্পন্ন করতে আপনার Google অ্যাকাউন্ট থেকে অ্যাক্সেস সরান।")
        : message === "partial" ? t("Some records synced. Unavailable categories kept their previous records.", "কিছু রেকর্ড সিঙ্ক হয়েছে। অনুপলব্ধ বিভাগের আগের রেকর্ড রাখা হয়েছে।")
        : message === "sync" ? t("Sync finished.", "সিঙ্ক শেষ হয়েছে।")
        : message === "disconnect" ? t("Google Health is disconnected.", "Google Health বিচ্ছিন্ন হয়েছে।")
        : message === "delete" ? t("Imported records were deleted.", "আমদানি করা রেকর্ড মুছে ফেলা হয়েছে।")
        : "";
    const today = localDateIn(openedAt);
    const rangeDates = Array.from({ length: Number(range) }, (_, index) => new Date(Date.parse(today) - (Number(range) - 1 - index) * 86400000).toISOString().slice(0, 10));
    const choices = [
        { key: "sleep", icon: Moon, checked: allowSleep, set: setAllowSleep, label: t("Sleep", "ঘুম"), hint: t("Recorded nights and sleep stages", "রাতের ঘুম ও ঘুমের ধাপ") },
        { key: "steps", icon: Footprints, checked: allowSteps, set: setAllowSteps, label: t("Activity", "কার্যকলাপ"), hint: t("Steps, active minutes, workouts, active energy", "পদক্ষেপ, সক্রিয় মিনিট, ব্যায়াম, সক্রিয় শক্তি") },
        { key: "heart", icon: HeartPulse, checked: allowHeart, set: setAllowHeart, label: t("Heart rate and weight", "হৃদ্‌স্পন্দন ও ওজন"), hint: t("Heart rate, resting heart rate, HRV, weight", "হৃদ্‌স্পন্দন, বিশ্রামকালীন হৃদ্‌স্পন্দন, HRV, ওজন") },
    ];
    const syncProblem = reconnect || message === "authorization-required";
    const connectionUnknown = connection === undefined && message === "error";
    const connectionLabel = connectionUnknown ? t("Connection status unavailable", "সংযোগের অবস্থা জানা যাচ্ছে না") : syncProblem ? t("Reconnect required", "আবার সংযোগ প্রয়োজন") : connection
        ? missingGroups ? t("Partially connected", "আংশিক যুক্ত") : connection.last_sync_at
            ? t("Connected", "যুক্ত")
            : t("Connected · not synced yet", "যুক্ত · এখনও সিঙ্ক হয়নি")
        : connection === undefined ? t("Checking…", "পরীক্ষা হচ্ছে…") : t("Not connected", "যুক্ত নয়");
    useEffect(() => { onConnectionLabel?.(connectionLabel); }, [connectionLabel, onConnectionLabel]);
    function changePermissions(event: React.MouseEvent<HTMLButtonElement>) {
        if (manage) { setManage(false); return; }
        permissionOpener.current = event.currentTarget;
        setConsent(false);
        setAllowSleep(granted.sleep);
        setAllowSteps(granted.activity);
        setAllowHeart(granted.heart);
        setManage(true);
    }
    const rangeControls = <div role="group" aria-label={t("Period", "সময়")} className="flex flex-wrap gap-1 rounded-pill bg-pro-surface-2 p-1">
        {([["1", t("Today", "আজ")], ["7", t("7 days", "৭ দিন")], ["30", t("30 days", "৩০ দিন")]] as const).map(([value, label]) =>
            <button key={value} type="button" aria-pressed={range === value} onClick={() => { if (value === range) return; setDays(null); setStepDays([]); setHeartDays([]); setWeightDays([]); setExtra(emptyExtra); setRange(value); }}
                className={`min-h-11 rounded-pill px-3 text-sm font-semibold focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-pro-focus ${range === value ? "bg-pro-elevated" : "text-pro-muted"}`}>{label}</button>)}
    </div>;

    return (
        <section aria-labelledby={id} aria-busy={busy} className={`grid min-w-0 gap-5 ${connection === null && !manage ? "jr-google-disconnected" : ""}`}>
            <GoogleHealthHeader id={id} tone={syncProblem || connectionUnknown ? "error" : connection ? missingGroups ? "warning" : "success" : undefined}
                status={connectionLabel} lastSync={connection?.last_sync_at ? dateTime.format(new Date(connection.last_sync_at)) : undefined}>
                {connection && <div className="flex flex-wrap gap-2"><button type="button" className={`${ui.secondary} ${ui.small}`} disabled={busy} onClick={() => void submit("sync")}><RefreshCw className="size-4" aria-hidden="true" />{t("Sync now", "এখন সিঙ্ক করুন")}</button><button type="button" className={`${ui.link} text-sm`} onClick={() => { if (management.current) { management.current.open = true; management.current.querySelector("summary")?.focus(); } }}>{t("Manage", "ব্যবস্থা")}</button></div>}
            </GoogleHealthHeader>

            <p role={problem && !working ? "alert" : "status"} className={statusText ? `rounded-field border p-3 ${working ? "border-pro-border bg-pro-surface" : problem ? "border-pro-danger bg-pro-danger-soft" : "border-pro-success bg-pro-success-soft"}` : "sr-only"}>{statusText}</p>
            {message === "profile-required" && <a className={ui.link} href="https://fitbit.google.com/auth/signup">
                {t("Set up a Google Health profile", "Google Health প্রোফাইল সেট আপ করুন")}
            </a>}

            {connection && missingGroups && <p hidden={manage} role="status" className={`flex-wrap items-center gap-x-3 rounded-field border border-pro-border bg-pro-surface p-3 ${manage ? "" : "flex"}`}>
                <span>{t(`Permission was not given for: ${missingGroups}. Those readings do not come in; the rest do.`, `এগুলোর অনুমতি দেওয়া হয়নি: ${missingGroups}। সেগুলো আসেনি; বাকিগুলো আসছে।`)}</span>
                <button type="button" className={`${ui.link} text-sm`} disabled={busy} onClick={changePermissions}>{t("Change permissions", "অনুমতি বদলান")}</button>
            </p>}
            {reconnect && connection === null && !statusText && <p role="status" className="rounded-field border border-pro-warning bg-pro-warning-soft p-3">{t("Google stopped sharing with PROHOR (access was removed or expired). Your imported records are kept. Connect again to resume.",
                "Google প্রহরের সঙ্গে তথ্য শেয়ার বন্ধ করেছে (অনুমতি সরানো হয়েছে বা মেয়াদ শেষ)। আমদানি করা রেকর্ড রাখা আছে। আবার চালু করতে আবার সংযুক্ত করুন।")}</p>}
            {connection === null && !manage && <div className="jr-google-overview">
                <p>{t("With Google Health on your phone or watch, these readings can arrive automatically:", "ফোন বা ঘড়িতে Google Health থাকলে এগুলো প্রতিদিন নিজে থেকে এখানে আসবে:")}</p>
                <div className="jr-google-gets">
                    {([
                        [PrototypeIcons.Moon, t("Sleep", "ঘুম")],
                        [PrototypeIcons.Footprints, t("Steps and walking", "হাঁটা ও পদক্ষেপ")],
                        [PrototypeIcons.Heart, t("Heart rate", "হৃদস্পন্দন")],
                        [PrototypeIcons.Flame, t("Exercise and energy", "ব্যায়াম ও শক্তি")],
                        [PrototypeIcons.Scale, t("Weight", "ওজন")],
                    ] as const).map(([Icon, label]) => <span key={label}><Icon size={20} aria-hidden="true" />{label}</span>)}
                </div>
                <ul className="grid gap-2">
                    <li><Check size={20} aria-hidden="true" />{t("Read only. Nothing on your phone is changed.", "শুধু পড়া হয়, ফোনে কিছু বদলায় না")}</li>
                    <li><Check size={20} aria-hidden="true" />{t("You choose separately in Bondhon before sharing.", "কাউকে পাঠানো হয় না, যদি না আপনি বন্ধনে আলাদা করে বাছেন")}</li>
                    <li><Check size={20} aria-hidden="true" />{t("Disconnect or delete imports at any time.", "যখন খুশি বন্ধ করা যায়, আনা তথ্য মোছা যায়")}</li>
                </ul>
                <div className="flex flex-wrap items-center gap-3"><button type="button" data-google-connect className={`${ui.primary} w-fit`} onClick={changePermissions}><Watch size={20} aria-hidden="true" />{t("Connect Google Health", "Google Health যুক্ত করুন")}</button><ReadAloudButton compact label={t("Listen", "শুনুন")} text="Google Health যুক্ত করলে ঘুম, হাঁটা, হৃদস্পন্দন, ব্যায়াম আর ওজন নিজে থেকে আসবে। শুধু পড়া হয়, কাউকে পাঠানো হয় না, যখন খুশি বন্ধ করা যায়।" /></div>
                <p className="text-sm text-pro-muted">{t("Google Health is optional. You can enter readings below.", "Google Health না থাকলেও চলবে। নিচে নিজে লিখে রাখতে পারেন।")}</p>
            </div>}
            {manage && <form ref={permissionForm} tabIndex={-1} aria-labelledby={`${id}-permission-title`} className="grid gap-4" noValidate onSubmit={event => { event.preventDefault(); void submit("connect"); }}>
                <fieldset className="grid gap-2">
                    <legend id={`${id}-permission-title`} className="mb-1 font-semibold">{t("What should PROHOR read?", "প্রহর কোন তথ্য পড়বে?")}</legend>
                    <p className="text-sm text-pro-muted">{t("Choose what you want. You can change it any time.", "যেটা চান সেটা চালু করুন। পরে যে কোনো সময় বদলাতে পারবেন।")}</p>
                    <div>
                        {choices.map(choice => <label key={choice.key} className="jr-google-permission">
                            <span className="jr-google-icon" aria-hidden="true"><choice.icon size={19} /></span>
                            <span className="grid"><span className="font-semibold">{choice.label}</span><span className={ui.hint}>{choice.hint}</span></span>
                            <Switch className="jr-google-library-switch" aria-label={choice.label} checked={choice.checked} onCheckedChange={choice.set} />
                        </label>)}
                    </div>
                </fieldset>
                <div className="jr-google-promises">
                    {([
                        [t("Only what you choose", "শুধু যা বাছবেন"), automatic ? t("The last 7 days, then about once a day.", "শেষ ৭ দিনের, তারপর দিনে প্রায় একবার।") : t("The last 7 days when you sync.", "সিঙ্ক করলে শেষ ৭ দিনের তথ্য।")],
                        [t("PROHOR sends nothing", "প্রহর কিছু পাঠায় না"), t("None of your records go to Google.", "Google-এ আপনার কোনো তথ্য যায় না।")],
                        [t("Stop any time", "যখন ইচ্ছা বন্ধ"), t("Disconnect, or delete what was imported.", "বিচ্ছিন্ন বা আমদানি মুছে ফেলা যায়।")],
                    ] as const).map(([title, text]) => <div key={title} className="rounded-field bg-pro-elevated p-3"><b className="block">{title}</b><span className="text-sm text-pro-muted">{text}</span></div>)}
                </div>
                <p className="text-sm text-pro-muted">{t("Optional. Everything in Jibonrekha works without it, and you can keep writing values yourself. Readings are kept separate from what you write, and are not a clinical assessment.", "ঐচ্ছিক। এটি ছাড়াও জীবনরেখার সবকিছু চলে, এবং আপনি নিজে মান লিখতে পারেন। রিডিংগুলো আপনার লেখা থেকে আলাদা রাখা হয়, এবং এগুলো চিকিৎসকের মূল্যায়ন নয়।")}</p>
                <label className="flex items-start gap-3">
                    <Checkbox className="mt-1 size-5 shrink-0" checked={consent} aria-invalid={message === "consent"} onCheckedChange={setConsent} />
                    <span>{t("I agree that PROHOR reads the measurements I chose from Google Health and keeps them private and encrypted. I can disconnect or delete them at any time.",
                        "আমি সম্মত যে প্রহর Google Health থেকে আমার বাছাই করা তথ্য পড়বে এবং তা গোপন ও এনক্রিপ্ট করে রাখবে। আমি যেকোনো সময় সংযোগ বিচ্ছিন্ন বা মুছে ফেলতে পারব।")}</span>
                </label>
                <div className="flex flex-wrap items-center gap-3">
                    <button type="submit" className={`${ui.primary} w-fit`} disabled={busy || !consent || (!allowSleep && !allowSteps && !allowHeart)}>{busy ? t("Opening Google…", "Google খোলা হচ্ছে…") : reconnect ? t("Reconnect Google Health", "Google Health আবার সংযুক্ত করুন") : t("Connect Google Health", "Google Health যুক্ত করুন")}<ArrowUpRight className="size-4" aria-hidden="true" /></button>
                    {manage && <button type="button" className={ui.secondary} disabled={busy} onClick={() => setManage(false)}>{t("Cancel", "বাতিল করুন")}</button>}
                    <span className={ui.hint}>{t("You will sign in on Google's own page.", "আপনি Google-এর নিজস্ব পাতায় সাইন ইন করবেন।")}</span>
                </div>
            </form>}

            {confirm && <div ref={confirmRef} role="alertdialog" aria-modal="false" aria-labelledby={`${id}-confirm`} tabIndex={-1}
                onKeyDown={event => { if (event.key === "Escape" && !busy) setConfirm(null); }}
                className="grid gap-3 rounded-field border-[1.5px] border-pro-danger bg-pro-surface p-4 focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-pro-focus">
                <p id={`${id}-confirm`} className="font-semibold">{confirm === "delete"
                    ? t("Delete imported records? A later sync can import them again while connected.", "আমদানি করা রেকর্ড মুছবেন? সংযোগ চালু থাকলে পরের সিঙ্কে সেগুলো আবার আসতে পারে।")
                    : t("Disconnect Google Health and stop future imports? Records already imported stay until you delete them.", "Google Health বিচ্ছিন্ন করে ভবিষ্যৎ আমদানি বন্ধ করবেন? ইতিমধ্যে আসা রেকর্ড আপনি না মোছা পর্যন্ত থাকবে।")}</p>
                <div className="flex flex-wrap gap-2">
                    <button type="button" className={`${ui.danger} ${ui.small}`} disabled={busy} onClick={() => void submit(confirm)}>{t("Confirm", "নিশ্চিত করুন")}</button>
                    <button type="button" className={`${ui.secondary} ${ui.small}`} disabled={busy} onClick={() => setConfirm(null)}>{t("Cancel", "বাতিল করুন")}</button>
                </div>
            </div>}

            {(connection || hasImported) && <div className="grid gap-4">
                <div className="flex flex-wrap items-center justify-between gap-2">{rangeControls}<button type="button" className={ui.link} aria-pressed={asTable} onClick={() => setAsTable(value => !value)}>{asTable ? t("Show chart", "চার্টে দেখুন") : t("Show number table", "সংখ্যার তালিকায় দেখুন")}</button></div>
                {range === "30" && connection && <p className="text-sm text-pro-muted">{t("Each sync imports the last 7 days. Earlier imports remain in the 30-day view.", "প্রতিবার সিঙ্কে শেষ ৭ দিনের তথ্য আসে। আগের আমদানি ৩০ দিনের হিসাবে থাকে।")}</p>}
                {days === null && message !== "error" && <p role="status" className="text-pro-muted">{t("Loading…", "লোড হচ্ছে…")}</p>}
                {(days !== null || message === "error") && <>
                    {asTable ? <table className="jr-device-table"><thead><tr><th scope="col">{t("Day", "দিন")}</th><th scope="col">{t("Sleep (hours)", "ঘুম (ঘণ্টা)")}</th><th scope="col">{t("Steps", "পদক্ষেপ")}</th><th scope="col">{t("Resting heart rate", "বিশ্রামে হৃদস্পন্দন")}</th></tr></thead><tbody>{rangeDates.map(date => <tr key={date}><th scope="row">{dayLabel(date)}</th><td>{days?.some(day => day.date === date) ? number.format(days.find(day => day.date === date)!.minutes / 60) : "—"}</td><td>{stepDays.find(day => day.date === date)?.steps === undefined ? "—" : number.format(stepDays.find(day => day.date === date)!.steps!)}</td><td>{extra.resting.some(day => day.date === date) ? number.format(extra.resting.find(day => day.date === date)!.bpm) : "—"}</td></tr>)}</tbody></table> : <>
                    <div className="jr-device-grid">
                        {[{icon: Moon, title: t("Sleep", "ঘুম"), allowed: granted.sleep, average: sleepAverage === null ? null : sleepAverage / 60, unit: t("hours", "ঘণ্টা"), values: new Map((days ?? []).map(day => [day.date, day.minutes / 60])), format: (value: number) => number.format(value)},
                          {icon: Footprints, title: t("Steps", "পদক্ষেপ"), allowed: granted.activity, average: stepsAverage, unit: t("steps", "পা"), values: new Map(stepDays.flatMap(day => day.steps === undefined ? [] : [[day.date, day.steps] as [string, number]])), format: (value: number) => t((value / 1000).toFixed(1) + "k", number.format(value / 1000) + "হা")}
                        ].map(item => <section key={item.title} className="jr-device-card" aria-label={item.title}>
                            <h3 className="jr-device-title"><item.icon size={20} aria-hidden="true" />{item.title}</h3>
                            <p className="jr-device-big">{connection && !item.allowed ? <small>{t("No permission", "অনুমতি দেওয়া হয়নি।")}</small> : item.average === null ? <small>{t("No data received", "তথ্য আসেনি")}</small> : <>{number.format(item.title === t("Steps", "পদক্ষেপ") ? Math.round(item.average) : item.average)} <small>{item.unit} · {range === "1" ? t("today", "আজ") : t("daily average", "দিনে গড়")}</small></>}</p>
                            {range !== "1" && item.allowed && <DailyBars dates={rangeDates} values={item.values} format={item.format} />}
                            <table className="sr-only"><caption>{item.title} · Google Health</caption><thead><tr><th scope="col">{t("Day", "দিন")}</th><th scope="col">{item.unit}</th></tr></thead><tbody>{rangeDates.map(date => <tr key={date}><td>{dayLabel(date)}</td><td>{item.values.has(date) ? number.format(item.values.get(date)!) : t("No data received", "তথ্য আসেনি")}</td></tr>)}</tbody></table>
                        </section>)}
                    </div>
                    <dl className="jr-google-minis">
                        {[
                            { icon: HeartPulse, label: t("Resting heart rate", "বিশ্রামে হৃদস্পন্দন"), value: restingAverage === null ? null : number.format(Math.round(restingAverage)), unit: "bpm", allowed: granted.heart },
                            { icon: Activity, label: t("Heart rate variability (HRV)", "হৃদস্পন্দনের ওঠানামা (HRV)"), value: average(extra.hrv.flatMap(day => day.averageMs === undefined ? [] : [day.averageMs])) === null ? null : number.format(average(extra.hrv.flatMap(day => day.averageMs === undefined ? [] : [day.averageMs]))!), unit: "ms", allowed: granted.heart },
                            { icon: Flame, label: t("Exercise", "ব্যায়াম"), value: extra.exercise.length ? number.format(average(extra.exercise.map(day => day.minutes))!) : null, unit: t("min", "মিনিট"), allowed: granted.activity },
                            { icon: Flame, label: t("Active energy", "সক্রিয় শক্তি"), value: extra.energy.length ? number.format(average(extra.energy.map(day => day.activeKcal))!) : null, unit: "kcal", allowed: granted.activity },
                        ].map(item => <div key={item.label} className="jr-device-card"><dt className="jr-device-title"><item.icon size={20} aria-hidden="true" />{item.label}</dt><dd className="jr-device-big">{item.value === null ? <small>{connection && !item.allowed ? t("No permission", "অনুমতি নেই") : t("No data received", "তথ্য আসেনি")}</small> : <>{item.value} <small>{item.unit} · {range === "1" ? t("today", "আজ") : t("daily average", "দিনে গড়")}</small></>}</dd></div>)}
                    </dl>
                    <dl className="jr-device-card"><dt className="jr-device-title"><Scale size={20} aria-hidden="true" />{t("Weight", "ওজন")}</dt><dd className="jr-device-big">{latestWeight ? <>{number.format(latestWeight.kilograms)} <small>kg · {dayLabel(latestWeight.date)}</small></> : <small>{connection && !granted.heart ? t("No permission", "অনুমতি নেই") : t("No data received", "তথ্য আসেনি")}</small>}</dd></dl>
                    </>}

                    <details>
                      <summary className="min-h-11 cursor-pointer content-center font-semibold">{t("More device measurements", "ডিভাইসের আরও মাপ")}</summary>
                      <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                        {[
                            { icon: Moon, label: t("Average sleep", "গড় ঘুম"), value: sleepAverage === null ? null : minutes(sleepAverage), note: days?.length ? t(`${number.format(days.length)} nights`, `${number.format(days.length)} রাত`) : "" },
                            { icon: Footprints, label: t("Average steps", "গড় পদক্ষেপ"), value: stepsAverage === null ? null : number.format(Math.round(stepsAverage)), note: stepDays.length ? t(`${number.format(stepDays.length)} days`, `${number.format(stepDays.length)} দিন`) : "" },
                            { icon: HeartPulse, label: t("Average heart rate", "গড় হৃদ্‌স্পন্দন"), value: heartAverage === null ? null : `${number.format(Math.round(heartAverage))} BPM`, note: heartDays.length ? t(`${number.format(heartDays.length)} days`, `${number.format(heartDays.length)} দিন`) : "" },
                            { icon: HeartPulse, label: t("Latest heart rate", "সর্বশেষ হৃদ্‌স্পন্দন"), value: extra.latestHeart ? `${number.format(extra.latestHeart.bpm)} BPM` : null, note: extra.latestHeart ? dateTime.format(new Date(extra.latestHeart.measuredAt)) : "" },
                            { icon: HeartPulse, label: t("Average resting heart rate", "গড় বিশ্রামকালীন হৃদ্‌স্পন্দন"), value: average(extra.resting.map(day => day.bpm)) === null ? null : `${number.format(Math.round(average(extra.resting.map(day => day.bpm))!))} BPM`, note: extra.resting.length ? t(`${number.format(extra.resting.length)} days`, `${number.format(extra.resting.length)} দিন`) : "" },
                            { icon: Activity, label: t("Average heart rate variability", "গড় হৃদ্‌স্পন্দনের ভিন্নতা (HRV)"), value: average(extra.hrv.flatMap(day => day.averageMs === undefined ? [] : [day.averageMs])) === null ? null : `${number.format(Math.round(average(extra.hrv.flatMap(day => day.averageMs === undefined ? [] : [day.averageMs]))!))} ms`, note: extra.hrv.length ? t(`${number.format(extra.hrv.length)} days`, `${number.format(extra.hrv.length)} দিন`) : "" },
                            { icon: Dumbbell, label: t("Recorded exercise", "রেকর্ড করা ব্যায়াম"), value: extra.exercise.length ? minutes(extra.exercise.reduce((sum, day) => sum + day.minutes, 0)) : null, note: extra.exercise.length ? t(`${number.format(extra.exercise.reduce((sum, day) => sum + day.sessions.length, 0))} sessions`, `${number.format(extra.exercise.reduce((sum, day) => sum + day.sessions.length, 0))}টি সেশন`) : "" },
                            { icon: Flame, label: t("Active energy (information only)", "সক্রিয় শক্তি (শুধু তথ্য)"), value: average(extra.energy.map(day => day.activeKcal)) === null ? null : `${number.format(Math.round(average(extra.energy.map(day => day.activeKcal))!))} kcal`, note: extra.energy.length ? t("daily average", "দৈনিক গড়") : "" },
                            { icon: Scale, label: t("Latest weight", "সর্বশেষ ওজন"), value: latestWeight ? `${number.format(latestWeight.kilograms)} ${t("kg", "কেজি")}` : null, note: latestWeight ? dateTime.format(new Date(latestWeight.measuredAt)) : "" },
                            { icon: Activity, label: t("Average active minutes", "সক্রিয় মিনিট (গড়)"), value: activeAverage === null ? null : minutes(activeAverage), note: "" },
                        ].map((item, index) => <div key={item.label} className="grid gap-1 rounded-field bg-pro-surface p-3">
                            <dt className="flex items-center gap-2 text-sm font-semibold text-pro-muted"><item.icon className="size-4" aria-hidden="true" />{item.label}</dt>
                            <dd className="text-xl font-semibold">{item.value ?? <span className="text-base font-normal text-pro-muted">{connection && !granted[tileScope[index]] ? t("No permission", "অনুমতি নেই") : t("Not recorded", "রেকর্ড নেই")}</span>}</dd>
                            {item.note && <dd className="text-sm text-pro-muted">{item.note}</dd>}
                        </div>)}
                      </dl>
                    </details>
                    {hasImported && <details className="rounded-field border border-pro-border p-3">
                        <summary className="cursor-pointer font-semibold">{t("Day by day", "দিন অনুযায়ী")}</summary>
                        <ul className="mt-3 grid gap-2">
                            {[...new Set([...(days ?? []).map(day => day.date), ...stepDays.map(day => day.date), ...heartDays.map(day => day.date), ...weightDays.map(day => day.date), ...extra.resting.map(day => day.date), ...extra.hrv.map(day => day.date), ...extra.exercise.map(day => day.date), ...extra.energy.map(day => day.date)])].sort().reverse().map(date => {
                                const sleep = days?.find(day => day.date === date);
                                const move = stepDays.find(day => day.date === date);
                                const heart = heartDays.find(day => day.date === date);
                                const weighed = weightDays.find(day => day.date === date);
                                const resting = extra.resting.find(day => day.date === date);
                                const hrv = extra.hrv.find(day => day.date === date);
                                const workout = extra.exercise.find(day => day.date === date);
                                const energy = extra.energy.find(day => day.date === date);
                                const more = [
                                    resting && t(`Resting ${number.format(resting.bpm)} BPM`, `বিশ্রামে ${number.format(resting.bpm)} BPM`),
                                    hrv?.averageMs !== undefined && `HRV ${number.format(hrv.averageMs)} ms`,
                                    workout && t(`Exercise ${minutes(workout.minutes)}`, `ব্যায়াম ${minutes(workout.minutes)}`),
                                    energy && t(`Active energy ${number.format(energy.activeKcal)} kcal`, `সক্রিয় শক্তি ${number.format(energy.activeKcal)} kcal`),
                                ].filter(Boolean).join(" · ");
                                return <li key={date} className="grid gap-1 border-t border-pro-border pt-2 first:border-t-0 first:pt-0">
                                    <p className="font-semibold"><time dateTime={date}>{dayLabel(date)}</time></p>
                                    <p className="text-sm">
                                        {sleep && <>{t("Sleep", "ঘুম")} {minutes(sleep.minutes)} ({dateTime.format(new Date(sleep.start))} – {dateTime.format(new Date(sleep.end))})</>}
                                        {sleep && (move || heart) && " · "}
                                        {move?.steps !== undefined && <>{number.format(move.steps)} {t("steps", "পদক্ষেপ")}</>}
                                        {move?.activeMinutes !== undefined && <>{" · "}{minutes(move.activeMinutes)} {t("active", "সক্রিয়")}</>}
                                        {move && heart && " · "}
                                        {heart && <>{number.format(heart.average)} BPM{heart.min !== undefined && heart.max !== undefined && <> ({number.format(heart.min)}–{number.format(heart.max)})</>}</>}
                                        {(sleep || move || heart) && weighed && " · "}
                                        {weighed && <>{t("Weight", "ওজন")} {number.format(weighed.kilograms)} {t("kg", "কেজি")}</>}
                                    </p>
                                    {more && <p className="text-sm">{more}</p>}
                                    {sleep?.stages && <p className="text-sm text-pro-muted">{Object.entries(sleep.stages).map(([label, value]) => `${label} ${minutes(value)}`).join(" · ")}</p>}
                                </li>;
                            })}
                        </ul>
                    </details>}
                    <p className="text-sm text-pro-muted">{t("Source: Google Health. These are device readings, not a clinical assessment, and they do not estimate your baby's heart rate.", "উৎস: Google Health। এগুলো ডিভাইসের রিডিং, চিকিৎসকের মূল্যায়ন নয়, এবং এগুলো শিশুর হৃদ্‌স্পন্দন বোঝায় না।")}</p>
                </>}
            </div>}
            {(connection || hasImported) && <details ref={management}>
                <summary className="min-h-11 cursor-pointer content-center font-semibold">{t("Manage connection", "সংযোগ পরিচালনা")}</summary>
                <div className="flex flex-wrap gap-2">
                    {connection && <>
                    <button type="button" className={`${ui.secondary} ${ui.small}`} disabled={busy} aria-expanded={manage} onClick={changePermissions}>{t("Change permissions", "অনুমতি বদলান")}</button>
                    <button type="button" className={`${ui.secondary} ${ui.small}`} disabled={busy} onClick={event => openConfirm("disconnect", event.currentTarget)}>{t("Disconnect…", "বিচ্ছিন্ন করুন…")}</button></>}
                    {hasImported && <button type="button" className={`${ui.secondary} ${ui.small}`} disabled={busy} onClick={event => openConfirm("delete", event.currentTarget)}>{t("Delete imports…", "আমদানি মুছুন…")}</button>}
                </div>
                <p className="mt-2 text-sm text-pro-muted">{t("Deleting imports leaves your own entries in place.", "আমদানি করা মান মুছলেও আপনার নিজের লেখা মান থেকে যাবে।")}</p>
            </details>}
        </section>
    );
}
