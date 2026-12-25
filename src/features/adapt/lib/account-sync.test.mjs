// Shared-device isolation and contract mapping for Adapt account sync, with fake identity/storage/server.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import ts from "typescript";

class PreferencesApiError extends Error { constructor(status) { super("x"); this.status = status; } }
function load(file, modules = {}) {
  const source = fs.readFileSync(new URL(file, import.meta.url), "utf8");
  const js = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const exports = {};
  new Function("exports", "require", js)(exports, name => modules[name] ?? {});
  return exports;
}
const prefs = load("../../../lib/access-preferences.ts");
const easyRead = load("./easy-read.ts");
const mapping = load("./account-mapping.ts", { "./easy-read": easyRead });
const { PreferenceSyncController } = load("./account-controller.ts", { "./account-mapping": mapping, "../api/client": { PreferencesApiError } });

const reading = { font: "default", textSpacing: "standard", density: "comfortable" };
const guest = { access: { ...prefs.DEFAULT_PROHOR_PREFERENCES, theme: "original-rose", textScale: "large", focusedView: true }, reading };
const accountOf = overrides => ({
  theme: "morning-mist", highContrast: false, textScale: "default", spaciousLayout: false, reducedMotion: false,
  simplifiedContent: false, communication: "text", language: "bn", textSpacing: "default", readAloud: false, ...overrides,
});
const ACCOUNTS = {
  a: accountOf({ theme: "quiet-garden", textScale: "extra-large", readAloud: true, highContrast: true, communication: "aac" }),
  b: accountOf({ language: "en" }),
};

test("new device settings validate independently and stay outside account sync", () => {
  const access = prefs.sanitizePreferences({
    _schemaVersion: 4, highContrast: false, surfaces: "solid",
    feedbackSeconds: 30, highlightControl: true, largeControls: true,
  });
  assert.equal(access.highContrast, false);
  assert.deepEqual(
    [access.surfaces, access.feedbackSeconds, access.highlightControl, access.largeControls],
    ["solid", 30, true, true],
  );
  const invalid = prefs.sanitizePreferences({ surfaces: "opaque", feedbackSeconds: "10", highlightControl: "true" });
  assert.deepEqual([invalid.surfaces, invalid.feedbackSeconds, invalid.highlightControl], ["system", 0, false]);
  const device = { access, reading };
  for (const localKey of ["surfaces", "feedbackSeconds", "highlightControl", "largeControls"]) {
    assert.equal(Object.hasOwn(mapping.accountPatch(device, ACCOUNTS.a), localKey), false);
    assert.equal(mapping.applyAccount(ACCOUNTS.b, device).access[localKey], access[localKey]);
  }
});

function harness() {
  let device = structuredClone(guest), session = null, who = null;
  const saves = [];
  const deps = {
    identity: async () => (who ? { id: who } : null),
    load: async (_signal, id) => ({ preferences: structuredClone(ACCOUNTS[id]), etag: `${id}-1`, updatedAt: null }),
    save: async (patch, etag, _signal, id) => { saves.push({ patch, etag, id }); return deps.saveResult(patch, id); },
    saveResult: (patch, id) => ({ preferences: { ...ACCOUNTS[id], ...patch }, etag: `${id}-2`, updatedAt: null }),
    readDevice: () => structuredClone(device), writeDevice: value => { device = structuredClone(value); },
    readSession: () => session, writeSession: value => { session = value && structuredClone(value); },
  };
  const controller = new PreferenceSyncController(deps);
  return { controller, deps, saves, device: () => device, session: () => session, signIn: id => { who = id; } };
}

test("mapping: OS-following contrast is never synced or overwritten; explicit choices are", () => {
  const followOs = { access: { ...prefs.DEFAULT_PROHOR_PREFERENCES, highContrast: null }, reading };
  assert.equal("highContrast" in mapping.accountPatch(followOs, accountOf({ highContrast: true })), false);
  assert.equal(mapping.applyAccount(accountOf({ highContrast: true }), followOs).access.highContrast, null);
  const explicit = { access: { ...prefs.DEFAULT_PROHOR_PREFERENCES, highContrast: false }, reading };
  assert.deepEqual(mapping.accountPatch(explicit, accountOf({ highContrast: true })), { highContrast: false, theme: "quiet-garden" });
  assert.equal(mapping.applyAccount(accountOf({ highContrast: true }), explicit).access.highContrast, true);
});

