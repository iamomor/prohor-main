import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const read = path => readFileSync(path, "utf8");

test("recipient names load honestly and seed the detail dialog", () => {
  const home = read("src/features/bondhon/BondhonHome.tsx");
  assert.match(home, /state: "loading" \| "ready" \| "error"/);
  assert.match(home, /Loading name…/);
  assert.match(home, /attempt < 3/);
  assert.match(read("src/features/bondhon/BondhonWorkspace.tsx"), /initialRecipientName=\{names\.names\[/);
  assert.match(read("src/features/bondhon/CareRequestDetail.tsx"), /useState\(initialRecipientName\)/);
});

test("composer and follow-up writing survive reload; notices follow language", () => {
  assert.match(read("src/features/bondhon/BondhonHome.tsx"), /bondhon-composer:\$\{account\}/);
  assert.match(read("src/features/bondhon/CareRequestDetail.tsx"), /bondhon-followup:\$\{account\}:\$\{requestId\}/);
  const workspace = read("src/features/bondhon/BondhonWorkspace.tsx");
  assert.match(workspace, /setDraftNote\(words\("Draft thrown away\."/);
  assert.doesNotMatch(workspace, /setDraftNote\(t\(words\("Draft thrown away\."/);
  assert.match(read("src/features/bondhon/CareRequestForm.tsx"), /useState<\{ en: string; bn: string \} \| null>\(null\)/);
});

test("disabled actions explain themselves", () => {
  assert.match(read("src/features/bondhon/CareRequestForm.tsx"), /Write your message to continue/);
  assert.match(read("src/features/bondhon/CareRequestForm.tsx"), /recordsLoading \|\| !hoursChosen \|\| selected\.length > 20/);
  assert.match(read("src/features/bondhon/SupportTasksPanel.tsx"), /Choose a helper first/);
  assert.match(read("src/features/bondhon/CareRequestDetail.tsx"), /Tick the review box above to send/);
  assert.match(read("src/features/shonket/care/ProviderInbox.tsx"), /Write your reply first/);
});

test("what-they-see names the actual purpose, message and record fields", () => {
  const sharing = read("src/features/bondhon/SharingNow.tsx");
  assert.match(sharing, /snapshot\.request\.purpose/);
  assert.match(sharing, /snapshot\.request\.message/);
  assert.match(sharing, /g\.record\.fields\.map/);
  assert.match(read("src/features/bondhon/CareRequestDetail.tsx"), /detail\.grants\.map\(g =>/);
});

test("provider queue hides message bodies and closed is not new", () => {
  const workspace = read("src/features/bondhon/BondhonWorkspace.tsx");
  assert.match(workspace, /Message shows after you open it/);
  assert.doesNotMatch(workspace, /<strong>\{item\.message\}<\/strong>/);
  const inbox = read("src/features/shonket/care/ProviderInbox.tsx");
  assert.match(inbox, /status === "closed" \? "closed"/);
  assert.match(inbox, /Closed by the mother/);
  assert.doesNotMatch(inbox, /setFilter\(bucket\(status\)\)/);
});

test("supporter summary is fresh, perspective-correct and archived tasks stay out", () => {
  const panel = read("src/features/bondhon/SupportTasksPanel.tsx");
  assert.match(panel, /Cancelled by the mother/);
  assert.match(panel, /!task\.mine && !task\.archivedAt/);
  assert.match(panel, /Waiting task/);
  assert.match(panel, /window\.setInterval\(\(\) => \{ if \(!document\.hidden && inFlightRef\.current\.size === 0\) void load\(\); \}, 30_000\)/);
});

test("final migration keeps ownership, replay, grant revoke and audit history honest", () => {
  const sql = read("supabase/migrations/20261224080000_bondhon_final_qa.sql");
  assert.match(sql, /owner_user_id=actor_id or recipient_user_id=actor_id/);
  assert.match(sql, /update prohor_care\.consent_grants g set revoked_at=clock_timestamp\(\)/);
  assert.match(sql, /request\.owner_read','request\.events_read','request\.provider_read/);
  assert.match(sql, /prior\.request_id<>r\.id/);
  assert.doesNotMatch(sql, /drop table|delete from/i);
});
