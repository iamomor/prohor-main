import { expect, test } from "@playwright/test";
import { loadTaskContext, runRequests } from "../../src/features/voice/voice-run";
import type { ApiRequest } from "../../src/features/voice/voice-tasks";

const ACCOUNT = "77777777-7777-4777-8777-777777777777";
const save: ApiRequest = { method: "POST", url: "/api/jibonrekha", body: { type: "observation" }, idempotencyKey: "00000000-0000-4000-8000-000000000001" };
type Call = { url: string; init: RequestInit };
const fake = (...responses: Response[]) => {
  const calls: Call[] = [];
  const impl = (async (url: string, init: RequestInit) => { calls.push({ url, init }); return responses.shift() ?? new Response(null, { status: 500 }); }) as unknown as typeof fetch;
  return { calls, impl };
};
const header = (call: Call, name: string) => new Headers(call.init.headers).get(name);

test("sends JSON with the retry key and account, and reports the server's confirmation", async () => {
  const f = fake(Response.json({ saved: true, id: "x" }, { status: 201 }));
  const result = await runRequests([save], f.impl, ACCOUNT);
  expect(result.outcome).toBe("done");
  expect(header(f.calls[0], "idempotency-key")).toBe(save.idempotencyKey);
  expect(header(f.calls[0], "x-prohor-account")).toBe(ACCOUNT);
  expect(header(f.calls[0], "content-type")).toBe("application/json");
  expect(JSON.parse(String(f.calls[0].init.body))).toEqual(save.body);
});

test("401 says sign in and reports nothing saved", async () => {
  const result = await runRequests([save], fake(new Response(null, { status: 401 })).impl, ACCOUNT);
  expect(result.outcome).toBe("signin");
  expect(result.say.en).toMatch(/sign in/iu); expect(result.say.en).toMatch(/nothing was saved/iu); expect(result.say.en).not.toMatch(/^(?:Done|Saved)/u);
});

test("failure is not reported as saved and retry keeps the key", async () => {
  const first = fake(new Response(null, { status: 503 }));
  const failed = await runRequests([save], first.impl, ACCOUNT);
  expect(failed.outcome).toBe("failed"); expect(failed.say.en).toMatch(/not saved|not sent/iu);
  const second = fake(Response.json({ saved: true }, { status: 201 }));
  await runRequests([save], second.impl, ACCOUNT);
  expect(header(second.calls[0], "idempotency-key")).toBe(header(first.calls[0], "idempotency-key"));
});

test("second yes reuses the first request", async () => {
  const f = fake(Response.json({ saved: true }, { status: 201 }), Response.json({ saved: true }, { status: 201 }));
  await runRequests([save], f.impl, ACCOUNT); await runRequests([save], f.impl, ACCOUNT);
  expect(f.calls.map(c => header(c, "idempotency-key"))).toEqual([save.idempotencyKey, save.idempotencyKey]);
});

test("409 says the record changed and asks her to look again", async () => {
  const result = await runRequests([save], fake(new Response(null, { status: 409 })).impl, ACCOUNT);
  expect(result.outcome).toBe("conflict"); expect(result.say.en).toMatch(/look again|check/iu);
});

test("a two-part save stops at the first failure and says so", async () => {
  const f = fake(Response.json({}, { status: 201 }), new Response(null, { status: 503 }));
  const result = await runRequests([save, { ...save, idempotencyKey: "00000000-0000-4000-8000-000000000002" }], f.impl, ACCOUNT);
  expect(result.outcome).toBe("failed"); expect(result.say.en).toMatch(/only part/iu);
});

test("context: signed-out visitor is role other with empty lists", async () => {
  const ctx = await loadTaskContext(fake(Response.json({ error: { code: "unauthenticated" } }, { status: 401 })).impl, Date.now());
  expect(ctx).toMatchObject({ role: "other", accountId: null, pregnancies: [], providers: [], hemoglobin: null, requests: [] });
});

test("context: a mother's pregnancies, providers, latest hemoglobin and requests newest first", async () => {
  const now = Date.parse("2026-12-10T04:00:00Z");
  const D1 = "33333333-3333-4333-8333-333333333333";
  const routes: Record<string, unknown> = {
    "/api/me": { data: { id: ACCOUNT, displayName: "M", role: "mother" } },
    "/api/jibonrekha": { pregnancies: [{ id: "p1", label: "First" }] },
    "/api/care-recipients": { data: [{ id: D1, displayName: "Demo Provider", providerMode: "simulated" }] },
    "/api/care-records": { data: [
      { record: { type: "maternal_observation", id: "old", fields: { measurement: { kind: "hemoglobin", value: "10", unit: "g/dL" } } }, recordedAt: "2026-11-01T00:00:00Z" },
      { record: { type: "maternal_observation", id: "new", fields: { measurement: { kind: "hemoglobin", value: "11.2", unit: "g/dL" } } }, recordedAt: "2026-12-01T00:00:00Z" },
      { record: { type: "maternal_observation", id: "bp", fields: { measurement: { kind: "systolic_blood_pressure", value: "120", unit: "mm[Hg]" } } }, recordedAt: "2026-12-05T00:00:00Z" }] },
    "/api/care-requests": { data: { items: [
      { id: "r-old", status: "closed", recipientUserId: D1, createdAt: "2026-11-01T00:00:00Z", coordination: { expiresAt: "2026-11-02T00:00:00Z", revokedAt: null } },
      { id: "r-new", status: "delivered", recipientUserId: D1, createdAt: "2026-12-09T00:00:00Z", coordination: { expiresAt: "2026-12-16T00:00:00Z", revokedAt: null } }], nextCursor: null } },
  };
  const impl = (async (url: string) => Response.json(routes[url.split("?")[0]])) as unknown as typeof fetch;
  const ctx = await loadTaskContext(impl, now);
  expect(ctx.role).toBe("mother"); expect(ctx.accountId).toBe(ACCOUNT);
  expect(ctx.providers).toEqual([{ userId: D1, name: "Demo Provider" }]);
  expect(ctx.hemoglobin).toEqual({ id: "new" });
  expect(ctx.requests.map(r => [r.id, r.active, r.recipientName])).toEqual([["r-new", true, "Demo Provider"], ["r-old", false, "Demo Provider"]]);
});

test("a refused sign-up keeps the server's own code, so voice says the real reason", async () => {
  const conflict = await runRequests([{ method: "POST", url: "/auth/sign-up", body: {} }],
    (async () => Response.json({ code: "account-already-exists" }, { status: 409 })) as unknown as typeof fetch, null);
  expect(conflict).toMatchObject({ outcome: "conflict", code: "account-already-exists" });
  const bad = await runRequests([{ method: "POST", url: "/auth/sign-up", body: {} }],
    (async () => Response.json({ code: "invalid-input" }, { status: 400 })) as unknown as typeof fetch, null);
  expect(bad).toMatchObject({ outcome: "failed", code: "invalid-input" });
});
