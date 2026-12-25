/**
 * The five motherhood stages, derived in one place from the mother's own records.
 *
 * This is a pure derivation over `stageOn()` (life-stage.ts): it adds no stored
 * state and reads nothing else, so dashboard, Barta, Shonket, Poth, Bondhon and
 * auth can all import it without cycles (this module imports only life-stage,
 * which imports nothing). Consumers that already fetch `/api/jibonrekha`
 * records pass them to `deriveStageOn`; consumers that already computed a
 * `StageResult` pass it to `deriveStage`.
 *
 * Cut-offs (owner-confirmed for this batch):
 *   S1 early_pregnancy        pregnancy week < 14
 *   S2 pregnancy_continuity   pregnancy week 14–35
 *   S3 birth_preparation      pregnancy week >= 36, until a recorded birth
 *   S4 postpartum_recovery    birth until 6 completed weeks since birth
 *   S5 early_motherhood       6 completed weeks since birth onwards
 *
 * Honesty rules, inherited from stageOn and never weakened here:
 * - No covering pregnancy and no recorded birth (before pregnancy / planning)
 *   is `stage: null` — there is no stage to show, and none is invented.
 * - A due date that passed with no baby record stays S3 with
 *   `dueDatePassedWithoutBirthRecord: true`. Birth, loss or anything else is
 *   never assumed from dates alone; the UI asks, it does not conclude.
 * - A pregnancy recorded as ended without a birth (status/outcome/ended_on
 *   from migration 20261225101043) stops week counting and suppresses stage
 *   framing (`suppressionReason: "pregnancy_ended"`) even when she has not
 *   set the wallet overlay — the record itself is the signal. A newer
 *   covering pregnancy or a later recorded birth wins as usual.
 * - Sensitivity overlay: when the mother herself has set the Adapt wallet
 *   life-stage mode to `after_loss` or `baby_in_hospital`, stage display is
 *   suppressed (`stage: null`, `suppressed: true`) even though a stage could
 *   be derived. Callers that know the wallet mode must pass it; callers that
 *   do not know it must not guess it. Suppression only hides stage framing —
 *   it never removes records or features.
 * - The self-reported account careStage is deliberately NOT an input here:
 *   it carries no date, so it cannot place her in S1–S5 without inventing
 *   one (a declared "postpartum" could be S4 or S5). It seeds derivation
 *   only through the sign-up date that creates a real record, and the
 *   dashboard empty state acknowledges a declared stage in words. A dated
 *   pregnancy record or a recorded birth therefore always outranks a stale
 *   declared value, matching `effectiveCareStage` in
 *   src/features/auth/account/account-copy.ts, and `prefer_not_to_say`
 *   (a choice about the profile field) never suppresses record-derived
 *   stage display.
 */

// ".ts" extension so node --test can import this module directly (same as health-history.ts).
import { stageOn, type StageRecords, type StageResult } from "./life-stage.ts";

export type MotherhoodStage =
  | "early_pregnancy"
  | "pregnancy_continuity"
  | "birth_preparation"
  | "postpartum_recovery"
  | "early_motherhood";

/** Adapt wallet life-stage modes that suppress stage display (mother-set only). */
export type StageSensitivity = "after_loss" | "baby_in_hospital";

export type DeriveStageOptions = {
  /** Mother-set Adapt wallet mode, when the caller legitimately knows it. */
  sensitivity?: StageSensitivity | null;
};

export type MotherhoodStageResult = {
  stage: MotherhoodStage | null;
  /** Bilingual stage label; null exactly when `stage` is null. */
  label: { en: string; bn: string } | null;
  /** Completed pregnancy weeks (S1–S3); null otherwise. */
  week: number | null;
  /** Whole weeks since the most recent recorded birth (S4–S5); null otherwise. */
  weeksSinceBirth: number | null;
  /** Due date passed, no baby record: still S3, never an assumed birth/loss. */
  dueDatePassedWithoutBirthRecord: boolean;
  /** True when a derivable stage is hidden by the sensitivity overlay. */
  suppressed: boolean;
  suppressionReason: StageSensitivity | "pregnancy_ended" | null;
  pregnancyId: string | null;
};

export const motherhoodStageLabels: Record<MotherhoodStage, { en: string; bn: string }> = {
  early_pregnancy: { en: "Early pregnancy", bn: "প্রাথমিক গর্ভাবস্থা" },
  pregnancy_continuity: { en: "Pregnancy continuity", bn: "গর্ভাবস্থার ধারাবাহিকতা" },
  birth_preparation: { en: "Birth preparation", bn: "জন্মের প্রস্তুতি" },
  postpartum_recovery: { en: "Postpartum recovery", bn: "প্রসব-পরবর্তী সুস্থতা" },
  early_motherhood: { en: "Early motherhood", bn: "প্রাথমিক মাতৃত্ব" },
};

