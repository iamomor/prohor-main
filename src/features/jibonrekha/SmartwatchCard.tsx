"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Bluetooth } from "lucide-react";
import { Watch } from "./studio/PrototypeIcons";
import { AppDialog } from "@/components/ui/AppDialog";
import {
  WatchConnection, connectionQuality, detectSupport,
  type Availability, type Battery, type ConnectionState, type Pulse, type Support, type WatchDevice,
} from "@/lib/bluetooth/watch-connection";
import { ui } from "./jibonrekha-ui";
import { useL } from "./use-l";

type Copy = readonly [en: string, bn: string];
type Platform = "android" | "windows" | "mac" | "other";

const failures = {
  cancelled: ["The device list was closed without choosing a watch. Search again when your watch is nearby.", "কোনো ঘড়ি না বেছে তালিকাটি বন্ধ করা হয়েছে। ঘড়ি কাছে রেখে আবার খুঁজুন।"],
  "no-selection": ["No device selected or found. Make sure Bluetooth is on, keep the watch nearby and search again.", "কোনো ডিভাইস বেছে নেওয়া হয়নি বা পাওয়া যায়নি। ব্লুটুথ চালু আছে কি না দেখুন, ঘড়ি কাছে রাখুন এবং আবার খুঁজুন।"],
  "bluetooth-unavailable": ["Bluetooth is off or not available on this device. Turn on Bluetooth, then search again.", "এই ডিভাইসে ব্লুটুথ বন্ধ বা পাওয়া যাচ্ছে না। ব্লুটুথ চালু করে আবার খুঁজুন।"],
  denied: ["Bluetooth permission was refused. Allow Bluetooth for this browser (on Android, also “Nearby devices”), then search again.", "ব্লুটুথের অনুমতি দেওয়া হয়নি। এই ব্রাউজারকে ব্লুটুথের অনুমতি দিন (অ্যান্ড্রয়েডে “কাছের ডিভাইস”-এর অনুমতিও), তারপর আবার খুঁজুন।"],
  policy: ["Bluetooth is blocked for this page by the browser or site settings.", "ব্রাউজার বা সাইটের সেটিংসে এই পৃষ্ঠার জন্য ব্লুটুথ বন্ধ রাখা আছে।"],
  "chooser-open": ["An earlier device request may still be open. Check your browser windows and close the picker before searching again. If you cannot find it, save any drafts before reloading this page.", "আগের ডিভাইস অনুরোধটি এখনও খোলা থাকতে পারে। ব্রাউজারের উইন্ডোগুলো দেখুন এবং আবার খোঁজার আগে তালিকাটি বন্ধ করুন। তালিকা না পেলে পৃষ্ঠাটি রিলোড করার আগে খসড়া সংরক্ষণ করুন।"],
  "activation-required": ["Select Search for devices directly in this browser tab to open the device picker.", "ডিভাইসের তালিকা খুলতে এই ব্রাউজার ট্যাবেই ডিভাইস খুঁজুন বোতামটি চাপুন।"],
  "chooser-failed": ["The browser could not complete the device search. Open PROHOR in a regular Chrome or Edge tab and try again.", "ব্রাউজার ডিভাইস খোঁজা শেষ করতে পারেনি। Chrome বা Edge-এর সাধারণ ট্যাবে প্রহর খুলে আবার চেষ্টা করুন।"],
  busy: ["The watch or Bluetooth is busy, often because its phone app is using it. Wait a moment and try again.", "ঘড়ি বা ব্লুটুথ এখন ব্যস্ত, সাধারণত ফোনের অ্যাপ ঘড়িটি ব্যবহার করলে এমন হয়। একটু পরে আবার চেষ্টা করুন।"],
  "connect-failed": ["The watch was chosen but did not connect. Keep it close and awake, then try again.", "ঘড়ি বেছে নেওয়া হয়েছে, কিন্তু সংযোগ হয়নি। ঘড়ি কাছে ও চালু রেখে আবার চেষ্টা করুন।"],
  timeout: ["The watch did not respond in time. Keep it close and awake, then try again.", "ঘড়ি সময়মতো সাড়া দেয়নি। ঘড়ি কাছে ও চালু রেখে আবার চেষ্টা করুন।"],
  "not-paired": ["The watch refused the connection. It may need pairing with this device first, or may connect only to its own app.", "ঘড়িটি সংযোগ নেয়নি। হয়তো আগে এই ডিভাইসের সঙ্গে পেয়ার করতে হবে, অথবা ঘড়িটি শুধু নিজের অ্যাপের সঙ্গেই যুক্ত হয়।"],
} as const satisfies Record<string, Copy>;

