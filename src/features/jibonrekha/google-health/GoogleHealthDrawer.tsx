"use client";

import { useEffect, useState, type ReactNode } from "react";
import { ChevronRight, Watch } from "lucide-react";
import { useL } from "../use-l";

/** Keeps the optional Google Health card folded so the daily view stays short.
 * Opens by itself for links to #google-health and for the return from Google's sign-in. */
export function GoogleHealthDrawer({ children, defaultOpen = false }: { children: ReactNode; defaultOpen?: boolean }) {
  const [open, setOpen] = useState(defaultOpen);
  useEffect(() => {
    const reveal = () => {
      setOpen(true);
      requestAnimationFrame(() => document.getElementById("google-health")?.scrollIntoView({ block: "start" }));
    };
    if (window.location.hash === "#google-health" || new URLSearchParams(window.location.search).has("googleHealth")) reveal();
    const onClick = (event: MouseEvent) => {
      const link = (event.target as Element | null)?.closest?.('a[href="#google-health"]');
      if (link) { event.preventDefault(); history.replaceState(null, "", "#google-health"); reveal(); }
    };
    document.addEventListener("click", onClick);
    return () => document.removeEventListener("click", onClick);
  }, []);
  return (
    <details open={open} onToggle={event => setOpen(event.currentTarget.open)} className="group rounded-card border border-pro-border bg-pro-elevated">
      <summary className="flex min-h-14 cursor-pointer list-none items-center gap-3 px-4 py-2 focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-pro-focus">
        <Watch className="size-5 shrink-0 text-pro-primary" aria-hidden="true" />
        <span className="grid min-w-0 flex-1"><span className="font-semibold">Google Health</span>
          <span className="text-sm text-pro-muted">ঐচ্ছিক · ঘড়ি ও ফোন থেকে ঘুম, পদক্ষেপ ও কিছু মাপ</span></span>
        <ChevronRight className="size-5 shrink-0 transition-transform duration-150 group-open:rotate-90 motion-reduce:transition-none" aria-hidden="true" />
      </summary>
      <div className="p-2 pt-0 sm:p-3 sm:pt-0">{children}</div>
    </details>
  );
}

/** Shown when this server has no Google Health set-up, so the option is still findable and says why it can't connect. */
export function GoogleHealthNotSetUp() {
  const t = useL();
  return <div id="google-health" className="grid gap-2 rounded-field bg-pro-surface p-4">
    <p className="font-semibold">{t("Not switched on for this site yet", "এই সাইটে এখনও চালু করা হয়নি")}</p>
    <p className="text-sm text-pro-muted">{t("Connecting Google Health needs set-up by the people who run this PROHOR site. Nothing is connected and no data is read. Everything you write by hand above keeps working.",
      "Google Health যুক্ত করতে এই প্রহর সাইটের পরিচালকদের কিছু সেটআপ করতে হবে। কিছু যুক্ত নেই, কোনো তথ্য পড়া হচ্ছে না। ওপরে নিজে হাতে লেখা সব কিছু আগের মতোই কাজ করবে।")}</p>
  </div>;
}