test("mapping: readAloud round-trips; compact and focusedView stay on the device", () => {
  const device = { access: { ...prefs.DEFAULT_PROHOR_PREFERENCES, theme: "morning-mist", readAloud: true, layoutDensity: "compact", focusedView: true }, reading };
  assert.deepEqual(mapping.accountPatch(device, accountOf()), { readAloud: true });
  const applied = mapping.applyAccount(accountOf({ readAloud: true }), { ...device, access: { ...device.access, readAloud: false } });
  assert.equal(applied.access.readAloud, true);
  assert.equal(applied.access.layoutDensity, "compact");
  assert.equal(applied.access.focusedView, true);
  assert.equal(prefs.sanitizePreferences({ _schemaVersion: 3 }).readAloud, null, "legacy records: not chosen on this device");
  // A device that never chose readAloud (null = buttons shown) must not switch
  // off her account's choice, and applying the account must not silently hide
  // the buttons either: null is preserved until she chooses on this device.
  const fresh = { access: { ...prefs.DEFAULT_PROHOR_PREFERENCES, theme: "morning-mist", textScale: "large" }, reading };
  assert.deepEqual(mapping.accountPatch(fresh, accountOf({ readAloud: true })), { textScale: "large" });
  assert.equal(mapping.applyAccount(accountOf({ readAloud: false }), fresh).access.readAloud, null);
});

test("A: guest → mother A → sign out restores the guest's own device settings", async () => {
  const h = harness();
  h.signIn("a"); await h.controller.refresh();
  assert.equal(h.session().userId, "a");
  assert.equal(h.controller.useAccount().status, "applied");
  assert.equal(h.device().access.textScale, "extra-large");
  assert.equal(h.device().access.readAloud, null, "never chosen on this device: buttons stay shown");
  const deviceOnly = { surfaces: "solid", highlightControl: true, largeControls: true, feedbackSeconds: 10 };
  h.deps.writeDevice({ ...h.device(), access: { ...h.device().access, ...deviceOnly } });
  h.controller.deviceChanged();
  h.signIn(null); await h.controller.refresh();
  assert.deepEqual(h.device(), { ...guest, access: { ...guest.access, ...deviceOnly } });
  assert.equal(h.session(), null);
});

test("B: mother A's settings never reach mother B on the same device", async () => {
  const h = harness();
  h.signIn("a"); await h.controller.refresh(); h.controller.useAccount();
  h.signIn(null); await h.controller.refresh();
  h.signIn("b"); await h.controller.refresh();
  assert.deepEqual(h.device(), guest, "B starts from the guest device state, not A's");
  assert.deepEqual(h.session().backup, guest);
  assert.equal(h.controller.getSnapshot().account.language, "en");
  // Direct account switch without a sign-out in between is isolated too.
  h.signIn("a"); await h.controller.refresh(); h.controller.useAccount();
  h.signIn("b"); await h.controller.refresh();
  assert.deepEqual(h.device(), guest);
  assert.equal(h.session().userId, "b");
});

test("C: a 409 conflict keeps the device draft and asks for review instead of overwriting", async () => {
  const h = harness();
  h.signIn("a"); await h.controller.refresh();
  const draft = h.device();
  h.deps.saveResult = () => { throw new PreferencesApiError(409); };
  ACCOUNTS.a = { ...ACCOUNTS.a, textScale: "large" };
  const result = await h.controller.save();
  assert.equal(result.status, "conflict");
  assert.deepEqual(h.device(), draft);
  assert.equal(h.controller.getSnapshot().phase, "review");
  assert.equal(h.controller.getSnapshot().account.textScale, "large");
});

test("mapping: compact never proposes switching off the account's spacious choice", () => {
  const compact = { access: { ...prefs.DEFAULT_PROHOR_PREFERENCES, theme: "morning-mist", layoutDensity: "compact" }, reading };
  assert.equal("spaciousLayout" in mapping.accountPatch(compact, accountOf({ spaciousLayout: true })), false);
  const comfortable = { access: { ...compact.access, layoutDensity: "comfortable" }, reading };
  assert.deepEqual(mapping.accountPatch(comfortable, accountOf({ spaciousLayout: true })), { spaciousLayout: false });
});

