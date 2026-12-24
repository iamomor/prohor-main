// Shusthota sharing/aggregates/spacing/leftovers round: pure helper
// behaviour plus source guards where behaviour needs a browser/DB.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { loadTs } from "../../src/features/voice/load-ts.mjs";

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");
const S = "src/features/shusthota/";
const fmt = await loadTs(new URL(`../../${S}format.ts`, import.meta.url));
const groups = await loadTs(new URL(`../../${S}share-groups.ts`, import.meta.url));

test("numerals never run together with units, counts or temperature", () => {
  assert.equal(fmt.temperatureC(17, "en"), "17\u00a0°C");
  assert.equal(fmt.temperatureC(17, "bn"), "১৭\u00a0°C");
  assert.equal(fmt.countWithWord(7, "days", "en"), "7 days");
  assert.equal(fmt.countWithWord(7, "দিন", "bn"), "৭ দিন");
  assert.equal(fmt.characterCount(0, 60, "অক্ষর", "bn"), "০ / ৬০\u00a0অক্ষর");
  assert.equal(fmt.numberWithUnit(250, "মি.লি.", "bn"), "২৫০ মি.লি.");
  for (const out of [fmt.temperatureC(17, "bn"), fmt.countWithWord(21, "টি শেয়ার", "bn")]) {
    assert.doesNotMatch(out, /[\u0980-\u09ff0-9][A-Za-z°]/u);
  }
});

test("shares group truthfully: named, sample-purpose, unnamed recipient", () => {
  const g = groups.groupShares([
    { who: "Dr Rahman", purpose: "Maternal wellness review and care coordination" },
    { who: "", purpose: "Demo seed share" },
    { who: "", purpose: "Maternal wellness review and care coordination" },
    { who: "Midwife", purpose: "নমুনা শেয়ার" },
  ]);
  // Named wins over sample purpose (bulk-stop protection): the named
  // sample-purpose share is named, not bulk-stoppable.
  assert.equal(g.named.length, 2);
  assert.equal(g.sample.length, 1);
  assert.equal(g.unnamed.length, 1);
  assert.equal(groups.shareGroupKind({ who: "", purpose: "Wellness review" }), "unnamed");
});

test("stop-all demo/no-recipient shares: confirm, existing revoke API, honest remainder", () => {
  const share = read(`${S}ShareSupport.tsx`);
  assert.match(share, /groupShares\(visibleGrants\)/);
  assert.match(share, /confirmStopAll/);
  assert.match(share, /Yes, stop them all/);
  assert.match(share, /No doctor or midwife is connected in Bondhon/);
  assert.match(share, /stopAllResult\.remaining/);
  assert.match(share, /\/api\/consents\/\$\{encodeURIComponent\(grant\.id\)\}\/revoke/);
  // Named shares are never part of the bulk group.
  assert.match(share, /const bulkGroup = \[\.\.\.groups\.sample, \.\.\.groups\.unnamed\]/);
  assert.doesNotMatch(share, /shared in this visit/);
  assert.match(read(`${S}ShusthotaRail.tsx`), /active share/);
});

test("weekly aggregates invalidate in-flight loads after deletion", () => {
  const back = read(`${S}LookingBack.tsx`);
  assert.match(back, /invalidatedBefore\.current = loadSeq\.current/);
  assert.match(back, /seq <= invalidatedBefore\.current/);
  assert.match(back, /checkIns: current\.checkIns\.filter/);
  // ShusthotaHistory.tsx was unmounted dead code and is deleted; the
  // mounted LookingBack surface carries the same invalidation contract.
  assert.match(back, /prohor-shusthota-checkin-changed/);
  assert.match(back, /WATER_CHANGED/);
});

test("spacing and Bengali numeral legibility in shared CSS/helpers", () => {
  const css = read(`${S}shusthota-v6.css`);
  assert.match(css, /\.sv6 \.num\{font-size:max\(\.92em,13\.5px\);font-weight:600/);
  assert.match(css, /:lang\(bn\) \.xs[^{]*\{font-size:max\(\.84em,13px\)\}/);
  assert.match(read(`${S}ShusthotaOverview.tsx`), /temperatureC\(outside\.feels, language\)/);
  assert.match(read(`${S}WaterHabits.tsx`), /characterCount\(name\.trim\(\)\.length, MAX_HABIT_CHARS/);
});

test("leftovers: talking board name, structured toasts re-render on language switch", () => {
  assert.match(read(`${S}DiaryPage.tsx`), /Talking board · tap to add words/);
  assert.match(read(`${S}DiaryPage.tsx`), /কথা বলার বোর্ড · ট্যাপ করে শব্দ যোগ করুন/);
  for (const file of ["CheckIn.tsx", "FoodMovement.tsx", "ShareSupport.tsx", "voice/MicButton.tsx"]) {
    const source = read(`${S}${file}`);
    assert.doesNotMatch(source, /set(Message|Error|Note)\(t\(\{ en:/, file);
  }
});

test("fault-12 leftovers: archive clears its input, clear disabled with reason, one date error, signed-out banner", () => {
  const water = read(`${S}WaterHabits.tsx`);
  assert.match(water, /clearArchivedName\(habit\)/);
  assert.match(water, /normalizeHabitLabel\(current\)/);
  const checkin = read(`${S}CheckIn.tsx`);
  assert.match(checkin, /nothingToClear/);
  assert.match(checkin, /Nothing saved yet to clear/);
  const back = read(`${S}LookingBack.tsx`);
  // Future-date message lives only in the field hint now.
  assert.doesNotMatch(back, /A future date cannot be used as a filter/);
  assert.match(back, /filterActive && !rangeInvalid && !futureRange/);
  const overview = read(`${S}ShusthotaOverview.tsx`);
  assert.match(overview, /error\.status === 401/);
  assert.match(overview, /You are signed out/);
  assert.match(overview, /href="\/sign-in"/);
});

test("shares with the same person are grouped without losing any, and same-named people stay apart", () => {
  const shares = [
    { id: "1", who: "Dr. A", granteeUserId: "a" }, { id: "2", who: "Dr. A", granteeUserId: "b" },
    { id: "3", who: "Dr. A", granteeUserId: "a" }, { id: "4", who: "Dr. C" }, { id: "5", who: "Dr. C" },
  ];
  assert.deepEqual(groups.groupByRecipient(shares).map(list => list.map(share => share.id)), [["1", "3"], ["2"], ["4", "5"]]);
});
