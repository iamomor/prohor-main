// Shusthota final backend round: share DTO/coordinated request, voice
// consent gate, demo AI budget, grant caps, consents pagination, membership
// gate, replay compares, consent race, migration. Behaviour where a pure
// helper exists; source guards where behaviour needs a browser/DB.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { loadTs } from "../../src/features/voice/load-ts.mjs";

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");
const S = "src/features/shusthota/";
const limits = await loadTs(new URL(`../../${S}server-limits.ts`, import.meta.url), {
  'import "server-only";': "",
});

test("demo AI budget is one small shared bucket with a daily cap", () => {
  assert.equal(limits.DEMO_AI_SHARED_PER_MINUTE, 10);
  assert.ok(limits.DEMO_AI_SHARED_PER_DAY <= 300);
  let retry = 0;
  for (let i = 0; i < limits.DEMO_AI_SHARED_PER_DAY; i += 1) retry = limits.demoAiDailyBudgetRetry();
  assert.equal(retry, 0, "daily budget allows exactly its cap");
  assert.ok(limits.demoAiDailyBudgetRetry() > 0, "next demo call is refused with a retry delay");
  for (const route of ["shusthota-calm", "shusthota-education", "shusthota-outdoor", "shusthota-reflection-demo"]) {
    const src = read(`src/app/api/ai/${route}/route.ts`);
    assert.match(src, /DEMO_AI_SHARED_PER_MINUTE/, route);
    assert.match(src, /demoAiDailyBudgetRetry\(\)/, route);
    assert.doesNotMatch(src, /demoBucket \? 60/, route);
  }
  // Demo picks are cached so repeat taps spend nothing.
  assert.match(read("src/app/api/ai/shusthota-reflection-demo/route.ts"), /demoArrangementCache/);
  assert.match(read("src/app/api/ai/shusthota-outdoor/route.ts"), /demoPickCache/);
});