const ends = {
  user: ["Disconnected. Live readings were cleared.", "সংযোগ বিচ্ছিন্ন হয়েছে। চলতি মান মুছে দেওয়া হয়েছে।"],
  lost: ["The Bluetooth link ended. Live readings were cleared.", "ঘড়ির ব্লুটুথ সংযোগ কেটে গেছে। চলতি মান মুছে দেওয়া হয়েছে।"],
  hidden: ["Disconnected after this page stayed in the background for a minute. Live readings were cleared.", "পৃষ্ঠাটি এক মিনিট পেছনে থাকায় সংযোগ বন্ধ হয়েছে। চলতি মান মুছে দেওয়া হয়েছে।"],
  expired: ["The 30-minute live session ended and readings were cleared. Reconnect to continue.", "৩০ মিনিটের চলতি সংযোগ শেষ হয়েছে, মান মুছে দেওয়া হয়েছে। চালিয়ে যেতে আবার সংযোগ করুন।"],
} as const satisfies Record<string, Copy>;

const blocked = {
  unsupported: ["This browser cannot connect to Bluetooth watches. Use Chrome or Edge on Android, Windows, macOS or ChromeOS. Browsers on iPhone and iPad do not support this.", "এই ব্রাউজার ব্লুটুথ ঘড়ির সঙ্গে যুক্ত হতে পারে না। অ্যান্ড্রয়েড, উইন্ডোজ, ম্যাকওএস বা ক্রোমওএস-এ Chrome বা Edge ব্যবহার করুন। আইফোন ও আইপ্যাডের ব্রাউজারে এটি চলে না।"],
  insecure: ["Bluetooth needs a secure (https) page. Open PROHOR from its secure address.", "ব্লুটুথের জন্য নিরাপদ (https) পৃষ্ঠা দরকার। প্রহর এর নিরাপদ ঠিকানা থেকে খুলুন।"],
  policy: failures.policy,
} as const satisfies Record<Exclude<Support, "supported">, Copy>;

const pulseCopy = {
  checking: ["Checking…", "দেখা হচ্ছে…"],
  waiting: ["Waiting for the first reading…", "প্রথম মানের অপেক্ষা…"],
  "no-data": ["No readings are arriving. The watch may need a heart-rate sharing mode turned on, or may not share pulse with browsers.", "কোনো মান আসছে না। ঘড়িতে হৃদস্পন্দন শেয়ার করার মোড চালু করতে হতে পারে, অথবা ঘড়িটি ব্রাউজারকে নাড়ির তথ্য দেয় না।"],
  stale: ["No new reading for 10 seconds. The old reading was cleared.", "১০ সেকেন্ডে নতুন মান আসেনি। আগের মান মুছে দেওয়া হয়েছে।"],
  "poor-contact": ["The watch reports poor skin contact. Check how it fits.", "ঘড়ি ত্বকে ঠিকমতো লাগছে না বলে জানাচ্ছে। ঘড়ির ফিট দেখে নিন।"],
  unavailable: ["Pulse was unavailable in this connection.", "এই সংযোগে নাড়ির তথ্য পাওয়া যায়নি।"],
  denied: ["Access to heart rate was refused.", "হৃদস্পন্দনের তথ্যের অনুমতি মেলেনি।"],
  malformed: ["The watch sent a reading that could not be read.", "ঘড়ির পাঠানো মান পড়া যায়নি।"],
  failed: ["The heart-rate check could not finish.", "হৃদস্পন্দন দেখা শেষ করা যায়নি।"],
  timeout: ["The heart-rate check timed out.", "সময়ের মধ্যে নাড়ির তথ্য পাওয়া যায়নি।"],
  "subscription-failed": ["Live pulse updates could not start.", "নাড়ির চলতি তথ্য চালু করা যায়নি।"],
} as const satisfies Record<Exclude<Pulse["kind"], "sample">, Copy>;

const batteryCopy = {
  checking: ["Checking…", "দেখা হচ্ছে…"],
  unavailable: ["Battery was unavailable in this connection.", "এই সংযোগে ব্যাটারির তথ্য পাওয়া যায়নি।"],
  denied: ["Access was refused.", "অনুমতি মেলেনি।"],
  malformed: ["The value could not be read.", "মানটি পড়া যায়নি।"],
  failed: ["Could not be read.", "পড়া যায়নি।"],
  timeout: ["The battery check timed out.", "সময়ের মধ্যে ব্যাটারির তথ্য পাওয়া যায়নি।"],
} as const satisfies Record<Exclude<Battery["kind"], "sample">, Copy>;

