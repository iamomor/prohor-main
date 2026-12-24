// Doctor onboarding: application validation, status derivation, admin
// allowlist, review rules, and the migration/API contract that puts an
// approved doctor into a mother's Bondhon recipient list.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";
import { test } from "node:test";

const load = async path => import("data:text/javascript," +
  encodeURIComponent(stripTypeScriptTypes(readFileSync(new URL(path, import.meta.url), "utf8"))));
const logic = await load("../../src/app/api/doctor-onboarding/logic.ts");
const read = path => readFileSync(new URL(path, import.meta.url), "utf8");
const migration = read("../../supabase/migrations/20261224100000_doctor_onboarding.sql");
const component = read("../../src/features/bondhon/DoctorOnboarding.tsx");

const valid = {
  fullName: "Dr Ayesha Rahman", qualification: "MBBS, FCPS", specialty: "Obstetrics",
  organization: "Dhaka Medical College Hospital", licenseAuthority: "BMDC",
  registrationNumber: "A-12345", serviceArea: "Dhaka", phone: "+880 1700-000000",
  statement: "Ten years of maternal care.",
};

test("a complete credential application validates and trims", () => {
  const parsed = logic.validateDoctorApplication({ ...valid, fullName: "  Dr Ayesha Rahman  " });
  assert.equal(parsed.ok, true);
  assert.equal(parsed.value.fullName, "Dr Ayesha Rahman");
  assert.equal(parsed.value.registrationNumber, "A-12345");
});

test("missing licence fields and malformed values are named per field", () => {
  const parsed = logic.validateDoctorApplication({
    ...valid, qualification: "", licenseAuthority: " ", registrationNumber: "!!!",
    phone: "call me", statement: "x".repeat(1001), specialty: 42,
  });
  assert.equal(parsed.ok, false);
  assert.equal(parsed.errors.qualification, "required");
  assert.equal(parsed.errors.licenseAuthority, "required");
  assert.equal(parsed.errors.registrationNumber, "invalid");
  assert.equal(parsed.errors.phone, "invalid");
  assert.equal(parsed.errors.statement, "too_long");
  assert.equal(parsed.errors.specialty, "invalid");
  assert.equal(logic.validateDoctorApplication(null).ok, false);
  assert.equal(logic.validateDoctorApplication("doctor").ok, false);
});

test("optional fields may stay empty; required ones may not", () => {
  const parsed = logic.validateDoctorApplication({
    ...valid, specialty: "", serviceArea: "", phone: "", statement: "",
  });
  assert.equal(parsed.ok, true);
  for (const field of ["fullName", "qualification", "organization", "licenseAuthority", "registrationNumber"])
    assert.equal(logic.validateDoctorApplication({ ...valid, [field]: "" }).errors[field], "required", field);
});

test("status derivation: rejected needs a reason, CHW-only is not a doctor application", () => {
  assert.equal(logic.deriveDoctorStatus(null), "none");
  assert.equal(logic.deriveDoctorStatus({ status: "pending", kinds: ["doctor"] }), "pending");
  assert.equal(logic.deriveDoctorStatus({ status: "approved", kinds: ["doctor", "chw"] }), "approved");
  assert.equal(logic.deriveDoctorStatus({ status: "revoked", rejectionReason: "Licence not verified", kinds: ["doctor"] }), "rejected");
  assert.equal(logic.deriveDoctorStatus({ status: "revoked", rejectionReason: null, kinds: ["doctor"] }), "revoked");
  assert.equal(logic.deriveDoctorStatus({ status: "approved", kinds: ["chw"] }), "none");
  assert.equal(logic.canApply("approved"), false);
  for (const status of ["none", "pending", "rejected", "revoked"]) assert.equal(logic.canApply(status), true);
});

test("only a registered admin reviews, never their own, only while pending", () => {
  const base = { isAdmin: true, actorId: "admin-1", applicantId: "doc-1", status: "pending" };
  assert.equal(logic.canReview(base), true);
  assert.equal(logic.canReview({ ...base, isAdmin: false }), false);
  assert.equal(logic.canReview({ ...base, applicantId: "admin-1" }), false);
  assert.equal(logic.canReview({ ...base, status: "approved" }), false);
  assert.equal(logic.canReview({ ...base, status: "rejected" }), false);
});

test("rejection requires a readable reason; approval carries none", () => {
  const userId = "123e4567-e89b-12d3-a456-426614174000";
  assert.deepEqual(logic.validateReview({ userId, decision: "approve", reason: "ignored" }),
    { ok: true, value: { userId, decision: "approve", reason: "" } });
  assert.equal(logic.validateReview({ userId, decision: "reject", reason: " " }).error, "reason_required");
  assert.equal(logic.validateReview({ userId, decision: "reject", reason: "x".repeat(501) }).error, "reason_too_long");
  assert.equal(logic.validateReview({ userId: "not-a-uuid", decision: "approve" }).ok, false);
  assert.equal(logic.validateReview({ userId, decision: "maybe" }).ok, false);
  assert.equal(logic.validateReview({ userId, decision: "reject", reason: "Licence number not found" }).ok, true);
});

