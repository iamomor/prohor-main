/**
 * Stage-aware field configuration for Jibonrekha's daily tracking.
 *
 * The stage for a day comes only from records the mother entered herself: a pregnancy
 * record's dates and a baby record's birth date. Nothing here reads wearable data, so a
 * stage is never inferred from sleep, heart rate or any other measurement.
 *
 * Because the stage is worked out for each date from dated records, an older entry keeps
 * the stage it was written in even after the mother's situation changes.
 *
 * Rules marked `approval: "pending"` need professional clinical review and stay inactive.
 * See docs/jibonrekha/LIFE_STAGE_FIELDS.md.
 */

export type LifeStage = "before_pregnancy" | "pregnancy" | "after_birth";

export type StageRecords = {
    pregnancies: { id: string; estimated_due_date: string | null; last_menstrual_period_date: string | null;
        /** Batch 5 outcome columns (migration 20261225101043). Optional:
         * pre-migration API responses omit them, which reads as ongoing —
         * an outcome is only ever taken from the mother's own record,
         * never assumed from dates. */
        status?: string | null; outcome?: string | null; ended_on?: string | null }[];
    babies: { id: string; pregnancy_id: string | null; birth_date: string | null }[];
};

export type StageResult = {
    stage: LifeStage;
    pregnancyId: string | null;
    /** Completed weeks of pregnancy, from the mother's own dates. Null outside pregnancy. */
    week: number | null;
    /** Whole weeks since the most recent recorded birth. Null outside after_birth. */
    weeksSinceBirth: number | null;
    /** The entered due date has passed and no baby record exists: we ask, never assume. */
    dueDatePassedWithoutBirthRecord: boolean;
    /** The most recent pregnancy ended without a birth (loss / termination /
     * other / unknown outcome) and nothing newer covers today: week counting
     * has stopped and stage framing must be suppressed, never replaced by an
     * older child's after-birth stage. */
    endedWithoutBirth?: boolean;
};

const dayMs = 86_400_000;
const day = (value: string | null) => {
    if (!value || !/^\d{4}-\d{2}-\d{2}$/u.test(value)) return null;
    const time = Date.parse(`${value}T00:00:00Z`);
    return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === value ? time : null;
};

/** Works out the stage on `date` (a Bangladesh local date, YYYY-MM-DD) from entered records. */
export function stageOn(date: string, records: StageRecords, preferredPregnancyId?: string | null): StageResult {
    const on = day(date);
    const empty: StageResult = { stage: "before_pregnancy", pregnancyId: null, week: null, weeksSinceBirth: null, dueDatePassedWithoutBirthRecord: false };
    if (on === null) return empty;

    const pregnancies = records.pregnancies.map(item => {
        const due = day(item.estimated_due_date);
        const lmp = day(item.last_menstrual_period_date);
        // Same rule as the page header (accountJourney): the entered due date first, then the last period.
        const end = due ?? (lmp === null ? null : lmp + 280 * dayMs);
        const start = end === null ? null : end - 280 * dayMs;
        const birth = records.babies.filter(baby => baby.pregnancy_id === item.id).map(baby => day(baby.birth_date))
            .filter((time): time is number => time !== null).sort((a, b) => a - b)[0] ?? null;
        // A recorded outcome ends the pregnancy on ended_on (or, when no end
        // date was recorded, ends it outright: the status is the mother's own
        // record and week counting must not continue past it).
        const ended = item.status === "ended" || (item.outcome !== null && item.outcome !== undefined && item.outcome !== "");
        return { id: item.id, start, end, birth, ended, outcome: item.outcome ?? null, endedOn: day(item.ended_on ?? null) };
    }).filter(item => item.start !== null) as { id: string; start: number; end: number; birth: number | null;
        ended: boolean; outcome: string | null; endedOn: number | null }[];

    // A pregnancy whose start is on or before this day, whose birth (if
    // recorded) is after it, and which had not already ended by this day.
    // When several overlap (for example the one chosen on the page), the chosen one wins.
    const covering = pregnancies.filter(item => item.start <= on && (item.birth === null || on < item.birth)
        && !(item.ended && (item.endedOn === null || on >= item.endedOn)));
    const current = covering.find(item => item.id === preferredPregnancyId) ?? covering.sort((a, b) => b.start - a.start)[0];
    if (current) {
        const elapsed = Math.floor((on - current.start) / dayMs);
        if (current.birth === null && on > current.end) {
            // Do not infer a delivery, a loss or anything else from dates alone.
            return { ...empty, stage: "pregnancy", pregnancyId: current.id, dueDatePassedWithoutBirthRecord: true };
        }
        return { ...empty, stage: "pregnancy", pregnancyId: current.id, week: Math.floor(elapsed / 7) };
    }

    const births = [
        ...records.babies.map(baby => ({ pregnancyId: baby.pregnancy_id, time: day(baby.birth_date) })),
        // A pregnancy recorded as ended in birth counts from its ended_on
        // even when no separate baby record carries the date yet.
        ...pregnancies.filter(item => item.ended && item.outcome === "birth")
            .map(item => ({ pregnancyId: item.id, time: item.endedOn })),
    ].filter((item): item is { pregnancyId: string | null; time: number } => item.time !== null && item.time <= on)
        .sort((a, b) => b.time - a.time);
    // A pregnancy that ended without a birth, with no birth after it and no
    // newer covering pregnancy (checked above), suppresses stage framing:
    // never keep counting its weeks, and never fall back to an older
    // child's after-birth stage as if nothing happened.
    const endedWithoutBirth = pregnancies
        .filter(item => item.ended && item.outcome !== "birth" && item.start <= on
            && (item.endedOn === null || item.endedOn <= on))
        .sort((a, b) => (b.endedOn ?? b.start) - (a.endedOn ?? a.start))[0];
    if (endedWithoutBirth && !(births[0] && births[0].time > (endedWithoutBirth.endedOn ?? endedWithoutBirth.start))) {
        return { ...empty, pregnancyId: endedWithoutBirth.id, endedWithoutBirth: true };
    }
    if (births[0]) {
        return { ...empty, stage: "after_birth", pregnancyId: births[0].pregnancyId, weeksSinceBirth: Math.floor((on - births[0].time) / dayMs / 7) };
    }
    return empty;
}

