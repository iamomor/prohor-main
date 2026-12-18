"use client";

import { useEffect, useId, useRef, useState } from "react";
import { AppButton } from "@/components/ui/AppButton";
import { AppDialog } from "@/components/ui/AppDialog";
import { WatchTest, type WatchTestState } from "@/lib/bluetooth/watch-test";
import { useL } from "./use-l";

const messages = {
  idle: ["", ""],
  choosing: ["Choose your watch in the browser picker.", "ব্রাউজারের তালিকা থেকে আপনার ঘড়ি বেছে নিন।"],
  connecting: ["Connecting to the selected watch…", "বেছে নেওয়া ঘড়ির সঙ্গে সংযোগ হচ্ছে…"],
  connected: ["Watch connected for this test.", "এই পরীক্ষার জন্য ঘড়ি যুক্ত হয়েছে।"],
  checking: ["Checking…", "পরীক্ষা হচ্ছে…"],
  waiting: ["Listening for pulse. No reading has arrived yet.", "নাড়ির গতির তথ্যের অপেক্ষায়। এখনো কোনো মান আসেনি।"],
  sample: ["Reading received.", "মান পাওয়া গেছে।"],
  stale: ["No new pulse for 10 seconds. The previous reading was cleared.", "১০ সেকেন্ডে নতুন মান আসেনি। আগের মান মুছে দেওয়া হয়েছে।"],
  "poor-contact": ["The watch reports poor skin contact. Check how it fits.", "ঘড়ি ত্বকে ঠিকমতো লাগছে না বলে জানিয়েছে। ঘড়ির ফিট দেখে নিন।"],
  malformed: ["The watch sent data the browser could not read.", "ঘড়ির পাঠানো তথ্য ব্রাউজার পড়তে পারেনি।"],
  unavailable: ["Unavailable in this test.", "এই পরীক্ষায় পাওয়া যায়নি।"],
  stopped: ["Test stopped. Readings cleared.", "পরীক্ষা বন্ধ হয়েছে। পাওয়া মান মুছে দেওয়া হয়েছে।"],
  hidden: ["The test stopped when you left this tab. Readings cleared.", "ট্যাব থেকে সরে যাওয়ায় পরীক্ষা বন্ধ হয়েছে। পাওয়া মান মুছে দেওয়া হয়েছে।"],
  cancelled: ["No watch was selected. You can try again.", "কোনো ঘড়ি বেছে নেওয়া হয়নি। আবার চেষ্টা করতে পারেন।"],
  timeout: ["The test timed out. Readings cleared.", "পরীক্ষার সময় শেষ হয়েছে। পাওয়া মান মুছে দেওয়া হয়েছে।"],
  lost: ["Watch connection lost. Readings cleared.", "ঘড়ির সংযোগ বিচ্ছিন্ন হয়েছে। পাওয়া মান মুছে দেওয়া হয়েছে।"],
  unsupported: ["Web Bluetooth is unavailable in this browser.", "এই ব্রাউজারে ওয়েব ব্লুটুথ পাওয়া যাচ্ছে না।"],
  insecure: ["Web Bluetooth requires a secure page. For local testing, open PROHOR on localhost.", "ওয়েব ব্লুটুথের জন্য নিরাপদ পৃষ্ঠা দরকার। স্থানীয় পরীক্ষার জন্য localhost-এ প্রহর খুলুন।"],
  denied: ["Bluetooth access was denied. Check browser and device permissions.", "ব্লুটুথ ব্যবহারের অনুমতি মেলেনি। ব্রাউজার ও ডিভাইসের অনুমতি দেখুন।"],
  busy: ["Bluetooth is busy. Close any open picker or check whether another app is using the watch, then try again.", "ব্লুটুথ এখন ব্যস্ত। খোলা তালিকা বন্ধ করুন বা অন্য অ্যাপ ঘড়িটি ব্যবহার করছে কি না দেখুন। তারপর আবার চেষ্টা করুন।"],
  failed: ["Bluetooth could not complete this step. Check that the watch is nearby and try again.", "ব্লুটুথ এই ধাপটি শেষ করতে পারেনি। ঘড়ি কাছাকাছি আছে কি না দেখে আবার চেষ্টা করুন।"],
} as const;

const buttonMotion = "motion-reduce:transition-none motion-reduce:active:scale-none aria-disabled:opacity-60";