const none = (result: StageResult): MotherhoodStageResult => ({
  stage: null,
  label: null,
  week: null,
  weeksSinceBirth: null,
  dueDatePassedWithoutBirthRecord: result.dueDatePassedWithoutBirthRecord,
  suppressed: false,
  suppressionReason: null,
  pregnancyId: result.pregnancyId,
});

/** Derive the five-stage value from an already-computed `stageOn()` result. */
export function deriveStage(result: StageResult, options: DeriveStageOptions = {}): MotherhoodStageResult {
  if (result.endedWithoutBirth) {
    return { ...none(result), suppressed: true, suppressionReason: "pregnancy_ended" };
  }
  let stage: MotherhoodStage | null = null;
  if (result.stage === "pregnancy") {
    if (result.dueDatePassedWithoutBirthRecord) stage = "birth_preparation";
    else if (result.week !== null && result.week >= 0) {
      stage = result.week < 14 ? "early_pregnancy" : result.week < 36 ? "pregnancy_continuity" : "birth_preparation";
    }
  } else if (result.stage === "after_birth" && result.weeksSinceBirth !== null && result.weeksSinceBirth >= 0) {
    stage = result.weeksSinceBirth < 6 ? "postpartum_recovery" : "early_motherhood";
  }

  // Before pregnancy / planning with no covering record: no stage to show.
  if (stage === null) return none(result);

  if (options.sensitivity === "after_loss" || options.sensitivity === "baby_in_hospital") {
    return { ...none(result), suppressed: true, suppressionReason: options.sensitivity };
  }

  return {
    stage,
    label: motherhoodStageLabels[stage],
    week: result.stage === "pregnancy" ? result.week : null,
    weeksSinceBirth: result.stage === "after_birth" ? result.weeksSinceBirth : null,
    dueDatePassedWithoutBirthRecord: result.dueDatePassedWithoutBirthRecord,
    suppressed: false,
    suppressionReason: null,
    pregnancyId: result.pregnancyId,
  };
}

const dayMs = 86_400_000;
const day = (value: string | null) => {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/u.test(value)) return null;
  const time = Date.parse(`${value}T00:00:00Z`);
  return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === value ? time : null;
};

/**
 * Derive directly from records + a Bangladesh local date (YYYY-MM-DD).
 *
 * One correction over raw `stageOn` for stage display: a baby record whose
 * birth date falls inside the covering pregnancy's window ends that
 * pregnancy for stage purposes even when the baby was not linked to the
 * pregnancy record (`pregnancy_id: null`). Without this, an early birth
 * recorded without the link kept counting pregnancy weeks. A pregnancy that
 * started after the latest birth is a new pregnancy and wins as usual, and a
 * previous child's birth before the current pregnancy started changes
 * nothing.
 */
export function deriveStageOn(
  date: string,
  records: StageRecords,
  options: DeriveStageOptions & { preferredPregnancyId?: string | null } = {},
): MotherhoodStageResult {
  const result = stageOn(date, records, options.preferredPregnancyId);
  const on = day(date);
  if (on !== null && result.stage === "pregnancy") {
    const births = records.babies
      .map((baby) => ({ pregnancyId: baby.pregnancy_id, time: day(baby.birth_date) }))
      .filter((item): item is { pregnancyId: string | null; time: number } => item.time !== null && item.time <= on)
      .sort((a, b) => b.time - a.time);
    const latestBirth = births[0];
    if (latestBirth) {
      // Same dating rule as stageOn: entered due date first, then LMP + 280.
      const starts = records.pregnancies
        .map((item) => {
          const due = day(item.estimated_due_date);
          const lmp = day(item.last_menstrual_period_date);
          const end = due ?? (lmp === null ? null : lmp + 280 * dayMs);
          return end === null ? null : end - 280 * dayMs;
        })
        .filter((start): start is number => start !== null && start <= on);
      // >= : a new pregnancy whose derived start falls exactly on the
      // previous birth day is still a new pregnancy, not invisible.
      const newPregnancyAfterBirth = starts.some((start) => start >= latestBirth.time);
      if (!newPregnancyAfterBirth && starts.some((start) => start <= latestBirth.time)) {
        return deriveStage(
          {
            stage: "after_birth",
            pregnancyId: latestBirth.pregnancyId,
            week: null,
            weeksSinceBirth: Math.floor((on - latestBirth.time) / dayMs / 7),
            dueDatePassedWithoutBirthRecord: false,
          },
          options,
        );
      }
    }
  }
  return deriveStage(result, options);
}
