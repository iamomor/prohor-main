// Shusthota share + reminder + backend round (2026-12-24): P1 1/2/3/5/6,
// P2 15/17/18 backend parts, AI consent races, rate-limit stampede,
// diary idempotency. Pure behaviour where possible, source guards where
// the behaviour needs a browser/DB.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { loadTs } from "../../src/features/voice/load-ts.mjs";

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");
const S = "src/features/shusthota/";
const groups = await loadTs(new URL(`../../${S}share-groups.ts`, import.meta.url));
const { writeAiConsent, patchAiConsentFeature } = await loadTs(new URL(`../../${S}consent-write.ts`, import.meta.url));

test("P1-2 named recipient wins over sample purpose; bulk group has no named share", () => {
  const g = groups.groupShares([
    { who: "Dr Rahman", purpose: "Demo seed share" },
    { who: "Midwife", purpose: "নমুনা শেয়ার" },
    { who: "", purpose: "Demo seed share" },
    { who: "", purpose: "Maternal wellness review and care coordination" },
  ]);
  assert.equal(g.named.length, 2);
  assert.equal(g.sample.length, 1);
  assert.equal(g.unnamed.length, 1);
  const bulk = [...g.sample, ...g.unnamed];
  assert.ok(bulk.every(share => !share.who.trim()));
});

