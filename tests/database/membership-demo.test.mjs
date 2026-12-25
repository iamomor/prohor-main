import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { resolveMembership } from "../../src/lib/membership/entitlements.ts";
import { asMembershipUser, createMembershipDatabase } from "./membership-fixtures.mjs";

let db, ids;

function asUser(user, operation, role = "authenticated") {
  return asMembershipUser(db, ids[user], operation, role);
}

function rpc(user, audience, operation = "read", plan = null, confirmed = false, role) {
  return asUser(user, async tx => (await tx.query(
    "select public.prohor_membership($1,$2,$3,$4) as value", [audience, operation, plan, confirmed],
  )).rows[0].value, role);
}

before(async () => {
  ({ db, ids } = await createMembershipDatabase({
    mother: { enrolled: true }, other: {}, expired: { enrolled: true },
    doctor: { role: "provider", enrolled: true }, pending: { role: "provider", approved: false, enrolled: true },
  }));
});

after(async () => { await db?.close(); });

test("membership migration has a locked definer and restricted grants", async () => {
  const { rows: [fn] } = await db.query(`select prosecdef, proconfig, pg_get_userbyid(proowner) as owner,
    has_function_privilege('authenticated', oid, 'execute') as auth_exec,
    has_function_privilege('anon', oid, 'execute') as anon_exec,
    has_function_privilege('service_role', oid, 'execute') as service_exec
    from pg_proc where oid='public.prohor_membership(text,text,text,boolean)'::regprocedure`);
  assert.ok(fn.prosecdef && fn.auth_exec);
  assert.deepEqual(fn.proconfig, ['search_path=""']);
  assert.ok(!fn.anon_exec && !fn.service_exec && !["authenticated", "anon", "service_role"].includes(fn.owner));
  const { rows } = await db.query(`select relrowsecurity, has_table_privilege('authenticated', oid, 'select,insert,update,delete') as client
    from pg_class where oid in ('public.membership_demo_accounts'::regclass, 'public.account_demo_memberships'::regclass)`);
  assert.equal(rows.length, 2);
  assert.ok(rows.every(row => row.relrowsecurity && !row.client));
});

test("demo is owner scoped and role checked, with no allowlist gate", async () => {
  await assert.rejects(rpc("missing", "mother", "activate", "mother_plus", true, "anon"), { code: "42501" });
  // "other" is an approved mother who was never enrolled: open demo allows her.
  assert.equal((await rpc("other", "mother", "activate", "mother_plus", true)).record.planId, "mother_plus");
  await rpc("other", "mother", "downgrade");
  await assert.rejects(rpc("mother", "doctor", "activate", "doctor_pro", true), { code: "42501" });
  await assert.rejects(rpc("pending", "doctor", "activate", "doctor_pro", true), { code: "42501" });
  await assert.rejects(rpc("mother", "mother", "activate", "mother_plus", false), { code: "22023" });
  await assert.rejects(rpc("mother", "mother", "activate", "doctor_pro", true), { code: "22023" });
  await assert.rejects(rpc("mother", "mother", "paid", "mother_plus", true), { code: "22023" });
  await assert.rejects(asUser("other", tx => tx.query("select * from public.account_demo_memberships")), { code: "42501" });
  await assert.rejects(asUser("mother", tx => tx.query("update public.account_demo_memberships set expires_at=now()+interval '7 days'")), { code: "42501" });
  await assert.rejects(asUser("other", tx => tx.query("insert into public.membership_demo_accounts values ($1)", [ids.other])), { code: "42501" });
});

test("24-hour demo is persisted, idempotent, switchable, re-triable after downgrade, records preserved", async () => {
  const record = await asUser("mother", async tx => (await tx.query(
    "insert into public.pregnancy_records(label) values ('Synthetic membership QA') returning id",
  )).rows[0].id);
  const [first, repeat] = await Promise.all([rpc("mother", "mother", "activate", "care_pass", true), rpc("mother", "mother", "activate", "care_pass", true)]);
  assert.deepEqual(repeat.record, first.record);
  assert.equal(Date.parse(first.record.expiresAt) - Date.parse(first.record.startsAt), 86_400_000);
  assert.equal(resolveMembership("mother", await rpc("mother", "mother")).entitlement, "mother-premium");
  assert.equal((await rpc("other", "mother", "downgrade")).record.status, "ended");
  assert.equal((await rpc("mother", "mother")).record.status, "active");
  assert.equal((await rpc("mother", "mother", "activate", "motherhood_pass", true)).record.planId, "motherhood_pass");
  assert.equal(resolveMembership("mother", await rpc("mother", "mother", "downgrade")).planId, "mother_free");
  assert.equal((await rpc("mother", "mother", "downgrade")).record.status, "ended");
  // Return to Free is not the end: she can try the demo again.
  assert.equal((await rpc("mother", "mother", "activate", "care_pass", true)).record.status, "active");
  await rpc("mother", "mother", "downgrade");
  assert.equal(await asUser("mother", async tx => (await tx.query("select id from public.pregnancy_records where id=$1", [record])).rows[0]?.id), record);
  assert.equal(await asUser("doctor", async tx => (await tx.query("select id from public.pregnancy_records where id=$1", [record])).rows.length), 0);
});

test("database time enforces expiry and approved doctors retain their original authorization scope", async () => {
  await db.query(`insert into public.account_demo_memberships(user_id,audience,plan_id,starts_at,expires_at)
      values ($1,'mother','mother_plus',now()-interval '25 hours',now()-interval '1 hour')`, [ids.expired]);
  assert.equal(resolveMembership("mother", await rpc("expired", "mother")).status, "expired");
  assert.equal((await rpc("expired", "mother", "activate", "mother_plus", true)).record.status, "active");
  const original = (await db.query("select status,kinds from public.provider_applications where user_id=$1", [ids.doctor])).rows[0];
  const result = await rpc("doctor", "doctor", "activate", "doctor_pro", true);
  assert.equal(resolveMembership("doctor", result).entitlement, "doctor-admin");
  assert.deepEqual((await db.query("select status,kinds from public.provider_applications where user_id=$1", [ids.doctor])).rows[0], original);
  const locked = await asUser("doctor", tx => tx.query("select * from public.pregnancy_records"));
  assert.equal(locked.rows.length, 0);
  await db.query("update prohor_care.provider_approvals set revoked_at=now() where user_id=$1", [ids.doctor]);
  await assert.rejects(rpc("doctor", "doctor"), { code: "42501" });
});