test("F1/F2 ShareSupport uses the real recipient DTO and shares via a coordinated request", () => {
  const share = read(`${S}ShareSupport.tsx`);
  // Client schema tied to the server contract, filtered to record receivers.
  assert.match(share, /careRecipientsSchema/);
  assert.match(share, /apiSuccessSchema\(careRecipientsSchema\)/);
  assert.match(share, /canReceiveRecords !== false/);
  assert.match(share, /names\.set\(item\.id, item\.displayName\)/);
  assert.doesNotMatch(share, /relationshipStatus|item\.userId/);
  // The share reaches the doctor: coordinated request with the wellness
  // record + chosen fields + recipient + expiry, not a bare consent grant.
  assert.match(share, /fetch\("\/api\/care-requests"/);
  assert.match(share, /termsVersion: bondhonTermsVersion/);
  assert.match(share, /records: \[\{ type: "wellness_entry", id: record\.id, fields: shown \}\]/);
  assert.match(share, /recipientUserId: providerId/);
  assert.match(share, /consentGrantIds\[0\]/);
  assert.doesNotMatch(share, /fetch\("\/api\/consents", \{\s*\n\s*method: "POST"/);
  // Stop revokes the request when known, the grant otherwise.
  assert.match(share, /\/api\/care-requests\/\$\{encodeURIComponent\(grant\.requestId\)\}\/revoke/);
  assert.match(share, /\/api\/consents\/\$\{encodeURIComponent\(grant\.id\)\}\/revoke/);
});

test("F7 consents paginate with total; client walks all pages and never keep-merges", () => {
  const route = read("src/app/api/consents/route.ts");
  assert.match(route, /mvp_care_list_consents_page/);
  assert.match(route, /consentGrantPageSchema/);
  assert.match(route, /total: null, nextCursor: null/); // legacy fallback is honest
  const share = read(`${S}ShareSupport.tsx`);
  assert.match(share, /fetchAllGrants/);
  assert.match(share, /nextCursor/);
  assert.match(share, /setGrants\(serverGrants\)/);
  assert.doesNotMatch(share, /current\.filter\(item => !serverGrants\.some/);
  // Stop-all re-walks every page before stopping.
  assert.match(share, /const fresh = await fetchAllGrants\(names\)/);
  const migration = read("supabase/migrations/20261224100000_shusthota_final.sql");
  assert.match(migration, /mvp_care_list_consents_page/);
  assert.match(migration, /'total', total_count/);
});

test("F3 voice purpose gate, strict origin, shared Gemini key, OpenRouter guard", () => {
  assert.match(read(`${S}voice/MicButton.tsx`), /"x-prohor-purpose": "shusthota-voice"/);
  assert.match(read(`${S}voice/SpeakButton.tsx`), /"x-prohor-purpose": "shusthota-voice"/);
  const auth = read(`${S}ai-route-auth.ts`);
  assert.match(auth, /shusthotaVoiceGate/);
  assert.match(auth, /consent\.voice/);
  assert.match(auth, /hasStrictOriginOrReferer/);
  for (const route of ["src/app/api/ai/transcribe/route.ts", "src/app/api/tts/cartesia/route.ts"]) {
    const src = read(route);
    assert.match(src, /hasStrictOriginOrReferer\(request\)/, route);
    assert.match(src, /shusthotaVoiceGate\(request\)/, route);
  }
  const audio = read("src/app/api/ai/barta-audio/route.ts");
  assert.match(audio, /shusthotaVoiceGate\(request\)/);
  assert.match(audio, /geminiApiKey\(\)/);
  const transcribe = read("src/app/api/ai/transcribe/route.ts");
  assert.match(transcribe, /geminiApiKey\(\)/);
  assert.doesNotMatch(transcribe, /process\.env\.GEMINI_API_KEY/);
  // OpenRouter STT only when explicitly listed; default never spends.
  assert.match(transcribe, /PROHOR_STT_PROVIDER explicitly lists "openrouter"/);
  assert.match(transcribe, /listed\.length \? \[\.\.\.new Set\(listed\)\] : \["openai" as const\]/);
});

test("F4 education purpose is required in contract and route", () => {
  const contract = read("src/lib/contracts/shusthota-education.ts");
  assert.match(contract, /purpose: z\.enum\(educationPurposes\) \}\)/);
  assert.doesNotMatch(contract, /purpose: z\.enum\(educationPurposes\)\.optional/);
  assert.match(read("src/app/api/ai/shusthota-education/route.ts"), /aiRouteAccess\(false, \[purpose\]\)/);
});

test("F6 grant caps: schema duration, handler start/expiry, migration RPC + constraint", () => {
  const bondhon = read("src/lib/contracts/bondhon.ts");
  assert.match(bondhon, /MAX_CONSENT_GRANT_MS = 30 \* 24/);
  assert.match(bondhon, /Consent may run for at most 30 days/);
  const handlers = read("src/lib/care/handlers.ts");
  assert.match(handlers, /Date\.parse\(value\.startsAt\) > Date\.now\(\) \+ DAY_MS/);
  assert.match(handlers, /30 \* DAY_MS/);
  const migration = read("supabase/migrations/20261224100000_shusthota_final.sql");
  assert.match(migration, /p_starts_at>clock_timestamp\(\)\+interval '1 day'/);
  assert.match(migration, /p_expires_at-p_starts_at>interval '30 days'/);
  assert.match(migration, /consent_grants_max_30_days/);
});

test("F8 verifyRecords excludes null fields and tries the targeted RPC first", () => {
  const handlers = read("src/lib/care/handlers.ts");
  assert.match(handlers, /v !== undefined && v !== null/);
  assert.match(handlers, /mvp_care_shareable_record/);
  assert.match(handlers, /PGRST202/); // fallback until migration applied
  assert.match(read("supabase/migrations/20261224100000_shusthota_final.sql"), /mvp_care_shareable_record\(p_record_type text, p_record_id uuid\)/);
});

test("F9 known memberships are the truth; no false-empty for a stale mother role", () => {
  assert.match(read(`${S}ai-route-auth.ts`), /profile\.roles !== undefined\) return profile\.roles\.includes\("mother"\)/);
  assert.match(read("src/lib/shusthota/server.ts"), /profile\.roles !== undefined\) return profile\.roles\.includes\("mother"\)/);
  assert.match(read("src/lib/care/handlers.ts"), /roles !== undefined \? roles\.includes\("mother"\)/);
});

test("F11/F15 activity preferences, habit replay, habits order, duplicate icon note", () => {
  const activity = read("src/app/api/wellness/activity-preferences/route.ts");
  assert.match(activity, /shusthotaRateLimited\(auth\.userId, "shusthota-activity-preferences-write", 30\)/);
  assert.match(activity, /recordDateWithinBounds\(parsed\.data\.occurredAt\)/);
  assert.match(activity, /Date\.parse\(prior\.data\.occurred_at\) === Date\.parse\(parsed\.data\.occurredAt\)/);
  assert.match(read("src/lib/contracts/shusthota-p1.ts"), /preferences: z\.array\(z\.enum\(activityPreferenceValues\)\)\.min\(1\)/);
  const events = read("src/app/api/wellness-habits/[id]/events/route.ts");
  assert.equal((events.match(/Date\.parse\(prior\w*\.data\.occurred_at\) === Date\.parse\(parsed\.data\.occurredAt\)/g) ?? []).length, 2);
  const habits = read("src/app/api/wellness-habits/route.ts");
  assert.match(habits, /\.order\("id", \{ ascending: true \}\)/);
  assert.match(habits, /iconMismatch: true/);
});