test("P1-1/P1-2 share list: legacy DTO offered, exact bulk scope, grantee name", () => {
  const share = read(`${S}ShareSupport.tsx`);
  // Absent canReceiveRecords (pre-migration RPC) must not empty the list;
  // only explicit false (CHW) is barred.
  assert.match(share, /canReceiveRecords !== false/);
  assert.doesNotMatch(share, /canReceiveRecords === true/);
  // Bulk stop is the confirmed id snapshot, names from ALL recipients.
  assert.match(share, /confirmedIds/);
  assert.match(share, /allRecipients\.current\.map/);
  assert.doesNotMatch(share, /new Map\(providers\.map/);
  // Server grantee name names supporter/CHW shares.
  assert.match(share, /granteeDisplayName/);
  assert.match(read("src/lib/contracts/bondhon.ts"), /granteeDisplayName/);
  const migration = read("supabase/migrations/20261224140000_shusthota_share_backend.sql");
  assert.match(migration, /'canReceiveRecords','doctor'=any\(app\.kinds\)/);
  assert.match(migration, /granteeDisplayName/);
});

test("P1-5/P1-6 revoked/expired leave; standalone never counted or claimed sent", () => {
  const share = read(`${S}ShareSupport.tsx`);
  assert.match(share, /visibleGrants = grants\.filter\(grant => Date\.parse\(grant\.expiresAt\) > nowMs\)/);
  assert.match(share, /visibilitychange/);
  assert.match(share, /standalone !== true/);
  assert.match(share, /not sent to anyone yet/);
  // Stop of an already-gone grant is verified success, not a generic error.
  assert.match(share, /Already stopped\/expired elsewhere/);
});

test("P2-15 dialog: per-source failures, busy lock, frozen retry payload", () => {
  const share = read(`${S}ShareSupport.tsx`);
  assert.match(share, /wellnessFailed && records\.length === 0/);
  assert.match(share, /careFailed && providers\.length === 0/);
  assert.match(share, /does not mean nobody is connected/);
  assert.match(share, /retryAttempt/);
  assert.match(share, /AbortSignal\.timeout\(30_000\)/);
  assert.match(share, /disabled=\{busy\}/);
  assert.match(share, /busyRef\.current/);
});

test("P1-3 reminder: permission timeout, persisted next fire, revoke resync, floating ICS", () => {
  const share = read(`${S}ShareSupport.tsx`);
  assert.match(share, /Promise\.race\(\[\s*Notification\.requestPermission\(\)/);
  assert.match(share, /15_000/);
  assert.match(share, /browserNextFire/);
  assert.match(share, /on:\$\{browserEvery\}:\$\{nextFire\}/);
  assert.match(share, /permissions\?\.query/);
  assert.match(share, /DTSTART:\$\{localStamp\(start\)\}/);
  const guide = read(`${S}RemindersGuide.tsx`);
  assert.match(guide, /DTSTART:\$\{localStamp\(start\)\}/);
  assert.doesNotMatch(guide, /now\.getTime\(\) \+ 86400000/);
});

test("ProviderWellnessSharing DTO fixed; coordinated share, honest error", () => {
  const pws = read(`${S}ProviderWellnessSharing.tsx`);
  assert.doesNotMatch(pws, /relationshipStatus === "active"/);
  assert.match(pws, /careRecipientsSchema/);
  assert.match(pws, /canReceiveRecords !== false/);
  assert.match(pws, /\/api\/care-requests/);
  assert.doesNotMatch(pws, /Nothing was shared/);
  assert.match(pws, /shareAttempt/);
});

test("P2-17 AI: demo only signed-out, purpose exact, mid-flight consent re-check, singleflight", () => {
  const auth = read(`${S}ai-route-auth.ts`);
  assert.match(auth, /demoPayload && identity\.status === 401/);
  assert.match(auth, /aiConsentStillOn/);
  assert.match(read("src/lib/contracts/shusthota-education.ts"), /purpose: z\.enum\(educationPurposes\)/);
  for (const route of ["shusthota-education", "shusthota-calm", "shusthota-outdoor", "shusthota-reflection-demo"]) {
    const source = read(`src/app/api/ai/${route}/route.ts`);
    assert.match(source, /singleFlight\(/, route);
    assert.match(source, /aiConsentStillOn\(access,/, route);
  }
  assert.match(read(`${S}server-limits.ts`), /export function singleFlight/);
});

test("consent PUT/PATCH precondition required; null means insert-only conflict", async () => {
  const route = read("src/app/api/ai/shusthota-consent/route.ts");
  assert.match(route, /expectedUpdatedAt === undefined/);
  assert.match(read(`${S}ai-demo-store.ts`), /expectedUpdatedAt: serverUpdatedAt/);
  const OFF = { reflection: false, finder: false, outdoor: false, stage: false, voice: false };
  // Row already exists but client read "no row": conflict, never overwrite.
  const existing = {
    from: () => ({
      insert: () => ({ select: () => ({ single: async () => ({ data: null, error: { code: "23505" } }) }) }),
      update: () => { throw new Error("must not update on a null precondition"); },
    }),
  };
  assert.deepEqual(await writeAiConsent(existing, "mother-1", { ...OFF, finder: true }, null),
    { ok: false, conflict: true });
  assert.deepEqual(await patchAiConsentFeature(existing, "mother-1", "finder", true, null),
    { ok: false, conflict: true });
  // No row: insert-only succeeds.
  const fresh = {
    from: () => ({
      insert: (payload) => ({ select: () => ({ single: async () => ({ data: { ...payload, updated_at: "2026-12-24T00:00:00.000Z" }, error: null }) }) }),
      update: () => { throw new Error("must not update on a null precondition"); },
    }),
  };
  const saved = await writeAiConsent(fresh, "mother-2", { ...OFF, finder: true }, null);
  assert.equal(saved.ok, true);
  assert.equal(saved.consent.finder, true);
});

test("backend caps/idempotency: expiry bounds, verify fallback honesty, habit guard", () => {
  const handlers = read("src/lib/care/handlers.ts");
  assert.match(handlers, /Permission must end in the future/);
  assert.match(handlers, /Sharing must end in the future/);
  assert.match(handlers, /parsedAvailable\.data\.length >= 100\) return unavailable\(\)/);
  const migration = read("supabase/migrations/20261224140000_shusthota_share_backend.sql");
  assert.match(migration, /consent_grants_start_within_1_day/);
  assert.match(migration, /mvp_guard_habit_insert/);
  assert.match(migration, /add column if not exists retry_key/);
  const habits = read("src/app/api/wellness-habits/route.ts");
  assert.match(habits, /23514/);
  // Diary clients freeze key + timestamp (mounted + unmounted surfaces).
  assert.match(read(`${S}DiaryPage.tsx`), /pendingSave\.current = \{ key: crypto\.randomUUID\(\), fingerprint: snapshot, occurredAt:/);
  assert.match(read(`${S}PrivateDiary.tsx`), /pendingSave\.current = \{ key: crypto\.randomUUID\(\), fingerprint: value, occurredAt:/);
});
