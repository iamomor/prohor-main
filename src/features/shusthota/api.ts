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

export function shusthotaErrorCopy(error: unknown, action: "load" | "save" | "delete") {
  if (error instanceof ShusthotaApiError) {
    if (error.kind === "invalid-request") {
      return action === "delete"
        ? { en: "The check-in could not be cleared. Try again.", bn: "খোঁজখবর মোছা যায়নি। আবার চেষ্টা করুন।" }
        : { en: "Check the entry and try again. It was not saved.", bn: "লেখাটি দেখে আবার চেষ্টা করুন। এটি সংরক্ষিত হয়নি।" };
    }
    if (error.status === 409) {
      return { en: "This check-in is shared with a provider. Stop sharing in Bondhon first, then clear it.", bn: "এই খোঁজখবর একজন সেবাদাতার সঙ্গে শেয়ার করা আছে। আগে বন্ধনে শেয়ার বন্ধ করে তারপর মুছুন।" };
    }
    if (error.status === 400) {
      return action === "delete"
        ? { en: "The check-in could not be cleared. Try again.", bn: "খোঁজখবর মোছা যায়নি। আবার চেষ্টা করুন।" }
        : action === "save"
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
      return action === "delete"
        ? { en: "Clearing is temporarily unavailable. Your check-in was not deleted.", bn: "এখন মোছা যাচ্ছে না। আপনার খোঁজখবর মোছা হয়নি।" }
        : action === "save"
        ? { en: "Saving is temporarily unavailable. The server did not confirm a save.", bn: "এখন সংরক্ষণ করা যাচ্ছে না। সার্ভার সংরক্ষণ নিশ্চিত করেনি।" }
        : { en: "Your history is temporarily unavailable. Try again.", bn: "আপনার ইতিহাস এখন পাওয়া যাচ্ছে না। আবার চেষ্টা করুন।" };
    }
    if (error.kind === "network") {
      return action === "delete"
        ? { en: "We could not confirm whether the check-in was cleared. Check your history before retrying.", bn: "খোঁজখবর মোছা হয়েছে কি না নিশ্চিত করা যায়নি। আবার চেষ্টা করার আগে ইতিহাস দেখুন।" }
        : action === "save"
        ? { en: "We could not confirm whether this entry was saved. Check your history before retrying.", bn: "লেখাটি সংরক্ষিত হয়েছে কি না নিশ্চিত করা যায়নি। আবার চেষ্টা করার আগে ইতিহাস দেখুন।" }
        : { en: "The service could not be reached. Check your connection and try again.", bn: "সেবাটির সঙ্গে সংযোগ করা যায়নি। সংযোগ দেখে আবার চেষ্টা করুন।" };
    }
    if (error.kind === "invalid-response") {
      return action === "delete"
        ? { en: "The clearing response could not be verified. Check your history before retrying.", bn: "মোছার উত্তর যাচাই করা যায়নি। আবার চেষ্টা করার আগে ইতিহাস দেখুন।" }
        : action === "save"
        ? { en: "The save response could not be verified. Check your history before retrying.", bn: "সংরক্ষণের উত্তর যাচাই করা যায়নি। আবার চেষ্টা করার আগে ইতিহাস দেখুন।" }
        : { en: "The history response could not be verified. Try again.", bn: "ইতিহাসের উত্তর যাচাই করা যায়নি। আবার চেষ্টা করুন।" };
    }
  }

  return action === "delete"
    ? { en: "The check-in could not be cleared. It is still saved; try again.", bn: "খোঁজখবর মোছা যায়নি। এটি এখনও সংরক্ষিত আছে; আবার চেষ্টা করুন।" }
    : action === "save"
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

// History endpoints page at 100 rows (?offset=) with the response shape
// unchanged. Loop until a short page so history and totals are complete
// instead of silently truncating at the first 100 rows. The first page keeps
// its plain URL; the page cap (10,000 rows) only guards against a runaway loop.
const HISTORY_PAGE_SIZE = 100;
const HISTORY_MAX_PAGES = 100;

function pagePath(base: string, offset: number): string {
  if (offset === 0) return base;
  return `${base}${base.includes("?") ? "&" : "?"}offset=${offset}`;
}

async function loadAllPages<T>(fetchPage: (offset: number) => Promise<T[]>): Promise<T[]> {
  const all: T[] = [];
  for (let page = 0; page < HISTORY_MAX_PAGES; page += 1) {
    const entries = await fetchPage(page * HISTORY_PAGE_SIZE);
    all.push(...entries);
    if (entries.length < HISTORY_PAGE_SIZE) break;
  }
  return all;
}

export async function loadWellnessEntries(signal?: AbortSignal): Promise<WellnessHistoryEntry[]> {
  return loadAllPages(async offset =>
    (await requestJson(pagePath("/api/wellness", offset), wellnessHistorySchema, { method: "GET", signal })).entries);
}

/**
 * Save a check-in. Callers retrying the same submission should pass the same
 * retryKey (sent as the Idempotency-Key header, since the strict request
 * contract has no retry field) and the same input.occurredAt, so the server
 * returns the first entry instead of creating a duplicate.
 */
export async function saveWellnessEntry(
  input: WellnessSaveInput,
  options?: { retryKey?: string },
): Promise<z.infer<typeof wellnessSavedSchema>> {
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
    headers: {
      Accept: "application/json", "Content-Type": "application/json",
      ...(options?.retryKey ? { "Idempotency-Key": options.retryKey } : {}),
    },
    body: JSON.stringify(body.data),
  });
}