export function WatchTestAction() {
  const L = useL();
  const heading = useId();
  const privacy = useId();
  const discovery = useId();
  const headingRef = useRef<HTMLHeadingElement>(null);
  const [trigger, setTrigger] = useState<HTMLButtonElement | null>(null);
  const [state, setState] = useState<WatchTestState>({ phase: "idle" });
  const [test] = useState(() => new WatchTest(setState));

  useEffect(() => {
    if (!trigger) return;
    headingRef.current?.focus();
    function onVisibility() { if (document.hidden) test.hide(); }
    function onPageHide() { test.stop("stopped"); }
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pagehide", onPageHide);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pagehide", onPageHide);
      test.stop();
    };
  }, [test, trigger]);

  const active = state.phase !== "idle" && state.phase !== "ended";
  const status = state.phase === "ended" ? state.reason : state.phase;
  const locale = L.bn ? "bn-BD" : "en";
  const title = L("Test a watch", "ঘড়ি পরীক্ষা করুন");

  function message(key: keyof typeof messages) {
    const [en, bn] = messages[key];
    return L(en, bn);
  }

  function close() {
    test.stop();
    setState({ phase: "idle" });
    setTrigger(null);
  }

  return <div className="min-w-0" lang={L.bn ? "bn" : "en"}>
    <AppButton variant="secondary" className={buttonMotion} aria-haspopup="dialog" onClick={event => setTrigger(event.currentTarget)}>
      {title}
    </AppButton>
    {trigger && <AppDialog open labelledBy={heading} onClose={close} returnFocusTo={trigger} className="w-[calc(100%_-_1rem)]">
      <div className="grid min-w-0 gap-4 wrap-break-word p-4 sm:p-6">
        <div className="grid gap-2">
          <h2 id={heading} ref={headingRef} tabIndex={-1} className="text-xl font-semibold">{title}</h2>
          <p id={privacy}>{L(
            "This test checks live pulse and battery from the watch you select. Readings stay in this tab’s memory for up to 60 seconds after selection. You can stop and clear them at any time. Your browser may keep its Bluetooth permission.",
            "বেছে নেওয়া ঘড়ি থেকে এই পরীক্ষায় নাড়ির বর্তমান গতি ও ব্যাটারি দেখা হবে। ঘড়ি বেছে নেওয়ার পর মানগুলো সর্বোচ্চ ৬০ সেকেন্ড এই ট্যাবের মেমরিতে থাকে। যেকোনো সময় বন্ধ করে মুছে দিতে পারেন। ব্রাউজারে ব্লুটুথের অনুমতি থেকে যেতে পারে।",
          )}</p>
          <p className="text-pro-muted">{L("Use this to check compatibility only.", "শুধু ঘড়িটি এই পরীক্ষায় কাজ করে কি না দেখতে এটি ব্যবহার করুন।")}</p>
        </div>

        <div className="flex flex-wrap gap-2">
          <AppButton className={buttonMotion} aria-describedby={privacy} aria-disabled={active} onClick={() => { if (!active) void test.start(false); }}>
            {state.phase === "ended" ? L("Try again", "আবার চেষ্টা করুন") : L("Choose a watch", "ঘড়ি বেছে নিন")}
          </AppButton>
          <AppButton variant="secondary" className={buttonMotion} aria-disabled={!active} onClick={() => { if (active) test.stop("stopped"); }}>
            {L("Stop & clear", "বন্ধ করে মুছুন")}
          </AppButton>
          <AppButton variant="ghost" className={buttonMotion} onClick={close}>{L("Close", "বন্ধ করুন")}</AppButton>
        </div>

        <details>
          <summary className="min-h-11 cursor-pointer content-center rounded-control focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-pro-focus">
            {L("My watch isn’t listed", "আমার ঘড়ি তালিকায় নেই")}
          </summary>
          <p id={discovery} className="mb-2 text-pro-muted">{L(
            "The browser can show other nearby Bluetooth devices. Select only your own watch. The test still requests access to pulse and battery only.",
            "ব্রাউজার কাছের অন্য ব্লুটুথ ডিভাইসও দেখাতে পারে। শুধু নিজের ঘড়িটি বেছে নিন। এই পরীক্ষায় কেবল নাড়ির গতি ও ব্যাটারির তথ্যের অনুমতি চাওয়া হবে।",
          )}</p>
          <AppButton variant="secondary" className={buttonMotion} aria-describedby={discovery} aria-disabled={active} onClick={() => { if (!active) void test.start(true); }}>
            {L("Show all nearby devices", "কাছের সব ডিভাইস দেখুন")}
          </AppButton>
        </details>

        <p role="status">{message(status)}</p>
        {state.phase === "connected" && <dl className="grid gap-3 border-t border-pro-border pt-3">
          <div>
            <dt className="font-semibold">{L("Live pulse", "নাড়ির বর্তমান গতি")}</dt>
            <dd>
              <span role="status">{message(state.pulse.kind)}</span>
              {state.pulse.kind === "sample" && <>
                <p>{state.pulse.bpm.toLocaleString(locale)} {L("beats per minute", "স্পন্দন প্রতি মিনিটে")}</p>
                <p className="text-pro-muted">{L("Received by the browser", "ব্রাউজারে পাওয়ার সময়")} <time dateTime={new Date(state.pulse.receivedAt).toISOString()}>{new Date(state.pulse.receivedAt).toLocaleTimeString(locale)}</time></p>
              </>}
            </dd>
          </div>
          <div>
            <dt className="font-semibold">{L("Battery level", "ব্যাটারির চার্জ")}</dt>
            <dd>
              <span role="status">{message(state.battery.kind)}</span>
              {state.battery.kind === "sample" && <p>{(state.battery.percent / 100).toLocaleString(locale, { style: "percent" })}</p>}
            </dd>
          </div>
        </dl>}
      </div>
    </AppDialog>}
  </div>;
}
