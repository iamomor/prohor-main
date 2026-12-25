"use client";

/**
 * Record-derived five-stage value for surfaces that do not already fetch
 * `/api/jibonrekha` (shell sidebar/nav, Barta starters, Shonket ordering).
 *
 * One lightweight, shared fetch per page load: every mounted consumer reads
 * the same cached records, so the shell badge, nav label and module ordering
 * can never disagree or fetch twice. The fetch only runs when the caller
 * enables it — mother-only surfaces pass `true`; public/marketing and
 * other-role shells pass `false` and never touch the endpoint.
 *
 * Failure is silent by design: loading, signed-out, non-mother (403), offline
 * or malformed responses all return `null`, and every consumer falls back to
 * exactly its previous behaviour (no badge, previous nav label, previous
 * starter/topic order). Nothing here blocks or breaks the shell.
 *
 * Sensitivity: the mother's own Adapt wallet mode (`after_loss` /
 * `baby_in_hospital`) is read from this device's wallet — the same source
 * Barta and Jibonrekha already read — and passed to `deriveStageOn`, which
 * suppresses stage display. It is re-read on wallet change, so switching the
 * mode hides the badge/label/ordering immediately.
 */

import { useEffect, useState } from "react";
import { useWallet } from "@/features/adapt/hooks/useWallet";
import type { StageRecords } from "./life-stage";
import {
  deriveStageOn,
  type MotherhoodStageResult,
  type StageSensitivity,
} from "./motherhood-stage";

type RecordsResponse = {
  pregnancies?: unknown;
  babies?: unknown;
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

const text = (value: unknown): string | null =>
  typeof value === "string" && value ? value : null;

/** Keep only the fields stage derivation needs; anything malformed is dropped. */
function toStageRecords(body: RecordsResponse): StageRecords {
  const pregnancies = Array.isArray(body.pregnancies) ? body.pregnancies : [];
  const babies = Array.isArray(body.babies) ? body.babies : [];
  return {
    pregnancies: pregnancies.flatMap((item) =>
      isRecord(item) && text(item.id)
        ? [{
            id: item.id as string,
            estimated_due_date: text(item.estimated_due_date),
            last_menstrual_period_date: text(item.last_menstrual_period_date),
          }]
        : [],
    ),
    babies: babies.flatMap((item) =>
      isRecord(item) && text(item.id)
        ? [{
            id: item.id as string,
            pregnancy_id: text(item.pregnancy_id),
            birth_date: text(item.birth_date),
          }]
        : [],
    ),
  };
}

// Shared across every consumer in this page load. Only a successful read is
// cached; a failed read clears the in-flight promise so a later mount (next
// navigation) may retry, while current consumers stay on their fallback.
let cachedRecords: StageRecords | null = null;
let inFlight: Promise<StageRecords | null> | null = null;
const listeners = new Set<() => void>();

function loadRecords(): Promise<StageRecords | null> {
  if (cachedRecords) return Promise.resolve(cachedRecords);
  inFlight ??= fetch("/api/jibonrekha", {
    cache: "no-store",
    signal: AbortSignal.timeout(15_000),
  })
    .then(async (response) => {
      if (!response.ok) return null;
      const body = (await response.json()) as RecordsResponse;
      if (!isRecord(body)) return null;
      cachedRecords = toStageRecords(body);
      return cachedRecords;
    })
    .catch(() => null)
    .finally(() => {
      inFlight = null;
      listeners.forEach((listener) => listener());
    });
  return inFlight;
}

/** Today's calendar date in Bangladesh (same rule as the dashboard). */
const dhakaToday = () =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dhaka" }).format(new Date());

/**
 * The derived stage, or `null` while loading / on any failure / when the
 * caller disabled it. A non-null result may still have `stage: null`
 * (no covering record, or suppressed by the wallet sensitivity mode).
 */
export function useMotherhoodStage(enabled: boolean): MotherhoodStageResult | null {
  const { lifeStage } = useWallet();
  const [records, setRecords] = useState<StageRecords | null>(cachedRecords);

  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    const sync = () => {
      if (alive && cachedRecords) setRecords(cachedRecords);
    };
    listeners.add(sync);
    // Retry a failed read twice: a transient failure on one page (safety,
    // Bujhi kit) must not leave the badge missing while other pages show it.
    void (async () => {
      for (let attempt = 0; attempt < 3 && alive && !cachedRecords; attempt++) {
        if (attempt) await new Promise((resolve) => setTimeout(resolve, attempt * 1500));
        if (alive) await loadRecords();
      }
      sync();
    })();
    return () => {
      alive = false;
      listeners.delete(sync);
    };
  }, [enabled]);

  if (!enabled || !records) return null;
  const sensitivity: StageSensitivity | null =
    lifeStage === "after_loss" || lifeStage === "baby_in_hospital" ? lifeStage : null;
  return deriveStageOn(dhakaToday(), records, { sensitivity });
}

/**
 * Badge line for a derived stage, e.g. "Week 24 · Pregnancy continuity" /
 * "সপ্তাহ ২৪ · গর্ভাবস্থার ধারাবাহিকতা", or after birth
 * "3 weeks since birth · Postpartum recovery" /
 * "জন্মের পর ৩ সপ্তাহ · প্রসব-পরবর্তী সুস্থতা" (wording follows the dashboard
 * JourneyCard). Null exactly when there is no stage to show.
 */
export function motherhoodStageBadgeText(
  result: MotherhoodStageResult | null,
  language: "en" | "bn",
): string | null {
  if (!result?.stage || !result.label) return null;
  const num = (value: number) =>
    value.toLocaleString(language === "bn" ? "bn-BD" : "en");
  const label = result.label[language];
  if (result.week !== null && result.week > 0) {
    return language === "bn"
      ? `সপ্তাহ ${num(result.week)} · ${label}`
      : `Week ${num(result.week)} · ${label}`;
  }
  if (result.weeksSinceBirth !== null && result.weeksSinceBirth > 0) {
    return language === "bn"
      ? `জন্মের পর ${num(result.weeksSinceBirth)} সপ্তাহ · ${label}`
      : `${num(result.weeksSinceBirth)} ${result.weeksSinceBirth === 1 ? "week" : "weeks"} since birth · ${label}`;
  }
  return label;
}
