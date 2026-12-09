# Demo P0 Hardening Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Close the spec's P0 items so no voice or audio route can be exhausted or drained during the 7-minute judged demo, and CI catches regressions during the freeze week.

**Architecture:** Turn the existing Barta chat limiter (`src/features/barta/chat-rate-limit.ts`, per-client, Redis-backed with a local fallback) into a limiter with named buckets. The three voice routes and the Cartesia route call it in place of their one-counter-per-server code. CI gains one `test:unit` script that runs every offline `node --test` file. Staging, real phones and the demo password are manual operations, listed in Task 6.

**Tech Stack:** Next.js 16 App Router route handlers, TypeScript strict, `node:test` unit tests, Playwright contract tests (`playwright.contracts.config.ts`, no browser), GitHub Actions.

**Spec:** `docs/superpowers/specs/2026-12-09-demo-priority-design.md` (P0 items 1–5).

## Global Constraints

- No new dependencies. Reuse `boundedJson` (`src/lib/auth/validation.ts`), `boundedResponseBytes` (`src/lib/bounded-response.ts`), `isSameOriginRequest` (`src/lib/same-origin.ts`), `jsonNoStore` (`src/lib/api-response.ts`).
- Limit window stays `60_000` ms. Per-client caps per minute: chat **20** (unchanged), audio **60**, transcribe **120**, voice **60**, tts **30**.
- Never log audio, transcripts or the client address; the Redis key keeps the HMAC digest, never the raw IP.
- Synthetic data only in tests (`192.0.2.x` / `203.0.113.x` addresses, `synthetic-*` keys).
- Work on a branch (for example `demo-p0-hardening`) and open a PR. `develop` does not exist on the remote yet, so target `main` unless the team creates `develop` first.
- Feature freeze at the end of Day 5 (spec). This plan should merge by the end of Day 1.

## Review Focus

1. **A room of judges on one Wi-Fi (one IP).** 60 audio clips per minute from one address must all succeed; the 61st gets 429 with `Retry-After`. → Task 2, `throttling allows a room on one address`.
2. **A forged first `X-Forwarded-For` value.** Changing it must not give the caller a fresh bucket. → Task 1, `forged forwarded-for prefix shares the real client's bucket`.
3. **Buckets are independent.** Using up chat must not block audio for the same client. → Task 1, `buckets count separately for one client`.
4. **A full 2,500-character Bangla read-aloud** (about 7.5 KB in UTF-8) must fit the Cartesia body cap. → Task 3, `Bangla text at the 2,500-character limit is accepted`.
5. **Local dev with no proxy headers.** Every caller is `"unknown"` and shares one bucket. Accepted for dev: mark it with a `shortcut:` comment in Task 1; no test.

---

### Task 1: Named per-client limiter buckets

**Files:**
- Modify: `src/features/barta/chat-rate-limit.ts`
- Test: `tests/unit/barta-chat-rate-limit.test.mjs`

**Interfaces:**
- Produces:
  - `export type RateBucket = { name: string; max: number }`
  - `export const rateBuckets: { chat: RateBucket; audio: RateBucket; transcribe: RateBucket; voice: RateBucket; tts: RateBucket }`, with names `"chat" | "audio" | "transcribe" | "voice" | "tts"` and the caps from Global Constraints
  - `export async function getRetryAfter(request: Request, bucket: RateBucket, now?: number): Promise<number>`, which returns 0 when allowed, otherwise the seconds to wait (≥ 1)
  - `getBartaChatRetryAfter(request, now?)` is kept and becomes `getRetryAfter(request, rateBuckets.chat, now)`, so `src/app/api/ai/chat/route.ts` needs no change.

- [ ] **Step 1: Write the failing tests** (append to the existing file; also import `getRetryAfter`, `rateBuckets` from the same loaded module)

```js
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
    { chat: 20, audio: 60, transcribe: 120, voice: 60, tts: 30 });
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
```

- [ ] **Step 2: Run to verify they fail**

Run: `node --test tests/unit/barta-chat-rate-limit.test.mjs`
Expected: FAIL. `getRetryAfter` is undefined, so the new tests fail; the two existing tests still pass.

- [ ] **Step 3: Implement in `src/features/barta/chat-rate-limit.ts`**

- Redis key becomes `["barta", bucket.name, process.env.VERCEL_ENV ?? "local", digest]`, which keeps `barta:chat:…` for chat. The local map key becomes `` `${bucket.name}:${client}` ``. `maxQuestions` is replaced by `bucket.max`.
- Client address: when `VERCEL === "1"`, the first entry of `x-vercel-forwarded-for` (unchanged). Otherwise `x-real-ip`, else the **last** entry of `x-forwarded-for` (added by the nearest proxy), else `"unknown"`.
- Add `// shortcut: assumes one proxy in front; with no proxy (local dev) every caller is "unknown" and shares a bucket. Upgrade if staging sits behind two proxies.`

