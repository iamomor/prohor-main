// Shonket plan/hub slice: emergency plan hydration, honest progress, Bangla-digit
// phones, draft persistence, hub request states and the print summary. Pure logic
// plus source-order checks for the JSX wiring that cannot run in Node.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { loadTs } from "../../src/features/voice/load-ts.mjs";

const f = await loadTs(new URL("../../src/features/shonket/first-24h.ts", import.meta.url));
const contact = await import("../../src/features/shonket/emergency-contact.ts");
const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");

const saved = {
  birthAt: "2026-12-04T10:00:00.000Z", facilityName: "Synthetic Clinic",
  transport: { name: "Rahim", phone: "01711000000" },
  donors: [{ name: "Asha", group: "O+", phone: "01711000001" }, { name: "Bina", group: "A+" }],
  checkins: true,
};

test("1: plan fields hydrate from the saved watch, not an empty snapshot", () => {
  assert.deepEqual(f.planFieldsFromWatch(saved), {
    facility: "Synthetic Clinic", driver: "Rahim", driverPhone: "01711000000", donor: "Asha", group: "O+",
  });
  assert.deepEqual(f.planFieldsFromWatch(f.EMPTY_WATCH), f.EMPTY_PLAN_FIELDS);
  const guides = read("src/features/shonket/care/CareGuides.tsx");
  assert.match(guides, /useState<PlanFields \| null>\(null\)/, "draft-null pattern");
  assert.doesNotMatch(guides, /useState\(watch\./, "no useState initializers capturing the empty snapshot");
  assert.match(guides, /const fields = draft \?\? savedFields/);
});

test("1+2+10: empty/invalid saves are errors and never erase a saved plan silently", () => {
  assert.equal(f.validatePlanFields(f.EMPTY_PLAN_FIELDS), "empty");
  assert.equal(f.validatePlanFields({ ...f.EMPTY_PLAN_FIELDS, group: "O+" }), "group-without-donor");
  assert.equal(f.validatePlanFields({ ...f.EMPTY_PLAN_FIELDS, driverPhone: "01711000000" }), "phone-without-driver");
  assert.equal(f.validatePlanFields({ ...f.EMPTY_PLAN_FIELDS, driver: "Rahim", driverPhone: "abc" }), "phone");
  assert.equal(f.validatePlanFields({ ...f.EMPTY_PLAN_FIELDS, facility: "Clinic" }), null);
  const wiped = f.clearWatchPlan(saved);
  assert.deepEqual(wiped.donors, [], "explicit clear removes extra donors too");
  assert.equal(wiped.birthAt, saved.birthAt);
  assert.equal(f.planWouldErase(saved, wiped), true, "empty form over a saved plan needs explicit clear confirmation");
  assert.equal(f.planWouldErase(f.EMPTY_WATCH, wiped), false);
  assert.equal(f.hasSavedPlan({ birthAt: null, donors: [undefined, undefined], checkins: false }), false, "empty donor slots are not a plan");
  const guides = read("src/features/shonket/care/CareGuides.tsx");
  assert.match(guides, /confirmClear/, "explicit clear confirmation exists");
  assert.match(guides, /setNote\(null\)/, "editing clears the stale saved note");
  assert.match(guides, /role=\{note\.kind === "error" \? "alert" : "status"\}/, "error replaces success");
  const watch = read("src/features/shonket/FirstDayWatch.tsx");
  assert.match(watch, /confirmClear/);
  assert.match(watch, /confirmEmptySave/);
});

test("save preserves birth, check-ins, extra donors and the first donor's phone", () => {
  const next = f.buildWatchPlan(saved, { facility: "New Clinic", driver: "Karim", driverPhone: "০১৭১১০০০০০২", donor: "Asha", group: "O+" });
  assert.equal(next.birthAt, saved.birthAt);
  assert.equal(next.checkins, true);
  assert.deepEqual(next.transport, { name: "Karim", phone: "01711000002" });
  assert.deepEqual(next.donors, [{ name: "Asha", phone: "01711000001", group: "O+" }, { name: "Bina", group: "A+" }]);
});

test("3: counted readiness steps are contact, place+driver, donor — in that order", () => {
  assert.deepEqual(f.readinessSteps(false, f.EMPTY_WATCH), [false, false, false]);
  assert.deepEqual(f.readinessSteps(true, f.EMPTY_WATCH), [true, false, false]);
  assert.deepEqual(f.readinessSteps(true, { ...saved, donors: [] }), [true, true, false]);
  assert.deepEqual(f.readinessSteps(true, saved), [true, true, true]);
  assert.equal(f.readinessCount(true, saved), 3);
  // Facility without a driver (or the reverse) is not step 2.
  assert.deepEqual(f.readinessSteps(false, { birthAt: null, facilityName: "Clinic", donors: [], checkins: false }), [false, false, false]);
  const guides = read("src/features/shonket/care/CareGuides.tsx");
  // Original (baseline/prototype) step order restored: 1 contact, 2 care
  // circle, 3 where/driver/donor combined. The ring count stays honest via
  // the caption naming what is counted.
  assert.match(guides, /Step n=\{2\} ok=\{false\} title=\{t\(w\("My care circle"/, "step 2 is the care circle, as in the original UI");
  assert.match(guides, /Step n=\{3\} ok=\{steps\[1\] && steps\[2\]\}/, "step 3 is place+driver+donor combined, as in the original UI");
  assert.match(guides, /The count is: emergency contact, place and transport, blood donor/, "ring caption names the counted items honestly");
  const hub = read("src/features/shonket/CareHub.tsx");
  assert.match(hub, /`\$\{n\(ready\.count\)\}\/\$\{n\(3\)\}`/, "hub ring is x/3 like the ready page");
  assert.match(hub, /ready\.contact\.kind === "loading" \? "…"/, "ring shows … while the contact loads, never a false count");
});

test("4: print summary comes from the saved plan and print hides the form chrome", () => {
  assert.deepEqual(f.planPrintLines(saved, { name: "Sister", phone: "০১৭১১০০০০০৩" }), [
    { label: "facility", value: "Synthetic Clinic" },
    { label: "driver", value: "Rahim · 01711000000" },
    { label: "donor", value: "Asha · O+ · 01711000001" },
    { label: "donor", value: "Bina · A+" },
    { label: "contact", value: "Sister · 01711000003" },
  ]);
  assert.deepEqual(f.planPrintLines(f.EMPTY_WATCH), [{ label: "none", value: "" }]);
  const css = read("src/features/shonket/shonket.module.css");
  assert.match(css, /\.planPrint \{ display: none; \}/);
  assert.match(css, /@media print \{[^}]*\.planNoPrint \{ display: none !important; \}/s);
  for (const file of ["src/features/shonket/care/CareGuides.tsx", "src/features/shonket/FirstDayWatch.tsx"]) {
    const src = read(file);
    assert.match(src, /styles\.planPrint/, `${file} renders a print-only summary`);
    assert.match(src, /styles\.planNoPrint/, `${file} hides controls in print`);
    assert.match(src, /requestAnimationFrame\(\(\) => window\.print\(\)\)/, `${file} prints after render`);
    assert.match(src, /999/);
    assert.match(src, /16263/);
  }
});

test("5: Bangla-digit and +880 phones normalize everywhere", () => {
  assert.equal(f.cleanPhone("০১৭১১০০০০০০"), "01711000000");
  assert.equal(f.cleanPhone("+8801711000000"), "+8801711000000");
  assert.equal(f.cleanPhone("+৮৮০ ১৭১১-০০০০০০"), "+8801711000000");
  assert.equal(f.cleanPhone("(০২) ৯৫৫ ০০০০"), "029550000");
  assert.equal(f.cleanPhone("0171x000000"), undefined);
  assert.equal(contact.dialable("০১৭১১০০০০০০"), "01711000000");
  assert.equal(contact.dialable("+৮৮০১৭১১০০০০০০"), "+8801711000000");
  assert.match(contact.smsHref("০১৭১১০০০০০০"), /^sms:01711000000\?body=/);
  // A contact saved in Bangla digits reads as ready, never "none".
  assert.deepEqual(
    contact.contactState(200, { account: { details: { emergencyName: "Sister", emergencyRelation: "Sister", emergencyPhone: "০১৭১১০০০০০০" } } }),
    { kind: "ready", name: "Sister", relation: "Sister", phone: "০১৭১১০০০০০০" },
  );
  // Stored watch data with Bangla digits survives sanitizing.
  assert.equal(f.sanitizeWatch({ transport: { name: "Rahim", phone: "০১৭১১০০০০০০" }, donors: [] }).transport.phone, "01711000000");
  for (const file of ["src/features/shonket/care/CareGuides.tsx", "src/features/shonket/FirstDayWatch.tsx"]) {
    assert.match(read(file), /০১৭১১০০০০০০/, `${file} shows a Bangla-digit example hint`);
  }
});

test("6: unsaved plan edits persist as a draft and restore; malformed drafts are ignored", () => {
  const fields = { facility: "Clinic", driver: "Rahim", driverPhone: "০১৭১১", donor: "", group: "" };
  assert.deepEqual(f.parsePlanDraft(f.serializePlanDraft(fields)), fields);
  assert.equal(f.parsePlanDraft(null), null);
  assert.equal(f.parsePlanDraft("{broken"), null);
  assert.equal(f.parsePlanDraft('"text"'), null);
  const draft = f.parseWatchDraft(JSON.stringify({
    facilityName: "Clinic", transport: { name: "Rahim", phone: "০১৭১১" },
    donors: [null, { name: "Asha", group: "O+" }], checkins: true,
  }));
  assert.equal(draft.transport.phone, "০১৭১১", "typed phone text is restored verbatim");
  assert.equal(draft.donors[0], undefined, "empty donor slots keep their place");
  assert.equal(draft.donors[1].name, "Asha");
  assert.equal(f.parseWatchDraft("nope"), null);
  for (const file of ["src/features/shonket/care/CareGuides.tsx", "src/features/shonket/FirstDayWatch.tsx"]) {
    const src = read(file);
    assert.match(src, /DraftKey\(/, `${file} persists its account-scoped draft`);
    assert.match(src, /Not saved yet/, `${file} says the edit is not saved yet`);
    assert.match(src, /removeItem\(.*DraftKey\(/, `${file} clears the draft on save`);
  }
});

test("6b: an all-blank restored draft never masks a saved plan", () => {
  const blank = f.parsePlanDraft(f.serializePlanDraft({ ...f.EMPTY_PLAN_FIELDS }));
  assert.equal(f.planFieldsBlank(blank), true, "all-blank draft parses as blank");
  assert.equal(f.planDraftMasksSavedPlan(blank, saved), true, "blank draft over a saved plan is discarded on restore");
  assert.equal(f.planDraftMasksSavedPlan(blank, f.EMPTY_WATCH), false, "no saved plan: nothing to mask");
  const partial = { ...f.EMPTY_PLAN_FIELDS, facility: "Clinic" };
  assert.equal(f.planFieldsBlank(partial), false);
  assert.equal(f.planDraftMasksSavedPlan(partial, saved), false, "a real unsaved edit still restores");
  const whitespace = { facility: "  ", driver: " ", driverPhone: "", donor: "\t", group: "" };
  assert.equal(f.planDraftMasksSavedPlan(whitespace, saved), true, "whitespace-only counts as blank");
  const guides = read("src/features/shonket/care/CareGuides.tsx");
  assert.match(guides, /planDraftMasksSavedPlan\(restored, readWatch\(account\)\)/, "Get ready restore applies the guard");
  assert.match(guides, /removeItem\(planDraftKey\(account\)\)/, "the masking draft key is discarded");
});

test("7: hub request states never turn an error or loading into 0 requests", () => {
  assert.equal(f.requestsState(null, true, false), "error");
  assert.equal(f.requestsState(null, false, false), "loading");
  assert.equal(f.requestsState([], false, true), "partial");
  assert.equal(f.requestsState([{}], true, false), "partial", "loaded items stay visible with a partial warning");
  assert.equal(f.requestsState([], false, false), "ready");
  const hub = read("src/features/shonket/CareHub.tsx");
  assert.match(hub, /const \{ items, names, error, partial, reload \} = useMyRequests\(account\)/);
  assert.match(hub, /onClick=\{reload\}/, "Retry is wired");
  assert.match(hub, /role="alert"/);
});

test("8: first-day hub branch still shows the open request status strip", () => {
  const hub = read("src/features/shonket/CareHub.tsx");
  const start = hub.indexOf('state.state === "first_day"');
  const firstDay = hub.slice(start, hub.indexOf("Need anything else", start));
  assert.match(firstDay, /<StatusStrip item=\{open\}/);
  assert.match(firstDay, /requestsAlert/);
});

test("9: the 999 strip sits above the path cards on the hub, once", () => {
  const hub = read("src/features/shonket/CareHub.tsx");
  assert.equal(hub.match(/quiet-urgent/g).length, 1, "moved, not duplicated");
  const main = hub.slice(hub.indexOf('className="ask"'));
  assert.ok(main.indexOf("quiet-urgent") > -1 && main.indexOf("quiet-urgent") < main.indexOf('className="paths"'), "999 reachable without scrolling past cards");
  assert.match(hub, /Demo providers · not real doctors yet/, "demo honesty line");
});
