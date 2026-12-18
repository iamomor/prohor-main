"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Bluetooth } from "lucide-react";
import { AppDialog } from "@/components/ui/AppDialog";
import {
  LIMITS, WatchConnection, connectionQuality, detectSupport,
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
  "chooser-open": ["A device list is already open. Finish or close it first.", "একটি ডিভাইসের তালিকা আগে থেকেই খোলা আছে। আগে সেটি শেষ করুন বা বন্ধ করুন।"],
  busy: ["The watch or Bluetooth is busy, often because its phone app is using it. Wait a moment and try again.", "ঘড়ি বা ব্লুটুথ এখন ব্যস্ত, সাধারণত ফোনের অ্যাপ ঘড়িটি ব্যবহার করলে এমন হয়। একটু পরে আবার চেষ্টা করুন।"],
  "connect-failed": ["The watch was chosen but did not connect. Keep it close and awake, then try again.", "ঘড়ি বেছে নেওয়া হয়েছে, কিন্তু সংযোগ হয়নি। ঘড়ি কাছে ও চালু রেখে আবার চেষ্টা করুন।"],
  timeout: ["The watch did not respond in time. Keep it close and awake, then try again.", "ঘড়ি সময়মতো সাড়া দেয়নি। ঘড়ি কাছে ও চালু রেখে আবার চেষ্টা করুন।"],
  "not-paired": ["The watch refused the connection. It may need pairing with this device first, or may connect only to its own app.", "ঘড়িটি সংযোগ নেয়নি। হয়তো আগে এই ডিভাইসের সঙ্গে পেয়ার করতে হবে, অথবা ঘড়িটি শুধু নিজের অ্যাপের সঙ্গেই যুক্ত হয়।"],
} as const satisfies Record<string, Copy>;

const ends = {
  user: ["Disconnected. Live readings were cleared.", "সংযোগ বিচ্ছিন্ন হয়েছে। চলতি মান মুছে দেওয়া হয়েছে।"],
  lost: ["The watch disconnected, perhaps out of range or turned off. Live readings were cleared.", "ঘড়ির সংযোগ কেটে গেছে, হয়তো দূরে সরে গেছে বা বন্ধ হয়েছে। চলতি মান মুছে দেওয়া হয়েছে।"],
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
  unavailable: ["This watch does not offer the standard heart-rate service to browsers.", "এই ঘড়ি ব্রাউজারকে প্রচলিত হৃদস্পন্দন সেবা দেয় না।"],
  denied: ["Access to heart rate was refused.", "হৃদস্পন্দনের তথ্যের অনুমতি মেলেনি।"],
  malformed: ["The watch sent a reading that could not be read.", "ঘড়ির পাঠানো মান পড়া যায়নি।"],
  failed: ["The heart-rate check could not finish.", "হৃদস্পন্দন দেখা শেষ করা যায়নি।"],
} as const satisfies Record<Exclude<Pulse["kind"], "sample">, Copy>;

