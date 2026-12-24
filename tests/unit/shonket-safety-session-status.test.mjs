import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const read = path => readFileSync(path, "utf8");

test("safety-card repair migration is idempotent and membership-based", () => {
  const sql = read("supabase/migrations/20261224080000_shonket_safety_card_fix.sql");
  assert.match(sql, /owner runs/);
  assert.match(sql, /create table if not exists public\.shonket_supporter_safety_cards/);
  assert.match(sql, /add column if not exists revoked_at/);
  assert.match(sql, /add column if not exists updated_at/);
  assert.match(sql, /safety_card_shared','safety_card_withdrawn'/);
  // Approved membership per side, not only the active workspace role.
  assert.match(sql, /role='mother' and status='approved'/);
  assert.match(sql, /role='supporter' and status='approved'/);
  assert.doesNotMatch(sql, /active_role not in/);
  assert.match(sql, /coalesce\(p\.display_name,''\)/);
  assert.match(sql, /'emergency_contact'=any\(c\.scopes\)/);
  assert.match(sql, /alter function public\.prohor_shonket_safety_cards\(\) owner to postgres/);
  assert.match(sql, /grant execute on function public\.prohor_shonket_safety_cards\(\)/);
  assert.match(sql, /notify pgrst,'reload schema'/);
  // No regprocedure loop that can fail the whole part on an unrelated RPC.
  assert.doesNotMatch(sql, /::regprocedure/);
});

test("safety-card route logs the RPC code and read-back still verifies", () => {
  const route = read("src/app/api/shonket/safety-cards/route.ts");
  assert.match(route, /console\.error\("shonket safety-cards unavailable"/);
  assert.match(route, /verified: true/);
  const cards = read("src/features/shonket/SupporterSafetyCards.tsx");
  // Error/hidden tab never wipes the last confirmed list to empty.
  assert.doesNotMatch(cards, /setCards\(\[\]\)/);
  assert.match(cards, /sessionChanged/);
  assert.match(cards, /last confirmed list/);
});

test("provider inbox/queue keep the list on session failure, no false zero", () => {
  const inbox = read("src/features/shonket/care/ProviderInbox.tsx");
  assert.match(inbox, /failed && rows !== null/);
  assert.match(inbox, /failed && rows === null/);
  assert.match(inbox, /rows === null \? " · …"/);
  assert.match(inbox, /last confirmed list/);
  assert.match(inbox, /detailSession/);
  assert.doesNotMatch(inbox, /\(rows \?\? \[\]\)\.length\} loaded/);
  const queue = read("src/features/shonket/ProviderQueue.tsx");
  assert.doesNotMatch(queue, /catch \{ setItems\(\[\]\)/);
  assert.match(queue, /loadedOnce/);
  assert.match(queue, /sessionChanged && loadedOnce/);
});

test("status heading derives exactly from server status; delivered is not opened", () => {
  const status = read("src/features/shonket/RequestStatus.tsx");
  assert.match(status, /Delivered to the demo care queue — not yet acknowledged/);
  assert.match(status, /A provider acknowledged your request/);
  assert.match(status, /A provider replied to your request/);
  assert.doesNotMatch(status, /"[^"]*opened your message/);
  assert.doesNotMatch(status, /Request sent to the demo care queue/);
});
