"use client";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
type Language = "bn" | "en";
import { bartaActions, safeBartaActions } from "./barta-actions";

/** Links to her own PROHOR pages, built only from the registry. Opening a page needs no confirm step. */
export function BartaActionLinks({ ids, locale }: { ids: unknown; locale: Language }) {
  const actions = safeBartaActions(ids);
  if (actions.length === 0) return null;
  return (
    <nav aria-label={locale === "bn" ? "প্রহরে খুলুন" : "Open in PROHOR"} className="mt-3 flex flex-wrap gap-2" lang={locale}>
      {actions.map((id) => (
        <Link key={id} href={bartaActions[id].href}
          className="inline-flex min-h-11 items-center gap-1.5 rounded-pill border border-pro-control-border bg-pro-elevated px-4 text-sm font-semibold text-pro-primary no-underline hover:bg-pro-surface focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-pro-focus">
          {bartaActions[id].label[locale]} <ArrowRight size={16} aria-hidden="true" />
        </Link>
      ))}
    </nav>
  );
}
