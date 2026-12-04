// Bondhon role presets: each role sees exactly its fields and never private items.
import test from "node:test";
import assert from "node:assert/strict";
import { loadTs } from "../../src/features/voice/load-ts.mjs";

const r = await loadTs(new URL("../../src/features/bondhon/roles.ts", import.meta.url));

test("the driver sees the facility and transport, never reports, and cannot reply", () => {
  const d = r.describeRole("driver", "en");
  assert.deepEqual(d.sees, ["where you plan to give birth", "the transport plan"]);
  assert.match(d.summary, /cannot reply/);
  assert.ok(d.never.includes("your reports and records"));
});

test("no role ever includes diary, chats, reports or letters; the health worker starts empty", () => {
  for (const id of r.roleIds) {
    for (const f of r.roles[id].fields) assert.doesNotMatch(f, /diary|chat|barta|report|record|letter/i);
    assert.ok(r.roles[id].defaultDays > 0 && r.roles[id].defaultDays <= 60);
  }
  assert.equal(r.roles.health_worker.fields.length, 0);
  assert.match(r.describeRole("health_worker", "bn").summary, /আপনি যা বাছবেন শুধু তা/);
});