test("mapping: hidden Easy Read never creates an invisible account diff", () => {
  assert.equal(easyRead.hasApprovedEasyRead(), false, "precondition: no approved entries yet");
  const device = { access: { ...prefs.DEFAULT_PROHOR_PREFERENCES, theme: "morning-mist", simplifiedContent: true }, reading };
  assert.equal("simplifiedContent" in mapping.accountPatch(device, accountOf()), false);
});

test("disable really turns sync off until she turns it back on", async () => {
  const h = harness();
  h.signIn("a"); await h.controller.refresh();
  h.controller.disable();
  assert.equal(h.controller.getSnapshot().syncOff, true);
  assert.equal(h.session().syncOff, true);
  await h.controller.refresh();
  assert.equal(h.controller.getSnapshot().syncOff, true, "focus refresh must not re-enable sync");
  h.controller.enable();
  assert.equal(h.controller.getSnapshot().syncOff, false);
});

test("a failed refresh keeps the last-known account and diff", async () => {
  const h = harness();
  h.signIn("a"); await h.controller.refresh();
  const before = h.controller.getSnapshot();
  assert.ok(before.account && Object.keys(before.patch).length > 0);
  h.deps.load = async () => { throw new Error("offline"); };
  await h.controller.refresh();
  const after = h.controller.getSnapshot();
  assert.equal(after.phase, "error");
  assert.deepEqual(after.account, before.account);
  assert.deepEqual(after.patch, before.patch);
});

test("one transient signed-out answer does not restore backup or flip language mid-flow", async () => {
  const h = harness(); // guest language bn; account b language en
  h.signIn("b"); await h.controller.refresh();
  h.controller.useAccount();
  assert.equal(h.device().access.language, "en");
  // She switches to Bangla mid-flow.
  h.deps.writeDevice({ ...h.device(), access: { ...h.device().access, language: "bn" } });
  h.controller.deviceChanged();
  // Focus refresh: first identity probe says signed out (token race),
  // second confirms she is still signed in. No restore, no flip.
  let probes = 0;
  const realIdentity = h.deps.identity;
  h.deps.identity = async signal => (++probes === 1 ? null : realIdentity(signal));
  await h.controller.refresh();
  assert.equal(h.device().access.language, "bn", "transient identity loss keeps her language");
  assert.equal(h.session().userId, "b", "session survives the transient answer");
  // A confirmed sign-out (both probes null) still restores guest choices.
  h.deps.identity = async () => null;
  await h.controller.refresh();
  assert.equal(h.session(), null);
});

test("language chosen on the sign-in page survives sign-in (no BN to EN flip)", async () => {
  const h = harness();
  h.signIn("b"); await h.controller.refresh(); h.controller.useAccount();
  assert.equal(h.device().access.language, "en");
  h.signIn(null); await h.controller.refresh();
  // She chooses Bangla on the sign-in page, then signs in as mother A:
  // the identity transition must not restore a stale backup language.
  h.deps.writeDevice({ ...h.device(), access: { ...h.device().access, language: "bn" } });
  h.controller.deviceChanged();
  h.signIn("a"); await h.controller.refresh();
  assert.equal(h.device().access.language, "bn");
});

test("explicit in-app language sticks across sign-out and account switch", async () => {
  const h = harness(); // guest/backup language bn
  h.signIn("a"); await h.controller.refresh();
  // She explicitly chooses English in-app.
  h.deps.writeDevice({ ...h.device(), access: { ...h.device().access, language: "en" } });
  h.controller.deviceChanged();
  // Confirmed sign-out, then a different account signs in on this device:
  // neither transition may flip her explicit choice back to the backup.
  h.signIn(null); await h.controller.refresh();
  assert.equal(h.device().access.language, "en", "sign-out keeps explicit language");
  h.signIn("b"); await h.controller.refresh();
  assert.equal(h.device().access.language, "en", "account switch keeps explicit language");
});