const platformSteps: Record<Platform, Copy> = {
  android: ["Android: swipe down from the top and tap Bluetooth so it is on. If asked, allow Chrome to find “Nearby devices” (on older Android, Location).", "অ্যান্ড্রয়েড: ওপর থেকে নিচে টেনে ব্লুটুথ চালু করুন। জানতে চাইলে Chrome-কে “কাছের ডিভাইস” (পুরনো অ্যান্ড্রয়েডে লোকেশন) খোঁজার অনুমতি দিন।"],
  windows: ["Windows: open Settings › Bluetooth & devices and switch Bluetooth on.", "উইন্ডোজ: Settings › Bluetooth & devices খুলে ব্লুটুথ চালু করুন।"],
  mac: ["Mac: open System Settings › Bluetooth and switch it on. If asked, allow the browser to use Bluetooth.", "ম্যাক: System Settings › Bluetooth খুলে চালু করুন। জানতে চাইলে ব্রাউজারকে ব্লুটুথ ব্যবহারের অনুমতি দিন।"],
  other: ["Open your device's settings and switch Bluetooth on.", "ডিভাইসের সেটিংস খুলে ব্লুটুথ চালু করুন।"],
};

function platformOf(): Platform {
  const agent = typeof navigator === "undefined" ? "" : navigator.userAgent;
  if (/android/i.test(agent)) return "android";
  if (/windows/i.test(agent)) return "windows";
  if (/macintosh|mac os/i.test(agent)) return "mac";
  return "other";
}

