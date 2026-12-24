import "server-only";
import { createHmac } from "node:crypto";

const windowMs = 60_000;
export type RateBucket = { name: string; max: number; shared?: true };
/** Per client, per minute. Sized so a room of judges sharing one Wi-Fi address can use voice. */
export const rateBuckets = {
  chat: { name: "chat", max: 20 },
  audio: { name: "audio", max: 60 },
  transcribe: { name: "transcribe", max: 120 },
  voice: { name: "voice", max: 60 },
  tts: { name: "tts", max: 30 },
  // Paid internet searches for everyone together, so nobody can run up the bill.
  web: { name: "web", max: 20, shared: true },
} as const satisfies Record<string, RateBucket>;
const localHits = new Map<string, { expires: number; count: number }>();

const countWithExpiry = [
  "local count = redis.call('INCR', KEYS[1])",
  "if count == 1 or redis.call('PTTL', KEYS[1]) < 0 then",
  "  redis.call('PEXPIRE', KEYS[1], ARGV[1])",
  "end",
  "return {count, redis.call('PTTL', KEYS[1])}",
].join("\n");

// shortcut: off Vercel this trusts the last X-Forwarded-For entry, which only one proxy in front makes honest
// (with no proxy, Next keeps a caller-sent header, so it can be forged). Deploy staging on Vercel or upgrade this.
function clientAddress(request: Request): string {
  if (process.env.VERCEL === "1") return request.headers.get("x-vercel-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  // X-Real-IP is not set by every edge, so a caller could choose it; the last X-Forwarded-For entry was added by our proxy.
  return request.headers.get("x-forwarded-for")?.split(",").at(-1)?.trim() || "unknown";
}

export function getBartaChatRetryAfter(request: Request, now = Date.now()): Promise<number> {
  return getRetryAfter(request, rateBuckets.chat, now);
}

export async function getRetryAfter(request: Request, bucket: RateBucket, now = Date.now()): Promise<number> {
  const client = bucket.shared ? "all" : clientAddress(request);
  const localKey = `${bucket.name}:${client}`;
  const endpoint = process.env.BARTA_RATE_LIMIT_REDIS_URL;
  const token = process.env.BARTA_RATE_LIMIT_REDIS_TOKEN;
  if (endpoint && token) {
    try {
      const url = new URL(endpoint);
      if (url.protocol !== "https:" || url.username || url.password) throw new Error("Invalid rate limit endpoint");
      const digest = createHmac("sha256", token).update(client).digest("hex");
      const key = ["barta", bucket.name, process.env.VERCEL_ENV ?? "local", digest].join(":");
      const response = await fetch(url, {
        method: "POST",
        headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
        body: JSON.stringify(["EVAL", countWithExpiry, 1, key, windowMs]),
        cache: "no-store",
        redirect: "error",
        signal: AbortSignal.timeout(800),
      });
      if (response.ok) {
        const data: { result?: unknown } = await response.json();
        if (Array.isArray(data.result) && data.result.length === 2) {
          const [count, remaining] = data.result;
          if (Number.isInteger(count) && count >= 1 && Number.isInteger(remaining) && remaining >= 0 && remaining <= windowMs) {
            return count > bucket.max ? Math.max(1, Math.ceil(remaining / 1000)) : 0;
          }
        }
      }
    } catch {
      // If the shared service is unavailable, keep the existing local cap.
    }
  }

  if (localHits.size >= 5000 && !localHits.has(localKey)) {
    const oldest = localHits.keys().next().value;
    if (oldest !== undefined) localHits.delete(oldest);
  }
  const hit = localHits.get(localKey);
  if (!hit || hit.expires <= now) {
    localHits.set(localKey, { expires: now + windowMs, count: 1 });
    return 0;
  }
  return ++hit.count > bucket.max ? Math.ceil((hit.expires - now) / 1000) : 0;
}
