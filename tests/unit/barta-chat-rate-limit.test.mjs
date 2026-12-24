import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";
import test from "node:test";

const path = new URL("../../src/features/barta/chat-rate-limit.ts", import.meta.url);
const source = stripTypeScriptTypes(readFileSync(path, "utf8").replace('import "server-only";', ""));
const { getBartaChatRetryAfter, getRetryAfter, rateBuckets } = await import("data:text/javascript;base64," + Buffer.from(source).toString("base64"));

test("shared counters use an expiring atomic command and report the remaining wait", async (t) => {
  const env = { ...process.env };
  t.after(() => { process.env = env; });
  process.env.BARTA_RATE_LIMIT_REDIS_URL = "https://redis.example.test";
  process.env.BARTA_RATE_LIMIT_REDIS_TOKEN = "fake-private-token";
  process.env.VERCEL = "1";
  process.env.VERCEL_ENV = "preview";
  const ip = "192.0.2.10";
  const forwarded = { "x-vercel-forwarded-for": ip, "x-forwarded-for": "203.0.113.99" };
  const request = new Request("https://barta.example.test", { headers: forwarded });
  const send = t.mock.method(globalThis, "fetch", async (_url, init) => {
    const [command, lua, numberOfKeys, key, window] = JSON.parse(init.body);
    assert.equal(command, "EVAL");
    assert.match(lua, /PEXPIRE/u);
    assert.equal(numberOfKeys, 1);
    assert.match(key, /^barta:chat:preview:[a-f0-9]{64}$/u);
    assert.ok(!key.includes(ip));
    assert.equal(window, 60_000);
    return Response.json({ result: [21, 7400] });
  });
  assert.equal(await getBartaChatRetryAfter(request), 8);
  assert.equal(send.mock.callCount(), 1);
  assert.equal(send.mock.calls[0].error, undefined);
});

test("local fallback stays bounded and resets when the window expires", async (t) => {
  const env = { ...process.env };
  t.after(() => { process.env = env; });
  delete process.env.VERCEL;
  process.env.BARTA_RATE_LIMIT_REDIS_URL = "https://redis.example.test";
  process.env.BARTA_RATE_LIMIT_REDIS_TOKEN = "fake-private-token";
  t.mock.method(globalThis, "fetch", async () => new Response(null, { status: 503 }));
  const request = new Request("https://barta.example.test", { headers: { "x-forwarded-for": "192.0.2.11" } });
  for (let index = 0; index < 20; index++) assert.equal(await getBartaChatRetryAfter(request, 0), 0);
  assert.equal(await getBartaChatRetryAfter(request, 15_000), 45);
  assert.equal(await getBartaChatRetryAfter(request, 60_000), 0);
});

test("forged forwarded-for prefix shares the real client's bucket", async (t) => {
  const env = { ...process.env }; t.after(() => { process.env = env; });
  delete process.env.VERCEL; delete process.env.BARTA_RATE_LIMIT_REDIS_URL; delete process.env.BARTA_RATE_LIMIT_REDIS_TOKEN;
  const from = (forged) => new Request("https://barta.example.test", { headers: { "x-forwarded-for": `${forged}, 192.0.2.50` } });
  for (let n = 0; n < 20; n++) assert.equal(await getRetryAfter(from(`203.0.113.${n}`), rateBuckets.chat, 0), 0);
  assert.ok(await getRetryAfter(from("203.0.113.200"), rateBuckets.chat, 0) > 0);
});

test("buckets count separately for one client", async (t) => {
  const env = { ...process.env }; t.after(() => { process.env = env; });
  delete process.env.VERCEL; delete process.env.BARTA_RATE_LIMIT_REDIS_URL; delete process.env.BARTA_RATE_LIMIT_REDIS_TOKEN;
  const request = new Request("https://barta.example.test", { headers: { "x-forwarded-for": "192.0.2.60" } });
  for (let n = 0; n < 21; n++) await getRetryAfter(request, rateBuckets.chat, 0);
  assert.ok(await getRetryAfter(request, rateBuckets.chat, 0) > 0);
  assert.equal(await getRetryAfter(request, rateBuckets.audio, 0), 0);
  assert.deepEqual(Object.fromEntries(Object.entries(rateBuckets).map(([k, b]) => [k, b.max])),
    { chat: 20, audio: 60, transcribe: 120, voice: 60, tts: 30, web: 20 });
});

test("shared counters key each bucket separately", async (t) => {
  const env = { ...process.env }; t.after(() => { process.env = env; });
  Object.assign(process.env, { BARTA_RATE_LIMIT_REDIS_URL: "https://redis.example.test",
    BARTA_RATE_LIMIT_REDIS_TOKEN: "fake-private-token", VERCEL: "1", VERCEL_ENV: "preview" });
  t.mock.method(globalThis, "fetch", async (_url, init) => {
    assert.match(JSON.parse(init.body)[3], /^barta:audio:preview:[a-f0-9]{64}$/u);
    return Response.json({ result: [1, 60_000] });
  });
  const request = new Request("https://barta.example.test", { headers: { "x-vercel-forwarded-for": "192.0.2.70" } });
  assert.equal(await getRetryAfter(request, rateBuckets.audio), 0);
});

test("forged x-real-ip does not give a fresh bucket off Vercel", async (t) => {
  const env = { ...process.env }; t.after(() => { process.env = env; });
  delete process.env.VERCEL; delete process.env.BARTA_RATE_LIMIT_REDIS_URL; delete process.env.BARTA_RATE_LIMIT_REDIS_TOKEN;
  const from = (forged) => new Request("https://barta.example.test", { headers: { "x-real-ip": forged, "x-forwarded-for": "192.0.2.80" } });
  for (let n = 0; n < 20; n++) assert.equal(await getRetryAfter(from(`203.0.113.${n}`), rateBuckets.chat, 0), 0);
  assert.ok(await getRetryAfter(from("203.0.113.201"), rateBuckets.chat, 0) > 0);
});