const wellnessDeletedSchema = z.object({ deleted: z.literal(true), count: z.number().int().nonnegative() });

/** Delete today's (Asia/Dhaka) check-in entries for the signed-in mother. Returns how many were removed. */
export async function deleteWellnessToday(): Promise<number> {
  const result = await requestJson("/api/wellness", wellnessDeletedSchema, { method: "DELETE" });
  return result.count;
}

export async function loadDiaryEntries(signal?: AbortSignal): Promise<DiaryHistoryEntry[]> {
  const result = await requestJson("/api/diary", diaryHistorySchema, { method: "GET", signal });
  return result.entries;
}

const diaryDeletedSchema = z.object({ deleted: z.literal(true), id: z.uuid() });

/** Delete one of the signed-in mother's own diary entries by id. */
export async function deleteDiaryEntry(id: string): Promise<void> {
  if (!z.uuid().safeParse(id).success) throw new ShusthotaApiError("invalid-request", 400);
  await requestJson(`/api/diary?id=${encodeURIComponent(id)}`, diaryDeletedSchema, { method: "DELETE" });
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

/**
 * P1 Shusthota requests share the same authenticated, no-store client behavior
 * as Wellness and Diary. The create calls accept an optional retryKey (and
 * occurredAt where the contract has one): a caller retrying the same
 * submission passes the same values so the server returns the first row
 * instead of duplicating it. Without them, behavior is unchanged.
 */
export type RetryOptions = { retryKey?: string; occurredAt?: string };

export async function getHydration(scope: "today" | "history" = "today", signal?: AbortSignal): Promise<HydrationRecord[]> {
  return loadAllPages(async offset =>
    (await requestJson(pagePath(`/api/hydration?scope=${scope}`, offset), hydrationHistorySchema, { method: "GET", signal })).entries);
}
export function addHydration(amountMl: number, options?: RetryOptions): Promise<z.infer<typeof hydrationSavedSchema>> {
  return requestJson("/api/hydration", hydrationSavedSchema, {
    method: "POST", headers: { Accept: "application/json", "Content-Type": "application/json" },
    body: JSON.stringify({
      amountMl,
      occurredAt: options?.occurredAt ?? new Date().toISOString(),
      retryKey: options?.retryKey ?? crypto.randomUUID(),
    }),
  });
}
const hydrationDeletedSchema = z.object({ deleted: z.literal(true), id: z.uuid() });

/** Remove one of the signed-in mother's own water entries (undo a mistaken pour). */
export async function deleteHydration(id: string): Promise<void> {
  if (!z.uuid().safeParse(id).success) throw new ShusthotaApiError("invalid-request", 400);
  await requestJson(`/api/hydration?id=${encodeURIComponent(id)}`, hydrationDeletedSchema, { method: "DELETE" });
}

function baseNormalizeHabitLabel(label: string): string {
  return label.normalize("NFC").replace(/[\u200c\u200d]/gu, "").replace(/[০-৯]/gu, ch => String("০১২৩৪৫৬৭৮৯".indexOf(ch))).trim().replace(/\s+/gu, " ").toLowerCase();
}

/**
 * Known seeded/weather habit names in both languages. The stored label may
 * be either side (weather habits store the English canonical); display uses
 * the current language, and dedupe treats the pair as the same habit.
 * User-typed names that match neither side are shown exactly as typed.
 */
export const KNOWN_HABIT_LABELS: readonly { en: string; bn: string }[] = [
  { en: "Water before going out", bn: "বাইরে যাওয়ার আগে এক গ্লাস পানি" },
  { en: "A glass of water before going out", bn: "বাইরে যাওয়ার আগে এক গ্লাস পানি" },
  { en: "Rest indoors in the hottest hours", bn: "সবচেয়ে গরম সময়ে ঘরে বিশ্রাম" },
  { en: "Damp cloth ready", bn: "ঘাড়ের জন্য একটি ভেজা কাপড় রাখা" },
  { en: "Keep a damp cloth for your neck", bn: "ঘাড়ের জন্য একটি ভেজা কাপড় রাখা" },
  { en: "Put up feet for 10 minutes", bn: "১০ মিনিট পা উঁচু করে রাখা" },
  { en: "Iron tablet after lunch", bn: "দুপুরের খাবারের পর আয়রন ট্যাবলেট" },
];

function knownHabitLabel(label: string): { en: string; bn: string } | undefined {
  const key = baseNormalizeHabitLabel(label);
  return KNOWN_HABIT_LABELS.find(item => baseNormalizeHabitLabel(item.en) === key || baseNormalizeHabitLabel(item.bn) === key);
}

/** Display name for a habit in the current language; unknown labels pass through unchanged. */
export function habitDisplayLabel(label: string, language: "en" | "bn"): string {
  const known = knownHabitLabel(label);
  return known ? known[language] : label;
}

/**
 * Comparison key for habit labels, so "Feet  up", "feet up", the same
 * Bangla label typed with different spacing/composition, and the Bangla /
 * English pair of a known seeded habit all count as one habit instead of
 * creating duplicates. Display labels are never changed in storage.
 */
export function normalizeHabitLabel(label: string): string {
  const known = knownHabitLabel(label);
  return baseNormalizeHabitLabel(known ? known.en : label);
}
export async function getHabits(): Promise<HabitRecord[]> {
  return loadAllPages(async offset =>
    (await requestJson(pagePath("/api/wellness-habits", offset), habitsHistorySchema, { method: "GET" })).habits);
}
// The server returns the existing habit with `duplicate: true` (200) when an
// active habit already has the same normalized label, instead of inserting.
const habitCreatedSchema = z.object({ saved: z.literal(true), id: z.uuid(), duplicate: z.boolean().optional() });
export function createHabit(label: string, icon: HabitRecord["icon"], options?: { retryKey?: string }): Promise<z.infer<typeof habitCreatedSchema>> {
  return requestJson("/api/wellness-habits", habitCreatedSchema, {
    method: "POST", headers: { Accept: "application/json", "Content-Type": "application/json" },
    body: JSON.stringify({ label, icon, retryKey: options?.retryKey ?? crypto.randomUUID() }),
  });
}
export async function getHabitEvents(id: string): Promise<HabitEventRecord[]> {
  return loadAllPages(async offset =>
    (await requestJson(pagePath(`/api/wellness-habits/${encodeURIComponent(id)}/events`, offset), habitEventsHistorySchema, { method: "GET" })).entries);
}
export async function getCombinedHabitEvents(): Promise<CombinedHabitEventRecord[]> {
  return loadAllPages(async offset =>
    (await requestJson(pagePath("/api/wellness-habit-events", offset), combinedHabitEventsHistorySchema, { method: "GET" })).entries);
}
export function createHabitEvent(
  id: string,
  event: { eventType: "completed" | "completion_undone" | "archived"; relatedEventId?: string },
  options?: RetryOptions,
): Promise<z.infer<typeof habitEventSavedSchema>> {
  return requestJson(`/api/wellness-habits/${encodeURIComponent(id)}/events`, habitEventSavedSchema, {
    method: "POST", headers: { Accept: "application/json", "Content-Type": "application/json" },
    body: JSON.stringify({
      ...event,
      occurredAt: options?.occurredAt ?? new Date().toISOString(),
      retryKey: options?.retryKey ?? crypto.randomUUID(),
    }),
  });
}
export async function getActivityPreferences(): Promise<ActivityPreferenceRecord[]> {
  return loadAllPages(async offset =>
    (await requestJson(pagePath("/api/wellness/activity-preferences", offset), activityPreferencesHistorySchema, { method: "GET" })).entries);
}
export function saveActivityPreferences(
  preferences: ActivityPreferenceRecord["preferences"],
  options?: RetryOptions,
): Promise<z.infer<typeof activityPreferenceSavedSchema>> {
  return requestJson("/api/wellness/activity-preferences", activityPreferenceSavedSchema, {
    method: "POST", headers: { Accept: "application/json", "Content-Type": "application/json" },
    body: JSON.stringify({
      preferences,
      occurredAt: options?.occurredAt ?? new Date().toISOString(),
      retryKey: options?.retryKey ?? crypto.randomUUID(),
    }),
  });
}
