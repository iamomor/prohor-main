import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { before, after, test } from "node:test";
import { asMembershipUser, createMembershipDatabase } from "./membership-fixtures.mjs";
import { templateAction } from "../../src/features/provider/doctor-templates.ts";

const sample = { title: "Clinic hours", category: "availability", content: "Please call the clinic for opening hours. <script>plain text</script>" };
let db, ids;
const as = (name, fn, role) => asMembershipUser(db, ids[name], fn, role);
const rpc = (name, action, id = null, revision = null, fields = {}, role) => as(name, async tx =>
  (await tx.query("select public.prohor_doctor_templates($1,$2,$3,$4,$5,$6) as result",
    [action, id, revision, fields.title ?? null, fields.category ?? null, fields.content ?? null])).rows[0].result, role);
const activate = (name, audience, plan) => as(name, tx =>
  tx.query("select public.prohor_membership($1,'activate',$2,true)", [audience, plan]));

before(async () => {
  ({ db, ids } = await createMembershipDatabase({
    doctor: { role: "provider", enrolled: true }, free: { role: "provider" },
    other: { role: "provider", enrolled: true }, expired: { role: "provider", enrolled: true },
    pending: { role: "provider", approved: false, enrolled: true }, mother: { enrolled: true },
  }, "20261225063000_doctor_templates.sql"));
});
after(async () => { await db?.close(); });

test("active Doctor Pro is required for premium operations and workspace access is independent", async () => {
  assert.deepEqual((await rpc("free", "list")).rows, []);
  await assert.rejects(rpc("free", "create", randomUUID(), null, sample), { code: "PT403" });
  await assert.rejects(rpc("pending", "list"), { code: "42501" });
  await activate("mother", "mother", "mother_plus");
  await assert.rejects(rpc("mother", "create", randomUUID(), null, sample), { code: "42501" });
  await assert.rejects(rpc("missing", "list", null, null, {}, "anon"), { code: "42501" });
  assert.equal(templateAction.safeParse({ action: "create", id: randomUUID(), ...sample, owner_id: ids.other }).success, false);
  assert.equal(templateAction.safeParse({ action: "create", id: randomUUID(), ...sample, premium: true }).success, false);
  assert.equal(templateAction.safeParse({ action: "create", id: randomUUID(), ...sample }).success, true);
  for (const role of ["authenticated", "service_role", "anon"]) {
    await assert.rejects(as("free", tx => tx.query("select * from public.doctor_templates"), role), { code: "42501" });
    await assert.rejects(as("free", tx => tx.query("delete from public.doctor_templates"), role), { code: "42501" });
  }
});

test("creation retries, edits, copy, and isolation preserve owner scope and require revisions", async () => {
  await activate("doctor", "doctor", "doctor_pro");
  await activate("other", "doctor", "doctor_pro");
  const consentBefore = (await db.query("select count(*) from prohor_care.consent_grants")).rows;
  const before = (await rpc("doctor", "list")).membership.record.expiresAt;
  const id = randomUUID();
  const [first, retry] = await Promise.all([rpc("doctor", "create", id, null, sample), rpc("doctor", "create", id, null, sample)]);
  assert.deepEqual(first, retry);
  assert.equal(first.revision, 1);
  assert.deepEqual((await rpc("doctor", "list")).rows, [first]);
  assert.deepEqual((await rpc("other", "list")).rows, []);
  for (const action of ["copy", "delete", "edit"])
    await assert.rejects(rpc("other", action, id, 1, action === "edit" ? sample : {}), { code: "P0002" });

  const results = await Promise.allSettled(["Updated", "Also updated"].map(title =>
    rpc("doctor", "edit", id, 1, { ...sample, title })));
  assert.equal(results.filter(result => result.status === "fulfilled").length, 1);
  assert.equal(results.find(result => result.status === "rejected").reason.code, "PT409");
  const copy = await rpc("doctor", "copy", id, 2);
  assert.equal(copy.content, sample.content);
  assert.equal(copy.revision, 2);
  assert.equal((await rpc("doctor", "list")).membership.record.expiresAt, before);
  assert.deepEqual((await db.query("select count(*) from prohor_care.consent_grants")).rows, consentBefore);
  await db.query("update prohor_care.provider_approvals set revoked_at=now() where user_id=$1", [ids.doctor]);
  await assert.rejects(rpc("doctor", "list"), { code: "42501" });
  await assert.rejects(rpc("doctor", "copy", id, 2), { code: "42501" });
});

test("expiry preserves listing and delete while blocking create, edit, and copy", async () => {
  await activate("expired", "doctor", "doctor_pro");
  const id = randomUUID();
  await rpc("expired", "create", id, null, sample);
  await db.query(`update public.account_demo_memberships set starts_at=now()-interval '25 hours',
    expires_at=now()-interval '1 hour' where user_id=$1`, [ids.expired]);
  assert.equal((await rpc("expired", "list")).rows[0].content, sample.content);
  for (const action of ["create", "edit", "copy"])
    await assert.rejects(rpc("expired", action, action === "create" ? randomUUID() : id, action === "create" ? null : 1,
      action === "copy" ? {} : sample), { code: "PT403" });
  assert.equal(await rpc("expired", "delete", id, 1), null);
  assert.deepEqual((await rpc("expired", "list")).rows, []);
});

test("RPC rejects invalid category, empty text, and oversized fields", async () => {
  for (const fields of [{ category: "clinical" }, { title: "x".repeat(81) }, { content: "x".repeat(1201) }, { content: "\n\t" }])
    await assert.rejects(rpc("other", "create", randomUUID(), null, { ...sample, ...fields }), { code: "22023" });
  const row = await rpc("other", "create", randomUUID(), null, { ...sample, title: "x".repeat(80), content: "x".repeat(1200) });
  // Existing care approvals must be removed before the synthetic auth owner.
  await db.query("delete from prohor_care.provider_approvals where user_id=$1", [ids.other]);
  await db.query("delete from auth.users where id=$1", [ids.other]);
  assert.deepEqual((await db.query("select id from public.doctor_templates where id=$1", [row.id])).rows, []);
});
