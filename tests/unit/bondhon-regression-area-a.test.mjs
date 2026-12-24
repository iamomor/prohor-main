import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";

const read = path => readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");
const truth = read("src/features/bondhon/notification-truth.tsx");
const prefs = read("src/features/bondhon/NotificationPreferences.tsx");
const detail = read("src/features/bondhon/CareRequestDetail.tsx");
const workspace = read("src/features/bondhon/BondhonWorkspace.tsx");
const inbox = read("src/features/shonket/care/ProviderInbox.tsx");
const account = read("src/features/auth/AccountWorkspace.tsx");

// Behavioural check of the pure title helpers, extracted from the tsx.
const segment = truth.slice(
  truth.indexOf("// ---------- request-title truth"),
  truth.indexOf("export function NotificationTruth"),
);
const helpers = await import("data:text/javascript," + encodeURIComponent(
  stripTypeScriptTypes(`const words = (en, bn) => ({ en, bn });\n${segment}`),
));

test("1 push truth: service available is not alerts on; on AND device connected", () => {
  assert.doesNotMatch(truth, /are connected, but an alert only arrives/);
  assert.match(truth, /service is available, but that does not mean alerts are on for that person/);
  assert.match(truth, /turned push on in notification settings AND connected a device/);
  assert.match(truth, /pushDevices/);
  assert.match(truth, /pushOptedIn/);
  // Own-account status line states off / 0 devices plainly.
  assert.match(prefs, /push is off for your account/);
  assert.match(prefs, /no device is connected \(0 devices\)/);
  assert.match(prefs, /A push alert arrives only if push is turned on above AND a device is connected/);
  assert.doesNotMatch(prefs, /phone notifications \(push\) are connected/);
});

test("2 callback phone numbers are redacted in list titles/excerpts", () => {
  assert.equal(
    helpers.listTitle("Prepare for a visit · Callback: +8801712345678 (Morning)", "en"),
    "Prepare for a visit · Callback: [phone number hidden] (Morning)",
  );
  assert.equal(
    helpers.listTitle("সাক্ষাতের প্রস্তুতি · কলব্যাক: ০১৭১২৩৪৫৬৭৮ (সকালে)", "bn"),
    "সাক্ষাতের প্রস্তুতি · কলব্যাক: [ফোন নম্বর লুকানো] (সকালে)",
  );
  assert.equal(helpers.redactPhoneLike("Visit 2026, 9:14 pm", "en"), "Visit 2026, 9:14 pm");
  // Mother list surfaces receive sanitized copies; provider queue too.
  assert.match(workspace, /purpose: listTitle\(item\.purpose, language\), message: redactPhoneLike\(item\.message, language\)/);
  assert.match(workspace, /<RequestList items=\{listItems\}/);
  assert.match(workspace, /listTitle\(item\.purpose, language\)/);
  assert.match(detail, /redactPhoneLike\(r\.message\.length > 90/);
});

test("3 purpose falls back to the chosen grant purpose, never blank", () => {
  assert.match(detail, /detail\?\.grants\.find\(grant => grant\.purpose\?\.trim\(\)\)\?\.purpose/);
  assert.match(detail, /purposeText \|\| t\(words\("No purpose was written/);
  assert.match(inbox, /detail\?\.grants\.find\(grant => grant\.purpose\?\.trim\(\)\)\?\.purpose/);
});

test("4 short human reference replaces the UUID in receipt/detail", () => {
  assert.equal(helpers.shortRequestRef("123e4567-e89b-12d3-a456-426614174000"), "#123E45");
  assert.match(detail, /shortRequestRef\(r\.id\)/);
  assert.doesNotMatch(detail, /styles\.requestId\}>\{r\.id\}/);
});

test("5 receipt Items and Who-can-see-what share one exact field list", () => {
  assert.match(detail, /const grantsText =/);
  assert.ok(detail.includes("${recordsText} — ${grantsText}"));
  assert.match(detail, /detail\.grants\.length \? grantsText : recordsText/);
  assert.match(detail, /words\("Source and verification", "উৎস ও যাচাই"\)/);
  assert.doesNotMatch(detail, /words\("Source", "উৎস"\)/);
});

test("6 ack/reply move the filter; manual filter clears excluded detail", () => {
  assert.match(inbox, /setFilter\("ack"\)/);
  assert.match(inbox, /setFilter\("replied"\)/);
  assert.match(inbox, /bucket\(current\.status\) !== f\) \{ setSelected\(null\); setShowDetail\(false\); \}/);
  assert.match(workspace, /bucket !== name\) \{ setView\("list"\); setSelected\(""\); \}/);
  assert.match(workspace, /next\.status === "closed"\) setFilter\("all"\)/);
});

test("7 CHW label is truthful, not Demo provider", () => {
  assert.match(workspace, /Community health worker · demo account, simulated/);
  assert.match(workspace, /providerKinds\.includes\("chw"\)/);
  assert.doesNotMatch(workspace, /Demo provider · simulated/);
});

test("8 #notifications scrolls after the section renders", () => {
  assert.match(account, /notificationsScrolled/);
  assert.match(account, /shown === "profile"\) scrollToNotifications\(\)/);
  assert.match(account, /addEventListener\("hashchange", onHash\)/);
});

test("10 grammar and one date format helper", () => {
  assert.match(workspace, /items\.length === 1 \? "loaded request" : "loaded requests"/);
  assert.match(inbox, /rows\.length === 1 \? "request" : "requests"/);
  assert.match(prefs, /resendIn === 1 \? "second" : "seconds"/);
  assert.doesNotMatch(inbox, /whenText/);
  assert.match(inbox, /formatWhen\(r\.createdAt, language, now\)/);
});

test("11 known system titles translate; user text untouched", () => {
  assert.equal(helpers.translateSystemTitle("Prepare for a visit", "bn"), "সাক্ষাতের প্রস্তুতি");
  assert.equal(helpers.translateSystemTitle("সাক্ষাতের প্রস্তুতি", "en"), "Prepare for a visit");
  assert.equal(helpers.translateSystemTitle("Question for a doctor", "bn"), "ডাক্তারের কাছে প্রশ্ন");
  assert.equal(
    helpers.translateSystemTitle("Feeding my baby · কলব্যাক: 01712345678 (সকালে)", "en"),
    "Feeding my baby · Callback: 01712345678 (Morning)",
  );
  assert.equal(helpers.translateSystemTitle("My own words about pain", "bn"), "My own words about pain");
  assert.equal(
    helpers.translateSystemTitle("Maternal wellness review and care coordination", "bn"),
    "সুস্থতার খোঁজখবর পর্যালোচনা",
  );
});
