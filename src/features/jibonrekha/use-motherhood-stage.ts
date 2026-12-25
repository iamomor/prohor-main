"use client";

/**
 * Record-derived five-stage value for surfaces that do not already fetch
 * `/api/jibonrekha` (shell sidebar/nav, Barta starters, Shonket ordering).
 *
 * One lightweight, shared fetch: every mounted consumer reads the same
 * cached records, so the shell badge, nav label and module ordering can
 * never disagree or fetch twice. The fetch only runs when the caller
 * enables it — mother-only surfaces pass `true`; public/marketing and
 * other-role shells pass `false` and never touch the endpoint.
 *
 * The cache is revalidated, never trusted forever (M4): on client
 * navigation, on window focus, and whenever `invalidateMotherhoodStage()`
 * is called (or a `prohor:records-changed` window event fires) once it is
 * older than a few seconds — so recording a birth and navigating Home
 * updates the badge without a full reload. When the last consumer
 * unmounts the cache stops being trusted: the next mount (for example a
 * different account signing in in the same tab) shows no badge until a
 * fresh read confirms whose records these are.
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
import { usePathname } from "next/navigation";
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
            status: text(item.status),
            outcome: text(item.outcome),
            ended_on: text(item.ended_on),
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
let cachedAt = 0;
let cacheTrusted = false;
let activeConsumers = 0;
let generation = 0;
let inFlight: Promise<StageRecords | null> | null = null;
const listeners = new Set<() => void>();
const STALE_MS = 15_000;

const notify = () => listeners.forEach((listener) => listener());

function loadRecords(force = false): Promise<StageRecords | null> {
  if (cachedRecords && cacheTrusted && !force) return Promise.resolve(cachedRecords);
  if (inFlight) return inFlight;
  const mine = ++generation;
  inFlight = fetch("/api/jibonrekha", {
    cache: "no-store",
    signal: AbortSignal.timeout(15_000),
  })
    .then(async (response) => {
      if (!response.ok) return null;
      const body = (await response.json()) as RecordsResponse;
      if (!isRecord(body)) return null;
      return toStageRecords(body);
    })
    .catch(() => null)
    .then((records) => {
      // A newer load (or an invalidation) superseded this one: never let a
      // slow earlier response resurrect the previous account/stage.
      if (mine !== generation) return cachedRecords;
      inFlight = null;
      if (records) {
        cachedRecords = records;
        cachedAt = Date.now();
        cacheTrusted = true;
      } else if (!cacheTrusted) {
        cachedRecords = null;
      }
      notify();
      return cachedRecords;
    });
  return inFlight;
}

/** Drop the cached stage and re-read it in every mounted consumer. Call
 * after recording a birth or any record change that moves the stage;
 * surfaces that cannot import this can dispatch a
 * `prohor:records-changed` window event instead. */
export function invalidateMotherhoodStage() {
  generation++;
  inFlight = null;
  cachedRecords = null;
  cachedAt = 0;
  cacheTrusted = false;
  notify();
  if (activeConsumers > 0) void loadRecords(true);
}

let eventHooked = false;
function hookRecordsChangedEvent() {
  if (eventHooked || typeof window === "undefined") return;
  eventHooked = true;
  window.addEventListener("prohor:records-changed", invalidateMotherhoodStage);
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
  const pathname = usePathname();
  const [records, setRecords] = useState<StageRecords | null>(
    cacheTrusted ? cachedRecords : null,
  );

  useEffect(() => {
    if (!enabled) return;
    hookRecordsChangedEvent();
    activeConsumers++;
    let alive = true;
    const sync = () => {
      if (alive) setRecords(cacheTrusted ? cachedRecords : null);
    };
    const ensure = (force = false) => {
      // Retry a failed read with backoff: a transient failure on one page
      // (direct load of safety, Bujhi kit, a session refreshing mid-load)
      // must not leave the badge missing while other pages show it. The
      // last retry is late enough for a refreshed session to answer.
      void (async () => {
        for (let attempt = 0; attempt < 5 && alive; attempt++) {
          if (attempt) await new Promise((resolve) => setTimeout(resolve, attempt * attempt * 1500));
          if (!alive) return;
          await loadRecords(force && attempt === 0);
          if (cacheTrusted && cachedRecords) break;
          sync();
        }
        sync();
      })();
    };
    const onInvalidate = () => sync();
    listeners.add(onInvalidate);
    const onFocus = () => {
      if (Date.now() - cachedAt > STALE_MS) ensure(true);
    };
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onFocus);
    ensure();
    return () => {
      alive = false;
      listeners.delete(onInvalidate);
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onFocus);
      activeConsumers--;
      // Last consumer gone (sign-out / account switch / leaving the app):
      // the next mount must re-confirm whose records these are before any
      // badge is shown again.
      if (activeConsumers <= 0) cacheTrusted = false;
    };
  }, [enabled]);

  // Client navigation (e.g. Jibonrekha after recording a birth -> Home)
  // revalidates a stale cache so the badge moves with her.
  useEffect(() => {
    if (!enabled) return;
    if (!cacheTrusted || Date.now() - cachedAt > STALE_MS) {
      void (async () => {
        for (let attempt = 0; attempt < 3; attempt++) {
          if (attempt) await new Promise((resolve) => setTimeout(resolve, attempt * 2000));
          await loadRecords(attempt === 0);
          if (cacheTrusted && cachedRecords) break;
        }
      })();
    }
  }, [enabled, pathname]);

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
