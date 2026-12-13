import { z } from "zod";
import { currentApiContracts, starterHealthResponseSchema } from "@/lib/contracts/current-api";
import { createDiaryEntryRequestSchema, createWellnessEntryRequestSchema } from "@/lib/contracts/wellness";

const wellnessHistorySchema = currentApiContracts["GET /api/wellness"].responses[200];
const diaryHistorySchema = currentApiContracts["GET /api/diary"].responses[200];
const wellnessSavedSchema = currentApiContracts["POST /api/wellness"].responses[201];
const diarySavedSchema = currentApiContracts["POST /api/diary"].responses[201];

export type WellnessHistoryEntry = z.infer<typeof wellnessHistorySchema>["entries"][number];
export type DiaryHistoryEntry = z.infer<typeof diaryHistorySchema>["entries"][number];
const hydrationHistorySchema = currentApiContracts["GET /api/hydration"].responses[200];
const hydrationSavedSchema = currentApiContracts["POST /api/hydration"].responses[201];
const habitsHistorySchema = currentApiContracts["GET /api/wellness-habits"].responses[200];
const habitSavedSchema = currentApiContracts["POST /api/wellness-habits"].responses[201];
const habitEventsHistorySchema = currentApiContracts["GET /api/wellness-habits/:id/events"].responses[200];
const combinedHabitEventsHistorySchema = currentApiContracts["GET /api/wellness-habit-events"].responses[200];
const habitEventSavedSchema = currentApiContracts["POST /api/wellness-habits/:id/events"].responses[201];
const activityPreferencesHistorySchema = currentApiContracts["GET /api/wellness/activity-preferences"].responses[200];
const activityPreferenceSavedSchema = currentApiContracts["POST /api/wellness/activity-preferences"].responses[201];
export type HydrationRecord = z.infer<typeof hydrationHistorySchema>["entries"][number];
export type HabitRecord = z.infer<typeof habitsHistorySchema>["habits"][number];
export type HabitEventRecord = z.infer<typeof habitEventsHistorySchema>["entries"][number];
export type CombinedHabitEventRecord = z.infer<typeof combinedHabitEventsHistorySchema>["entries"][number];
export type ActivityPreferenceRecord = z.infer<typeof activityPreferencesHistorySchema>["entries"][number];
export type WellnessSaveInput = Partial<Pick<z.input<typeof createWellnessEntryRequestSchema>,
  "mood" | "energy" | "activityNote" | "restNote">> & { occurredAt?: string };

type ApiFailureKind = "network" | "http" | "invalid-request" | "invalid-response";

export class ShusthotaApiError extends Error {
  constructor(readonly kind: ApiFailureKind, readonly status: number | null = null, readonly serverMessage: string | null = null) {
    super("Shusthota request failed");
    this.name = "ShusthotaApiError";
  }
}

