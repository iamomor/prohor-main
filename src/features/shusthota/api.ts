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
const combinedHabitEventsHistorySchema = currentApiContracts["GET /api/wellness-habit-events"].responses[200];
const habitEventSavedSchema = currentApiContracts["POST /api/wellness-habits/:id/events"].responses[201];
const activityPreferencesHistorySchema = currentApiContracts["GET /api/wellness/activity-preferences"].responses[200];
const activityPreferenceSavedSchema = currentApiContracts["POST /api/wellness/activity-preferences"].responses[201];
export type HydrationRecord = z.infer<typeof hydrationHistorySchema>["entries"][number];
export type HabitRecord = z.infer<typeof habitsHistorySchema>["habits"][number];
export type CombinedHabitEventRecord = z.infer<typeof combinedHabitEventsHistorySchema>["entries"][number];
// The combined row is the per-habit row plus habit_label (see
// getHabitEvents, which reads the combined history).
export type HabitEventRecord = Omit<CombinedHabitEventRecord, "habit_label">;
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

export type ShusthotaErrorAction = "load" | "save" | "delete" | "diary-delete";

export function shusthotaErrorCopy(error: unknown, action: ShusthotaErrorAction) {
  // Diary deletes name the diary page, never the check-in: the "delete"
  // copy below is written for clearing today's check-in answers.
  if (action === "diary-delete") {
    if (error instanceof ShusthotaApiError) {
      if (error.status === 404) {
        return { en: "That diary page could not be found. It may already be deleted.", bn: "ওই ডায়েরির পাতাটি পাওয়া যায়নি। এটি হয়তো আগেই মোছা হয়েছে।" };
      }
      if (error.status === 401) {
        return { en: "Your session may have ended. Sign in again to continue.", bn: "আপনার সেশনের মেয়াদ শেষ হতে পারে। চালিয়ে যেতে আবার সাইন ইন করুন।" };
      }
      if (error.status === 403) {
        return { en: "This record is available to confirmed mother accounts only.", bn: "এই রেকর্ড শুধু যাচাইকৃত মায়ের অ্যাকাউন্টে পাওয়া যায়।" };
      }
      if (error.status === 429) {
        return { en: "That was a lot of requests at once. Please wait a minute and try again. Your diary page is still here.", bn: "একটু বেশি অনুরোধ হয়ে গেছে। এক মিনিট অপেক্ষা করে আবার চেষ্টা করুন। আপনার ডায়েরির পাতাটি এখানেই আছে।" };
      }
      if (error.kind === "network") {
        return { en: "We could not confirm whether this diary page was deleted. Check your pages before retrying.", bn: "এই ডায়েরির পাতাটি মোছা হয়েছে কি না নিশ্চিত করা যায়নি। আবার চেষ্টার আগে পাতাগুলো দেখুন।" };
      }
      if (error.kind === "invalid-response") {
        return { en: "The deleting response could not be verified. Check your pages before retrying.", bn: "মোছার উত্তর যাচাই করা যায়নি। আবার চেষ্টার আগে পাতাগুলো দেখুন।" };
      }
    }
    return { en: "This diary page could not be deleted. It is still here; try again.", bn: "এই ডায়েরির পাতাটি মোছা যায়নি। এটি এখনও এখানেই আছে; আবার চেষ্টা করুন।" };
  }
  if (error instanceof ShusthotaApiError) {
    if (error.kind === "invalid-request") {
      return action === "delete"
        ? { en: "The check-in could not be cleared. Try again.", bn: "খোঁজখবর মোছা যায়নি। আবার চেষ্টা করুন।" }
        : { en: "Check the entry and try again. It was not saved.", bn: "লেখাটি দেখে আবার চেষ্টা করুন। এটি সংরক্ষিত হয়নি।" };
    }
    if (error.status === 429) {
      return action === "delete"
        ? { en: "That was a lot of requests at once. Please wait a minute and try again. Your check-in is still saved.", bn: "একটু বেশি অনুরোধ হয়ে গেছে। এক মিনিট অপেক্ষা করে আবার চেষ্টা করুন। আপনার খোঁজখবর এখনও সংরক্ষিত আছে।" }
        : action === "save"
        ? { en: "That was a lot of requests at once. Please wait a minute and try again. Your text is still here.", bn: "একটু বেশি অনুরোধ হয়ে গেছে। এক মিনিট অপেক্ষা করে আবার চেষ্টা করুন। আপনার লেখা এখানেই আছে।" }
        : { en: "That was a lot of requests at once. Please wait a minute and try again.", bn: "একটু বেশি অনুরোধ হয়ে গেছে। এক মিনিট অপেক্ষা করে আবার চেষ্টা করুন।" };
    }
    if (error.status === 409) {
      // Only clearing is blocked by an active share; a 409 on save/load is a
      // retry/conflict the server could not confirm, not a sharing claim.
      return action === "delete"
        ? { en: "This check-in is shared with a provider. Stop sharing in Bondhon first, then clear it.", bn: "এই খোঁজখবর একজন সেবাদাতার সঙ্গে শেয়ার করা আছে। আগে বন্ধনে শেয়ার বন্ধ করে তারপর মুছুন।" }
        : action === "save"
        ? { en: "This entry could not be confirmed. Check your history before retrying.", bn: "এই লেখাটি নিশ্চিত করা যায়নি। আবার চেষ্টার আগে আপনার ইতিহাস দেখুন।" }
        : { en: "Your history changed while loading. Reload the page and try again.", bn: "আনার সময় আপনার ইতিহাস বদলে গেছে। পাতা নতুন করে খুলে আবার চেষ্টা করুন।" };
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
    // Bounded: a hung request used to leave sections on their loading
    // line for 10-30s with no error and no retry. Reads give up sooner;
    // writes get longer, and their error copy already says to check
    // history before retrying, so a timeout never claims "not saved".
    const timeout = AbortSignal.timeout(init.method && init.method !== "GET" ? 30_000 : 15_000);
    response = await fetch(path, {
      ...init,
      credentials: "same-origin",
      cache: "no-store",
      signal: init.signal ? AbortSignal.any([init.signal, timeout]) : timeout,
    });
  } catch (error) {
    // A caller abort stays an abort; our own timeout is a network failure
    // with honest retry copy, never a silent stuck loading state.
    if (isAbortError(error) && init.signal?.aborted) throw error;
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
  // Offset paging over a list that changes mid-load can repeat rows (an
  // insert shifts every later page) or skip them (a delete shifts them the
  // other way). Rows are deduped by id, and a repeated id restarts the
  // sweep once so the result is one consistent pass, never a fabricated
  // total. Hitting the page cap is an honest load error, not a silent
  // truncation presented as the whole history.
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const all: T[] = [];
    const seen = new Set<string>();
    let shifted = false;
    for (let page = 0; page < HISTORY_MAX_PAGES; page += 1) {
      const entries = await fetchPage(page * HISTORY_PAGE_SIZE);
      for (const entry of entries) {
        const id = (entry as { id?: unknown } | null)?.id;
        if (typeof id === "string") {
          if (seen.has(id)) { shifted = true; continue; }
          seen.add(id);
        }
        all.push(entry);
      }
      if (entries.length < HISTORY_PAGE_SIZE) {
        if (shifted && attempt === 0) break;
        return all;
      }
      if (page === HISTORY_MAX_PAGES - 1) throw new ShusthotaApiError("invalid-response");
    }
    if (!shifted) return all;
  }
  throw new ShusthotaApiError("invalid-response");
}

/**
 * In-flight dedupe for history/record loads. Overview, LookingBack and
 * ShareSupport all load the same wellness history on mount (and WaterHabits /
 * OutsideToday the same habits): without this, one page open fires the same
 * paged history several times. Only requests still in flight are shared —
 * nothing is cached after a load settles, so a refresh after a save always
 * reads fresh server state. The shared request itself is never tied to one
 * caller's AbortSignal (one component unmounting must not cancel the others'
 * load); each caller still gets its own abort rejection.
 */
const inflightLoads = new Map<string, Promise<unknown>>();

function abortError(): Error {
  const error = new Error("The load was aborted.");
  error.name = "AbortError";
  return error;
}

function sharedLoad<T>(key: string, loader: () => Promise<T>, signal?: AbortSignal): Promise<T> {
  let pending = inflightLoads.get(key) as Promise<T> | undefined;
  if (!pending) {
    pending = loader();
    inflightLoads.set(key, pending);
    const clear = () => { if (inflightLoads.get(key) === pending) inflightLoads.delete(key); };
    pending.then(clear, clear);
  }
  if (!signal) return pending;
  if (signal.aborted) return Promise.reject(abortError());
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => reject(abortError());
    signal.addEventListener("abort", onAbort, { once: true });
    pending.then(
      value => { signal.removeEventListener("abort", onAbort); resolve(value); },
      error => { signal.removeEventListener("abort", onAbort); reject(error); },
    );
  });
}

