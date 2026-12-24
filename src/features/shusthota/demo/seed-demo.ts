import { localDateIn } from "@/features/jibonrekha/day-status";
import { accountRecordsSchema } from "@/features/jibonrekha/account-records-model";
import { getActivityPreferences, getHabitEvents, getHabits, getHydration, loadDiaryEntries, loadWellnessEntries, normalizeHabitLabel } from "../api";
import demo from "./shusthota-demo.json";

/** Writes the demo JSON into the signed-in test account through the normal APIs. Nothing is invented server-side; every record is an ordinary user record. */
export type SeedProgress = (done: number, total: number) => void;

async function post(path: string, body: unknown, key?: string) {
  const response = await fetch(path, {
    method: "POST", credentials: "same-origin", cache: "no-store",
    headers: { "Content-Type": "application/json", Accept: "application/json", ...(key ? { "Idempotency-Key": key } : {}) },
    body: JSON.stringify(body),
  });
  if (!response.ok) throw new Error(`${path} ${response.status}`);
  return response.json() as Promise<unknown>;
}

function recordId(body: unknown): string {
  const id = (body as { id?: unknown } | null)?.id;
  if (typeof id !== "string" || !id) throw new Error("record id missing");
  return id;
}

export async function prepareDemoSeed(now = Date.now(), showcaseAccount = false) {
  const [existing, water, habits, preferences, diary, history] = await Promise.all([
    loadWellnessEntries(), getHydration("history"), getHabits(), getActivityPreferences(), loadDiaryEntries(),
    fetch("/api/jibonrekha", { cache: "no-store" }).then(async response => {
      if (!response.ok) throw new Error(`/api/jibonrekha ${response.status}`);
      return accountRecordsSchema.parse(await response.json());
    }),
  ]);
  const today = localDateIn(now);
  const midnight = Date.parse(`${today}T00:00:00+06:00`);
  const hourMs = 3_600_000;
  const dayMs = 24 * hourMs;
  // Scale today's sample times into the elapsed part of the day, including just after midnight.
  const at = (daysAgo: number, hour: number) => new Date(daysAgo === 0
    ? midnight + Math.floor((now - midnight) * hour / 24)
    : midnight - daysAgo * dayMs + hour * hourMs).toISOString();
  const steps: (() => Promise<unknown>)[] = [];
  // Wellness and diary writes have no retry key, so confirm an uncertain write before resending it.
  const postOnce = (path: string, payload: unknown, exists: () => Promise<boolean>) => {
    let attempted = false;
    steps.push(async () => {
      if (attempted && await exists()) return;
      attempted = true;
      await post(path, payload);
    });
  };
  const postAccount = (type: string, record: () => unknown) => {
    const key = crypto.randomUUID();
    steps.push(() => post("/api/jibonrekha", { type, record: record() }, key));
  };
  for (const item of demo.checkIns) {
    const occurredAt = at(item.daysAgo, item.hour);
    const day = localDateIn(new Date(occurredAt));
    if (existing.some(entry => localDateIn(new Date(entry.occurred_at)) === day)) continue;
    postOnce("/api/wellness", { occurredAt, mood: item.mood, energy: item.energy, activityNote: item.activityNote, restNote: item.restNote },
      async () => (await loadWellnessEntries()).some(entry => Date.parse(entry.occurred_at) === Date.parse(occurredAt) &&
        entry.mood === item.mood && entry.energy === item.energy && entry.activity_note === item.activityNote && entry.rest_note === item.restNote));
  }
  const unmatchedWater = [...water];
  for (const item of demo.water) {
    const occurredAt = at(item.daysAgo, item.hour);
    const day = localDateIn(new Date(occurredAt));
    const match = unmatchedWater.findIndex(entry => localDateIn(new Date(entry.occurred_at)) === day && entry.amount_ml === item.ml);
    if (match >= 0) { unmatchedWater.splice(match, 1); continue; }
    const retryKey = crypto.randomUUID();
    steps.push(() => post("/api/hydration", { amountMl: item.ml, occurredAt, retryKey }));
  }

  const pregnancy = history.pregnancies.find(item => item.label === demo.jibonrekha.pregnancy.label);
  const sampleAccount = showcaseAccount || Boolean(pregnancy) || (!history.pregnancies.length && !history.babies.length);
  let pregnancyId = pregnancy?.id;
  if (sampleAccount && !pregnancyId) {
    const lmp = midnight - demo.jibonrekha.pregnancy.lmpWeeksAgo * 7 * dayMs;
    const key = crypto.randomUUID();
    steps.push(async () => {
      pregnancyId = recordId(await post("/api/jibonrekha", { type: "pregnancy", record: {
        label: demo.jibonrekha.pregnancy.label, lastMenstrualPeriodDate: localDateIn(lmp), estimatedDueDate: localDateIn(lmp + 280 * dayMs),
      } }, key));
    });
  }
  if (sampleAccount) {
    const condition = demo.jibonrekha.condition;
    if (!history.conditions.some(item => item.pregnancy_id === pregnancyId && item.label === condition.label)) {
      postAccount("condition", () => ({ pregnancyId, label: condition.label, documentedAt: at(condition.daysAgo, 10), sourceNote: condition.sourceNote }));
    }
    for (const item of demo.jibonrekha.symptomNotes) {
      if (history.symptomNotes.some(entry => entry.pregnancy_id === pregnancyId && entry.note === item.note)) continue;
      postAccount("symptom_note", () => ({ pregnancyId, note: item.note, occurredAt: at(item.daysAgo, item.hour) }));
    }
    const visit = demo.jibonrekha.visit;
    if (!history.visits.some(item => item.pregnancy_id === pregnancyId && item.note === visit.note)) {
      postAccount("visit", () => ({
        subject: "mother", parentId: pregnancyId, occurredAt: at(visit.daysAgo, 10), placeNote: visit.placeNote, note: visit.note,
      }));
    }
    for (const { kind, unit, value, daysAgo, hour } of demo.jibonrekha.measurements) {
      if (history.observations.some(item => item.pregnancy_id === pregnancyId && item.kind === kind && item.source_note === condition.sourceNote)) continue;
      postAccount("observation", () => ({
        destination: { subject: "mother", pregnancyId }, measurement: { kind, value, unit },
        observedAt: at(daysAgo, hour), sourceNote: condition.sourceNote,
      }));
    }
    const baby = demo.jibonrekha.baby;
    let babyId = history.babies.find(item => item.label === baby.label)?.id;
    const addSampleBaby = !babyId && (showcaseAccount || !history.babies.length);
    if (addSampleBaby) {
      const key = crypto.randomUUID();
      steps.push(async () => {
        babyId = recordId(await post("/api/jibonrekha", { type: "baby", record: {
          pregnancyId: null, label: baby.label, birthDate: localDateIn(midnight - baby.birthDaysAgo * dayMs),
        } }, key));
      });
    }
    if ((babyId || addSampleBaby) &&
      !history.observations.some(item => item.baby_id === babyId && item.kind === "weight" && item.source_note === condition.sourceNote)) {
      postAccount("observation", () => ({
        destination: { subject: "baby", babyId }, measurement: { kind: "weight", value: baby.weightKg, unit: "kg" },
        observedAt: at(7, 11), sourceNote: condition.sourceNote,
      }));
    }
  }
  for (const item of demo.diary) {
    if (diary.some(entry => entry.text === item.text)) continue;
    postOnce("/api/diary", { text: item.text, occurredAt: at(item.daysAgo, item.hour) },
      async () => (await loadDiaryEntries()).some(entry => entry.text === item.text));
  }
  if (!preferences.length) {
    const retryKey = crypto.randomUUID();
    steps.push(() => post("/api/wellness/activity-preferences", { preferences: demo.activityPreferences, occurredAt: at(0, 8), retryKey }));
  }
  for (const habit of demo.habits) {
    // Match by meaning, not exact label: the same known habit added in
    // Bangla (weather ideas) is this habit, and re-seeding must reuse it
    // (and its existing done-days) instead of creating a second copy.
    let id = habits.find(entry => normalizeHabitLabel(entry.label) === normalizeHabitLabel(habit.label))?.id;
    if (!id) {
      const retryKey = crypto.randomUUID();
      steps.push(async () => {
        id = recordId(await post("/api/wellness-habits", { label: habit.label, icon: habit.icon, retryKey }));
      });
    }
    const events = id ? await getHabitEvents(id) : [];
    for (const daysAgo of habit.doneDaysAgo) {
      const occurredAt = at(daysAgo, 14);
      if (events.some(event => event.event_type === "completed" && localDateIn(new Date(event.occurred_at)) === localDateIn(new Date(occurredAt)))) continue;
      const retryKey = crypto.randomUUID();
      steps.push(() => {
        if (!id) throw new Error("habit id missing");
        return post(`/api/wellness-habits/${encodeURIComponent(id)}/events`, { eventType: "completed", occurredAt, retryKey });
      });
    }
  }
  let done = 0;
  return async (onProgress?: SeedProgress) => {
    while (done < steps.length) {
      await steps[done]();
      done++;
      onProgress?.(done, steps.length);
    }
    return done;
  };
}
