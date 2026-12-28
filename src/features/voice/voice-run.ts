// Sends Hey Prohor task requests through the existing API routes with her session, and loads what a task
// needs to know. Results are the server's: nothing is reported saved unless the server said so.
import type { ApiRequest, TaskContext, Words } from "./voice-tasks";

const w = (en: string, bn: string): Words => ({ en, bn });
/** code: the server's own error code when it sent one (e.g. "account-already-exists"). */
export type RunResult = { outcome: "done" | "signin" | "failed" | "conflict"; say: Words; data?: unknown; code?: string };

export async function runRequests(requests: ApiRequest[], fetchImpl: typeof fetch, accountId: string | null): Promise<RunResult> {
  let data: unknown;
  for (const [index, request] of requests.entries()) {
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    if (request.idempotencyKey) headers["Idempotency-Key"] = request.idempotencyKey;
    if (accountId) headers["X-Prohor-Account"] = accountId;
    let response: Response;
    try {
      response = await fetchImpl(request.url, { method: request.method, headers, body: request.body === undefined ? undefined : JSON.stringify(request.body), cache: "no-store" });
    } catch {
      response = new Response(null, { status: 503 });
    }
    if (response.status === 401) return { outcome: "signin", say: w("Your sign-in has ended. Sign in again; nothing was saved or sent.", "আপনার সাইন ইন শেষ হয়েছে। আবার সাইন ইন করুন; কিছু সংরক্ষণ বা পাঠানো হয়নি।") };
    if (response.status === 409) return { outcome: "conflict", code: await errorCode(response), say: w("Something changed on the server. Please look again before trying.", "সার্ভারে কিছু বদলেছে। আবার চেষ্টার আগে একবার দেখে নিন।") };
    if (!response.ok) {
      const part = index > 0;
      return { outcome: "failed", code: await errorCode(response), say: part
        ? w("Only part was saved. Check your record, then try again.", "শুধু একাংশ সংরক্ষিত হয়েছে। রেকর্ড দেখে আবার চেষ্টা করুন।")
        : w("Not saved and not sent. Please try again.", "সংরক্ষণ বা পাঠানো হয়নি। আবার চেষ্টা করুন।") };
    }
    data = await response.json().catch(() => null);
  }
  return { outcome: "done", data, say: w("Done. The server confirmed it.", "হয়ে গেছে। সার্ভার নিশ্চিত করেছে।") };
}

async function errorCode(response: Response) {
  return text(field(await response.json().catch(() => null), "code")) || undefined;
}

const getJson = async (fetchImpl: typeof fetch, url: string): Promise<unknown> => {
  try {
    const response = await fetchImpl(url, { cache: "no-store" });
    return response.ok ? await response.json() : null;
  } catch { return null; }
};
const list = (value: unknown): Record<string, unknown>[] => Array.isArray(value) ? value.filter((item): item is Record<string, unknown> => !!item && typeof item === "object") : [];
const field = (value: unknown, ...path: string[]): unknown => path.reduce<unknown>((at, key) => at && typeof at === "object" ? (at as Record<string, unknown>)[key] : undefined, value);
const text = (value: unknown) => typeof value === "string" ? value : "";

/** Everything a task may ask about, read fresh from her own APIs. A visitor or non-mother gets empty lists. */
export async function loadTaskContext(fetchImpl: typeof fetch, now: number): Promise<TaskContext & { accountId: string | null; signedIn: boolean }> {
  const me = await getJson(fetchImpl, "/api/me");
  const none = { role: "other" as const, accountId: null, signedIn: me !== null, pregnancies: [], providers: [], hemoglobin: null, requests: [] };
  if (field(me, "data", "role") !== "mother") return none;
  const [records, recipients, shareable, requests] = await Promise.all(
    ["/api/jibonrekha", "/api/care-recipients", "/api/care-records", "/api/care-requests?limit=20"].map(url => getJson(fetchImpl, url)));
  const providers = list(field(recipients, "data")).map(p => ({ userId: text(p.id), name: text(p.displayName) })).filter(p => p.userId);
  const names = new Map(providers.map(p => [p.userId, p.name]));
  const hemoglobin = list(field(shareable, "data"))
    .filter(item => field(item, "record", "type") === "maternal_observation" && field(item, "record", "fields", "measurement", "kind") === "hemoglobin")
    .sort((a, b) => text(b.recordedAt).localeCompare(text(a.recordedAt)))[0];
  return {
    role: "mother", accountId: text(field(me, "data", "id")) || null, signedIn: true,
    pregnancies: list(field(records, "pregnancies")).map(p => ({ id: text(p.id), label: text(p.label), due: text(p.estimated_due_date) || null, period: text(p.last_menstrual_period_date) || null })).filter(p => p.id),
    providers,
    hemoglobin: hemoglobin ? { id: text(field(hemoglobin, "record", "id")) } : null,
    readings: list(field(records, "observations")).filter(o => o.subject === "mother")
      .map(o => ({ kind: text(o.kind), value: text(o.value), unit: text(o.unit), observedAt: text(o.observed_at) })),
    requests: list(field(requests, "data", "items"))
      .sort((a, b) => text(b.createdAt).localeCompare(text(a.createdAt)))
      .map(r => ({
        id: text(r.id), status: text(r.status), recipientName: names.get(text(r.recipientUserId)) ?? "your provider",
        active: r.status !== "closed" && !field(r, "coordination", "revokedAt") && Date.parse(text(field(r, "coordination", "expiresAt"))) > now,
      })),
  };
}