test("F12 care writes are rate limited per user", () => {
  const handlers = read("src/lib/care/handlers.ts");
  assert.match(handlers, /CARE_WRITE_LIMITS/);
  assert.match(handlers, /"create-consent": 20, "create-request": 20/);
  assert.match(handlers, /careWriteRetryAfter\(actorId, operation\)/);
  assert.match(handlers, /Retry-After/);
});

test("F16 consent race: per-feature PATCH, expectedUpdatedAt, client re-pull on 409", () => {
  const route = read("src/app/api/ai/shusthota-consent/route.ts");
  assert.match(route, /export async function PATCH/);
  assert.match(route, /patchAiConsentFeature/);
  assert.match(route, /saved\.conflict \? 409/);
  const write = read(`${S}consent-write.ts`);
  assert.match(write, /patchAiConsentFeature/);
  assert.match(write, /query\.eq\("updated_at", expected\)/);
  const store = read(`${S}ai-demo-store.ts`);
  assert.match(store, /method: "PATCH"/);
  assert.match(store, /expectedUpdatedAt: serverUpdatedAt/);
  assert.match(store, /response\.status === 409\) \{\s*\n\s*pendingPatches\.clear\(\);\s*\n\s*return repullAfterConflict\(\)/);
});

test("F17 error copy is truthful per action", () => {
  const api = read(`${S}api.ts`);
  assert.match(api, /action === "delete"\s*\n\s*\? \{ en: "This check-in is shared with a provider\./);
  assert.match(api, /This entry could not be confirmed\. Check your history before retrying\./);
});

test("F18/F19 migration indexes and registry semantics for touched routes", () => {
  const migration = read("supabase/migrations/20261224100000_shusthota_final.sql");
  assert.match(migration, /owner_user_id, occurred_at desc, id desc/);
  for (const table of ["wellness_entries", "wellness_diary_entries", "hydration_entries", "wellness_habit_events", "wellness_activity_preferences"]) {
    assert.ok(migration.includes(`'${table}'`), table);
  }
  assert.match(migration, /consent_grants_owner_created_idx/);
  const registry = read("src/lib/contracts/current-api.ts");
  assert.match(registry, /"PATCH \/api\/ai\/shusthota-consent"/);
  assert.match(registry, /apiSuccessSchema\(consentGrantPageSchema\)/);
  assert.match(registry, /429: apiErrorSchema/);
  assert.match(registry, /purpose \("finder" \| "stage"\) is required/);
  assert.match(registry, /iconMismatch: z\.literal\(true\)\.optional\(\)/);
});

test("H1 finder enable-from-block persists: conflict retry and pre-identity merge", () => {
  const store = read(`${S}ai-demo-store.ts`);
  assert.match(store, /conflictRetried/);
  assert.match(store, /merged = \{ \.\.\.server\.enabled, \[nextFeature\]: nextOn \}/);
  assert.match(store, /preIdentityToggles/);
  assert.match(store, /for \(const \[feature, value\] of toggles\) await patchFeature\(feature, value\)/);
  // Single source: every surface reads the same store state.
  assert.match(read(`${S}AiSettings.tsx`), /ai\.enabled\[row\.feature\]/);
  assert.match(read(`${S}CalmSupport.tsx`), /ai\.enabled\.finder/);
});

test("H2 browser-reminder switch persists and re-syncs after the write", () => {
  const share = read(`${S}ShareSupport.tsx`);
  assert.match(share, /prohor-shusthota-browser-reminders-changed/);
  assert.match(share, /if \(deviceKey\(REMINDER_KEY\)\) write\(\);/);
  assert.match(share, /typeof Notification !== "undefined"/);
});

test("H7 safety-card API tells the client when to retry", () => {
  const route = read("src/app/api/shonket/safety-cards/route.ts");
  assert.match(route, /Retry-After", "5"/);
});

test("H8/M6 history aggregates invalidate on delete; inverted range is explained", () => {
  const history = read(`${S}LookingBack.tsx`);
  assert.match(history, /invalidatedBefore\.current = loadSeq\.current/);
  assert.match(history, /detail\?\.cleared/);
  assert.match(history, /detail\?\.removedId/);
  assert.match(history, /rangeInvalid/);
  assert.match(history, /The From date is after the To date, so this filter was not applied/);
});
