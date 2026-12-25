"use client";

import { useEffect, useState } from "react";
import { accountJourney } from "@/features/jibonrekha/account-journey";
import { localDateIn } from "@/features/jibonrekha/day-status";
import { stageOn } from "@/features/jibonrekha/life-stage";
import { deriveStageOn, type MotherhoodStageResult } from "@/features/jibonrekha/motherhood-stage";
import { useWallet } from "@/features/adapt/hooks/useWallet";
import type { FoodStage } from "./nutrition";

export type StageInfo = {
  stage: FoodStage; fromRecords: boolean; week: number | null; loaded: boolean;
  /** Five-stage label from her records (display only; food/content keyed
   * on `stage` above is unchanged). Null when no stage is derivable or her
   * wallet sensitivity mode suppresses stage framing. */
  motherhoodLabel: { en: string; bn: string } | null;
};

/**
 * Her life stage from her own Jibonrekha dates, read once. Signed out or unavailable: she picks it herself, and "during pregnancy" is the page default.
 * Week is counted only from a last-menstrual-period date she entered; it is never estimated here.
 * It is completed weeks, the same count Jibonrekha shows (accountJourney), not the ordinal week now running.
 * `loaded` stays false until the read settles (success, signed out, or
 * unavailable), so callers show a neutral loading state instead of flashing
 * the pregnancy default as if it were her stage. Once settled it stays true
 * across refreshes, so a re-read never blanks a stage already on screen.
 */
export function useLifeStage(refreshVersion = 0): StageInfo {
  const { lifeStage } = useWallet();
  const [info, setInfo] = useState<StageInfo>({ stage: "pregnancy", fromRecords: false, week: null, loaded: false, motherhoodLabel: null });
  const [motherhood, setMotherhood] = useState<MotherhoodStageResult | null>(null);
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
          setMotherhood(null);
          setInfo({ stage: "pregnancy", fromRecords: false, week: null, loaded: true, motherhoodLabel: null });
          return;
        }
        const today = localDateIn(Date.now());
        const result = stageOn(today, { pregnancies: body.pregnancies, babies: body.babies });
        const hasRecords = body.pregnancies.length > 0 || body.babies.length > 0;
        // Five-stage truth (deriveStageOn, as on the dashboard) outranks the
        // raw stageOn result: a recorded birth makes her after_birth even
        // when an older/demo pregnancy record still covers today and the
        // baby is not linked to it. Raw stageOn alone framed a postpartum
        // mother as "Week 27 · Postpartum recovery" with pregnancy food.
        const derived = hasRecords
          ? deriveStageOn(today, { pregnancies: body.pregnancies, babies: body.babies })
          : null;
        // No records at all: keep the neutral pregnancy page default she can
        // change, instead of presenting stageOn's empty-set fallback as hers.
        const stage = !hasRecords
          ? "pregnancy"
          : derived?.stage === "postpartum_recovery" || derived?.stage === "early_motherhood"
            ? "after_birth"
            : derived?.stage
              ? "pregnancy"
              : result.stage;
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
        const lmp = current?.last_menstrual_period_date;
        const week = stage === "pregnancy" && lmp
          ? accountJourney({ estimated_due_date: null, last_menstrual_period_date: lmp }, today)?.weeks ?? null
          : null;
        setMotherhood(derived);
        setInfo({ stage, fromRecords, week, loaded: true, motherhoodLabel: null });
      })
      .catch(() => {
        // Unavailable: she chooses. Mark settled so the neutral loading
        // state does not stick forever, and drop any record-derived week
        // that can no longer be verified.
        if (active) { setMotherhood(null); setInfo(previous => ({ ...previous, week: null, fromRecords: false, loaded: true, motherhoodLabel: null })); }
      });
    return () => { active = false; };
  }, [refreshVersion]);
  // Sensitivity overlay at read time, so switching the wallet mode hides
  // the five-stage label immediately; the generic stage chip she already
  // had is untouched.
  const suppressed = lifeStage === "after_loss" || lifeStage === "baby_in_hospital";
  return { ...info, motherhoodLabel: suppressed ? null : motherhood?.label ?? null };
}