- [ ] **Step 4: Run to verify they pass**

Run: `node --test tests/unit/barta-chat-rate-limit.test.mjs`
Expected: PASS, 5 tests, `# fail 0`.

- [ ] **Step 5: Commit**

```bash
git add src/features/barta/chat-rate-limit.ts tests/unit/barta-chat-rate-limit.test.mjs
git commit -m "Per-client named rate-limit buckets; stop trusting forged forwarded-for prefix"
```

---

### Task 2: Voice routes use per-client buckets

**Files:**
- Modify: `src/app/api/ai/barta-audio/route.ts` (remove `maxRequestsPerMinute`, `windowStart`, `requestCount`)
- Modify: `src/app/api/ai/transcribe/route.ts` (same three)
- Modify: `src/app/api/ai/voice-intent/route.ts` (same three)
- Modify: `tests/contracts/day3-audio.spec.ts` (fixture + throttle test)
- Create: `tests/contracts/voice-route-limits.spec.ts`

**Interfaces:**
- Consumes: `getRetryAfter`, `rateBuckets` from Task 1 (`@/features/barta/chat-rate-limit`).
- Produces: `tests/contracts/voice-route-limits.spec.ts` exporting nothing; Task 3 adds its tests to this file and reuses its local helper `load(file, imports, env, sandbox?)`. That helper is the `ts.transpileModule` + `runInNewContext` loader from `day3-audio.spec.ts`, plus an optional `sandbox` object merged into the context (used to pass a mock `fetch`).

Each route replaces its counter block (same position in the handler) with:
`const retryAfter = await getRetryAfter(request, rateBuckets.<bucket>);`. When it is non-zero, return the route's existing 429 body with header `Retry-After: String(retryAfter)`:
- barta-audio: `audio`, body `{ message: "Try audio again in a minute." }`
- transcribe: `transcribe`, body `failure("server-busy", "Try again in a minute.", 429)`, still after the API-key check
- voice-intent: `voice`, body `answer({ call: clarifyCall, source: "fallback", reason: "busy" }, 429)`

- [ ] **Step 1: Write the failing tests**

In `day3-audio.spec.ts`, load the real limiter once per fixture and pass it in:
`"@/features/barta/chat-rate-limit": load("src/features/barta/chat-rate-limit.ts", { "node:crypto": { createHmac } })`. Rename and change the throttle test:

```ts
test("throttling allows a room on one address, then returns Retry-After", async () => {
  const f = fixture({ bundled: new Uint8Array(512) });
  for (let n = 0; n < 60; n++) expect((await f.send({ help: true, language: "en" })).status).toBe(200);
  const limited = await f.send({ help: true, language: "en" });
  expect(limited.status).toBe(429); expect(Number(limited.headers.get("retry-after"))).toBeGreaterThan(0);
  expect(f.calls).toHaveLength(60);
});
```

In `voice-route-limits.spec.ts`, with the limiter stubbed as `{ getRetryAfter: async (_r, bucket) => { seen.push(bucket.name); return 7; }, rateBuckets: { transcribe: { name: "transcribe", max: 120 }, voice: { name: "voice", max: 60 } } }` and a sandbox `fetch` that records calls:

```ts
test("transcribe answers 429 with Retry-After before any model call", async () => {
  // env: GEMINI_API_KEY=synthetic-key; request: POST http://localhost/api/ai/transcribe, content-type audio/wav, origin http://localhost
  expect(response.status).toBe(429); expect(response.headers.get("retry-after")).toBe("7");
  expect((await response.json()).code).toBe("server-busy"); expect(seen).toEqual(["transcribe"]); expect(fetchCalls).toBe(0);
});
test("voice-intent answers 429 with clarify before any model call", async () => {
  // request body {"transcript":"open poth"}, origin http://localhost
  expect(response.status).toBe(429); expect(response.headers.get("retry-after")).toBe("7");
  expect((await response.json()).reason).toBe("busy"); expect(seen).toEqual(["voice"]); expect(fetchCalls).toBe(0);
});
```

- [ ] **Step 2: Run to verify they fail**

Run: `npx playwright test --config playwright.contracts.config.ts day3-audio voice-route-limits`
Expected: FAIL. The audio throttle trips at 13, and the transcribe and voice-intent routes reject the unexpected `@/features/barta/chat-rate-limit` import (or return no `Retry-After: 7`).

