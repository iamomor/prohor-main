import { jsonDateOnly } from "./seed-dates";
import demo from "./shusthota-demo.json";

/** Writes the demo JSON into the signed-in test account through the normal APIs. Nothing is invented server-side; every record is an ordinary user record. */
export type SeedProgress = (done: number, total: number) => void;

const at = (daysAgo: number, hour: number) => {
  const date = new Date();
  date.setDate(date.getDate() - daysAgo);
  date.setHours(hour, 0, 0, 0);
  return date.toISOString();
};

async function post(path: string, body: unknown, idempotent = false) {
  const response = await fetch(path, {
    method: "POST", credentials: "same-origin", cache: "no-store",
    headers: { "Content-Type": "application/json", Accept: "application/json", ...(idempotent ? { "Idempotency-Key": crypto.randomUUID() } : {}) },
    body: JSON.stringify(body),
  });
  if (!response.ok) throw new Error(`${path} ${response.status}`);
  return response.json() as Promise<unknown>;
}

function recordId(body: unknown): string {
  const value = body as { data?: { id?: string }; id?: string; habit?: { id?: string }; record?: { id?: string } };
  const id = value.data?.id ?? value.habit?.id ?? value.record?.id ?? value.id;
  if (!id) throw new Error("record id missing");
  return id;
}

export async function seedDemoData(onProgress?: SeedProgress): Promise<{ failed: string[] }> {
  const failed: string[] = [];
  const steps: (() => Promise<unknown>)[] = [];
  const lmp = new Date();
  lmp.setDate(lmp.getDate() - demo.jibonrekha.pregnancy.lmpWeeksAgo * 7);
  const due = new Date(lmp);
  due.setDate(due.getDate() + 280);
  steps.push(async () => {
    const created = await post("/api/jibonrekha", { type: "pregnancy", record: { label: demo.jibonrekha.pregnancy.label, lastMenstrualPeriodDate: jsonDateOnly(lmp), estimatedDueDate: jsonDateOnly(due) } }, true);
    const pregnancyId = recordId(created);
    const condition = demo.jibonrekha.condition;
    await post("/api/jibonrekha", { type: "condition", record: { pregnancyId, label: condition.label, documentedAt: at(condition.daysAgo, 10), sourceNote: condition.sourceNote } }, true);
    for (const item of demo.jibonrekha.symptomNotes) await post("/api/jibonrekha", { type: "symptom_note", record: { pregnancyId, note: item.note, occurredAt: at(item.daysAgo, item.hour) } }, true);
  });
  for (const item of demo.checkIns) steps.push(() => post("/api/wellness", { occurredAt: at(item.daysAgo, item.hour), mood: item.mood, energy: item.energy, activityNote: item.activityNote, restNote: item.restNote }));
  for (const item of demo.water) steps.push(() => post("/api/hydration", { amountMl: item.ml, occurredAt: at(item.daysAgo, item.hour), retryKey: crypto.randomUUID() }));
  for (const item of demo.diary) steps.push(() => post("/api/diary", { text: item.text, occurredAt: at(item.daysAgo, item.hour) }));
  steps.push(() => post("/api/wellness/activity-preferences", { preferences: demo.activityPreferences, occurredAt: at(0, 8), retryKey: crypto.randomUUID() }));
  for (const habit of demo.habits) {
    steps.push(async () => {
      const id = recordId(await post("/api/wellness-habits", { label: habit.label, icon: habit.icon, retryKey: crypto.randomUUID() }));
      for (const daysAgo of habit.doneDaysAgo) await post(`/api/wellness-habits/${encodeURIComponent(id)}/events`, { eventType: "completed", occurredAt: at(daysAgo, 14), retryKey: crypto.randomUUID() });
    });
  }
  let done = 0;
  for (const step of steps) {
    try { await step(); } catch (cause) { failed.push(cause instanceof Error ? cause.message : "unknown"); }
    onProgress?.(++done, steps.length);
  }
  return { failed };
}
