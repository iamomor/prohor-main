"use client";

import { useEffect, useState } from "react";
import { localDateIn } from "@/features/jibonrekha/day-status";
import { stageOn } from "@/features/jibonrekha/life-stage";
import { accountJourney } from "@/features/jibonrekha/account-journey";
import type { FoodStage } from "./nutrition";

export type StageInfo = { stage: FoodStage; fromRecords: boolean; week: number | null; loaded: boolean };

/**
 * Her life stage from her own Jibonrekha dates, read once. Signed out or unavailable: she picks it herself, and "during pregnancy" is the page default.
 * Week comes from the shared accountJourney count; it is never estimated here.
 * `loaded` stays false until the read settles (success, signed out, or
 * unavailable), so callers show a neutral loading state instead of flashing
 * the pregnancy default as if it were her stage. Once settled it stays true
 * across refreshes, so a re-read never blanks a stage already on screen.
 */
export function useLifeStage(refreshVersion = 0): StageInfo {
  const [info, setInfo] = useState<StageInfo>({ stage: "pregnancy", fromRecords: false, week: null, loaded: false });
  useEffect(() => {
    let active = true;
    void fetch("/api/jibonrekha", { cache: "no-store", signal: AbortSignal.timeout(15_000) })
      .then(response => (response.ok ? response.json() : null))
      .then((body: { pregnancies?: { id: string; estimated_due_date: string | null; last_menstrual_period_date: string | null }[]; babies?: { id: string; pregnancy_id: string | null; birth_date: string | null }[] } | null) => {
        if (!active) return;
        if (!body?.pregnancies || !body.babies) {
          // Signed out or no records to read: the default is hers to change,
          // but it is now a settled state, not a loading one. A previous
          // account's week/stage must not survive an account switch, so the
          // record-derived fields reset instead of being kept.
          setInfo({ stage: "pregnancy", fromRecords: false, week: null, loaded: true });
          return;
        }
        const today = localDateIn(Date.now());
        const result = stageOn(today, { pregnancies: body.pregnancies, babies: body.babies });
        const hasRecords = body.pregnancies.length > 0 || body.babies.length > 0;
        // No records at all: keep the neutral pregnancy page default she can
        // change, instead of presenting stageOn's empty-set fallback as hers.
        const stage = hasRecords ? result.stage : "pregnancy";
        // Only claim the stage came from her records when a record actually
        // determines it. An empty record set defaults to before-pregnancy in
        // stageOn, and signed-out/unavailable keeps the pregnancy page
        // default — neither was chosen by her or read from Jibonrekha.
        const fromRecords = hasRecords;
        // Week from the CURRENT pregnancy (the one stageOn matched today),
        // never the first pregnancy in the list with a period date.
        const current = result.pregnancyId
          ? body.pregnancies.find(item => item.id === result.pregnancyId)
          : undefined;
        // Same completed-weeks count as Jibonrekha/Home (accountJourney),
        // from the entered due date first, then LMP — never a +1 variant.
        const week = stage === "pregnancy" && current ? accountJourney(current, today)?.weeks ?? null : null;
        setInfo({ stage, fromRecords, week: week !== null && week >= 1 && week <= 42 ? week : null, loaded: true });
      })
      .catch(() => {
        // Unavailable: she chooses. Mark settled so the neutral loading
        // state does not stick forever, and drop any record-derived week
        // that can no longer be verified.
        if (active) setInfo(previous => ({ ...previous, week: null, fromRecords: false, loaded: true }));
      });
    return () => { active = false; };
  }, [refreshVersion]);
  return info;
}