- [ ] **Step 3: Change the three routes as described above**

- [ ] **Step 4: Run to verify they pass, plus the full contract suite and typecheck**

Run: `npx playwright test --config playwright.contracts.config.ts` then `npm run typecheck`
Expected: all contract tests pass (255 + 2 new); tsc exits 0.

- [ ] **Step 5: Commit**

```bash
git add src/app/api/ai tests/contracts/day3-audio.spec.ts tests/contracts/voice-route-limits.spec.ts
git commit -m "Voice routes: per-client limits sized for a demo room instead of one shared counter"
```

---

### Task 3: Lock the Cartesia read-aloud route

**Files:**
- Modify: `src/app/api/tts/cartesia/route.ts`
- Test: `tests/contracts/voice-route-limits.spec.ts`

**Interfaces:**
- Consumes: `getRetryAfter`, `rateBuckets.tts` (Task 1); the `load` helper (Task 2).
- The client `src/features/adapt/components/ReadAloudButton.tsx` needs no change: it sends a same-origin JSON POST and already shows "Cloud reading is unavailable right now." on any non-OK status except 422.

Order inside `POST`, using `jsonNoStore` in place of `NextResponse.json` (drop the `next/server` import):
1. `!isSameOriginRequest(request)` → 403 `{ error: "forbidden" }`
2. no `CARTESIA_API_KEY` → 503 `{ error: "voice_unavailable" }` (unchanged)
3. `getRetryAfter(request, rateBuckets.tts)` non-zero → 429 `{ error: "rate_limited" }` + `Retry-After`
4. `boundedJson(request, 12_000)` throws → 400 `{ error: "invalid_request" }`; the existing text and language checks stay
5. Provider bytes are read through `boundedResponseBytes(response, 20_000_000)`; over the cap → 502 `{ error: "provider_failed" }`

- [ ] **Step 1: Write the failing tests** (in `voice-route-limits.spec.ts`; env `CARTESIA_API_KEY=synthetic-key`, `CARTESIA_VOICE_ID_BN=synthetic-bn-voice`; real `isSameOriginRequest`, `boundedJson`, `boundedResponseBytes`; limiter stub returning `0` unless a test sets it)

```ts
test("cross-site read-aloud is refused before the provider", async () => { /* origin https://evil.example → 403, fetchCalls 0 */ });
test("read-aloud over the per-client limit answers 429", async () => { /* limiter → 5: 429, retry-after "5", fetchCalls 0 */ });
test("oversized read-aloud body is refused", async () => { /* body of 12_001 bytes → 400, fetchCalls 0 */ });
test("Bangla text at the 2,500-character limit is accepted", async () => {
  /* text "মা".repeat(1250), language "bn"; provider returns 1_024 bytes →
     200, content-type audio/wav, fetchCalls 1, Authorization "Bearer synthetic-key" */
});
test("oversized provider audio fails without emitting bytes", async () => { /* provider returns 20_000_001 bytes → 502 */ });
```

- [ ] **Step 2: Run to verify they fail**

Run: `npx playwright test --config playwright.contracts.config.ts voice-route-limits`
Expected: FAIL. The loader rejects the new imports or `next/server`, and cross-site gets 200 or 502 instead of 403.

- [ ] **Step 3: Implement the five-step order above in `src/app/api/tts/cartesia/route.ts`**

- [ ] **Step 4: Run to verify they pass**

Run: `npx playwright test --config playwright.contracts.config.ts` then `npm run typecheck` then `npm run lint`
Expected: all pass; lint 0 errors.

- [ ] **Step 5: Commit**

```bash
git add src/app/api/tts/cartesia/route.ts tests/contracts/voice-route-limits.spec.ts
git commit -m "Cartesia read-aloud: same-site only, per-client limit, bounded request and audio"
```

---

### Task 4: Repair the two orphaned failing tests

Neither file is run by any npm script today, so nobody saw them fail.

**Files:**
- Modify: `tests/database/bondhon-coordination.test.mjs:225-` (test 15, "latest Bujhi reviewed hemoglobin can be shared…")
- Modify: `tests/unit/aac-catalog-safety.test.mjs`

- [ ] **Step 1: Confirm the failures**

Run: `node --test tests/database/bondhon-coordination.test.mjs tests/unit/aac-catalog-safety.test.mjs`
Expected: FAIL.
- bondhon: test 15 fails with `permission denied for function bujhi_commit_reviewed_hemoglobin`. Migration `20261120210000_bujhi_server_review_gate.sql` revoked that function on purpose.
- aac: test 1 fails (`expected 36, actual 39`), and tests 5–6 fail on Windows (`'urgent_care\r'`).

