"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Watch } from "./studio/PrototypeIcons";
import { useL } from "./use-l";
import { ui } from "./jibonrekha-ui";

const measurements: Record<string, [string, string]> = {
    steps: ["Steps", "পদক্ষেপ"], heart_average: ["Average heart rate", "গড় হৃদ্‌স্পন্দন"],
    resting_heart: ["Resting heart rate", "বিশ্রামকালীন হৃদ্‌স্পন্দন"], sleep: ["Sleep", "ঘুম"],
    oxygen_saturation: ["Blood oxygen (SpO₂)", "রক্তে অক্সিজেন (SpO₂)"],
    distance: ["Distance", "দূরত্ব"], exercise: ["Exercise duration", "ব্যায়ামের সময়"],
};

type PhoneConnection = { state: "linked" | "unlinked" | "expired"; pending: boolean; lastSavedAt?: string; savedTypes?: string[] };

export function PhoneSync({ onRefresh, focusRequest = 0, hidden = false, overview = false, onConnectionLabel }: { onRefresh?: () => void; focusRequest?: number; hidden?: boolean; overview?: boolean; onConnectionLabel?: (label: string, connected?: boolean) => void }) {
    const t = useL();
    const title = useId();
    const heading = useRef<HTMLHeadingElement>(null);
    const [configured, setConfigured] = useState<boolean | null>(null);
    const [code, setCode] = useState("");
    const [copied, setCopied] = useState(false);
    const [busy, setBusy] = useState(false);
    const [result, setResult] = useState<"error" | "revoked" | "deleted" | "expired" | "copy-error" | "nothing" | "refreshed" | null>(null);
    const statusFetched = useRef(false);
    const [confirmDelete, setConfirmDelete] = useState(false);
    const [connection, setConnection] = useState<PhoneConnection | null>(null);
    const [check, setCheck] = useState(0);
    const [checkFailed, setCheckFailed] = useState(false);

    useEffect(() => {
        if (hidden || (!focusRequest && window.location.hash !== "#phone-sync")) return;
        heading.current?.focus();
    }, [focusRequest, hidden]);

    useEffect(() => {
        // While hidden, only the first status fetch runs (it feeds the rail label).
        if (hidden && statusFetched.current) return;
        const request = new AbortController();
        let next: ReturnType<typeof setTimeout>;
        async function refresh() {
            if (document.hidden) { if (code && !request.signal.aborted) next = setTimeout(() => void refresh(), 4000); return; }
            try {
                const response = await fetch("/api/jibonrekha/phone-sync", { signal: request.signal, cache: "no-store" });
                if (!response.ok) throw new Error();
                const status = await response.json();
                if (request.signal.aborted) return;
                statusFetched.current = true;
                setConfigured(status.configured === true);
                setCheckFailed(false);
                setConnection(status.connection ?? null);
                if (code && status.connection?.state === "linked" && status.connection.pending === false) {
                    setCode("");
                    setCopied(false);
                    return;
                }
            } catch {
                if (!request.signal.aborted) setCheckFailed(true);
            }
            if (code && !request.signal.aborted) next = setTimeout(() => void refresh(), 4000);
        }
        void refresh();
        return () => { request.abort(); clearTimeout(next); };
    }, [check, code, hidden]);

    useEffect(() => {
        if (!code) return;
        const timer = setTimeout(() => { setCode(""); setCopied(false); setResult("expired"); }, 300_000);
        return () => clearTimeout(timer);
    }, [code]);

    const connectionLabel = checkFailed ? t("Status unavailable", "অবস্থা জানা যাচ্ছে না")
        : configured === null ? t("Checking…", "পরীক্ষা হচ্ছে…")
        : !configured ? t("Unavailable", "চালু নেই")
        : code ? t("Waiting for code", "কোড অপেক্ষায়")
        : connection?.state === "linked" ? t("Connected", "যুক্ত")
        : connection?.state === "expired" ? t("Link expired", "মেয়াদ শেষ")
        : t("Not connected", "যুক্ত নয়");
    const sourceConnected = Boolean(configured && !checkFailed && !code && connection?.state === "linked");
    useEffect(() => { onConnectionLabel?.(connectionLabel, sourceConnected); }, [onConnectionLabel, connectionLabel, sourceConnected]);

    const lastSaved = connection?.lastSavedAt && new Intl.DateTimeFormat(t.bn ? "bn-BD" : "en", {
        dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Dhaka",
    }).format(new Date(connection.lastSavedAt));
    const savedTypes = (connection?.savedTypes ?? []).flatMap(key => Object.hasOwn(measurements, key) ? [t(...measurements[key])] : []);

    async function perform(action: "prepare" | "revoke", deleteImports = false) {
        if (busy) return;
        const wasLinked = connection?.state === "linked";
        const hadImports = savedTypes.length > 0;
        const previousCode = code;
        setBusy(true);
        setResult(null);
        if (action === "revoke") setCode("");
        setCopied(false);
        try {
            const response = await fetch("/api/jibonrekha/phone-sync", {
                method: "POST", headers: { "Content-Type": "application/json" },
                body: JSON.stringify(action === "prepare" ? { action } : { action, deleteImports }),
            });
            if (!response.ok) throw new Error();
            const result = await response.json();
            if (action === "prepare") setCode(result.code);
            else {
                setConfirmDelete(false);
                setResult(!wasLinked && !hadImports ? "nothing" : deleteImports ? "deleted" : "revoked");
                setCheck(value => value + 1);
                onRefresh?.();
            }
        } catch {
            // A failed prepare leaves the still-valid code in place.
            if (action === "prepare" && previousCode) setCode(previousCode);
            setResult("error");
        } finally {
            setBusy(false);
        }
    }

    async function copyCode(value: string) {
        try {
            await navigator.clipboard.writeText(value);
            setCopied(true);
            setResult(null);
        } catch {
            setCopied(false);
            setResult("copy-error");
        }
    }

    if (hidden) return null;
    return <section id="phone-sync" aria-labelledby={title} className="jr-health-provider grid min-w-0 gap-2 scroll-mt-20">
        <h2 id={title} ref={heading} tabIndex={-1} className="font-semibold"><Watch size={24} aria-hidden="true" />{t("Smartwatch connect · Android", "স্মার্টওয়াচ সংযোগ · Android")}</h2>
        <div className="grid gap-3 text-sm">
            {configured === null && !checkFailed && <p role="status">{t("Checking smartwatch connect…", "স্মার্টওয়াচ সংযোগ যাচাই হচ্ছে…")}</p>}
            {checkFailed && <p role="status">{t("Smartwatch connect status is unavailable.", "স্মার্টওয়াচ সংযোগের অবস্থা জানা যায়নি।")}{" "}
                <button type="button" className={ui.link} onClick={() => setCheck(value => value + 1)}>{t("Try again", "আবার চেষ্টা করুন")}</button></p>}
            {configured === false && <p role="status">{t("Smartwatch linking is not switched on for this site yet. The connect option stays here; measurements can still be entered manually until it is enabled.", "এই সাইটে স্মার্টওয়াচ যুক্ত করা এখনো চালু হয়নি। সংযোগের অপশন এখানেই থাকবে; চালু না হওয়া পর্যন্ত মাপ নিজে লিখে রাখতে পারেন।")}</p>}
            {configured && <>
                <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                {connection && <p role="status" className={ui.tag}>{connection.state === "linked" ? t("Smartwatch linked", "ঘড়ি যুক্ত আছে")
                    : connection.state === "expired" ? t("Link expired", "সংযোগের মেয়াদ শেষ") : t("Smartwatch unlinked", "ঘড়ি যুক্ত নেই")}</p>}
                {lastSaved && <p>{t("Last sync", "শেষ সিঙ্ক")} <time dateTime={connection?.lastSavedAt}>{lastSaved}</time></p>}
                </div>
                {overview && connection?.state === "linked" && savedTypes.length > 0 &&
                    <p>{t("Arrived from your smartwatch", "ঘড়ি থেকে এসেছে")} · {savedTypes.join(t(", ", ", "))}</p>}
                {overview && connection?.state !== "linked" &&
                    <p>{t("Keep your smartwatch connected to your phone by Bluetooth. Get a code here, paste it in the PROHOR Sync app, choose measurements, then tap Sync now — they arrive here directly.", "স্মার্টওয়াচটি ব্লুটুথে ফোনের সঙ্গে যুক্ত রাখুন। এখান থেকে কোড নিয়ে প্রহর সিঙ্ক অ্যাপে বসান, মাপ বাছুন, Sync now চাপুন — মাপ সরাসরি এখানে এসে যাবে।")}</p>}
                <details open={!overview} className="jr-history-detail-disclosure">
                <summary>{connection?.state === "linked" ? t("Manage smartwatch", "ঘড়ির সংযোগ পরিচালনা") : t("Set up smartwatch connect", "স্মার্টওয়াচ সংযোগ চালু করুন")}</summary>
                <div className="grid gap-3">
                {savedTypes.length > 0 && <p>{t("Saved measurements", "সংরক্ষিত মাপ")} · {savedTypes.join(t(", ", ", "))}</p>}
                <ol className="grid list-decimal gap-1 ps-5">
                    <li>{t("Connect your smartwatch to your phone by Bluetooth, the way you normally use it.", "স্মার্টওয়াচটি ব্লুটুথে ফোনের সঙ্গে যুক্ত করুন, যেভাবে সাধারণত ব্যবহার করেন।")}</li>
                    <li>{t("Get the one-time code below and paste it in the PROHOR Sync app on Android.", "নিচের একবারের কোড নিয়ে অ্যান্ড্রয়েডের প্রহর সিঙ্ক অ্যাপে বসান।")}</li>
                    <li>{t("Choose measurements, allow access in Health Connect, then tap Sync now.", "মাপ বেছে নিন, হেলথ কানেক্টে অনুমতি দিন, তারপর এখন সিঙ্ক করুন চাপুন।")}</li>
                    <li>{t("Measurements then arrive here directly.", "তারপর মাপ সরাসরি এখানে এসে যাবে।")}</li>
                </ol>
                <button type="button" className={`${ui.primary} w-fit`} disabled={busy} onClick={() => void perform("prepare")}>
                    {busy ? t("Working…", "কাজ চলছে…") : connection?.state === "linked" ? t("Get a new smartwatch link code", "ঘড়ি যুক্ত করার নতুন কোড নিন") : t("Get a one-time link code", "একবারের সংযোগ কোড নিন")}
                </button>
                {code && <div className="grid gap-2">
                    <p className="break-all">{t("Enter this code in PROHOR Sync within five minutes", "পাঁচ মিনিটের মধ্যে প্রহর সিঙ্কে এই কোড দিন")} <output className="block select-all font-mono" dir="ltr">{code}</output></p>
                    {navigator.clipboard && <div className="flex flex-wrap gap-2">
                        {window.location.protocol === "https:" && <button type="button" className={`${ui.secondary} w-fit`} onClick={() => {
                            void copyCode(`${window.location.origin}/#prohor-link=${code}`);
                        }}>{t("Copy for PROHOR Sync", "প্রহর সিঙ্কের জন্য কপি করুন")}</button>}
                        <button type="button" className={ui.link} onClick={() => void copyCode(code)}>{t("Copy code only", "শুধু কোড কপি করুন")}</button>
                    </div>}
                    {copied && <p role="status">{t("Code copied", "কোড কপি হয়েছে")}</p>}
                </div>}
                <button type="button" className={`${ui.link} w-fit`} onClick={() => {
                    setCheck(value => value + 1);
                    setResult("refreshed");
                    onRefresh?.();
                }}>{t("Refresh saved measurements", "সংরক্ষিত মাপ হালনাগাদ করুন")}</button>
                <details>
                  <summary className={ui.link}>{t("Smartwatch privacy and data", "ঘড়ির গোপনীয়তা ও তথ্য")}</summary>
                  <p className={ui.hint}>{t("You can choose measurements and manage automatic sync in the PROHOR Sync app on your phone.", "ফোনে প্রহর সিঙ্ক অ্যাপ থেকে মাপ বেছে নিতে ও স্বয়ংক্রিয় সিঙ্ক পরিচালনা করতে পারেন।")}</p>
                  <div className="flex flex-wrap gap-2">
                    <button type="button" className={ui.link} disabled={busy} onClick={() => void perform("revoke")}>{t("Disconnect smartwatch", "ঘড়ি বিচ্ছিন্ন করুন")}</button>
                    <button type="button" className={ui.link} disabled={busy} onClick={() => setConfirmDelete(true)}>{t("Remove imported smartwatch measurements", "ঘড়ি থেকে আনা মাপ মুছুন")}</button>
                  </div>
                {confirmDelete && <div className="grid gap-2">
                    <p>{t("This removes saved smartwatch measurements and disconnects the smartwatch.", "ঘড়ি থেকে আনা মাপ মুছে ঘড়ি বিচ্ছিন্ন হবে।")}</p>
                    <div className="flex flex-wrap gap-2">
                        <button type="button" className={ui.danger} disabled={busy} onClick={() => void perform("revoke", true)}>{t("Confirm removal", "মুছে ফেলা নিশ্চিত করুন")}</button>
                        <button type="button" className={ui.secondary} disabled={busy} onClick={() => setConfirmDelete(false)}>{t("Cancel", "বাতিল করুন")}</button>
                    </div>
                </div>}
                </details>
                </div>
                </details>
            </>}
            {result && <p role={result === "error" ? "alert" : "status"}>{result === "error"
                ? t("Could not complete the request. Try again.", "অনুরোধ সম্পন্ন হয়নি। আবার চেষ্টা করুন।")
                : result === "copy-error" ? t("Copy did not work. Select and copy the code above.", "কপি হয়নি। ওপরের কোড বেছে নিয়ে কপি করুন।")
                : result === "expired" ? t("This code expired. Get a new one to link.", "কোডের মেয়াদ শেষ। সংযোগের জন্য নতুন কোড নিন।")
                : result === "revoked" ? t("Smartwatch disconnected. Saved measurements remain.", "ঘড়ি বিচ্ছিন্ন হয়েছে। সংরক্ষিত মাপ থাকবে।")
                : result === "nothing" ? t("No smartwatch was linked; nothing to remove.", "ঘড়ি যুক্ত ছিল না; মোছার মতো আমদানি ছিল না।")
                : result === "refreshed" ? t("Refreshed.", "হালনাগাদ হয়েছে।")
                : t("Smartwatch measurements removed and the smartwatch disconnected.", "ঘড়ির মাপ মুছে ঘড়ি বিচ্ছিন্ন করা হয়েছে।")}</p>}
        </div>
    </section>;
}