export function shusthotaErrorCopy(error: unknown, action: "load" | "save") {
  if (error instanceof ShusthotaApiError) {
    if (error.kind === "invalid-request") {
      return { en: "Check the entry and try again. It was not saved.", bn: "লেখাটি দেখে আবার চেষ্টা করুন। এটি সংরক্ষিত হয়নি।" };
    }
    if (error.status === 400) {
      return action === "save"
        ? { en: "Check the entry and try again. It was not saved.", bn: "লেখাটি দেখে আবার চেষ্টা করুন। এটি সংরক্ষিত হয়নি।" }
        : { en: "The history request was invalid. Reload the page and try again.", bn: "ইতিহাসের অনুরোধটি গ্রহণ করা যায়নি। পাতা নতুন করে খুলে আবার চেষ্টা করুন।" };
    }
    if (error.status === 401) {
      return { en: "Your session may have ended. Sign in again to continue.", bn: "আপনার সেশনের মেয়াদ শেষ হতে পারে। চালিয়ে যেতে আবার সাইন ইন করুন।" };
    }
    if (error.status === 403) {
      return { en: "This record is available to confirmed mother accounts only.", bn: "এই রেকর্ড শুধু যাচাইকৃত মায়ের অ্যাকাউন্টে পাওয়া যায়।" };
    }
    if (error.status === 503) {
      return action === "save"
        ? { en: "Saving is temporarily unavailable. The server did not confirm a save.", bn: "এখন সংরক্ষণ করা যাচ্ছে না। সার্ভার সংরক্ষণ নিশ্চিত করেনি।" }
        : { en: "Your history is temporarily unavailable. Try again.", bn: "আপনার ইতিহাস এখন পাওয়া যাচ্ছে না। আবার চেষ্টা করুন।" };
    }
    if (error.kind === "network") {
      return action === "save"
        ? { en: "We could not confirm whether this entry was saved. Check your history before retrying.", bn: "লেখাটি সংরক্ষিত হয়েছে কি না নিশ্চিত করা যায়নি। আবার চেষ্টা করার আগে ইতিহাস দেখুন।" }
        : { en: "The service could not be reached. Check your connection and try again.", bn: "সেবাটির সঙ্গে সংযোগ করা যায়নি। সংযোগ দেখে আবার চেষ্টা করুন।" };
    }
    if (error.kind === "invalid-response") {
      return action === "save"
        ? { en: "The save response could not be verified. Check your history before retrying.", bn: "সংরক্ষণের উত্তর যাচাই করা যায়নি। আবার চেষ্টা করার আগে ইতিহাস দেখুন।" }
        : { en: "The history response could not be verified. Try again.", bn: "ইতিহাসের উত্তর যাচাই করা যায়নি। আবার চেষ্টা করুন।" };
    }
  }

  return action === "save"
    ? { en: "The entry could not be saved. Your text is still here; try again.", bn: "লেখাটি সংরক্ষণ করা যায়নি। আপনার লেখা এখানেই আছে; আবার চেষ্টা করুন।" }
    : { en: "Your history could not be loaded. Try again.", bn: "আপনার ইতিহাস আনা যায়নি। আবার চেষ্টা করুন।" };
}

function isAbortError(error: unknown): boolean {
  return typeof error === "object" && error !== null && "name" in error && error.name === "AbortError";
}

async function requestJson<TSchema extends z.ZodType>(
  path: string,
  schema: TSchema,
  init: RequestInit = {},
): Promise<z.infer<TSchema>> {
  let response: Response;
  try {
    response = await fetch(path, {
      ...init,
      credentials: "same-origin",
      cache: "no-store",
    });
  } catch (error) {
    if (isAbortError(error)) throw error;
    throw new ShusthotaApiError("network");
  }

  const body: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    // Retain only the documented `{message}` shape; UI copy stays localized and generic.
    const errorBody = starterHealthResponseSchema.safeParse(body);
    throw new ShusthotaApiError("http", response.status, errorBody.success ? errorBody.data.message : null);
  }

  const parsed = schema.safeParse(body);
  if (!parsed.success) throw new ShusthotaApiError("invalid-response", response.status);
  return parsed.data;
}

export async function loadWellnessEntries(signal?: AbortSignal): Promise<WellnessHistoryEntry[]> {
  const result = await requestJson("/api/wellness", wellnessHistorySchema, { method: "GET", signal });
  return result.entries;
}

export async function saveWellnessEntry(input: WellnessSaveInput): Promise<z.infer<typeof wellnessSavedSchema>> {
  const body = createWellnessEntryRequestSchema.safeParse({
    occurredAt: input.occurredAt ?? new Date().toISOString(),
    mood: input.mood ?? null,
    energy: input.energy ?? null,
    activityNote: input.activityNote ?? null,
    restNote: input.restNote ?? null,
  });
  if (!body.success) throw new ShusthotaApiError("invalid-request", 400);

  return requestJson("/api/wellness", wellnessSavedSchema, {
    method: "POST",
    headers: { Accept: "application/json", "Content-Type": "application/json" },
    body: JSON.stringify(body.data),
  });
}

