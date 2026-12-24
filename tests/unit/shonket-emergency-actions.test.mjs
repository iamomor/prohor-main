import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const { contactState, dialable, smsHref, smsBody } = await import("../../src/features/shonket/emergency-contact.ts");

const account = details => ({ account: { details } });

test("saved contact is read only from her own account response", () => {
  assert.deepEqual(contactState(401, null), { kind: "signed-out" });
  assert.deepEqual(contactState(503, null), { kind: "failed" });
  assert.deepEqual(contactState(200, { nope: 1 }), { kind: "failed" });
  assert.deepEqual(contactState(200, account({ emergencyPhone: "" })), { kind: "none" });
  assert.deepEqual(contactState(200, account({ emergencyPhone: "12" })), { kind: "invalid" });
  assert.deepEqual(contactState(200, account({ emergencyName: "Test Sister", emergencyRelation: "Sister", emergencyPhone: "01700-000000" })),
    { kind: "ready", name: "Test Sister", relation: "Sister", phone: "01700-000000" });
});

test("tel/sms links carry digits only; the text has no health information", () => {
  assert.equal(dialable("+880 (17) 00-000000"), "+8801700000000");
  assert.equal(dialable("017+00"), "01700");
  assert.equal(dialable("0170;body=x"), "0170");
  const href = smsHref("01700000000");
  assert.match(href, /^sms:01700000000\?body=/);
  assert.doesNotMatch(decodeURIComponent(href), /pregnan|bleed|baby|labour|গর্ভ|রক্ত/i);
  assert.equal(decodeURIComponent(smsHref("017", "https://maps.google.com/?q=23.8,90.4")).split("body=")[1], `${smsBody}\nhttps://maps.google.com/?q=23.8,90.4`);
});

test("999 never waits for location, sign-in or network; nothing claims delivery", () => {
  const src = readFileSync("src/features/shonket/EmergencyActions.tsx", "utf8");
  const call999 = src.indexOf('href="tel:999"');
  assert.ok(call999 > 0 && call999 < src.indexOf('contact.kind === "loading"'), "999 renders before contact states");
  const effect = src.slice(src.indexOf("useEffect("), src.indexOf("function addLocation"));
  assert.doesNotMatch(effect, /geolocation/, "location is only asked on her tap");
  assert.match(src, /onClick=\{addLocation\}/);
  assert.doesNotMatch(src, /(message|call|alert) (was )?(sent|delivered)\b(?! ?;)/i);
  assert.match(src, /cannot confirm it was delivered/);
  assert.match(src, /does not confirm that a place can handle an emergency/);
  const home = readFileSync("src/features/shonket/SafetyHome.tsx", "utf8");
  assert.ok(home.indexOf("<EmergencyActions />") < home.indexOf("<ModuleFeatureOverview"));
});

test("voice urgent plan still never dials by itself", () => {
  assert.match(readFileSync("src/features/voice/voice-actions.ts", "utf8"), /only her own tap on the real\s*\/\/ tel:999 link can start a call/);
});
