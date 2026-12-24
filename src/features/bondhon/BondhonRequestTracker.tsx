"use client";
import { useId } from "react";
import { useLanguage } from "@/i18n/use-language";
import type { SupportRequestStatus, SupportRequestEventSummary } from "@/lib/contracts/bondhon";
import { buildTracker } from "./bondhon-status";
import { formatWhen } from "./bondhon-view";
import { statusNames, words } from "./bondhon-copy";
import styles from "./bondhon.module.css";

export function BondhonRequestTracker({ request, events, historyUnavailable, now = Number.NaN, fallbackTimes }: {
  request: { id: string; status: SupportRequestStatus; createdAt: string; revision: number };
  events: readonly SupportRequestEventSummary[]; historyUnavailable: boolean; now?: number;
  /** Times the detail already knows (reply sentAt, audit, updatedAt) so a
   * reached stage never reads "no event shown" without a timestamp. */
  fallbackTimes?: Partial<Record<SupportRequestStatus, string>>;
}) {
  const { language, t } = useLanguage();
  const id = useId();
  const stages = buildTracker([{ type: "submitted", at: request.createdAt }, ...events
    .filter(event => event.requestId === request.id && event.requestRevision <= request.revision)
    .map(event => ({ type: event.status, at: event.occurredAt })),
    ...Object.entries(fallbackTimes ?? {}).map(([type, at]) => ({ type: type as SupportRequestStatus, at: at ?? "" }))]);
  return <section className={styles.panel} aria-labelledby={`${id}-tracker`}>
    <h3 id={`${id}-tracker`}>{t(words("What has happened", "এখন পর্যন্ত যা হয়েছে"))}</h3>
    <p>{t(words("Delivery means saved to the demo queue. Acknowledgement and a response each need separate server confirmation.", "পৌঁছানো মানে ডেমো তালিকায় সংরক্ষিত হওয়া। গ্রহণ ও উত্তর প্রতিটির জন্য আলাদা সার্ভার নিশ্চিতকরণ দরকার।"))}</p>
    <ol className={styles.tracker}>{stages.map((stage, index) => {
      const current = stage.status === request.status;
      // A request cannot be acknowledged without having been delivered:
      // stages before the current one were reached even when their event
      // is outside the loaded history. Closed can follow any stage, so it
      // proves nothing about the stages before it.
      const currentIndex = stages.findIndex(item => item.status === request.status);
      const recorded = stage.reached || current
        || (request.status !== "closed" && stage.status !== "closed" && index < currentIndex);
      return <li key={stage.status} className={styles.trackerStage} data-recorded={recorded} aria-current={current ? "step" : undefined}>
        <span aria-hidden="true" className={styles.stageMark}>{recorded ? "✓" : "○"}</span>
        <div><strong>{t(statusNames[stage.status])}</strong>
          <p>{t(current ? words("Current server status", "সার্ভারের বর্তমান অবস্থা")
            : stage.at ? words("Recorded", "লিপিবদ্ধ হয়েছে")
            : recorded ? words("Reached — exact time is not in the loaded history", "এই ধাপ হয়েছে — নির্দিষ্ট সময় আনা ইতিহাসে নেই")
            : words("Not yet", "এখনও হয়নি"))}</p>
          {stage.at && <time dateTime={stage.at}>{formatWhen(stage.at, language, now)}</time>}
        </div>
      </li>;
    })}</ol>
    {historyUnavailable && <p className={styles.notice}>{t(words("Event history could not be loaded completely. The current status above comes from the saved request. Refresh to check again.", "ঘটনার ইতিহাস পুরোপুরি আনা যায়নি। উপরের বর্তমান অবস্থা সংরক্ষিত অনুরোধ থেকে এসেছে। আবার যাচাই করতে রিফ্রেশ করুন।"))}</p>}
  </section>;
}
