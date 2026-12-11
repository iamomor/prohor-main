"use client";

import { useEffect, useId, useState } from "react";
import { useL } from "../use-l";
import type { SleepDay } from "./sleep";

type Connection = { granted_scopes: string[]; last_sync_at: string | null };

async function api(path: string, init?: RequestInit) {
    const response = await fetch(`/api/google-health/${path}`, { cache: "no-store", ...init });
    if (!response.ok) throw new Error("Google Health request failed");
    return response.json();
}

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
    browser: ["Open PROHOR in your regular browser and try connecting again.", "প্রহর আপনার নিয়মিত ব্রাউজারে খুলে আবার সংযোগ করার চেষ্টা করুন।"],
};

export function ConnectedWellbeing({ automatic, initialResult }: { automatic: boolean; initialResult?: string }) {
    const t = useL();
    const id = useId();
    const [connection, setConnection] = useState<Connection | null>();
    const [consent, setConsent] = useState(false);
    const [allowSleep, setAllowSleep] = useState(true);
    const [allowSteps, setAllowSteps] = useState(false);
    const [allowHeart, setAllowHeart] = useState(false);
    const [manage, setManage] = useState(false);
    const [range, setRange] = useState("7");
    const [days, setDays] = useState<SleepDay[] | null>(null);
    const [stepDays, setStepDays] = useState<{ date: string; steps?: number; activeMinutes?: number }[]>([]);
    const [heartDays, setHeartDays] = useState<{ date: string; average: number; min?: number; max?: number }[]>([]);
    const [revision, refresh] = useState(0);
    const [busy, setBusy] = useState(false);
    const [message, setMessage] = useState(initialResult && Object.hasOwn(outcomes, initialResult) ? initialResult : "");
    const [confirm, setConfirm] = useState<"disconnect" | "delete" | null>(null);
    const locale = t.bn ? "bn-BD" : "en-BD";
    const number = new Intl.NumberFormat(locale, { maximumFractionDigits: 1 });
    const minutes = (value: number) => t(`${number.format(value)} min`, `${number.format(value)} মিনিট`);

    useEffect(() => {
        const controller = new AbortController();
        void api("connection", { signal: controller.signal }).then(result => setConnection(result.connection ?? null))
            .catch(() => { if (!controller.signal.aborted) setMessage("error"); });
        return () => controller.abort();
    }, [revision]);

    useEffect(() => {
        const controller = new AbortController();
        void api(`wellbeing?days=${range}`, { signal: controller.signal }).then(result => {
            setDays(result.days);
            setStepDays(result.steps);
            setHeartDays(result.heart);
        })
            .catch(() => { if (!controller.signal.aborted) setMessage("error"); });
        return () => controller.abort();
    }, [range, revision]);

    async function submit(action: "connect" | "sync" | "disconnect" | "delete") {
        setBusy(true);
        setMessage("");
        try {
            if (action === "connect") {
                if (window.self !== window.top) {
                    setMessage("browser");
                    return;
                }
                const { authorize } = await api("connection", {
                    method: "POST", headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ consent, categories: [
                        ...(allowSleep ? ["sleep"] : []),
                        ...(allowSteps ? ["activity"] : []),
                        ...(allowHeart ? ["measurements"] : []),
                    ] }),
                });
                const target = new URL(authorize);
                if (target.origin !== "https://accounts.google.com" || target.pathname !== "/o/oauth2/v2/auth")
                    throw new Error("Unexpected authorization URL");
                window.location.assign(target.href);
                return;
            }
            const result = await api(action === "disconnect" ? "connection" : "wellbeing",
                { method: action === "sync" ? "POST" : "DELETE" });
            setMessage(action === "disconnect" && result.providerRevoked === false ? "revoke-failed"
                : result.status === "partial" || result.status === "authorization-required" ? result.status : action);
            refresh(value => value + 1);
        } catch {
            setMessage("error");
        } finally {
            setConfirm(null);
            setBusy(false);
        }
    }

    const dateTime = new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Dhaka" });
    const buttonClass = "min-h-11 rounded-field border border-pro-border px-4 py-2 text-left focus-visible:outline-2 focus-visible:outline-pro-focus disabled:opacity-60";
    const showOutcome = Object.hasOwn(outcomes, message) && (!message.startsWith("connected") ||
        (Boolean(connection) && (message.endsWith("pending") || Boolean(connection?.last_sync_at))));

    return (
        <section aria-labelledby={id} aria-busy={busy} className="grid min-w-0 gap-4 rounded-card border border-pro-border bg-pro-surface p-4 sm:p-6">
            <h2 id={id} className="text-xl font-semibold">{t("Connected wellbeing", "সংযুক্ত সুস্থতা")}</h2>
            <p>{t("Google Health can add recorded sleep, daily steps and active minutes to this private history. Disconnecting and deleting imported records are separate actions.",
                "Google Health এই ব্যক্তিগত ইতিহাসে ঘুমের রেকর্ড, দৈনিক পদক্ষেপ ও সক্রিয় মিনিট যোগ করতে পারে। সংযোগ বিচ্ছিন্ন করা এবং আমদানি করা রেকর্ড মুছে ফেলা আলাদা কাজ।")}</p>
            <p role="status">
                {showOutcome ? t(...outcomes[message])
                    : message === "error" ? t("Google Health could not complete the request.", "Google Health অনুরোধটি সম্পন্ন করতে পারেনি।")
                    : message === "revoke-failed" ? t("Disconnected here. Remove access in your Google Account to finish revocation.", "এখানে সংযোগ বিচ্ছিন্ন হয়েছে। অনুমতি প্রত্যাহার সম্পন্ন করতে আপনার Google অ্যাকাউন্ট থেকে অ্যাক্সেস সরান।")
                    : message === "partial" ? t("Some records synced. Unavailable categories kept their previous records.", "কিছু রেকর্ড সিঙ্ক হয়েছে। অনুপলব্ধ বিভাগের আগের রেকর্ড রাখা হয়েছে।")
                    : message && !message.startsWith("connected") ? t("Request completed.", "অনুরোধ সম্পন্ন হয়েছে।")
                    : connection === undefined ? t("Checking connection…", "সংযোগ পরীক্ষা হচ্ছে…")
                    : connection ? t("Connected to Google Health", "Google Health-এর সঙ্গে সংযুক্ত")
                    : t("Not connected", "সংযোগ নেই")}
            </p>
            {message === "profile-required" && <a className="underline" href="https://fitbit.google.com/auth/signup">
                {t("Set up a Google Health profile", "Google Health প্রোফাইল সেট আপ করুন")}
            </a>}
            {connection && <p>{connection.last_sync_at
                ? t(`Last successful sync: ${dateTime.format(new Date(connection.last_sync_at))}`, `সর্বশেষ সফল সিঙ্ক: ${dateTime.format(new Date(connection.last_sync_at))}`)
                : t("No successful sync yet.", "এখনও কোনো সফল সিঙ্ক হয়নি।")}</p>}
            <p>{automatic ? t("A background sync is scheduled about once a day. The time above shows when a sync last succeeded. Use Sync now for the latest records.",
                "দিনে প্রায় একবার ব্যাকগ্রাউন্ড সিঙ্ক নির্ধারিত আছে। ওপরের সময়টি শেষ সফল সিঙ্কের সময়। সর্বশেষ রেকর্ডের জন্য এখন সিঙ্ক করুন ব্যবহার করুন।")
                : t("Background sync is not set up here. Records update only when you use Sync now.",
                "এখানে ব্যাকগ্রাউন্ড সিঙ্ক চালু নেই। এখন সিঙ্ক করুন ব্যবহার করলেই কেবল রেকর্ড হালনাগাদ হয়।")}</p>
            {(connection === null || manage) && <>
                <fieldset className="grid gap-2">
                    <legend>{t("Measurements to request", "যেসব তথ্যের অনুমতি চাইবেন")}</legend>
                    <label className="flex items-center gap-2"><input type="checkbox" checked={allowSleep} onChange={event => setAllowSleep(event.target.checked)} />{t("Recorded sleep", "ঘুমের রেকর্ড")}</label>
                    <label className="flex items-center gap-2"><input type="checkbox" checked={allowSteps} onChange={event => setAllowSteps(event.target.checked)} />{t("Steps and active minutes", "পদক্ষেপ ও সক্রিয় মিনিট")}</label>
                    <label className="flex items-center gap-2"><input type="checkbox" checked={allowHeart} onChange={event => setAllowHeart(event.target.checked)} />{t("Daily heart rate averages and ranges", "দৈনিক হৃদ্‌স্পন্দনের গড় ও পরিসর")}</label>
                </fieldset>
                <label className="flex items-start gap-2">
                    <input type="checkbox" checked={consent} onChange={event => setConsent(event.target.checked)} />
                    {t("I agree to import the selected measurements from Google Health.", "আমি Google Health থেকে নির্বাচিত তথ্য আমদানিতে সম্মত।")}
                </label>
                <div><button type="button" className={buttonClass} disabled={!consent || busy || (!allowSleep && !allowSteps && !allowHeart)} onClick={() => void submit("connect")}>{t("Continue to Google Health", "Google Health-এ এগিয়ে যান")}</button></div>
            </>}
            <div className="flex flex-wrap gap-2">
                {connection && <>
                    <button type="button" className={buttonClass} disabled={busy} onClick={() => {
                        setConsent(false);
                        setAllowSleep(connection.granted_scopes.some(scope => scope.endsWith(".sleep.readonly")));
                        setAllowSteps(connection.granted_scopes.some(scope => scope.endsWith(".activity_and_fitness.readonly")));
                        setAllowHeart(connection.granted_scopes.some(scope => scope.endsWith(".health_metrics_and_measurements.readonly")));
                        setManage(value => !value);
                    }} aria-expanded={manage}>{t("Manage permissions", "অনুমতি পরিচালনা করুন")}</button>
                    <button type="button" className={buttonClass} disabled={busy} onClick={() => void submit("sync")}>{t("Sync now", "এখন সিঙ্ক করুন")}</button>
                    <button type="button" className={buttonClass} disabled={busy} onClick={() => setConfirm("disconnect")}>{t("Disconnect", "সংযোগ বিচ্ছিন্ন করুন")}</button>
                </>}
                {connection !== undefined && <button type="button" className={buttonClass} disabled={busy} onClick={() => setConfirm("delete")}>{t("Delete imported records", "আমদানি করা রেকর্ড মুছুন")}</button>}
            </div>
            {confirm && <div className="grid gap-2">
                <p>{confirm === "delete"
                    ? t("Delete imported records? A later sync can import them again while connected.", "আমদানি করা রেকর্ড মুছবেন? সংযোগ চালু থাকলে পরের সিঙ্কে সেগুলো আবার আসতে পারে।")
                    : t("Disconnect Google Health and stop future imports?", "Google Health বিচ্ছিন্ন করে ভবিষ্যৎ আমদানি বন্ধ করবেন?")}</p>
                <div className="flex flex-wrap gap-2">
                    <button type="button" className={buttonClass} disabled={busy} onClick={() => void submit(confirm)}>{t("Confirm", "নিশ্চিত করুন")}</button>
                    <button type="button" className={buttonClass} disabled={busy} onClick={() => setConfirm(null)}>{t("Cancel", "বাতিল করুন")}</button>
                </div>
            </div>}
            <label className="flex flex-wrap items-center gap-2">
                {t("Wellbeing history", "সুস্থতার ইতিহাস")}
                <select className={buttonClass} value={range} onChange={event => { setDays(null); setStepDays([]); setHeartDays([]); setRange(event.target.value); }}>
                    <option value="1">{t("Today", "আজ")}</option>
                    <option value="7">{t("Last 7 days", "গত ৭ দিন")}</option>
                    <option value="30">{t("Last 30 days", "গত ৩০ দিন")}</option>
                </select>
            </label>
            {days?.length ? <>
                <p>{t("Average recorded sleep", "রেকর্ড করা গড় ঘুম")} {minutes(days.reduce((sum, day) => sum + day.minutes, 0) / days.length)} · {number.format(days.length)} {t("recorded nights", "রাতের রেকর্ড")}</p>
                <ul className="grid gap-2">
                    {days.map(day => <li key={day.date} className="border-t border-pro-border pt-2">
                        <p><time dateTime={day.date}>{new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeZone: "UTC" }).format(new Date(day.date))}</time> · {minutes(day.minutes)} · Google Health</p>
                        <p><time dateTime={day.start}>{dateTime.format(new Date(day.start))}</time> – <time dateTime={day.end}>{dateTime.format(new Date(day.end))}</time></p>
                        {day.stages && <details>
                            <summary>{t("Recorded sleep stages", "রেকর্ড করা ঘুমের পর্যায়")}</summary>
                            <ul>{Object.entries(day.stages).map(([label, value]) => <li key={label}>{label} · {minutes(value)}</li>)}</ul>
                        </details>}
                    </li>)}
                </ul>
            </> : <p>{days ? t("No recorded sleep in this period.", "এই সময়ে ঘুমের রেকর্ড নেই।")
                : message === "error" ? t("Sleep history is unavailable.", "ঘুমের ইতিহাস পাওয়া যাচ্ছে না।")
                : t("Loading sleep history…", "ঘুমের ইতিহাস লোড হচ্ছে…")}</p>}
            {days && <div className="grid gap-2">
                <h3 className="font-semibold">{t("Daily movement", "দৈনিক চলাফেরা")}</h3>
                {stepDays.length ? <ul>{stepDays.map(day => <li key={day.date}>
                    <time dateTime={day.date}>{new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeZone: "UTC" }).format(new Date(day.date))}</time>
                    {day.steps !== undefined && <>{" · "}{number.format(day.steps)} {t("steps", "পদক্ষেপ")}</>}
                    {day.activeMinutes !== undefined && <>{" · "}{minutes(day.activeMinutes)} {t("active", "সক্রিয়")}</>} · Google Health
                </li>)}</ul> : <p>{t("No recorded movement in this period.", "এই সময়ে চলাফেরার রেকর্ড নেই।")}</p>}
            </div>}
            {days && <div className="grid gap-2">
                <h3 className="font-semibold">{t("Daily average heart rate", "দৈনিক গড় হৃদ্‌স্পন্দন")}</h3>
                {heartDays.length ? <ul>{heartDays.map(day => <li key={day.date}>
                    <time dateTime={day.date}>{new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeZone: "UTC" }).format(new Date(day.date))}</time>
                    {" · "}{number.format(day.average)} BPM
                    {day.min !== undefined && day.max !== undefined && <>{" · "}{t("Range", "পরিসর")} {number.format(day.min)}–{number.format(day.max)} BPM</>}
                    {" · Google Health"}
                </li>)}</ul> : <p>{t("No daily heart rate averages in this period.", "এই সময়ে দৈনিক গড় হৃদ্‌স্পন্দনের রেকর্ড নেই।")}</p>}
            </div>}
        </section>
    );
}