/**
 * Forget every in-flight load. Called when a write settles, so a reload
 * triggered by that write can never join a history request that started
 * before the write landed and hand back pre-write state.
 */
export function invalidateShusthotaLoads(): void {
  inflightLoads.clear();
}

async function mutate<T>(write: () => Promise<T>): Promise<T> {
  try {
    return await write();
  } finally {
    invalidateShusthotaLoads();
  }
}

export async function loadWellnessEntries(signal?: AbortSignal): Promise<WellnessHistoryEntry[]> {
  return sharedLoad("wellness", () => loadAllPages(async offset =>
    (await requestJson(pagePath("/api/wellness", offset), wellnessHistorySchema, { method: "GET" })).entries), signal);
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

  // The contract schema trims, which would eat blank lines at the start or
  // end of her rest note. Send the note exactly as written (the server
  // stores it raw and validates the trimmed length); every other field
  // keeps its validated value, and an explicit null stays null, which is
  // how a cleared field is saved.
  return mutate(() => requestJson("/api/wellness", wellnessSavedSchema, {
    method: "POST",
    headers: {
      Accept: "application/json", "Content-Type": "application/json",
      ...(options?.retryKey ? { "Idempotency-Key": options.retryKey } : {}),
    },
    body: JSON.stringify({ ...body.data, restNote: typeof input.restNote === "string" ? input.restNote : body.data.restNote }),
  }));
}

