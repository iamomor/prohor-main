import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { after, before, test } from "node:test";
import { asMembershipUser, createMembershipDatabase } from "./membership-fixtures.mjs";

let db, ids;
const session = (name, operation, role) => asMembershipUser(db, ids[name], operation, role);
const query = (name, sql, args, role) => session(name, async tx => (await tx.query(sql, args)).rows, role);
const invite = async (name, action, id = null, token = null, role) =>
  (await query(name, "select public.prohor_doctor_invitation($1,$2,$3) as result", [action, id, token], role))[0].result;
const create = async name => {
  const id = randomUUID();
  return { id, ...(await invite(name, "create", id)) };
};

before(async () => {
  ({ db, ids } = await createMembershipDatabase({
    mother: {}, other: {}, premium: { enrolled: true }, limited: {}, care: {},
    doctor: { role: "provider" }, pro: { role: "provider", enrolled: true },
    pending: { role: "provider", approved: false }, supporter: { role: "supporter" },
  }, "20261225062000_doctor_invitations.sql"));
});
after(async () => { await db?.close(); });

test("a Free mother creates an owner-scoped, one-time-disclosed seven-day link", async () => {
  const { id, token } = await create("mother");
  assert.match(token, /^[0-9a-f]{64}$/);
  const stored = (await db.query("select to_jsonb(i) as row from public.doctor_invitations i where id=$1", [id])).rows[0].row;
  assert.equal(stored.inviter_id, ids.mother);
  assert.equal(stored.token_hash.slice(2), createHash("sha256").update(token).digest("hex"));
  assert.ok(!JSON.stringify(stored).includes(token));
  assert.equal(Date.parse(stored.expires_at) - Date.parse(stored.created_at), 7 * 24 * 3600_000);
  const { invitations } = await invite("mother", "list");
  assert.equal(invitations[0].status, "pending");
  assert.deepEqual(Object.keys(invitations[0]).sort(), ["acceptedAt","createdAt","expiresAt","id","name","status","verification"]);
  assert.deepEqual(await invite("other", "list"), { invitations: [] });
  await assert.rejects(invite("other", "revoke", id), { code: "PT404" });
  await assert.rejects(invite("other", "continue", id), { code: "PT404" });
  await assert.rejects(invite("mother", "create", id), { code: "PT409" });
  await assert.rejects(invite("doctor", "create", randomUUID()), { code: "42501" });
  await assert.rejects(invite("mother", "create", randomUUID(), token), { code: "22023" });
  await assert.rejects(invite("missing", "accept", null, token, "anon"), { code: "42501" });
  await assert.rejects(invite("supporter", "accept", null, token), { code: "PT403" });
  await assert.rejects(invite("doctor", "accept", null, "invalid"), { code: "22023" });
  for (const role of ["anon","authenticated","service_role"]) {
    await assert.rejects(query("mother", "select * from public.doctor_invitations", [], role), { code: "42501" });
    await assert.rejects(query("mother", "update public.doctor_invitations set revoked_at=now()", [], role), { code: "42501" });
  }
});

test("pending and approved doctors accept without granting care permissions", async () => {
  await query("premium", "select public.prohor_membership('mother','activate','mother_plus',true)");
  await query("pro", "select public.prohor_membership('doctor','activate','doctor_pro',true)");
  const pending = await create("premium");
  assert.deepEqual(await invite("pending", "accept", null, pending.token), { accepted: true, verification: "pending" });
  await assert.rejects(invite("premium", "continue", pending.id), { code: "PT404" });
  await assert.rejects(query("pending", "select public.mvp_care_provider_requests()"), { code: "42501" });

  const match = await create("premium");
  const before = await db.query("select count(*) from prohor_care.consent_grants");
  const attempts = await Promise.allSettled(["doctor", "pro"].map(name => invite(name, "accept", null, match.token)));
  assert.equal(attempts.filter(result => result.status === "fulfilled").length, 1);
  const winner = attempts[0].status === "fulfilled" ? "doctor" : "pro";
  const loser = winner === "doctor" ? "pro" : "doctor";
  assert.deepEqual(await invite(winner, "accept", null, match.token), { accepted: true, verification: "verified" });
  await assert.rejects(invite(loser, "accept", null, match.token), { code: "PT404" });
  assert.deepEqual(await invite("premium", "continue", match.id), { recipient: ids[winner] });
  assert.deepEqual((await db.query("select count(*) from prohor_care.consent_grants")).rows, before.rows);
  await query("premium", "insert into public.pregnancy_records(label) values ('Synthetic privacy check')");
  assert.deepEqual(await query(winner, "select id from public.pregnancy_records"), []);
  const proMatch = await create("premium");
  assert.equal((await invite("pro", "accept", null, proMatch.token)).verification, "verified");
  await db.query("update prohor_care.provider_approvals set revoked_at=now() where user_id=$1", [ids.pro]);
  await assert.rejects(invite("premium", "continue", proMatch.id), { code: "PT404" });
  await assert.rejects(invite("pro", "accept", null, proMatch.token), { code: "PT403" });
});

test("expiry, revocation, and rate limit are enforced even when bypassing the web API", async () => {
  const expired = await create("limited");
  await db.query("update public.doctor_invitations set created_at=now()-interval '8 days',expires_at=now()-interval '1 hour' where id=$1", [expired.id]);
  await assert.rejects(invite("doctor", "accept", null, expired.token), { code: "PT404" });
  assert.equal((await invite("limited", "list")).invitations[0].status, "expired");
  const revoked = await create("limited");
  assert.deepEqual(await invite("limited", "revoke", revoked.id), { revoked: true });
  assert.deepEqual(await invite("limited", "revoke", revoked.id), { revoked: true });
  await assert.rejects(invite("doctor", "accept", null, revoked.token), { code: "PT404" });
  for (let index = 0; index < 4; index++) await create("limited");
  await assert.rejects(create("limited"), { code: "PT429" });
});

test("confirmation leads to normal scoped consent, and invitation revocation is independent", async () => {
  const { id, token } = await create("care");
  await invite("doctor", "accept", null, token);
  const { recipient } = await invite("care", "continue", id);
  const [{ id: recordId }] = await query("care", "insert into public.pregnancy_records(label) values ('Synthetic visit label') returning id");
  assert.deepEqual(await query("doctor", "select id from public.pregnancy_records"), []);
  const data = {
    recipientUserId: recipient, purpose: "Synthetic visit", message: "Synthetic request", method: "text",
    reviewConfirmed: true, consentGrantIds: [], coordination: {
      termsVersion: "bondhon-demo-2026-11-19", expiresAt: new Date(Date.now() + 3600_000).toISOString(),
      language: "en", allowReplies: false, accommodations: [],
      records: [{ type: "pregnancy_record", id: recordId, fields: ["label"] }],
    },
  };
  const [{ request }] = await query("care", "select public.mvp_care_create_coordinated_request($1,$2) as request",
    [JSON.stringify(data), randomUUID()]);
  const detail = () => query("doctor", "select public.mvp_care_coordination_detail($1) as detail", [request.id]);
  assert.deepEqual((await detail())[0].detail.request.consentedRecords[0].fields, { label: "Synthetic visit label" });
  await invite("care", "revoke", id);
  assert.equal((await detail())[0].detail.request.id, request.id);
  await query("care", "select public.mvp_care_revoke_consent($1)", [request.consentGrantIds[0]]);
  await assert.rejects(detail);
});
