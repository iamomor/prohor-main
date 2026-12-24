// Shusthota full-QA fix round 2 (2026-12-23): regression guards per fault
// class. Source assertions where behaviour needs a browser/DB; the live
// re-test evidence lives in the round report.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");
const S = "src/features/shusthota/";

test("diary line breaks preserved, save race safe, idempotent, paginated", () => {
  const diary = read(`${S}DiaryPage.tsx`);
  assert.match(diary, /pre-wrap/);
  assert.match(diary, /Idempotency-Key|retryKey/);
  assert.match(diary, /prohor-shusthota-diary-draft/);
  const route = read("src/app/api/diary/route.ts");
  assert.match(route, /retry_key/);
  assert.match(route, /offset/);
  assert.match(read("supabase/migrations/20261224010000_shusthota_diary_idempotency.sql"), /retry_key/);
});

test("check-in single field clear is not resurrected by overview merge", () => {
  const overview = read(`${S}ShusthotaOverview.tsx`);
  assert.doesNotMatch(overview, /saved\.\w+ \?\? previous/);
  assert.match(read(`${S}api.ts`), /restNote/);
});

test("share completable in dialog, list refreshes, sample needs confirmation", () => {
  const share = read(`${S}ShareSupport.tsx`);
  assert.match(share, /SHARE_REFRESH_EVENT/);
  assert.match(share, /\/api\/consents/);
  assert.match(share, /bondhon#bondhon-circle/);
  assert.match(read(`${S}demo/DemoDataBar.tsx`), /alertdialog/);
  assert.match(read("src/app/api/demo/seed/route.ts"), /confirmation-required/);
});

test("calendar clear/future and water-habits layout guards", () => {
  const back = read(`${S}LookingBack.tsx`);
  assert.match(back, /ভবিষ্যৎ|Future/);
  const water = read(`${S}WaterHabits.tsx`);
  assert.match(water, /[০-৯]/); // Bangla numeral parsing present
  assert.match(read(`${S}shusthota-v6.css`), /minmax\(0, ?1fr\)/);
});

test("AI toggle enforced server-side, per-user limits, consent migration", () => {
  const auth = read(`${S}ai-route-auth.ts`);
  assert.match(auth, /shusthota_ai_consent/);
  assert.match(read(`${S}server-limits.ts`), /userKey/);
  assert.match(read("supabase/migrations/20261224020000_shusthota_ai_consent.sql"), /shusthota_ai_consent/);
  assert.match(read(`${S}ai-demo-store.ts`), /voice: false|voice:false/);
});

test("multi-role mother not blocked by active role", () => {
  assert.match(read("src/lib/shusthota/server.ts"), /roles !== undefined\) return profile\.roles\.includes\("mother"\)/);
  assert.match(read("src/lib/care/handlers.ts"), /approvedMother/);
  const migration = read("supabase/migrations/20261224030000_mother_role_membership.sql");
  assert.match(migration, /mvp_private_is_mother/);
  assert.match(migration, /prohor_care\.actor/);
  assert.match(migration, /mvp_care_list_consents/);
});

test("published guides readable, pause really pauses, stage honest", () => {
  assert.match(read(`${S}CalmSupport.tsx`), /পুরো গাইড পড়ুন|Read the full guide/);
  assert.match(read(`${S}voice/SpeakButton.tsx`), /speechSynthesis\.pause|\.pause\(\)/);
  assert.match(read(`${S}useLifeStage.ts`), /fromRecords/);
});

test("talking board naming: no user-facing AAC outside Barta and one definition", () => {
  const roots = ["src/app", "src/components", "src/features/adapt", "src/features/bondhon",
    "src/features/shonket", "src/features/jibonrekha", "src/features/product", "src/i18n", S];
  const offenders = [];
  const walk = (dir) => {
    for (const name of readdirSync(new URL(`../../${dir}`, import.meta.url))) {
      const path = join(dir, name);
      const full = new URL(`../../${path}`, import.meta.url);
      if (statSync(full).isDirectory()) walk(path);
      else if (/\.(tsx|ts)$/.test(name)) {
        const text = readFileSync(full, "utf8");
        for (const line of text.split("\n")) {
          if (/\bAAC\b|এএসি/.test(line) && !/^\s*(\/\/|\*|\/\*)/.test(line) && !/AACComposer|aac|import|from "|talking board \(AAC\)|কথা বলার বোর্ড \(AAC\)/.test(line)) {
            offenders.push(`${path}: ${line.trim().slice(0, 100)}`);
          }
        }
      }
    }
  };
  roots.forEach(walk);
  assert.deepEqual(offenders, []);
  assert.match(read("src/features/adapt/components/AACComposer.tsx"), /কথা বলার বোর্ড/);
  assert.match(read("src/features/adapt/components/AACComposer.tsx"), /Talking board/);
});
