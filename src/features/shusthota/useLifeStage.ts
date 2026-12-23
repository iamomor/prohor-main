"use client";

import { useEffect, useState } from "react";
import { localDateIn } from "@/features/jibonrekha/day-status";
import { stageOn } from "@/features/jibonrekha/life-stage";
import type { FoodStage } from "./nutrition";

export type StageInfo = { stage: FoodStage; fromRecords: boolean; week: number | null; loaded: boolean };

/**
 * Her life stage from her own Jibonrekha dates, read once. Signed out or unavailable: she picks it herself, and "during pregnancy" is the page default.
 * Week is counted only from a last-menstrual-period date she entered; it is never estimated here.
 * `loaded` stays false until the read settles (success, signed out, or
 * unavailable), so callers show a neutral loading state instead of flashing
 * the pregnancy default as if it were her stage. Once settled it stays true
 * across refreshes, so a re-read never blanks a stage already on screen.
 */
export function useLifeStage(refreshVersion = 0): StageInfo {
  const [info, setInfo] = useState<StageInfo>({ stage: "pregnancy", fromRecords: false, week: null, loaded: false });
  useEffect(() => {
    let active = true;
    void fetch("/api/jibonrekha", { cache: "no-store" })
      .then(response => (response.ok ? response.json() : null))
      .then((body: { pregnancies?: { id: string; estimated_due_date: string | null; last_menstrual_period_date: string | null }[]; babies?: { id: string; pregnancy_id: string | null; birth_date: string | null }[] } | null) => {
        if (!active) return;
        if (!body?.pregnancies || !body.babies) {
          // Signed out or no records to read: the default is hers to change,
          // but it is now a settled state, not a loading one.
          setInfo(previous => ({ ...previous, loaded: true }));
          return;
        }
        const today = localDateIn(Date.now());
        const stage = stageOn(today, { pregnancies: body.pregnancies, babies: body.babies }).stage;
        const lmp = body.pregnancies.find(item => item.last_menstrual_period_date)?.last_menstrual_period_date;
        const week = stage === "pregnancy" && lmp ? Math.floor((Date.parse(today) - Date.parse(lmp)) / 604800000) + 1 : null;
        setInfo({ stage, fromRecords: true, week: week !== null && week >= 1 && week <= 42 ? week : null, loaded: true });
      })
      .catch(() => {
        // Unavailable: she chooses. Mark settled so the neutral loading
        // state does not stick forever.
        if (active) setInfo(previous => ({ ...previous, loaded: true }));
      });
    return () => { active = false; };
  }, [refreshVersion]);
  return info;
}
