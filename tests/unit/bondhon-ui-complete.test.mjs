// Bondhon complete UI pass (2026-12-24): RecordPicker polish, detail
// modal focus trap, duplicate sign-out/account entries, and the small
// UI faults fixed alongside them. Source-level, like the other rounds.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");
const picker = read("src/features/bondhon/RecordPicker.tsx");
const draft = read("src/features/bondhon/bondhon-draft.ts"); // picker units/search live here now (unit-tested)
const workspace = read("src/features/bondhon/BondhonWorkspace.tsx");
const detail = read("src/features/bondhon/CareRequestDetail.tsx");
const form = read("src/features/bondhon/CareRequestForm.tsx");
const home = read("src/features/bondhon/BondhonHome.tsx");
const tasks = read("src/features/bondhon/SupportTasksPanel.tsx");
const sharing = read("src/features/bondhon/SharingNow.tsx");
const inbox = read("src/features/shonket/care/ProviderInbox.tsx");
const shell = read("src/features/auth/AuthShell.tsx");
const css = read("src/features/bondhon/bondhon.module.css");

test("RecordPicker: indeterminate is real, not aria-checked=mixed on a native checkbox", () => {
  assert.match(picker, /node\.indeterminate = some/);
  assert.doesNotMatch(picker, /aria-checked/);
  assert.match(picker, /some fields chosen\. Tick to choose all fields/);
});

test("RecordPicker: search matches every term, in either language", () => {
  assert.match(draft, /terms\.every\(term => normalized\.some\(haystack => haystack\.includes\(term\)\)\)/);
  assert.match(picker, /recordSearchMatches\(unit\.items\.map\(haystack\), query\)/);
  assert.match(picker, /recordNames\[item\.record\.type\]\.en, recordNames\[item\.record\.type\]\.bn/);
  assert.match(picker, /recordDescription\(item\.record, "en"\) \?\? "", recordDescription\(item\.record, "bn"\)/);
  assert.match(picker, /Clear search/);
  assert.match(picker, /aria-describedby=\{`\$\{id\}-status`\}/);
});

test("RecordPicker: order is selection-independent, group counts are honest", () => {
  // No selected-first sort: ticking must not move the record.
  assert.doesNotMatch(picker, /Number\(isSelected\(b\)\) - Number\(isSelected\(a\)\)/);
  assert.match(draft, /Date\.parse\(b\.recordedAt\) - Date\.parse\(a\.recordedAt\)/);
  assert.match(picker, /of \$\{total\} cards shown/);
  assert.match(picker, /Show fewer cards/);
  assert.match(picker, /No records are available to share yet/);
  // One empty message, not search-empty plus only-chosen-empty together.
  assert.equal(picker.match(/No matching record/g).length, 1);
});