/** Jibonrekha › Health: a sibling of the Google Health card for a nearby Bluetooth watch. */
export function SmartwatchCard({ focusRequest = 0, phoneSyncEnabled = false, overview = false, onManage, onConnectionLabel }: {
  focusRequest?: number; phoneSyncEnabled?: boolean; overview?: boolean; onManage?: () => void; onConnectionLabel?: (label: string, connected?: boolean) => void;
}) {
  const L = useL();
  const title = useId();
  const cardHeading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (overview || (!focusRequest && window.location.hash !== "#smartwatch")) return;
    cardHeading.current?.focus({ preventScroll: true });
    cardHeading.current?.scrollIntoView({ block: "start" });
  }, [focusRequest, overview]);
  const panelTitle = useId();
  const pairingNote = useId();
  const headingRef = useRef<HTMLHeadingElement>(null);
  const searchRef = useRef<HTMLButtonElement>(null);
  const openerRef = useRef<HTMLButtonElement>(null);
  const [connection] = useState(() => new WatchConnection());
  const [state, setState] = useState<ConnectionState>(connection.state);
  const [open, setOpen] = useState(false);
  const [allowRecovery, setAllowRecovery] = useState(false);
  const allowSaving = process.env.NEXT_PUBLIC_PROHOR_BLE_SAVE !== "false";
  const [captureStatus, setCaptureStatus] = useState<"idle" | "working" | "saved" | "already-saved" | "deleted" | "failed">("idle");
  const savedPulseKey = useRef<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  async function updatePulse(pulse?: Extract<Pulse, { kind: "sample" }>) {
    if (captureStatus === "working") return;
    const pulseKey = pulse ? `${pulse.receivedAt}:${pulse.bpm}` : null;
    if (pulseKey && savedPulseKey.current === pulseKey) { setCaptureStatus("already-saved"); return; }
    setCaptureStatus("working");
    try {
      const response = await fetch("/api/jibonrekha/bluetooth-pulse", {
        method: pulse ? "POST" : "DELETE", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(pulse ? { consent: true, bpm: pulse.bpm, at: new Date(pulse.receivedAt).toISOString() } : { confirm: true }),
      });
      if (!response.ok) throw Error("pulse save");
      savedPulseKey.current = pulseKey;
      setCaptureStatus(pulse ? "saved" : "deleted");
      setConfirmDelete(false);
      window.dispatchEvent(new Event("prohor:phone-sync-change"));
    } catch { setCaptureStatus("failed"); }
  }
  const [support, setSupport] = useState<Support>("supported");
  const [availability, setAvailability] = useState<Availability>("unknown");
  const [permitted, setPermitted] = useState<WatchDevice[]>([]);
  const [platform, setPlatform] = useState<Platform>("other");

  // One session per mounted card. Account change (keyed), route change and page exit all dispose it.
  useEffect(() => {
    const unsubscribe = connection.subscribe(setState);
    const onVisibility = () => connection.visibility(document.hidden);
    const onPageHide = () => { connection.dispose(); setAllowRecovery(false); setState({ phase: "ready" }); };
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pagehide", onPageHide);
    return () => {
      unsubscribe();
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pagehide", onPageHide);
      connection.dispose();
    };
  }, [connection]);

  // Capability hints for the panel. None of this is awaited by the search click.
  useEffect(() => {
    if (!open) return;
    let live = true;
    void WatchConnection.availability().then(value => { if (live) setAvailability(value); });
    if (!connection.hasDevice) void WatchConnection.permittedDevices().then(list => { if (live) setPermitted(list); });
    const stop = WatchConnection.watchAvailability(value => { if (live) setAvailability(value); });
    requestAnimationFrame(() => headingRef.current?.focus());
    return () => { live = false; stop(); setPermitted([]); };
  }, [open, connection]);

  const say = ([en, bn]: Copy) => L(en, bn);
  const locale = L.bn ? "bn-BD" : "en";
  const number = (value: number) => value.toLocaleString(locale);
  const quality = connectionQuality(state);
  const retryPending = state.phase === "disconnected" && state.retryPending === true;
  const reconnecting = retryPending || (state.phase === "connecting" && state.recovering === true);
  const busy = state.phase === "choosing" || state.phase === "connecting" || retryPending;
  const linked = state.phase === "connected" || state.phase === "connecting";
  const device = state.phase === "connected" || state.phase === "connecting" || state.phase === "disconnected" ? state.device : null;
  const unnamed = L("Your watch", "আপনার ঘড়ি");

  const status: { text: string; tone?: "success" | "warning" | "error" } =
    state.phase === "connected"
      ? quality === "live" ? { text: L("Connected", "সংযুক্ত"), tone: "success" }
        : quality === "checking" ? { text: L("Connected · checking data", "সংযুক্ত · তথ্য দেখা হচ্ছে"), tone: "success" }
          : { text: L("Connected · limited data", "সংযুক্ত · সীমিত তথ্য"), tone: "warning" }
      : reconnecting ? { text: L("Reconnecting…", "আবার সংযোগ হচ্ছে…"), tone: "warning" }
        : state.phase === "connecting" ? { text: L("Connecting…", "সংযোগ হচ্ছে…") }
        : state.phase === "choosing" ? { text: L("Choosing a watch…", "ঘড়ি বাছাই চলছে…") }
          : state.phase === "blocked" ? { text: L("Not available in this browser", "এই ব্রাউজারে চালু নেই"), tone: "warning" }
            : { text: L("Not connected", "সংযুক্ত নয়") };

  const announcement = reconnecting
    ? L("Connection lost. Trying to reconnect…", "সংযোগ কেটে গেছে। আবার সংযোগের চেষ্টা চলছে…")
    : state.phase === "choosing" ? state.delayed
      ? L("Still waiting for the browser. Check if the picker is behind another window. You can stop waiting here and close the picker in your browser.", "ব্রাউজারের উত্তরের অপেক্ষায়। তালিকাটি অন্য উইন্ডোর পেছনে আছে কি না দেখুন। এখানে অপেক্ষা বন্ধ করে ব্রাউজারে তালিকাটি বন্ধ করতে পারেন।")
      : L("Waiting for the browser’s device picker. Choose only your own watch if the picker appears.", "ব্রাউজারের ডিভাইস তালিকার অপেক্ষায়। তালিকা দেখা গেলে শুধু নিজের ঘড়িটি বেছে নিন।")
      : state.phase === "connecting" ? L(`Connecting to ${device ?? unnamed}…`, `${device ?? unnamed}-এর সঙ্গে সংযোগ হচ্ছে…`)
        : state.phase === "connected" ? quality === "checking" ? L("Connected. Checking which health data this watch shares…", "সংযুক্ত হয়েছে। ঘড়িটি কোন স্বাস্থ্য-তথ্য দেয় তা দেখা হচ্ছে…")
          : quality === "live" ? L("Connected with live pulse.", "সংযুক্ত, নাড়ির চলতি মান আসছে।")
            : state.pulse.kind === "unavailable" && state.battery.kind === "unavailable"
              ? L("Watch connected. Pulse and battery information were unavailable in this connection.", "ঘড়ি সংযুক্ত হয়েছে। এই সংযোগে নাড়ির গতি বা ব্যাটারির তথ্য পাওয়া যায়নি।")
              : L("Connected with limited data.", "সংযুক্ত, তবে তথ্য সীমিত।")
          : state.phase === "failed" ? say(failures[state.reason])
            : state.phase === "disconnected" ? say(ends[state.reason])
              : state.phase === "blocked" ? say(blocked[state.reason])
                : "";

  const time = (at: number) => new Date(at).toLocaleTimeString(locale);

  function pulseLine(pulse: Pulse) {
    if (pulse.kind !== "sample") return say(pulseCopy[pulse.kind]);
    return `${number(pulse.bpm)} ${L("bpm", "বিপিএম")} · ${L("received", "পাওয়া গেছে")} ${time(pulse.receivedAt)}`;
  }

  function batteryLine(battery: Battery) {
    if (battery.kind !== "sample") return say(batteryCopy[battery.kind]);
    return (battery.percent / 100).toLocaleString(locale, { style: "percent" });
  }

  const statusText = status.text;
  const sourceConnected = state.phase === "connected" && state.pulse.kind === "sample";
  useEffect(() => { onConnectionLabel?.(statusText, sourceConnected); }, [onConnectionLabel, statusText, sourceConnected]);
  useEffect(() => () => onConnectionLabel?.(""), [onConnectionLabel]);

  const readings = state.phase === "connected" && <dl className="grid gap-2 text-sm">
    <div className="grid gap-0.5">
      <dt className="font-semibold">{L("Live pulse (consumer watch)", "নাড়ির চলতি গতি (সাধারণ স্মার্টওয়াচ)")}</dt>
      <dd className="text-pro-muted" data-watch-pulse>{pulseLine(state.pulse)}</dd>
    </div>
    <div className="grid gap-0.5">
      <dt className="font-semibold">{L("Watch battery", "ঘড়ির ব্যাটারি")}</dt>
      <dd className="text-pro-muted">{batteryLine(state.battery)}</dd>
    </div>
  </dl>;

  function openPanel() {
    setSupport(detectSupport());
    setPlatform(platformOf());
    setOpen(true);
  }

  function disconnect() {
    connection.disconnect();
  }

  // The opener changes once connected (Connect → Manage), so focus returns to whichever is present now.
  function close() {
    connection.setRecoveryAllowed(false);
    setAllowRecovery(false);
    connection.abandonSearch();
    setOpen(false);
    requestAnimationFrame(() => openerRef.current?.focus({ preventScroll: true }));
  }

  if (overview && !open) {
    const pulse = state.phase === "connected" && state.pulse.kind === "sample" ? state.pulse : null;
    if (state.phase === "ready") return <section className="jr-watch-off" aria-label={L("Your watch", "আপনার ঘড়ি")}>
      <Watch size={20} aria-hidden="true" /><p>{L("Connect a smartwatch to see live pulse and battery.", "স্মার্টওয়াচ যুক্ত করলে চলতি নাড়ি আর ব্যাটারি দেখা যাবে।")}</p>
      <button type="button" className={`${ui.secondary} ${ui.small}`} onClick={onManage}>{L("Connect watch", "ঘড়ি যুক্ত করুন")}</button>
    </section>;
    return <section className="jr-watch-live" aria-label={L("Your watch", "আপনার ঘড়ি")}>
      <header><span><Watch size={17} aria-hidden="true" /><b>{L("Your watch", "আপনার ঘড়ি")}</b> · {statusText}
        {state.phase === "connected" && <> · {L("Battery", "ব্যাটারি")} {batteryLine(state.battery)}</>}</span>
        <small>{L("Experimental", "পরীক্ষামূলক")}</small>
      </header>
      {pulse ? <div className="jr-watch-trace">
        <div><small>{L("Latest live pulse", "শেষ চলতি নাড়ির মাপ")}</small><strong data-watch-pulse>{number(pulse.bpm)} <em>bpm</em></strong></div>
        {/* No ECG trace is measured by a consumer watch pulse, so none is drawn:
            the same 64px slot carries an honest label instead of a fabricated waveform. */}
        <p className="jr-watch-trace-note">{L("Live number from your watch. No ECG trace is measured.", "ঘড়ি থেকে চলতি সংখ্যা। কোনো ECG রেখা মাপা হয় না।")}</p>
      </div> : <div className="jr-watch-message">
        <p role="status">{announcement}</p>
      </div>}
      <footer>{pulse && <small>{L("Only while this page is open, for up to 30 minutes", "শুধু এই পাতা খোলা থাকলে, সর্বোচ্চ ৩০ মিনিট")}</small>}
        {allowSaving && pulse ? <button type="button" disabled={captureStatus === "working"} onClick={() => void updatePulse(pulse)}>{L("Save this pulse", "এই নাড়ি সেভ করুন")}</button>
          : <button type="button" onClick={onManage}>{!pulse ? L("Try again", "আবার চেষ্টা") : L("Manage connection", "সংযোগ পরিচালনা করুন")}</button>}
      </footer>
      {allowSaving && captureStatus !== "idle" && captureStatus !== "deleted" && <p role="status">{captureStatus === "working"
        ? L("Saving…", "সংরক্ষণ হচ্ছে…") : captureStatus === "already-saved" ? L("This reading is already saved", "এই মাপটি আগেই সংরক্ষিত") : captureStatus === "saved" ? L("Pulse saved", "নাড়ির মাপ সংরক্ষিত")
        : L("Could not save this pulse. Try with a new reading.", "নাড়ির মাপ রাখা যায়নি। নতুন মাপ দিয়ে চেষ্টা করুন।")}</p>}
    </section>;
  }

  return <section id="smartwatch" aria-labelledby={title} className="jr-google-card jr-watch-card scroll-mt-20" lang={L.bn ? "bn" : "en"}>
    <div className="grid gap-4">
      <header className="jr-google-header">
        <div className="flex min-w-0 items-start gap-4">
          <span className="jr-google-logo" aria-hidden="true"><Watch size="1.35em" /></span>
          <div className="grid min-w-0 gap-1">
            <h2 id={title} ref={cardHeading} tabIndex={-1} className="scroll-mt-24 font-semibold">{L("Bluetooth smartwatch", "ব্লুটুথ স্মার্টওয়াচ")} <small>{L("Experimental", "পরীক্ষামূলক")}</small></h2>
            <span className="jr-google-state" data-tone={status.tone} data-watch-status><i aria-hidden="true" />{status.text}</span>
          </div>
        </div>
      </header>

      {linked
        ? <div className="grid min-w-0 gap-2 [overflow-wrap:anywhere]">
          <p className="font-semibold">{device ?? unnamed}</p>
          {readings}
          <p className="text-sm text-pro-muted">{allowSaving ? L("To save a live pulse, open Manage connection and choose Save this pulse.", "চলতি নাড়ির মাপ রাখতে সংযোগ পরিচালনা খুলে মাপটি সংরক্ষণ করুন।") : L("Shown live on this page only. Not saved to your records.", "শুধু এই পৃষ্ঠায় চলতি অবস্থায় দেখা যায়। আপনার রেকর্ডে সংরক্ষণ হয় না।")}</p>
        </div>
        : <p className="text-sm text-pro-muted">{state.phase === "blocked" ? say(blocked[state.reason]) : state.phase === "disconnected" ? say(ends[state.reason]) : L(
          "Optional direct Bluetooth: only live pulse and battery. Steps and sleep do not come this way — for all measurements, keep the watch connected to your phone by Bluetooth and use Smartwatch connect with the PROHOR Sync app.",
          "ঐচ্ছিক সরাসরি ব্লুটুথ: শুধু চলতি নাড়ি ও ব্যাটারি। পদক্ষেপ বা ঘুম আসে না — সব মাপের জন্য ঘড়ি ব্লুটুথে ফোনের সঙ্গে যুক্ত রেখে প্রহর সিঙ্ক অ্যাপ দিয়ে স্মার্টওয়াচ সংযোগ ব্যবহার করুন।")}</p>}

      <div className="flex flex-wrap gap-2">
        {linked
          ? <>
            <button ref={openerRef} type="button" className={ui.secondary} aria-haspopup="dialog" onClick={openPanel}>{L("Manage connection", "সংযোগ পরিচালনা করুন")}</button>
            <button type="button" className={ui.secondary} onClick={disconnect}>{L("Disconnect", "সংযোগ বিচ্ছিন্ন করুন")}</button>
          </>
          : <button ref={openerRef} type="button" className={`${ui.primary} w-fit`} aria-haspopup="dialog" onClick={openPanel}>
            <Bluetooth size={20} aria-hidden="true" />{L("Connect smartwatch", "স্মার্টওয়াচ সংযোগ করুন")}
          </button>}
      </div>
      {allowSaving && <details>
        <summary className={ui.link}>{L("Saved Bluetooth readings", "সংরক্ষিত ব্লুটুথ মাপ")}</summary>
        <div className="mt-2 grid gap-2">
          {!confirmDelete ? <button type="button" className={ui.link} onClick={() => { setCaptureStatus("idle"); setConfirmDelete(true); }}>
            {L("Remove saved readings, if any", "সংরক্ষিত থাকলে মুছুন")}
          </button> : <div className="flex flex-wrap gap-2">
            <button type="button" className={ui.danger} disabled={captureStatus === "working"} onClick={() => void updatePulse()}>
              {L("Confirm removal", "মুছে ফেলার বিষয়টি নিশ্চিত করুন")}
            </button>
            <button type="button" className={ui.secondary} disabled={captureStatus === "working"} onClick={() => setConfirmDelete(false)}>
              {L("Cancel", "বাতিল")}
            </button>
          </div>}
          {captureStatus === "working" && confirmDelete && <p role="status">{L("Removing…", "মুছে ফেলা হচ্ছে…")}</p>}
          {captureStatus === "deleted" && <p role="status">{L("Saved Bluetooth readings removed", "সংরক্ষিত ব্লুটুথ মাপ মুছে ফেলা হয়েছে")}</p>}
          {captureStatus === "failed" && confirmDelete && <p role="alert">{L("Readings could not be removed.", "মাপগুলো মুছে ফেলা যায়নি।")}</p>}
        </div>
      </details>}
    </div>

    {open && <AppDialog open labelledBy={panelTitle} onClose={close} className="jr-health-entry-dialog w-[calc(100%_-_1rem)]">
      <div className="grid min-w-0 gap-4 p-4 [overflow-wrap:anywhere] sm:p-6">
        <div className="grid gap-1">
          <h2 id={panelTitle} ref={headingRef} tabIndex={-1} className="text-xl font-semibold focus-visible:outline-3 focus-visible:outline-pro-focus">{L("Connect smartwatch", "স্মার্টওয়াচ সংযোগ করুন")}</h2>
          <p className="text-sm text-pro-muted"><span className="jr-google-state" data-tone={status.tone}><i aria-hidden="true" />{status.text}</span></p>
        </div>

        {support !== "supported"
          ? <p className="rounded-control bg-pro-warning-soft p-3 text-sm">{say(blocked[support])}</p>
          : !linked && <>
            {availability === "unavailable" && <div className="grid gap-2 rounded-control bg-pro-warning-soft p-3 text-sm" data-watch-bluetooth-off>
              <p className="font-semibold">{L("Turn on Bluetooth on your device", "আপনার ডিভাইসের ব্লুটুথ চালু করুন")}</p>
              <p>{L("This browser reports Bluetooth as unavailable. It may be switched off, missing, or blocked by a setting.", "এই ব্রাউজার জানাচ্ছে ব্লুটুথ পাওয়া যাচ্ছে না। হয়তো বন্ধ আছে, ডিভাইসে নেই, অথবা কোনো সেটিংসে আটকানো।")}</p>
              <p>{say(platformSteps[platform])}</p>
              <button type="button" className={`${ui.secondary} ${ui.small} w-fit`} onClick={() => void WatchConnection.availability().then(setAvailability)}>{L("I've turned it on", "ব্লুটুথ চালু করেছি")}</button>
            </div>}
            <ol className="grid list-decimal gap-1 ps-5 text-sm">
              <li>{availability === "unavailable" ? L("Turn on Bluetooth (see above).", "ব্লুটুথ চালু করুন (ওপরে দেখুন)।") : L("Make sure Bluetooth is on for this phone or computer.", "এই ফোন বা কম্পিউটারের ব্লুটুথ চালু আছে কি না দেখুন।")}</li>
              <li>{L("Select “Search for devices”. In the browser's list, choose only your own watch.", "“ডিভাইস খুঁজুন” চাপুন। ব্রাউজারের তালিকা থেকে শুধু নিজের ঘড়িটি বেছে নিন।")}</li>
            </ol>
            {availability === "unknown" && <p className="text-sm text-pro-muted">{L("This browser cannot tell whether Bluetooth is on. If the list stays empty, check that it is.", "ব্লুটুথ চালু কি না এই ব্রাউজার বলতে পারে না। তালিকা ফাঁকা থাকলে ব্লুটুথ চালু আছে কি না দেখুন।")}</p>}
            <p id={pairingNote} className="text-sm text-pro-muted">{allowSaving ? L(
              "Pairing lets the watch talk to this device. Choosing it in the browser lets PROHOR read only the standard heart-rate and battery information, live, while this page is open. Nothing is saved unless you tap Save this pulse.",
              "পেয়ার করলে ঘড়ি এই ডিভাইসের সঙ্গে কথা বলতে পারে। ব্রাউজারে ঘড়িটি বেছে নিলে প্রহর শুধু প্রচলিত হৃদস্পন্দন ও ব্যাটারির তথ্য, এই পৃষ্ঠা খোলা থাকা অবস্থায় চলতি সময়ে পড়তে পারে। মাপ রাখতে চাইলে আলাদা করে সংরক্ষণ চাপতে হবে।") : L(
              "Pairing lets the watch talk to this device. Choosing it in the browser lets PROHOR read only the standard heart-rate and battery information, live, while this page is open. Nothing is saved.",
              "পেয়ার করলে ঘড়ি এই ডিভাইসের সঙ্গে কথা বলতে পারে। ব্রাউজারে ঘড়িটি বেছে নিলে প্রহর শুধু প্রচলিত হৃদস্পন্দন ও ব্যাটারির তথ্য, এই পৃষ্ঠা খোলা থাকা অবস্থায় চলতি সময়ে পড়তে পারে। কিছুই সংরক্ষণ হয় না।")}</p>
            <div className="flex flex-wrap gap-2">
              {/* requestDevice() runs synchronously inside this click: no await before it. */}
              <button ref={searchRef} type="button" className={`${ui.primary} w-fit`} aria-describedby={pairingNote} aria-disabled={busy} onClick={() => { if (!busy) void connection.search(); }}>
                {state.phase === "failed" || state.phase === "disconnected" ? L("Search again", "আবার খুঁজুন") : L("Search for devices", "ডিভাইস খুঁজুন")}
              </button>
              {state.phase === "disconnected" && !retryPending && connection.hasDevice && <button type="button" className={ui.secondary} onClick={() => void connection.reconnect()}>
                {L(`Reconnect ${state.device ?? "watch"}`, `${state.device ?? "ঘড়ি"} আবার সংযোগ করুন`)}
              </button>}
            </div>
            {!connection.hasDevice && permitted.length > 0 && <div className="grid gap-2 text-sm">
              <p className="font-semibold">{L("Watches you allowed before", "আগে অনুমতি দেওয়া ঘড়ি")}</p>
              <p className="text-pro-muted">{L("These may be off or out of range. Connecting does not open the list again.", "এগুলো বন্ধ বা দূরে থাকতে পারে। সংযোগ করতে আবার তালিকা খুলতে হবে না।")}</p>
              <div className="flex flex-wrap gap-2">{permitted.map((item, index) => <button key={index} type="button" className={`${ui.secondary} ${ui.small}`} aria-disabled={busy} onClick={() => { if (!busy) void connection.reconnect(item); }}>
                {L(`Connect ${item.name || "watch"}`, `${item.name || "ঘড়ি"} সংযোগ করুন`)}
              </button>)}</div>
            </div>}
          </>}

        <p role="status" className="text-sm font-semibold" data-watch-announcement>{announcement}</p>
        {state.phase === "choosing" && <button type="button" className={`${ui.secondary} w-fit`} onClick={() => {
          connection.abandonSearch();
          searchRef.current?.focus();
        }}>
          {L("Stop waiting", "অপেক্ষা বন্ধ করুন")}
        </button>}

        {state.phase === "connected" && <div className="grid gap-3 border-t border-pro-border pt-3">
          <p className="font-semibold">{device ?? unnamed}</p>
          {readings}
          <p className="text-sm text-pro-muted">{L(
            "A consumer watch supplies this live pulse. The live display clears when the session ends.",
            "সাধারণ স্মার্টওয়াচের চলতি নাড়ির মাপ। সেশন শেষ হলে এই চলতি মান মুছে যায়।")}</p>
          {allowSaving && state.pulse.kind === "sample" && <button type="button" className={ui.secondary} disabled={captureStatus === "working"} onClick={() => {
            if (state.pulse.kind === "sample") void updatePulse(state.pulse);
          }}>{L("Save this pulse to my health history", "এই নাড়ির মাপ আমার স্বাস্থ্য ইতিহাসে রাখুন")}</button>}
          {allowSaving && captureStatus !== "idle" && captureStatus !== "deleted" && !confirmDelete && <p role="status">{captureStatus === "working"
            ? L("Saving…", "সংরক্ষণ হচ্ছে…") : captureStatus === "already-saved" ? L("This reading is already saved", "এই মাপটি আগেই সংরক্ষিত") : captureStatus === "saved" ? L("Pulse saved", "নাড়ির মাপ সংরক্ষিত")
            : L("Could not save this pulse. Try with a new reading.", "নাড়ির মাপ রাখা যায়নি। নতুন মাপ দিয়ে চেষ্টা করুন।")}</p>}
          <div className="flex flex-wrap gap-2">
            <button type="button" className={ui.secondary} onClick={disconnect}>{L("Disconnect", "সংযোগ বিচ্ছিন্ন করুন")}</button>
            {connection.canForget && <button type="button" className={`${ui.link} text-sm`} onClick={() => void connection.forget()}>{L("Remove this watch's permission", "এই ঘড়ির অনুমতি সরান")}</button>}
          </div>
        </div>}
        {state.phase === "connecting" && <button type="button" className={`${ui.secondary} w-fit`} onClick={disconnect}>{L("Cancel connection", "সংযোগ বাতিল করুন")}</button>}

        {support === "supported" && <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" className="mt-1 size-5 shrink-0" checked={allowRecovery} onChange={event => {
            setAllowRecovery(event.target.checked);
            connection.setRecoveryAllowed(event.target.checked);
          }} />
          {L("If the connection drops while this dialog is visible, try to reconnect up to three times per session.", "এই সংলাপ দেখা যাচ্ছে এমন অবস্থায় সংযোগ কেটে গেলে, একই সেশনে সর্বোচ্চ তিনবার আবার সংযোগের চেষ্টা করুন।")}
        </label>}
        {retryPending && <button type="button" className={ui.secondary} onClick={() => connection.cancelRecovery()}>
          {L("Cancel reconnect", "আবার সংযোগের চেষ্টা বাতিল করুন")}
        </button>}

        <details className="text-sm">
          <summary className="min-h-11 cursor-pointer content-center rounded-control font-semibold focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-pro-focus">{L("Watch not in the list, or no data?", "ঘড়ি তালিকায় নেই, বা তথ্য আসছে না?")}</summary>
          <ul className="mt-2 grid list-disc gap-1.5 ps-5">
            <li>{L("Keep the watch nearby and wake its screen.", "ঘড়িটি কাছে রাখুন এবং স্ক্রিন চালু করুন।")}</li>
            {phoneSyncEnabled ? <li>{L("For saved measurements, use Connected Health and keep your watch paired to Android.", "মাপ সংরক্ষণের জন্য সংযুক্ত স্বাস্থ্য ব্যবহার করুন এবং ঘড়িটি অ্যান্ড্রয়েড ফোনের সঙ্গে যুক্ত রাখুন।")}</li>
              : <li>{L("Some watches do not send health data to browsers.", "সব ঘড়ি ব্রাউজারে স্বাস্থ্যতথ্য পাঠায় না।")}</li>}
          </ul>
        </details>

        <button type="button" className={`${ui.link} w-fit`} onClick={close}>{L("Close", "বন্ধ করুন")}</button>
      </div>
    </AppDialog>}
  </section>;
}