const wellnessDeletedSchema = z.object({ deleted: z.literal(true), count: z.number().int().nonnegative() });

/** Delete today's (Asia/Dhaka) check-in entries for the signed-in mother. Returns how many were removed. */
export async function deleteWellnessToday(): Promise<number> {
  const result = await mutate(() => requestJson("/api/wellness", wellnessDeletedSchema, { method: "DELETE" }));
  return result.count;
}

export type DiaryPageOptions = { limit?: number; offset?: number };

/**
 * One diary page plus the exact total, for "showing X of Y" and load-more.
 * `total` is null only if an older server did not send it.
 */
export async function loadDiaryEntriesPage(
  signal?: AbortSignal,
  options: DiaryPageOptions = {},
): Promise<{ entries: DiaryHistoryEntry[]; total: number | null }> {
  const limit = options.limit ?? HISTORY_PAGE_SIZE;
  const offset = options.offset ?? 0;
  if (!Number.isInteger(limit) || limit < 1 || limit > HISTORY_PAGE_SIZE
    || !Number.isInteger(offset) || offset < 0) {
    throw new ShusthotaApiError("invalid-request", 400);
  }
  return sharedLoad(`diary:${limit}:${offset}`, async () => {
    // The default first page keeps its plain URL, as before paging existed.
    const path = limit === HISTORY_PAGE_SIZE && offset === 0 ? "/api/diary" : `/api/diary?limit=${limit}&offset=${offset}`;
    const result = await requestJson(path, diaryHistorySchema, { method: "GET" });
    return { entries: result.entries, total: result.total ?? null };
  }, signal);
}

/**
 * Diary history. With { limit, offset } this is one page; without options it
 * pages through the whole diary (the old behaviour silently stopped at the
 * newest 100 pages).
 */
export async function loadDiaryEntries(signal?: AbortSignal, options?: DiaryPageOptions): Promise<DiaryHistoryEntry[]> {
  if (options) return (await loadDiaryEntriesPage(signal, options)).entries;
  return sharedLoad("diary:all", () => loadAllPages(async offset =>
    (await loadDiaryEntriesPage(undefined, { limit: HISTORY_PAGE_SIZE, offset })).entries), signal);
}

const diaryDeletedSchema = z.object({ deleted: z.literal(true), id: z.uuid() });

/** Delete one of the signed-in mother's own diary entries by id. */
export async function deleteDiaryEntry(id: string): Promise<void> {
  if (!z.uuid().safeParse(id).success) throw new ShusthotaApiError("invalid-request", 400);
  await mutate(() => requestJson(`/api/diary?id=${encodeURIComponent(id)}`, diaryDeletedSchema, { method: "DELETE" }));
}

/**
 * Save one diary page. The page is sent exactly as written — blank lines at
 * the start or end are hers (the schema only proves the trimmed text is
 * 1–10,000 characters; the server stores the raw text). Callers retrying the
 * same submission pass the same retryKey and occurredAt, so a retry after a
 * lost response returns the first page instead of saving a duplicate.
 */
export async function saveDiaryEntry(
  text: string,
  occurredAt: string = new Date().toISOString(),
  options?: { retryKey?: string },
): Promise<z.infer<typeof diarySavedSchema>> {
  const body = createDiaryEntryRequestSchema.safeParse({ text, occurredAt });
  if (!body.success) throw new ShusthotaApiError("invalid-request", 400);

  return mutate(() => requestJson("/api/diary", diarySavedSchema, {
    method: "POST",
    headers: {
      Accept: "application/json", "Content-Type": "application/json",
      ...(options?.retryKey ? { "Idempotency-Key": options.retryKey } : {}),
    },
    body: JSON.stringify({ text, occurredAt: body.data.occurredAt }),
  }));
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
  return sharedLoad(`hydration:${scope}`, () => loadAllPages(async offset =>
    (await requestJson(pagePath(`/api/hydration?scope=${scope}`, offset), hydrationHistorySchema, { method: "GET" })).entries), signal);
}
export function addHydration(amountMl: number, options?: RetryOptions): Promise<z.infer<typeof hydrationSavedSchema>> {
  return mutate(() => requestJson("/api/hydration", hydrationSavedSchema, {
    method: "POST", headers: { Accept: "application/json", "Content-Type": "application/json" },
    body: JSON.stringify({
      amountMl,
      occurredAt: options?.occurredAt ?? new Date().toISOString(),
      retryKey: options?.retryKey ?? crypto.randomUUID(),
    }),
  }));
}
const hydrationDeletedSchema = z.object({ deleted: z.literal(true), id: z.uuid() });