const batteryCopy = {
  checking: ["Checking…", "দেখা হচ্ছে…"],
  unavailable: ["Not offered by this watch.", "এই ঘড়ি এটি দেয় না।"],
  denied: ["Access was refused.", "অনুমতি মেলেনি।"],
  malformed: ["The value could not be read.", "মানটি পড়া যায়নি।"],
  failed: ["Could not be read.", "পড়া যায়নি।"],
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
export function SmartwatchCard() {
  const L = useL();
  const title = useId();
  const panelTitle = useId();
  const pairingNote = useId();
  const headingRef = useRef<HTMLHeadingElement>(null);
  const openerRef = useRef<HTMLButtonElement>(null);
  const [connection] = useState(() => new WatchConnection());
  const [state, setState] = useState<ConnectionState>(connection.state);
  const [open, setOpen] = useState(false);
  const [support, setSupport] = useState<Support>("supported");
  const [availability, setAvailability] = useState<Availability>("unknown");
  const [permitted, setPermitted] = useState<WatchDevice[]>([]);
  const [platform, setPlatform] = useState<Platform>("other");

  // One session per mounted card. Account change (keyed), route change and page exit all dispose it.
  useEffect(() => {
    const unsubscribe = connection.subscribe(setState);
    const onVisibility = () => connection.visibility(document.hidden);
    const onPageHide = () => { connection.dispose(); setState({ phase: "ready" }); };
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
  const busy = state.phase === "choosing" || state.phase === "connecting";
  const linked = state.phase === "connected" || state.phase === "connecting";
  const device = state.phase === "connected" || state.phase === "connecting" || state.phase === "disconnected" ? state.device : null;
  const unnamed = L("Your watch", "আপনার ঘড়ি");

  const status: { text: string; tone?: "success" | "warning" | "error" } =
    state.phase === "connected"
      ? quality === "live" ? { text: L("Connected", "সংযুক্ত"), tone: "success" }
        : quality === "checking" ? { text: L("Connected · checking data", "সংযুক্ত · তথ্য দেখা হচ্ছে"), tone: "success" }
          : { text: L("Connected · limited data", "সংযুক্ত · সীমিত তথ্য"), tone: "warning" }
      : state.phase === "connecting" ? { text: L("Connecting…", "সংযোগ হচ্ছে…") }
        : state.phase === "choosing" ? { text: L("Choosing a watch…", "ঘড়ি বাছাই চলছে…") }
          : state.phase === "blocked" ? { text: L("Not available in this browser", "এই ব্রাউজারে চালু নেই"), tone: "warning" }
            : { text: L("Not connected", "সংযুক্ত নয়") };

  const announcement =
    state.phase === "choosing" ? L("Opening the browser's device list. Choose your own watch there.", "ব্রাউজারের ডিভাইসের তালিকা খুলছে। সেখান থেকে নিজের ঘড়িটি বেছে নিন।")
      : state.phase === "connecting" ? L(`Connecting to ${device ?? unnamed}…`, `${device ?? unnamed}-এর সঙ্গে সংযোগ হচ্ছে…`)
        : state.phase === "connected" ? quality === "checking" ? L("Connected. Checking which health data this watch shares…", "সংযুক্ত হয়েছে। ঘড়িটি কোন স্বাস্থ্য-তথ্য দেয় তা দেখা হচ্ছে…")
          : quality === "live" ? L("Connected with live pulse.", "সংযুক্ত, নাড়ির চলতি মান আসছে।")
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
    setOpen(false);
    requestAnimationFrame(() => openerRef.current?.focus({ preventScroll: true }));
  }

  return <section id="smartwatch" aria-labelledby={title} className="jr-google-card jr-watch-card scroll-mt-20" lang={L.bn ? "bn" : "en"}>
    <div className="grid gap-4">
      <header className="jr-google-header">
        <div className="flex min-w-0 items-start gap-4">
          <span className="jr-google-logo" aria-hidden="true"><Bluetooth size={24} /></span>
          <div className="grid min-w-0 gap-1">
            <h2 id={title} className="font-semibold">{L("Connect smartwatch", "স্মার্টওয়াচ সংযোগ করুন")}</h2>
            <span className="jr-google-state" data-tone={status.tone} data-watch-status><i aria-hidden="true" />{status.text}</span>
          </div>
        </div>
      </header>

      {linked
        ? <div className="grid min-w-0 gap-2 [overflow-wrap:anywhere]">
          <p className="font-semibold">{device ?? unnamed}</p>
          {readings}
          <p className="text-sm text-pro-muted">{L("Shown live on this page only. Not saved to your records.", "শুধু এই পৃষ্ঠায় চলতি অবস্থায় দেখা যায়। আপনার রেকর্ডে সংরক্ষণ হয় না।")}</p>
        </div>
        : <p className="text-sm text-pro-muted">{state.phase === "blocked" ? say(blocked[state.reason]) : L(
          "Bluetooth connects a compatible watch near you. What it can share depends on the watch.",
          "ব্লুটুথ দিয়ে কাছের একটি উপযুক্ত ঘড়ি যুক্ত করা যায়। কোন তথ্য পাওয়া যাবে, তা ঘড়ির ওপর নির্ভর করে।")}</p>}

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
    </div>

    {open && <AppDialog open labelledBy={panelTitle} onClose={close} className="w-[calc(100%_-_1rem)]">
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
              <li>{L("Wake your watch and keep it close, within about a metre.", "ঘড়ির স্ক্রিন চালু করে কাছে রাখুন, প্রায় এক মিটারের মধ্যে।")}</li>
              <li>{L("Select “Search for devices”. In the browser's list, choose only your own watch.", "“ডিভাইস খুঁজুন” চাপুন। ব্রাউজারের তালিকা থেকে শুধু নিজের ঘড়িটি বেছে নিন।")}</li>
            </ol>
            {availability === "unknown" && <p className="text-sm text-pro-muted">{L("This browser cannot tell whether Bluetooth is on. If the list stays empty, check that it is.", "ব্লুটুথ চালু কি না এই ব্রাউজার বলতে পারে না। তালিকা ফাঁকা থাকলে ব্লুটুথ চালু আছে কি না দেখুন।")}</p>}
            <p id={pairingNote} className="text-sm text-pro-muted">{L(
              "Pairing lets the watch talk to this device. Choosing it in the browser lets PROHOR read only the standard heart-rate and battery information, live, while this page is open. Nothing is saved.",
              "পেয়ার করলে ঘড়ি এই ডিভাইসের সঙ্গে কথা বলতে পারে। ব্রাউজারে ঘড়িটি বেছে নিলে প্রহর শুধু প্রচলিত হৃদস্পন্দন ও ব্যাটারির তথ্য, এই পৃষ্ঠা খোলা থাকা অবস্থায় চলতি সময়ে পড়তে পারে। কিছুই সংরক্ষণ হয় না।")}</p>
            <div className="flex flex-wrap gap-2">
              {/* requestDevice() runs synchronously inside this click: no await before it. */}
              <button type="button" className={`${ui.primary} w-fit`} aria-describedby={pairingNote} aria-disabled={busy} onClick={() => { if (!busy) void connection.search(); }}>
                {state.phase === "failed" || state.phase === "disconnected" ? L("Search again", "আবার খুঁজুন") : L("Search for devices", "ডিভাইস খুঁজুন")}
              </button>
              {state.phase === "disconnected" && connection.hasDevice && <button type="button" className={ui.secondary} onClick={() => void connection.reconnect()}>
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

        {state.phase === "connected" && <div className="grid gap-3 border-t border-pro-border pt-3">
          <p className="font-semibold">{device ?? unnamed}</p>
          {readings}
          <p className="text-sm text-pro-muted">{L(
            `Pulse comes from a consumer watch and is not a clinical measurement. Readings are shown live, never saved, and cleared on disconnect or after ${LIMITS.sessionMs / 60_000} minutes.`,
            `নাড়ির মান সাধারণ স্মার্টওয়াচ থেকে আসে, এটি চিকিৎসা-মানের মাপ নয়। মান শুধু চলতি সময়ে দেখা যায়, সংরক্ষণ হয় না, এবং সংযোগ বিচ্ছিন্ন হলে বা ${number(LIMITS.sessionMs / 60_000)} মিনিট পরে মুছে যায়।`)}</p>
          <div className="flex flex-wrap gap-2">
            <button type="button" className={ui.secondary} onClick={disconnect}>{L("Disconnect", "সংযোগ বিচ্ছিন্ন করুন")}</button>
            {connection.canForget && <button type="button" className={`${ui.link} text-sm`} onClick={() => void connection.forget()}>{L("Remove this watch's permission", "এই ঘড়ির অনুমতি সরান")}</button>}
          </div>
        </div>}
        {state.phase === "connecting" && <button type="button" className={`${ui.secondary} w-fit`} onClick={disconnect}>{L("Cancel connection", "সংযোগ বাতিল করুন")}</button>}

        <details className="text-sm">
          <summary className="min-h-11 cursor-pointer content-center rounded-control font-semibold focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-pro-focus">{L("Watch not in the list, or no data?", "ঘড়ি তালিকায় নেই, বা তথ্য আসছে না?")}</summary>
          <ul className="mt-2 grid list-disc gap-1.5 ps-5">
            <li>{L("A watch that is busy with its phone app may not appear. For an HONOR band, keep it paired with HONOR Health; if it still isn't listed, briefly turn off Bluetooth on the phone running HONOR Health, search again, then turn it back on.", "ফোনের অ্যাপের সঙ্গে ব্যস্ত ঘড়ি তালিকায় না-ও দেখা যেতে পারে। HONOR ব্যান্ড হলে HONOR Health-এর সঙ্গে পেয়ার রাখুন; তবুও না দেখালে HONOR Health চলা ফোনের ব্লুটুথ কিছুক্ষণের জন্য বন্ধ করে আবার খুঁজুন, পরে আবার চালু করুন।")}</li>
            <li>{L("Google Pixel Watch: where your model offers it, turn on heart-rate sharing for fitness equipment on the watch, then search.", "Google Pixel Watch: আপনার মডেলে থাকলে ঘড়িতে ফিটনেস যন্ত্রের সঙ্গে হৃদস্পন্দন শেয়ার করার সুবিধা চালু করে তারপর খুঁজুন।")}</li>
            <li>{L("Many watches share health data only with their own app. Then use Google Health, if available, or write readings yourself.", "অনেক ঘড়ি শুধু নিজের অ্যাপকেই স্বাস্থ্য-তথ্য দেয়। তখন সম্ভব হলে Google Health ব্যবহার করুন, নয়তো মান নিজে লিখে রাখুন।")}</li>
            <li>{L("To remove a watch's permission, use your browser's site settings.", "কোনো ঘড়ির অনুমতি সরাতে ব্রাউজারের সাইট সেটিংস ব্যবহার করুন।")}</li>
          </ul>
        </details>

        <button type="button" className={`${ui.link} w-fit`} onClick={close}>{L("Close", "বন্ধ করুন")}</button>
      </div>
    </AppDialog>}
  </section>;
}
