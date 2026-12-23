"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { Watch } from "lucide-react";
import { Activity } from "../studio/PrototypeIcons";
import { useL } from "../use-l";
import { ui } from "../jibonrekha-ui";

/** The Wellbeing prototype gives Google Health one card, also used as the OAuth return destination. */
export function GoogleHealthSection({ children, focusRequest, focusOnArrival }: { children: ReactNode; focusRequest: number; focusOnArrival: boolean }) {
  const card = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!focusOnArrival || (!focusRequest && window.location.hash !== "#google-health")) return;
    card.current?.focus({ preventScroll: true });
    card.current?.scrollIntoView({ block: "start" });
  }, [focusOnArrival, focusRequest]);
  return <div id="google-health" ref={card} tabIndex={-1} role="region" aria-label="Google Health" className="jr-google-card scroll-mt-20">{children}</div>;
}

export function GoogleHealthHeader({ id, status, tone, lastSync, children, compact = false }: { id: string; status: string; tone?: "success" | "warning" | "error"; lastSync?: string; children?: ReactNode; compact?: boolean }) {
  const t = useL();
  return <header className="jr-google-header">
    <div className="flex min-w-0 items-start gap-4">
      <span className="jr-google-logo" aria-hidden="true">{compact ? <Activity size="1.35em" /> : <Watch size={24} />}</span>
      <div className={compact ? "jr-health-provider-heading" : undefined}><h2 id={id} className="font-semibold">Google Health</h2>
        <p className="sr-only">{t("See sleep, steps, heart rate and weight from your watch, phone or scale alongside your own entries.",
          "ঘড়ি, ফোন বা ওজন মাপার যন্ত্রের ঘুম, পদক্ষেপ, হৃদস্পন্দন ও ওজন — আপনার নিজের লেখার পাশে আসে, বদলে নয়।")}</p>
        <div className="flex flex-wrap items-center gap-2"><span className="jr-google-state" data-tone={tone}><i aria-hidden="true" />{status}</span>{lastSync && <span className="text-sm text-pro-muted">{t("Last imported: ", "শেষ আনা: ")}{lastSync}</span>}</div>
      </div>
    </div>
    {children}
  </header>;
}

/** Shown when this server has no Google Health set-up, so the option is still findable and says why it can't connect. */
export function GoogleHealthNotSetUp({ onLog }: { onLog?: (metric: "sleep" | "steps") => void }) {
  const t = useL();
  return <section aria-labelledby="google-unavailable-title" className="grid gap-4">
    <GoogleHealthHeader compact={Boolean(onLog)} id="google-unavailable-title" status={t("Not available yet", "এখন চালু নেই")} />
    <div>{!onLog && <h3 className="font-semibold">{t("Google Health is unavailable here", "Google Health এখন যুক্ত করা যাচ্ছে না")}</h3>}
      <p className="mt-1 text-sm text-pro-muted">{onLog ? t("Not configured on this server.", "সার্ভারে সেট আপ করা হয়নি।") : t("The connection is not set up on this site. You can still write sleep, steps and other readings yourself.", "এই সংস্করণে সেবাটি এখনো চালু হয়নি। ঘুম, পদক্ষেপ ও অন্য মান নিজে লিখে রাখতে পারেন। জীবনরেখার সব কাজ Google Health ছাড়াই চলে।")}</p>
    </div>
    <div className="flex flex-wrap gap-2">
      {([["sleep", "Log sleep yourself", "ঘুম নিজে লিখুন"], ["steps", "Log steps yourself", "পদক্ষেপ নিজে লিখুন"]] as const).map(([key, en, bn]) => <a key={key} className={onLog ? `${ui.link} text-sm` : ui.secondary} href="#jr-daily-tracker" onClick={event => {
        if (onLog) { event.preventDefault(); onLog(key); return; }
        const field = document.getElementById(`jr-daily-edit-${key}`);
        if (field instanceof HTMLButtonElement) { event.preventDefault(); const disclosure = field.closest("details"); if (disclosure) disclosure.open = true; field.click(); }
      }}>{t(en, bn)}</a>)}
    </div>
  </section>;
}