export async function loadDiaryEntries(signal?: AbortSignal): Promise<DiaryHistoryEntry[]> {
  const result = await requestJson("/api/diary", diaryHistorySchema, { method: "GET", signal });
  return result.entries;
}

export async function saveDiaryEntry(text: string, occurredAt = new Date().toISOString()): Promise<z.infer<typeof diarySavedSchema>> {
  const body = createDiaryEntryRequestSchema.safeParse({ text, occurredAt });
  if (!body.success) throw new ShusthotaApiError("invalid-request", 400);

  return requestJson("/api/diary", diarySavedSchema, {
    method: "POST",
    headers: { Accept: "application/json", "Content-Type": "application/json" },
    body: JSON.stringify(body.data),
  });
}

/** P1 Shusthota requests share the same authenticated, no-store client behavior as Wellness and Diary. */
export async function getHydration(scope: "today" | "history" = "today", signal?: AbortSignal): Promise<HydrationRecord[]> {
  return (await requestJson(`/api/hydration?scope=${scope}`, hydrationHistorySchema, { method: "GET", signal })).entries;
}
export function addHydration(amountMl: number): Promise<z.infer<typeof hydrationSavedSchema>> {
  return requestJson("/api/hydration", hydrationSavedSchema, {
    method: "POST", headers: { Accept: "application/json", "Content-Type": "application/json" },
    body: JSON.stringify({ amountMl, occurredAt: new Date().toISOString(), retryKey: crypto.randomUUID() }),
  });
}
export async function getHabits(): Promise<HabitRecord[]> {
  return (await requestJson("/api/wellness-habits", habitsHistorySchema, { method: "GET" })).habits;
}
export function createHabit(label: string, icon: HabitRecord["icon"]): Promise<z.infer<typeof habitSavedSchema>> {
  return requestJson("/api/wellness-habits", habitSavedSchema, {
    method: "POST", headers: { Accept: "application/json", "Content-Type": "application/json" },
    body: JSON.stringify({ label, icon, retryKey: crypto.randomUUID() }),
  });
}
export async function getHabitEvents(id: string): Promise<HabitEventRecord[]> {
  return (await requestJson(`/api/wellness-habits/${encodeURIComponent(id)}/events`, habitEventsHistorySchema, { method: "GET" })).entries;
}
export async function getCombinedHabitEvents(): Promise<CombinedHabitEventRecord[]> {
  return (await requestJson("/api/wellness-habit-events", combinedHabitEventsHistorySchema, { method: "GET" })).entries;
}
export function createHabitEvent(id: string, event: { eventType: "completed" | "completion_undone" | "archived"; relatedEventId?: string }): Promise<z.infer<typeof habitEventSavedSchema>> {
  return requestJson(`/api/wellness-habits/${encodeURIComponent(id)}/events`, habitEventSavedSchema, {
    method: "POST", headers: { Accept: "application/json", "Content-Type": "application/json" },
    body: JSON.stringify({ ...event, occurredAt: new Date().toISOString(), retryKey: crypto.randomUUID() }),
  });
}
export async function getActivityPreferences(): Promise<ActivityPreferenceRecord[]> {
  return (await requestJson("/api/wellness/activity-preferences", activityPreferencesHistorySchema, { method: "GET" })).entries;
}
export function saveActivityPreferences(preferences: ActivityPreferenceRecord["preferences"]): Promise<z.infer<typeof activityPreferenceSavedSchema>> {
  return requestJson("/api/wellness/activity-preferences", activityPreferenceSavedSchema, {
    method: "POST", headers: { Accept: "application/json", "Content-Type": "application/json" },
    body: JSON.stringify({ preferences, occurredAt: new Date().toISOString(), retryKey: crypto.randomUUID() }),
  });
}
