import "server-only";

/**
 * Per-user server limits for Shusthota routes.
 *
 * Rate limiting is keyed by the signed-in user's id (never IP-only), so
 * mothers sharing one Wi-Fi address do not block each other. The bucket is
 * in-memory per server instance: on a multi-instance deployment the effective
 * limit is (max x instances), which is acceptable as an abuse guard for these
 * low-volume routes and is documented here rather than hidden. Anonymous
 * synthetic-demo calls have no user id; callers key those by client address
 * explicitly (see ai-route-auth.ts) and they draw from a much smaller bucket.
 */

export type RateLimitOptions = { name: string; max: number; windowMs?: number; now?: number };

const hits = new Map<string, { expires: number; count: number }>();
const MAX_KEYS = 10_000;

/** Returns 0 when allowed, otherwise seconds until the window resets. */
export function checkUserRateLimit(userKey: string, { name, max, windowMs = 60_000, now = Date.now() }: RateLimitOptions): number {
  const key = `${name}:${userKey}`;
  if (hits.size >= MAX_KEYS && !hits.has(key)) {
    // Drop expired entries first; only then evict the oldest live entry.
    for (const [candidate, hit] of hits) if (hit.expires <= now) hits.delete(candidate);
    if (hits.size >= MAX_KEYS) {
      const oldest = hits.keys().next().value;
      if (oldest !== undefined) hits.delete(oldest);
    }
  }
  const hit = hits.get(key);
  if (!hit || hit.expires <= now) {
    hits.set(key, { expires: now + windowMs, count: 1 });
    return 0;
  }
  hit.count += 1;
  return hit.count > max ? Math.max(1, Math.ceil((hit.expires - now) / 1000)) : 0;
}

/**
 * Finder / education-pick limits. A mother exploring the four topic chips,
 * retrying, and trying typed variants must never hit "busy" in normal use:
 * the old demo-account bucket (3/minute on the education route, which the
 * finder uses while no reviewed calm guide is published) blocked her fourth
 * chip. The signed-in demo account is still a signed-in mother for consent
 * purposes, so its bucket is only modestly smaller, not 3.
 *
 * Quota protection does not rest on these numbers alone: the pick depends
 * only on category + language, so both routes cache the validated model
 * pick server-side and cache hits neither call Gemini nor count here. The
 * daily window is a sanity cap on uncached calls per user (Gemini's free
 * tier is roughly 500 requests/day shared across everyone), and the shared
 * per-minute total in each route remains the global guard.
 */
export const FINDER_RATE_LIMIT = {
  motherPerMinute: 30,
  demoPerMinute: 15,
  motherPerDay: 120,
  demoPerDay: 60,
} as const;

/** Food/movement stage pick: tapped occasionally, so a little tighter. */
export const STAGE_PICK_RATE_LIMIT = {
  motherPerMinute: 20,
  demoPerMinute: 10,
  motherPerDay: 80,
  demoPerDay: 40,
} as const;

export const RATE_LIMIT_DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Shared synthetic-demo AI budget. Demo calls (signed-out, or the signed-in
 * demo account) draw from one small bucket across every Shusthota AI route,
 * not 60/minute per route: the demo exists to show the feature, and the
 * shared Gemini free quota belongs to mothers first. The daily cap is
 * in-memory per instance (same caveat as checkUserRateLimit) and only counts
 * calls that actually reach the model — cached demo picks return before it.
 */
export const DEMO_AI_SHARED_PER_MINUTE = 10;
export const DEMO_AI_SHARED_PER_DAY = 300;
export function demoAiDailyBudgetRetry(): number {
  return checkUserRateLimit("shared-demo", {
    name: "shusthota-demo-ai-day", max: DEMO_AI_SHARED_PER_DAY, windowMs: RATE_LIMIT_DAY_MS,
  });
}

/** Plain-language rate-limit copy for clients to show on a 429 / mode:"busy". */
export const RATE_LIMIT_MESSAGE = {
  bn: "একটু বেশি অনুরোধ হয়ে গেছে। এক মিনিট অপেক্ষা করে আবার চেষ্টা করুন। আপনার তথ্য ঠিক আছে।",
  en: "That was a lot of requests at once. Please wait a minute and try again. Your information is safe.",
} as const;

/** Consent-off copy for clients to show on a 403 / mode:"forbidden" from an AI route. */
export const AI_CONSENT_OFF_MESSAGE = {
  bn: "এই এআই সুবিধা আপনার অ্যাকাউন্টে বন্ধ আছে, তাই কিছু পাঠানো হয়নি। চাইলে সেটিংস থেকে চালু করুন।",
  en: "This AI feature is turned off in your account, so nothing was sent. You can turn it on in Settings.",
} as const;

/** Maximum active (non-archived) habits per mother. */
export const MAX_ACTIVE_HABITS = 50;

export function habitCapExceeded(activeHabitCount: number): boolean {
  return activeHabitCount >= MAX_ACTIVE_HABITS;
}

export const HABIT_CAP_MESSAGE = {
  bn: `সক্রিয় অভ্যাসের সর্বোচ্চ সংখ্যা ${MAX_ACTIVE_HABITS}টি। নতুন অভ্যাস যোগ করতে আগে একটি পুরোনো অভ্যাস আর্কাইভ করুন।`,
  en: `You can keep up to ${MAX_ACTIVE_HABITS} active habits. Archive an old habit before adding a new one.`,
} as const;

/**
 * Bounds for user-supplied record dates (check-in, diary, hydration, habits):
 * not in the future (small clock-skew allowance) and not older than two
 * years, so a typo'd year cannot silently bury a record where she will never
 * find it, while back-filling a pregnancy/postpartum period stays possible.
 */
export const MAX_RECORD_AGE_DAYS = 730;
export const MAX_RECORD_FUTURE_MS = 24 * 60 * 60 * 1000;

export function recordDateWithinBounds(value: string, now = Date.now()): boolean {
  const at = Date.parse(value);
  if (!Number.isFinite(at)) return false;
  return at <= now + MAX_RECORD_FUTURE_MS && at >= now - MAX_RECORD_AGE_DAYS * 24 * 60 * 60 * 1000;
}

export const RECORD_DATE_MESSAGE = {
  bn: "তারিখটি ঠিক মনে হচ্ছে না। ভবিষ্যতের তারিখ বা দুই বছরের বেশি পুরোনো তারিখ রাখা যায় না।",
  en: "That date does not look right. Future dates and dates more than two years old cannot be saved.",
} as const;

/**
 * Singleflight for identical model picks: concurrent callers with the same
 * cache key share one in-flight Gemini call instead of stampeding the
 * shared free quota with duplicates. Per-instance (like the buckets
 * above); the validated result is cached by callers, so the window is
 * only until the first call settles. Consent is re-checked by each caller
 * after awaiting, so sharing the call never shares consent.
 */
const inFlight = new Map<string, Promise<unknown>>();
export function singleFlight<T>(key: string, run: () => Promise<T>): Promise<T> {
  const existing = inFlight.get(key) as Promise<T> | undefined;
  if (existing) return existing;
  const promise = run().finally(() => {
    if (inFlight.get(key) === promise) inFlight.delete(key);
  });
  inFlight.set(key, promise);
  return promise;
}
