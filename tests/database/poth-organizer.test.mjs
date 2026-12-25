import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, test } from "node:test";
import { asMembershipUser, createMembershipDatabase } from "./membership-fixtures.mjs";

let db, ids;
const visit = randomUUID();
const template = randomUUID();
const section = { id: randomUUID(), title: "Synthetic questions", notes: "Private answer and report value 123" };
const second = { id: randomUUID(), title: "Transport", notes: "Synthetic checklist done" };
before(async () => {
  ({ db, ids } = await createMembershipDatabase({
    mother: { enrolled: true }, free: {}, care: { enrolled: true }, motherhood: { enrolled: true },
    doctor: { role: "provider", enrolled: true },
  }, "20261225061000_poth_organizer.sql"));
});
after(() => db?.close());
const as = (who, run, role) => asMembershipUser(db, ids[who], run, role);
const rpc = (who, action, id = null, revision = null, name = null, sections = null, source = null) =>
  as(who, async tx => (await tx.query("select public.prohor_poth_organizer($1,$2,$3,$4,$5,$6) as result",
    [action, id, revision, name, sections ? JSON.stringify(sections) : null, source])).rows[0].result);
const membership = (who, plan, audience = "mother", action = "activate") =>
  as(who, tx => tx.query("select public.prohor_membership($1,$2,$3,true)", [audience, action, plan]));

test("only approved enrolled mother demos can create custom structures", async () => {
  await assert.rejects(as("free", tx => tx.query("select public.prohor_poth_organizer('list')"), "anon"), { code: "42501" });
  await assert.rejects(rpc("free", "save", randomUUID(), 0, "Visit", [section]), { code: "42501" });
  await membership("doctor", "doctor_pro", "doctor");
  await assert.rejects(rpc("doctor", "save", randomUUID(), 0, "Visit", [section]), { code: "42501" });
  for (const [who, plan] of [["mother","mother_plus"], ["care","care_pass"], ["motherhood","motherhood_pass"]]) {
    await membership(who, plan);
    const row = await rpc(who, "save", who === "mother" ? visit : randomUUID(), 0, "Visit", [section, second]);
    assert.equal(row.revision, 1);
  }
});

test("templates contain only structure and apply to a separate visit", async () => {
  const updated = await rpc("mother", "save", visit, 1, "Visit", [second, { ...section, title: "Questions", notes: "Private notes" }]);
  assert.equal(updated.sections[0].title, "Transport");
  await assert.rejects(rpc("mother", "save", visit, 1, "Visit", [section]), { code: "PT409" });
  const saved = await rpc("mother", "template", template, 0, "Reusable", null, visit);
  assert.deepEqual(saved.sections.map(({ title, notes }) => [title, notes]), [["Transport", ""], ["Questions", ""]]);
  await assert.rejects(rpc("mother", "template", template, 0, "Reusable", null, visit), { code: "PT409" });
  const applied = await rpc("mother", "apply", randomUUID(), 0, "Next visit", null, template);
  assert.ok(applied.id !== visit && applied.sections.every(item => !item.notes));
  assert.equal((await rpc("mother", "list")).find(row => row.id === visit).sections[1].notes, "Private notes");
  assert.equal((await rpc("mother", "rename", template, 1, "Renamed")).name, "Renamed");
  const duplicate = await rpc("mother", "duplicate", randomUUID(), 0, "Copy", null, template);
  assert.ok(duplicate.sections.every(item => !item.notes));
  await assert.rejects(rpc("care", "apply", randomUUID(), 0, "Foreign", null, template), { code: "P0002" });
  await assert.rejects(rpc("care", "rename", template, 2, "Foreign"), { code: "PT409" });
  await assert.rejects(rpc("care", "delete", template, 2), { code: "PT409" });
  await assert.rejects(as("mother", tx => tx.query("update public.poth_organizers set name='Forged'")), { code: "42501" });
  await assert.rejects(rpc("mother", "save", randomUUID(), 0, "Invalid", [section, section]), { code: "22023" });
  await assert.rejects(rpc("mother", "save", randomUUID(), 0, "Invalid", [{ ...section, title: "\t\n" }]), { code: "22023" });
  await rpc("mother", "delete", duplicate.id, duplicate.revision);
  assert.ok((await rpc("mother", "list")).some(row => row.id === applied.id));
});

test("downgrade and expiry preserve reads, note edits and deletion but stop layout mutations", async () => {
  await membership("mother", null, "mother", "downgrade");
  const existing = (await rpc("mother", "list")).find(row => row.id === visit);
  const sections = existing.sections.map(item => ({ ...item, notes: "Retained and editable" }));
  const saved = await rpc("mother", "save", visit, existing.revision, existing.name, sections);
  assert.equal(saved.sections[0].notes, "Retained and editable");
  await assert.rejects(rpc("mother", "save", visit, saved.revision, saved.name, [...sections].reverse()), { code: "42501" });
  await assert.rejects(rpc("mother", "duplicate", randomUUID(), 0, "No", null, template), { code: "42501" });
  await rpc("mother", "delete", template, 2);
  assert.ok((await rpc("mother", "list")).some(row => row.id === visit));
  await db.query("update public.account_demo_memberships set starts_at=now()-interval '25 hours',expires_at=now()-interval '1 hour' where user_id=$1", [ids.care]);
  assert.equal((await rpc("care", "list")).length, 1);
  await assert.rejects(rpc("care", "save", randomUUID(), 0, "Expired", [section]), { code: "42501" });
});