/** Remove one of the signed-in mother's own water entries (undo a mistaken pour). */
export async function deleteHydration(id: string): Promise<void> {
  if (!z.uuid().safeParse(id).success) throw new ShusthotaApiError("invalid-request", 400);
  await mutate(() => requestJson(`/api/hydration?id=${encodeURIComponent(id)}`, hydrationDeletedSchema, { method: "DELETE" }));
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
export async function getHabits(signal?: AbortSignal): Promise<HabitRecord[]> {
  return sharedLoad("habits", () => loadAllPages(async offset =>
    (await requestJson(pagePath("/api/wellness-habits", offset), habitsHistorySchema, { method: "GET" })).habits), signal);
}
// The server returns the existing habit with `duplicate: true` (200) when an
// active habit already has the same normalized label, instead of inserting.
const habitCreatedSchema = z.object({ saved: z.literal(true), id: z.uuid(), duplicate: z.boolean().optional(), iconMismatch: z.boolean().optional() });
export function createHabit(label: string, icon: HabitRecord["icon"], options?: { retryKey?: string }): Promise<z.infer<typeof habitCreatedSchema>> {
  return mutate(() => requestJson("/api/wellness-habits", habitCreatedSchema, {
    method: "POST", headers: { Accept: "application/json", "Content-Type": "application/json" },
    body: JSON.stringify({ label, icon, retryKey: options?.retryKey ?? crypto.randomUUID() }),
  }));
}
export async function getCombinedHabitEvents(signal?: AbortSignal): Promise<CombinedHabitEventRecord[]> {
  return sharedLoad("habit-events:all", () => loadAllPages(async offset =>
    (await requestJson(pagePath("/api/wellness-habit-events", offset), combinedHabitEventsHistorySchema, { method: "GET" })).entries), signal);
}

/**
 * One habit's events, read from the combined history instead of one request
 * per habit: a page showing N habits used to fire N event histories (plus
 * LookingBack's combined one). The combined read is shared in flight, so
 * every habit on the page costs one paged request in total. Same rows, same
 * newest-first order as the per-habit endpoint; an unknown habit id simply
 * has no events here (the per-habit endpoint's 404 is not reproduced).
 */
export async function getHabitEvents(id: string, signal?: AbortSignal): Promise<HabitEventRecord[]> {
  const all = await getCombinedHabitEvents(signal);
  return all
    .filter(entry => entry.habit_id === id)
    .map(entry => ({
      id: entry.id, habit_id: entry.habit_id, event_type: entry.event_type,
      related_event_id: entry.related_event_id, occurred_at: entry.occurred_at, created_at: entry.created_at,
    }));
}
export function createHabitEvent(
  id: string,
  event: { eventType: "completed" | "completion_undone" | "archived"; relatedEventId?: string },
  options?: RetryOptions,
): Promise<z.infer<typeof habitEventSavedSchema>> {
  return mutate(() => requestJson(`/api/wellness-habits/${encodeURIComponent(id)}/events`, habitEventSavedSchema, {
    method: "POST", headers: { Accept: "application/json", "Content-Type": "application/json" },
    body: JSON.stringify({
      ...event,
      occurredAt: options?.occurredAt ?? new Date().toISOString(),
      retryKey: options?.retryKey ?? crypto.randomUUID(),
    }),
  }));
}
export async function getActivityPreferences(signal?: AbortSignal): Promise<ActivityPreferenceRecord[]> {
  return sharedLoad("activity-preferences", () => loadAllPages(async offset =>
    (await requestJson(pagePath("/api/wellness/activity-preferences", offset), activityPreferencesHistorySchema, { method: "GET" })).entries), signal);
}
export function saveActivityPreferences(
  preferences: ActivityPreferenceRecord["preferences"],
  options?: RetryOptions,
): Promise<z.infer<typeof activityPreferenceSavedSchema>> {
  return mutate(() => requestJson("/api/wellness/activity-preferences", activityPreferenceSavedSchema, {
    method: "POST", headers: { Accept: "application/json", "Content-Type": "application/json" },
    body: JSON.stringify({
      preferences,
      occurredAt: options?.occurredAt ?? new Date().toISOString(),
      retryKey: options?.retryKey ?? crypto.randomUUID(),
    }),
  }));
}