test("mother request detail is a native modal sheet with a focus trap", () => {
  assert.match(workspace, /view === "detail" && !provider && <AppDialog bare open className=\{`\$\{styles\.sheet\} \$\{styles\.sheetDialog\}`\} labelledBy="bondhon-detail-title"/);
  assert.match(workspace, /onClose=\{\(\) => setDetailEscape/);
  assert.doesNotMatch(workspace, /role="dialog" aria-modal="true" aria-label=\{t\(words\("Request and permissions"/);
});

test("close-ask (unsent follow-up) is focused, Escape keeps writing, provider sees it too", () => {
  assert.match(detail, /closeAskRef\.current\?\.focus\(\)/);
  assert.match(detail, /const closeAskBox = closeAsk \?/);
  assert.equal(detail.match(/\{closeAskBox\}/g).length, 2, "mother + provider");
  assert.match(detail, /event\.preventDefault\(\); event\.stopPropagation\(\); setCloseAsk\(false\)/);
  // Throwing away also clears the saved follow-up draft.
  assert.match(detail, /localStorage\.removeItem\(`bondhon-followup:/);
  assert.match(form, /closeAskRef\.current\?\.focus\(\)/);
  assert.equal(form.match(/ref=\{closeAskRef\}/g).length, 1, "one shared close dialog");
});

test("duplicate sign-out removed: supporter page and provider inbox keep the sidebar one", () => {
  assert.doesNotMatch(read("src/app/supporter/page.tsx"), /SignOutButton/);
  assert.doesNotMatch(inbox, /SignOutButton/);
  assert.match(shell, /<SignOutButton variant="icon"/);
});

test("duplicate account entries cleaned up, destinations preserved", () => {
  // Header chip only where the sidebar card is not visible (below lg).
  assert.match(shell, /className="account-chip lg:!hidden"/);
  // Sidebar footer (2026-12-25): privacy/share box removed for every role;
  // sharing stays reachable from nav, account identity is the bottom card.
  assert.doesNotMatch(shell, /prohor-secondary-panel|Private by design/);
  assert.match(shell, /<SendFeedbackButton \/>/);
  assert.match(shell, /side-user-card/);
  // Original provider nav restored exactly (UI restore 2026-12-24).
  assert.match(workspace, /href="\/provider">\{t\(words\("Dashboard"/);
  assert.match(workspace, /href="\/account">\{t\(words\("Account and roles"/);
  assert.match(workspace, /href="\/poth"/); // original Find care link restored
  assert.match(workspace, /href="\/account\/poth#poth-sos"/); // emergency link stays in-shell
});

test("request cards: no list inside a button, progress still announced", () => {
  assert.doesNotMatch(home, /<ol className=\{styles\.dotSteps\}/);
  assert.match(home, /<span className=\{styles\.dotSteps\} aria-hidden="true">/);
  assert.match(home, /sr-only">\{t\(words\("Progress"/);
  assert.doesNotMatch(css, /\.dotSteps li/);
  // Original request list restored: no filter pills (UI restore).
  assert.doesNotMatch(home, /filter === key/);
});

test("support tasks: no duplicated helper notice, Escape cancels confirms, empty lanes speak", () => {
  assert.equal(tasks.match(/Add your husband, mother or sister as a helper/g).length, 1);
  assert.match(tasks, /if \(event\.key === "Escape"\) setConfirmCancel\(null\)/);
  assert.match(tasks, /if \(event\.key === "Escape"\) setConfirmDelete\(null\)/);
  assert.equal(tasks.match(/Nothing here yet/g).length, 2, "mother lanes + supporter board");
});

test("sharing outcome takes focus and dismiss returns it to the heading", () => {
  assert.match(sharing, /outcomeRef\.current\?\.focus\(\)/);
  assert.match(sharing, /document\.getElementById\(`\$\{id\}-now`\)\?\.focus\(\)/);
});

test("provider inbox: table region keyboard-scrollable, page error shown once", () => {
  assert.match(inbox, /overflowX: "auto" \}\} tabIndex=\{0\} role="region"/);
  assert.match(inbox, /problem && problem !== "page"/);
});

test("small surfaces: locale digits/time, ring label clamp, backdrop cancel", () => {
  assert.match(read("src/features/bondhon/RequestTracker.tsx"), /language === "bn" \? "bn-BD" : "en-GB"/);
  assert.match(read("src/features/bondhon/BondhonGuide.tsx"), /digits\(index \+ 1, language\)/);
  assert.match(read("src/features/bondhon/SharingRing.tsx"), /Math\.min\(Math\.max\(x, 62\), SIZE - 62\)/);
  assert.match(read("src/features/bondhon/RevokeDialog.tsx"), /event\.target === dialog\.current && !busy/);
});

test("CSS pass: composer lines, tick room, contrast, focus everywhere", () => {
  assert.match(css, /\.compose > \.meta \{ display: block;/);
  assert.match(css, /\.purposeCard \{ padding-inline-end: 2\.75rem; \}/);
  assert.match(css, /\.personLeftSoon \{ color: var\(--pro-text\); \}/);
  assert.match(css, /\.familySection :is\(button, a, summary, input, select, textarea\):focus-visible/);
  assert.match(css, /\.introColumns input\[type="date"\] \{ max-width: 100%; min-width: 0; \}/);
});

test("workspace: one try-again, neutral loading words for mothers", () => {
  assert.match(workspace, /failed && !provider && !items\.length && <button/);
  assert.match(workspace, /Checking your requests…/);
});

test("recipient wording is honest for real and demo recipients alike", () => {
  assert.match(form, /Loading approved recipients…/);
  assert.match(form, /Only approved recipients are listed/);
  assert.match(form, /words\("Approved recipient — record sharing not confirmed, so messages only here", "অনুমোদিত প্রাপক — রেকর্ড শেয়ার নিশ্চিত নয়, তাই এখানে শুধু বার্তা"\)/);
  assert.doesNotMatch(form, /approved demo|Demo provider|demo doctor|demo account", "ডেমো অ্যাকাউন্ট"\}\)\}`/);
});

test("stop-all pages until nextCursor is null, honest error past the bound", () => {
  assert.match(workspace, /for \(let page = 0; page < 200; page\+\+\)/);
  assert.match(workspace, /if \(!after\) \{\s+const unique/);
  assert.match(workspace, /throw new Error\("Too many requests to load every share"\)/);
  assert.match(workspace, /Repeated pagination cursor/);
  assert.doesNotMatch(workspace, /page < 25/);
});

test("standalone grants are never presented as active sharing, stop stays", () => {
  const share = read("src/features/shusthota/ShareSupport.tsx");
  assert.match(share, /standalone: grant\.standalone/);
  assert.match(share, /Permission saved, but not sent to anyone yet/);
  assert.match(share, /activeShareCount = visibleGrants\.filter\(grant => grant\.standalone !== true\)\.length/); // revoked/expired excluded too
  assert.match(share, /onShares\?\.\(loading \|\| consentsFailed \? null : activeShareCount\)/);
  assert.match(share, /Permission saved for a named person — not sent yet/);
  // Stop ability is untouched for standalone rows.
  assert.match(share, /confirmStopId/); assert.match(share, /void stop\(grant\)/);
  const provider = read("src/features/shusthota/ProviderWellnessSharing.tsx");
  assert.match(provider, /Saved permission — not sent yet/);
});