test("ADMIN_EMAILS parsing is case-insensitive and never matches empty", () => {
  assert.deepEqual(logic.parseAdminEmails(" Owner@Example.com, second@example.com;owner@example.com "),
    ["owner@example.com", "second@example.com"]);
  assert.deepEqual(logic.parseAdminEmails(undefined), []);
  assert.equal(logic.isAdminEmail("OWNER@example.com", "owner@example.com"), true);
  assert.equal(logic.isAdminEmail("doctor@example.com", "owner@example.com"), false);
  assert.equal(logic.isAdminEmail("", ""), false);
  assert.equal(logic.isAdminEmail(null, "owner@example.com"), false);
});

test("queue filter defaults to pending and rejects unknown filters", () => {
  assert.equal(logic.parseQueueFilter(null), "pending");
  assert.equal(logic.parseQueueFilter("rejected"), "rejected");
  assert.equal(logic.parseQueueFilter("everyone"), null);
});

test("status copy is honest in both languages: pending cannot receive, approved can", () => {
  assert.match(logic.doctorStatusCopy("pending", "en").body, /cannot receive/);
  assert.match(logic.doctorStatusCopy("approved", "en").body, /choose you in Bondhon/);
  assert.match(logic.doctorStatusCopy("rejected", "en").body, /reason is shown/);
  for (const status of ["none", "pending", "approved", "rejected", "revoked"]) {
    assert.ok(logic.doctorStatusCopy(status, "bn").title.length > 0, status);
    assert.ok(logic.doctorStatusCopy(status, "en").body.length > 0, status);
  }
});

test("migration is additive, admin-gated, and assigns the provider role on approval", () => {
  assert.doesNotMatch(migration, /drop table|delete from|truncate/i);
  assert.match(migration, /create table if not exists public\.prohor_admins/);
  assert.match(migration, /force row level security/);
  assert.match(migration, /provider_applications_self_or_admin_read/);
  assert.match(migration, /account_role_memberships_self_or_admin_read/);
  // Apply only ever creates pending; approval flips both rows the existing
  // sync trigger watches, which is what creates the recipient-list entry.
  assert.match(migration, /'pending', 'simulated'/);
  assert.match(migration, /update public\.provider_applications set status = 'approved'/);
  assert.match(migration, /values \(p_user, 'provider', 'approved'/);
  assert.match(migration, /role = case when role = 'member' then 'provider'/);
  // Rejection keeps its reason; self-review and non-admin review are refused.
  assert.match(migration, /rejection_reason = btrim\(p_reason\)/);
  assert.match(migration, /p_user = actor/);
  assert.equal((migration.match(/if not public\.prohor_is_admin\(\)/g) ?? []).length, 2);
  // Browser cannot call the DTO helper or write tables directly.
  assert.match(migration, /revoke all on function %s from public, anon, authenticated, service_role/);
  assert.doesNotMatch(migration, /grant (insert|update|delete) on public\.(provider_applications|prohor_admins)/);
  // Owner bootstrap is documented in the migration itself.
  assert.match(migration, /insert into public\.prohor_admins\(user_id, note\)/);
  assert.match(migration, /ADMIN_EMAILS/);
});

test("approved onboarded doctors reach the existing recipient list; demo doctors stay", () => {
  // Existing pieces this round relies on, unchanged: the sync trigger creates
  // provider_approvals from approved membership+application, and the
  // recipient RPC lists every such provider (no demo-only email filter).
  const sync = read("../../supabase/migrations/20261118050000_care_account_roles.sql");
  assert.match(sync, /create trigger care_provider_application/);
  assert.match(sync, /insert into prohor_care\.provider_approvals/);
  const recipients = read("../../supabase/migrations/20261218193000_shonket_chw_record_access.sql");
  assert.match(recipients, /create or replace function public\.mvp_care_recipients/);
  assert.doesNotMatch(recipients, /@prohor\.demo/);
  assert.match(recipients, /'canReceiveRecords','doctor'=any\(app\.kinds\)/);
});

test("API routes gate identity/origin and report a missing migration honestly", () => {
  const server = read("../../src/app/api/doctor-onboarding/server.ts");
  assert.match(server, /sameOriginPost/);
  assert.match(server, /migration_pending/);
  assert.match(server, /ADMIN_EMAILS/);
  const queue = read("../../src/app/api/doctor-onboarding/queue/route.ts");
  assert.match(queue, /admin_not_registered/);
  const review = read("../../src/app/api/doctor-onboarding/review/route.ts");
  assert.match(review, /cannot review your own application/);
});

test("panel covers apply, status, rejection reason and the admin queue in BN/EN", () => {
  for (const key of ["fullName", "qualification", "licenseAuthority", "registrationNumber", "organization"])
    assert.match(component, new RegExp(`key: "${key}"`), key);
  assert.match(component, /rejectionReason/);
  assert.match(component, /\/api\/doctor-onboarding\/queue/);
  assert.match(component, /\/api\/doctor-onboarding\/review/);
  assert.match(component, /ডাক্তার হিসেবে যোগ দিন/);
  assert.match(component, /styles\.panel/);
  assert.match(component, /pro-btn pro-btn-primary/);
});

test("wiring is exactly the two account pages", () => {
  assert.match(read("../../src/app/account/page.tsx"), /<DoctorOnboarding \/>/);
  assert.match(read("../../src/app/app/account/page.tsx"), /<DoctorOnboarding \/>/);
});