- [ ] **Step 2: bondhon test 15 uses the gated path the app uses**

Replace the `bujhi_commit_reviewed_hemoglobin` call with `bujhi_record_field_decision` (decision `"verified"`), then `bujhi_commit_verified_field(p_review_id, p_field_id)`. These are the two RPCs `src/app/api/reports/reviews/route.ts` and `src/app/api/reports/commit/route.ts` call. Keep every sharing assertion after it unchanged. This is the J3→J4 path, so the test must not be weakened.

- [ ] **Step 3: aac test**

- Split both TSV fixtures with `.split(/\r?\n/u)`.
- For the count: find the 3 items beyond the 36 (`git log -p -- src/features/adapt/lib/aac-phrases.ts`). If they were added on purpose, add their ids to `NEW_IDS`, update `36` and the per-category list on line 29, and rename the test to match. If they were not, remove them. Ask Iftee (Adapt owner) if the history doesn't say. Tests 3–6 (the safety-routing guarantees) must stay as they are.

- [ ] **Step 4: Run to verify they pass**

Run: `node --test tests/database/bondhon-coordination.test.mjs tests/unit/aac-catalog-safety.test.mjs`
Expected: PASS, `# fail 0`.

- [ ] **Step 5: Commit**

```bash
git add tests/database/bondhon-coordination.test.mjs tests/unit/aac-catalog-safety.test.mjs
git commit -m "Repair orphaned tests: Bujhi sharing via the review gate; AAC catalog count and CRLF"
```

---

### Task 5: CI runs every offline unit test

**Files:**
- Modify: `package.json` (`scripts`)
- Modify: `.github/workflows/ci.yml`

**Interfaces:**
- Consumes: Task 4 (all listed files pass).
- Produces: `npm run test:unit`.

- [ ] **Step 1: Add the script** (Node expands these globs itself, so it works on Windows and Linux; `*.browser.test.mjs` files need a running server and are left out on purpose)

```json
"test:unit": "node --test tests/unit/*.test.mjs tests/database/*.test.mjs tests/config/*.test.mjs tests/rls/*.test.mjs src/features/adapt/lib/*.test.mjs src/features/voice/*.test.mjs src/features/poth/*.test.mjs src/features/bujhi/bujhi-review.test.mjs src/features/bujhi/kit-result.test.mjs src/features/bujhi/report-understanding.test.mjs src/features/bujhi/validation.test.mjs src/features/jibonrekha/account-history.test.mjs src/features/jibonrekha/account-journey.test.mjs src/features/jibonrekha/care-guide-data.test.mjs src/features/jibonrekha/care-guide-dating.test.mjs src/features/jibonrekha/demo-health.test.mjs src/features/jibonrekha/lifeline-arc.test.mjs src/features/jibonrekha/lifeline-record.test.mjs src/features/jibonrekha/records-v2.test.mjs src/features/jibonrekha/weekly-letter.test.mjs"
```

- [ ] **Step 2: Run it locally**

Run: `npm run test:unit`
Expected: `# fail 0`. Record the pass count in the PR description.

- [ ] **Step 3: Add the CI step** after `npm run typecheck` in `.github/workflows/ci.yml`: `- run: npm run test:unit`

- [ ] **Step 4: Verify on GitHub**

Push the branch, open the PR, and confirm that the "PROHOR checks" job runs `test:unit` and is green.

- [ ] **Step 5: Commit**

```bash
git add package.json .github/workflows/ci.yml
git commit -m "CI: run every offline unit and database test"
```

---

### Task 6: Manual P0 operations (no code)

Each line is done only when its evidence is in the PR or team channel.

- [ ] **Demo password (Omor):** rotate the password flagged in commit `3bb277a`, on every environment that used it. Evidence: a note of the date and where it was changed (never the password itself).
- [ ] **HTTPS staging (Omor):** deploy this branch. Set `NEXT_PUBLIC_SITE_URL` to the staging origin and set `BARTA_RATE_LIMIT_REDIS_URL` / `BARTA_RATE_LIMIT_REDIS_TOKEN`, so the limits are shared across server instances. Evidence: the staging URL loads over `https://` and `/api/health` answers.
- [ ] **Two real phones (Samin):** run journeys J1–J4 from the spec on Android Chrome and iPhone Safari against staging, including mic-until-Stop in Barta. Evidence: a pass/fail table per journey per phone; every failure becomes a P1 ticket.

---

## Not in this plan

Spec P1 and P2 items (journey gaps, polish, the keyboard and TalkBack pass) get their own plan after the Day 2 phone run, because that run decides what is broken.
