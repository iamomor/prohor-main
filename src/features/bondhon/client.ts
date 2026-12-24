import { z } from "zod";
import { apiSuccessSchema } from "@/lib/contracts/transport";
export class CareError extends Error {
  constructor(public readonly status: number) { super("Care action could not be confirmed."); }
}
/** In-flight GETs shared by every panel on the page (recipients, account,
 * tasks were each fetched 2-3x per load). Dedupe only: nothing is cached
 * past settlement, so sharing state is never served stale. */
const inFlightGets = new Map<string, Promise<unknown>>();
export function sharedJsonGet(path: string, account = ""): Promise<{ ok: boolean; status: number; body: unknown }> {
  const key = `${account}\n${path}`;
  const existing = inFlightGets.get(key) as Promise<{ ok: boolean; status: number; body: unknown }> | undefined;
  if (existing) return existing;
  const request = (async () => {
    const response = await fetch(path, { credentials: "same-origin", cache: "no-store",
      headers: { Accept: "application/json", ...(account ? { "X-Prohor-Account": account } : {}) },
      signal: AbortSignal.timeout(20_000) });
    return { ok: response.ok, status: response.status, body: await response.json().catch(() => null) as unknown };
  })();
  inFlightGets.set(key, request);
  void request.catch(() => undefined).finally(() => { if (inFlightGets.get(key) === request) inFlightGets.delete(key); });
  return request;
}

/** Cookie-bound identity is authoritative. This header also detects a changed account. */
export async function careFetch<S extends z.ZodType>(path: string, schema: S, account: string,
  options?: { body?: unknown; key?: string; signal?: AbortSignal; post?: boolean }): Promise<z.infer<S>> {
  if (!options?.post && options?.body === undefined) {
    // Shared read: one network request however many panels ask at once.
    // The caller's own abort still ends its wait immediately.
    const shared = sharedJsonGet(path, account);
    const result = options?.signal
      ? await Promise.race([shared, new Promise<never>((_, reject) => {
          if (options.signal!.aborted) reject(options.signal!.reason);
          else options.signal!.addEventListener("abort", () => reject(options.signal!.reason), { once: true });
        })])
      : await shared;
    if (!result.ok) throw new CareError(result.status);
    const envelope = apiSuccessSchema(z.unknown()).safeParse(result.body);
    if (!envelope.success) throw new CareError(503);
    const parsed = schema.safeParse(envelope.data.data);
    if (!parsed.success) throw new CareError(503);
    return parsed.data;
  }
  const response = await fetch(path, {
    method: options?.post ? "POST" : "GET", credentials: "same-origin", cache: "no-store",
    headers: { "X-Prohor-Account": account, Accept: "application/json",
      ...(options?.body !== undefined ? { "Content-Type": "application/json" } : {}),
      ...(options?.key ? { "Idempotency-Key": options.key } : {}) },
    ...(options?.body !== undefined ? { body: JSON.stringify(options.body) } : {}),
    signal: options?.signal ? AbortSignal.any([options.signal, AbortSignal.timeout(20_000)]) : AbortSignal.timeout(20_000),
  });
  if (!response.ok) throw new CareError(response.status);
  const envelope = apiSuccessSchema(z.unknown()).safeParse(await response.json());
  if (!envelope.success) throw new CareError(503);
  const parsed = schema.safeParse(envelope.data.data);
  if (!parsed.success) throw new CareError(503);
  return parsed.data;
}
