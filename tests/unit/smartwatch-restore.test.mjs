// Regression guard (2026-12-26): the Bluetooth smartwatch connect vanished
// twice — first behind a strict env gate (c57e669, PR #209), then the chip
// and card render were deleted from AccountRecords (0e49ae5, PR #223).
// The restored contract: one smartwatch connect option in the current UI,
// no separate "phone sync" label anywhere user-facing, visible by default.
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { test } from "node:test";

const read = (path) => readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");

test("health page renders the smartwatch chip and card again", () => {
  const records = read("src/features/jibonrekha/AccountRecords.tsx");
  assert.match(records, /import \{ SmartwatchCard \} from "\.\/SmartwatchCard";/);
  assert.match(records, /<SmartwatchCard key=\{accountId\}/);
  assert.match(records, /\[HealthWatch, L\("Watch", "ঘড়ি"\)/);
  assert.match(records, /data-smartwatch-glimpse/);
});

test("no separate phone-sync option or label is user-facing", () => {
  const dir = new URL("../../src/features/jibonrekha/", import.meta.url);
  for (const name of readdirSync(dir)) {
    if (!name.endsWith(".tsx")) continue;
    const source = readFileSync(new URL(name, dir), "utf8");
    assert.doesNotMatch(source, /ফোন সিঙ্ক|Phone sync/, `${name} still shows a phone-sync label`);
  }
  const phoneSync = read("src/features/jibonrekha/PhoneSync.tsx");
  assert.match(phoneSync, /Smartwatch connect · Android/);
  assert.match(phoneSync, /স্মার্টওয়াচ সংযোগ · Android/);
});

test("workflow copy runs watch Bluetooth -> code -> PROHOR Sync app", () => {
  const phoneSync = read("src/features/jibonrekha/PhoneSync.tsx");
  assert.match(phoneSync, /Connect your smartwatch to your phone by Bluetooth/);
  assert.match(phoneSync, /paste it in the PROHOR Sync app/);
  assert.match(phoneSync, /স্মার্টওয়াচটি ব্লুটুথে ফোনের সঙ্গে যুক্ত/);
});

test("primary smartwatch buttons keep their filled background (live defect 2026-12-26)", () => {
  // The connections prototype rule made every button transparent, leaving
  // white on-primary text on the cream page. Filled primaries are excluded.
  const css = read("src/features/jibonrekha/wellbeing.css");
  assert.match(css, /\.jr-health-connection-list button:not\(\[aria-pressed\]\):not\(\[class~="bg-pro-primary"\]\)/);
  const card = read("src/features/jibonrekha/SmartwatchCard.tsx");
  assert.match(card, /className=\{`\$\{ui\.primary\} \$\{ui\.small\}`\} onClick=\{onManage\}>\{L\("Connect watch", "ঘড়ি যুক্ত করুন"\)\}/);
  const phoneSync = read("src/features/jibonrekha/PhoneSync.tsx");
  assert.match(phoneSync, /className=\{`\$\{ui\.primary\} w-fit`\}/);
});

test("workflow steps show in the linked/manage state too, intro names the watch", () => {
  const phoneSync = read("src/features/jibonrekha/PhoneSync.tsx");
  // The ordered steps are not gated on the unlinked state any more.
  assert.doesNotMatch(phoneSync, /connection\?\.state !== "linked" && <ol/);
  assert.match(phoneSync, /Measurements then arrive here directly\./);
  assert.match(phoneSync, /তারপর মাপ সরাসরি এখানে এসে যাবে।/);
  const records = read("src/features/jibonrekha/AccountRecords.tsx");
  assert.match(records, /recent measurements, smartwatch and optional Google Health/);
  assert.match(records, /সাম্প্রতিক মাপ, স্মার্টওয়াচ এবং ঐচ্ছিক Google Health/);
});

test("UI gates default on; server sync honesty is untouched", () => {
  const gates = read("src/features/jibonrekha/feature-gates.ts");
  assert.match(gates, /return value !== "false";/);
  const page = read("src/app/app/jibonrekha/page.tsx");
  assert.doesNotMatch(page, /PROHOR_WEARABLE_ENABLED/);
  const card = read("src/features/jibonrekha/SmartwatchCard.tsx");
  assert.match(card, /NEXT_PUBLIC_PROHOR_BLE_SAVE !== "false"/);
  // The API still requires its server configuration and says so honestly.
  const route = read("src/app/api/jibonrekha/phone-sync/route.ts");
  assert.match(route, /PROHOR_WEARABLE_SERVICE_KEY/);
  assert.match(route, /configured: false/);
});