/** Where a field is recorded. Every destination already exists in PROHOR. */
export type FieldPlace =
    | { type: "daily"; metric: "sleep_minutes" | "steps" | "active_minutes" | "pulse_bpm" } // daily tracker on this page
    | { type: "measurement" }   // existing "add a measurement" form (weight, blood pressure, …)
    | { type: "note" }          // existing health note (own words; creates no diagnosis)
    | { type: "visit" }         // existing visit record
    | { type: "records" }       // existing medicines, conditions and appointments
    | { type: "baby" }          // existing separate baby record
    | { type: "wellbeing" };    // Shusthota: mood, energy and the private diary

/**
 * How often it is meant to be recorded. None of these creates a compulsory task.
 * "when_measured": only when the mother actually took the measurement.
 * "as_directed": only when a clinician asked her to.
 */
export type Cadence = "any_day" | "when_measured" | "as_directed" | "when_it_happens";

export type StageField = {
    id: string;
    label: [en: string, bn: string];
    stages: readonly LifeStage[];
    place: FieldPlace;
    cadence: Cadence;
    /** Points to Shonket's reviewed warning-sign information. It never triages here. */
    warningSignsLink?: true;
    /** Clinical rule waiting for professional approval. Inactive fields are never shown. */
    approval?: "pending";
    /** Earliest pregnancy week, only for fields whose timing is a clinical rule. */
    fromWeek?: number;
};

const all = ["before_pregnancy", "pregnancy", "after_birth"] as const;

