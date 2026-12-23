import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const { orderedTopicGroups, topicContent } = await import("../../src/features/shonket/topic-content.ts");
const read = path => readFileSync(path, "utf8");

test("mental-health crisis group comes first; other topics keep source order", () => {
  assert.deepEqual(orderedTopicGroups("perinatal-mental-health").map(g => g.id), ["soon", "feelings"]);
  assert.deepEqual(orderedTopicGroups("pregnancy").map(g => g.id),
    topicContent.pregnancy.groups.map(g => g.id));
  const detail = read("src/features/shonket/WarningDetail.tsx");
  assert.match(detail, /orderedTopicGroups\(slug\)/);
  assert.match(detail, /tel:16263/);
  // Call block renders before the header for the mental topic.
  assert.ok(detail.indexOf("{mental && callBlock}") < detail.indexOf("<header>"));
  // Real WHO groups render; the placeholder is only for unknown slugs.
  assert.match(detail, /groups\.map\(group/);
  assert.match(detail, /copy\.detail\.notReviewed/);
});

test("public ask-a-person links label sign-in and preserve the destination", () => {
  for (const file of ["WarningDetail.tsx", "WarningSigns.tsx", "SafetyHome.tsx"]) {
    const src = read(`src/features/shonket/${file}`);
    assert.match(src, /\/sign-in\?next=\/app\/care\/new/, file);
    assert.match(src, /sign-in needed/i, file);
    assert.doesNotMatch(src, /next=\/app"/, file);
  }
});

test("status timeline ticks only from recorded events; failure is unknown with retry", () => {
  const src = read("src/features/shonket/care/CareRequests.tsx");
  assert.doesNotMatch(src, /events\.length === 0 && RANK/);
  assert.match(src, /const done = reached\(s\.status\)/);
  assert.match(src, /eventsState === "failed"/);
  assert.match(src, /unknown, not none/);
  assert.doesNotMatch(src, /detail \? \(detail\.grants\.length \? bnDigits/);
  // Exact shared records: titles + fields + expiry, not count only.
  assert.match(src, /recordNames\[grant\.record\.type\]/);
  assert.match(src, /grant\.record\.fields\.map/);
  // Legacy 30-day permission disclosed plainly.
  assert.match(src, /30 days from sending/);
  // No raw UUID shown to the mother.
  assert.doesNotMatch(src, /\{item\.id\}<\/p>/);
  assert.match(src, /shortRef\(item\.id\)/);
});

test("stop/close confirm first and verify the server result; replies cannot double-send", () => {
  const care = read("src/features/shonket/care/CareRequests.tsx");
  assert.match(care, /confirming === item\.id/);
  assert.match(care, /parsed\.data\.consent\?\.revokedAt/);
  assert.match(care, /sendGuard\.current/);
  assert.match(care, /sendKey\.current = \{ key: crypto\.randomUUID\(\), text: draft \}/);
  assert.match(care, /disabled=\{!text\.trim\(\) \|\| busy === "send"\}/);
  const inbox = read("src/features/shonket/care/ProviderInbox.tsx");
  assert.match(inbox, /sendGuard\.current/);
  assert.match(inbox, /drafts\.current\[row\.id\]/);
  assert.match(inbox, /disabled=\{!reply\.trim\(\) \|\| busy === "send"\}/);
  const cards = read("src/features/shonket/SupporterSafetyCards.tsx");
  assert.match(cards, /confirmingStop === card\.connectionId/);
  assert.match(cards, /body\?\.verified !== true/);
});

test("provider queue: no auto-select, no body in list, summary stripped server-side", () => {
  const inbox = read("src/features/shonket/care/ProviderInbox.tsx");
  assert.doesNotMatch(inbox, /\?\? list\[0\]/);
  assert.doesNotMatch(inbox, /<small>\{r\.message\}<\/small>/);
  assert.match(inbox, /openedBodies\[current\.id\]/);
  const handlers = read("src/lib/care/handlers.ts");
  assert.match(handlers, /summaryOnly/);
  assert.match(handlers, /providerMode: "simulated"/);
  assert.match(handlers, /mvp_shonket_my_requests_page/);
  assert.match(handlers, /mvp_shonket_provider_requests_page/);
});

test("rate limit is a real 429 when present and honestly absent before migration", () => {
  const handlers = read("src/lib/care/handlers.ts");
  assert.match(handlers, /mvp_shonket_rate_limit/);
  assert.match(handlers, /429/);
  assert.match(handlers, /rate limit unavailable; allowing existing flow/);
  assert.match(handlers, /অল্প সময়ে অনেক অনুরোধ হয়েছে/);
  const migration = read("supabase/migrations/20261224060000_shonket_qa_fix.sql");
  assert.match(migration, /create table if not exists prohor_care\.rate_limit_events/);
  assert.match(migration, /callback_phone/);
  assert.match(migration, /shonket_summary_dto/);
  assert.match(migration, /revoked_at/);
  assert.match(migration, /owner runs this himself/);
});

test("consent records are verified server-side against the mother's own records", () => {
  const handlers = read("src/lib/care/handlers.ts");
  assert.match(handlers, /verifyRecords/);
  assert.match(handlers, /mvp_care_shareable_records/);
  assert.match(handlers, /could not be verified as yours/);
  const cards = read("src/app/api/shonket/safety-cards/route.ts");
  assert.match(cards, /verified: true/);
  assert.match(cards, /Read back before claiming success/);
});

test("50-row cap is stated, load-more exists, notification absence is honest", () => {
  const care = read("src/features/shonket/care/CareRequests.tsx");
  assert.match(care, /latest 50/);
  assert.match(care, /Show older requests/);
  assert.match(care, /No SMS or phone notification is connected/);
  assert.match(care, /Search looks only in what is loaded/);
  const data = read("src/features/shonket/care/care-data.ts");
  assert.match(data, /loadMoreMyRequests/);
  assert.match(data, /legacyPagingUnavailable/);
});
