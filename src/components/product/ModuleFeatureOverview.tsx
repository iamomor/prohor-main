"use client";

import { useLanguage } from "@/i18n/use-language";
import {
  Accessibility,
  Activity,
  BookOpen,
  ChevronDown,
  CircleAlert,
  CircleCheck,
  Clock3,
  FileSearch,
  HeartHandshake,
  MapPin,
  ShieldCheck,
  UsersRound,
} from "lucide-react";
import { useId } from "react";
import { featureCatalog as modules, type ModuleId } from "@/features/product/feature-catalog";

const moduleIcons: Record<ModuleId, typeof Accessibility> = { adapt: Accessibility, barta: BookOpen, shonket: ShieldCheck, jibonrekha: Activity, bujhi: FileSearch, shusthota: HeartHandshake, poth: MapPin, bondhon: UsersRound };
const statusCopy = {
  en: {
    available: "Available",
    coming: "Coming Soon",
    limited: "Limited Availability",
  },
  bn: {
    available: "বর্তমানে চালু",
    coming: "শীঘ্রই আসছে",
    limited: "সীমিত সুবিধা",
  },
};
const StatusIcon = {
  available: CircleCheck,
  coming: Clock3,
  limited: CircleAlert,
};
const statusTone = {
  available: "bg-pro-success-soft text-pro-success",
  limited: "bg-pro-warning-soft text-pro-warning",
  coming: "bg-pro-info-soft text-pro-info",
};
const chip =
  "inline-flex min-h-8 items-center gap-1.5 rounded-pill px-3 text-xs font-bold";
const countCopy = {
  en: { available: "Available", coming: "Coming Soon", limited: "Limited" },
  bn: statusCopy.bn,
};

export function ModuleFeatureOverview({
  module,
  language: languageOverride,
}: {
  module: ModuleId;
  /** Show the panel in this language instead of the site language. */
  language?: "en" | "bn";
}) {
  const { language: siteLanguage } = useLanguage();
  const language = languageOverride ?? siteLanguage;
  const id = useId();
  const item = modules[module];
  const ModuleIcon = moduleIcons[module];
  const status = statusCopy[language];
  const counts = (["available", "limited", "coming"] as const)
    .map((key) => ({
      key,
      n: item.features.filter((f) => f.status === key).length,
    }))
    .filter((c) => c.n > 0);
  return (
    <section aria-labelledby={id} className="my-2">
      <details className="group rounded-card border border-pro-border bg-pro-elevated px-4 sm:px-5">
        <summary className="flex min-h-14 cursor-pointer list-none flex-wrap items-center gap-x-3 gap-y-2 rounded-card py-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pro-focus [&::-webkit-details-marker]:hidden">
          <ModuleIcon
            className="size-5 shrink-0 text-pro-primary"
            aria-hidden="true"
          />
          <h2
            id={id}
            className="min-w-0 flex-1 basis-56 font-bold text-pro-text"
          >
            {language === "bn"
              ? `${item.name} · সুবিধা ও অবস্থা`
              : `${item.name} · Features and status`}
          </h2>
          {counts.map(({ key, n }) => {
            const Icon = StatusIcon[key];
            return (
              <span key={key} className={`${chip} ${statusTone[key]}`}>
                <Icon className="size-3.5" aria-hidden="true" />
                {n} {countCopy[language][key]}
              </span>
            );
          })}
          <ChevronDown
            className="size-5 shrink-0 text-pro-primary transition-transform duration-[var(--pro-duration-fast)] group-open:rotate-180 motion-reduce:transition-none"
            aria-hidden="true"
          />
        </summary>
        <ul className="m-0 grid list-none gap-0 p-0 pb-2">
          {item.features.map((feature) => {
            const Icon = StatusIcon[feature.status];
            const text = language === "bn" ? feature.bn : feature.en;
            return (
              <li
                key={feature.en}
                className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2 border-t border-pro-border/50 py-3"
              >
                <p className="min-w-0 flex-[1_1_16rem] text-base font-semibold leading-relaxed text-pro-text">
                  {text}
                </p>
                <span
                  className={`${chip} ${statusTone[feature.status]}`}
                  aria-label={`${status[feature.status]}: ${text}`}
                >
                  <Icon className="size-3.5" aria-hidden="true" />
                  {status[feature.status]}
                </span>
                {feature.status === "coming" && (
                  <p className="basis-full text-xs text-pro-muted">
                    {language === "bn"
                      ? "এই সুবিধাটি ভবিষ্যতের আপডেটে যুক্ত হবে।"
                      : "This feature is planned for a future update."}
                  </p>
                )}
              </li>
            );
          })}
        </ul>
      </details>
    </section>
  );
}