export const stageFields: readonly StageField[] = [
    { id: "sleep", label: ["Sleep", "ঘুম"], stages: all, place: { type: "daily", metric: "sleep_minutes" }, cadence: "any_day" },
    { id: "steps", label: ["Steps", "পদক্ষেপ"], stages: all, place: { type: "daily", metric: "steps" }, cadence: "any_day" },
    { id: "active_minutes", label: ["Active minutes", "সক্রিয় মিনিট"], stages: all, place: { type: "daily", metric: "active_minutes" }, cadence: "any_day" },
    { id: "pulse", label: ["Pulse you measured", "আপনার মাপা নাড়ি"], stages: all, place: { type: "daily", metric: "pulse_bpm" }, cadence: "when_measured" },
    { id: "weight", label: ["Weight", "ওজন"], stages: all, place: { type: "measurement" }, cadence: "when_measured" },
    { id: "mood", label: ["Mood and stress you noticed", "মন ও চাপ যেমন লেগেছে"], stages: all, place: { type: "wellbeing" }, cadence: "any_day" },
    { id: "symptoms", label: ["Symptoms or how you feel", "উপসর্গ বা কেমন লাগছে"], stages: ["before_pregnancy", "pregnancy"], place: { type: "note" }, cadence: "when_it_happens", warningSignsLink: true },
    { id: "cycle", label: ["Menstrual cycle notes (optional)", "মাসিকের নোট (ঐচ্ছিক)"], stages: ["before_pregnancy"], place: { type: "note" }, cadence: "when_it_happens" },
    { id: "medicines", label: ["Medicines and supplements", "ওষুধ ও সাপ্লিমেন্ট"], stages: all, place: { type: "records" }, cadence: "when_it_happens" },
    { id: "history", label: ["Medical history and planned appointments", "চিকিৎসার ইতিহাস ও পরিকল্পিত অ্যাপয়েন্টমেন্ট"], stages: ["before_pregnancy"], place: { type: "records" }, cadence: "when_it_happens" },
    { id: "blood_pressure", label: ["Blood pressure, when measured", "রক্তচাপ, যখন মাপা হয়"], stages: ["pregnancy", "after_birth"], place: { type: "measurement" }, cadence: "when_measured", warningSignsLink: true },
    { id: "clinician_measurements", label: ["Measurements your clinician asked for", "চিকিৎসক যে মাপ নিতে বলেছেন"], stages: ["pregnancy", "after_birth"], place: { type: "measurement" }, cadence: "as_directed" },
    { id: "antenatal_visits", label: ["Antenatal visits and examinations", "গর্ভকালীন ভিজিট ও পরীক্ষা"], stages: ["pregnancy"], place: { type: "visit" }, cadence: "when_it_happens" },
    // Clinical rule: when to start noticing movements and what guidance to show needs approval.
    { id: "fetal_movement", label: ["Baby's movements", "শিশুর নড়াচড়া"], stages: ["pregnancy"], place: { type: "note" }, cadence: "as_directed", approval: "pending", fromWeek: 28, warningSignsLink: true },
    { id: "recovery", label: ["Recovery, pain or bleeding you noticed", "সেরে ওঠা, ব্যথা বা রক্তপাত যেমন দেখেছেন"], stages: ["after_birth"], place: { type: "note" }, cadence: "when_it_happens", warningSignsLink: true },
    { id: "feeding_experience", label: ["Feeding or breastfeeding experience", "খাওয়ানো বা বুকের দুধ খাওয়ানোর অভিজ্ঞতা"], stages: ["after_birth"], place: { type: "note" }, cadence: "when_it_happens" },
    { id: "follow_up", label: ["Follow-up visits", "ফলো-আপ ভিজিট"], stages: ["after_birth"], place: { type: "visit" }, cadence: "when_it_happens" },
    { id: "newborn", label: ["Your baby's own record: feeding, sleep, growth, vaccines, visits", "শিশুর নিজের নথি: খাওয়া, ঘুম, বৃদ্ধি, টিকা, ভিজিট"], stages: ["after_birth"], place: { type: "baby" }, cadence: "when_it_happens" },
];

/** Active fields for a stage. Pending clinical rules are always left out. */
export function fieldsFor(result: StageResult): StageField[] {
    return stageFields.filter(field => field.approval !== "pending" && field.stages.includes(result.stage)
        && (field.fromWeek === undefined || (result.week !== null && result.week >= field.fromWeek)));
}

/**
 * State of one field on one day. Kept distinct so that a blank is never read as normal:
 * - not_applicable: the field does not belong to this day's stage.
 * - skipped: the mother chose not to record it that day.
 * - not_recorded: nothing was entered and it was not skipped.
 * - recorded: a value exists (from her or an import, labelled separately elsewhere).
 */
export type FieldState = "not_applicable" | "skipped" | "not_recorded" | "recorded";

export function fieldState(field: StageField, result: StageResult, recorded: boolean, skipped: boolean): FieldState {
    if (!fieldsFor(result).some(item => item.id === field.id)) return "not_applicable";
    if (recorded) return "recorded";
    return skipped ? "skipped" : "not_recorded";
}
