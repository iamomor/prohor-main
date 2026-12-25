import assert from "node:assert/strict";
import test from "node:test";
import { membershipAction, resolveMembership } from "../../src/lib/membership/entitlements.ts";
import { demoPlan } from "../../src/lib/membership/catalog.ts";

const base = { allowed: true, demoHours: 24, observedAt: "2026-12-25T12:00:00Z", record: null };
const active = { planId: "mother_plus", status: "active", startsAt: "2026-12-25T00:00:00Z", expiresAt: "2026-12-26T00:00:00Z" };

test("all six plans resolve to the four effective groups", () => {
  for (const id of ["mother_plus", "care_pass", "motherhood_pass"]) {
    const result = resolveMembership("mother", { ...base, record: { ...active, planId: id } });
    assert.equal(result.planId, id);
    assert.equal(result.entitlement, "mother-premium");
  }
  assert.equal(resolveMembership("doctor", { ...base, record: { ...active, planId: "doctor_pro" } }).entitlement, "doctor-admin");
  assert.equal(resolveMembership("doctor", base).planId, "doctor_free");
  assert.equal(resolveMembership("mother", base).planId, "mother_free");
});

test("expiry at the boundary, future start, ended demo or mismatched plan resolve to Free and can re-try", () => {
  const invalid = [
    { ...base, observedAt: active.expiresAt, record: active },
    { ...base, record: { ...active, status: "ended" } },
    { ...base, record: { ...active, planId: "doctor_pro" } },
    { ...base, record: { ...active, planId: "invalid" } },
    { ...base, record: { ...active, startsAt: "2026-12-25T13:00:00Z" } },
  ];
  for (const value of invalid) {
    const result = resolveMembership("mother", value);
    assert.equal(result.entitlement, "mother-essential");
    assert.equal(result.demo, false);
    assert.equal(result.canActivate, true);
  }
  // No allowlist: an active record resolves even if a legacy snapshot
  // still reports allowed=false, and a fresh account can activate.
  assert.equal(resolveMembership("mother", { ...base, allowed: false, record: active }).entitlement, "mother-premium");
  assert.equal(resolveMembership("mother", { ...base, allowed: false }).canActivate, true);
  assert.equal(resolveMembership("mother", { ...base, record: active }).canActivate, false);
  assert.equal(demoPlan("invalid"), undefined);
});

test("browser requests may confirm a demo, without choosing account, price, payment or expiry", () => {
  const request = { action: "activate", audience: "mother", planId: "care_pass", confirmed: true };
  assert.ok(membershipAction.safeParse(request).success);
  for (const extra of [{ expiresAt: active.expiresAt }, { price: 0 }, { userId: "other" }, { status: "paid" }, { confirmed: false }, { action: "paid" }])
    assert.equal(membershipAction.safeParse({ ...request, ...extra }).success, false);
});
