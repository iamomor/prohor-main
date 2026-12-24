// Mother surfaces QA round (production 2026-12-24, bugs 4-10): first-24h plan
// disconnect, mental-tab crisis block, EN persistence, leave/cancel confirm,
// visible print preview, loading false-zero, AAC panel / listen / location.
// Pure logic where it exists, source-order checks for JSX wiring Node cannot run.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8").replace(/\r\n/g, "\n");
const fdw = read("src/features/shonket/FirstDayWatch.tsx");
const guides = read("src/features/shonket/care/CareGuides.tsx");
const hub = read("src/features/shonket/CareHub.tsx");
const flow = read("src/features/shonket/care/CareFlow.tsx");
const frame = read("src/features/shonket/care/CareFrame.tsx");
const requests = read("src/features/shonket/care/CareRequests.tsx");
const legacy = read("src/features/shonket/MyRequests.tsx");
const emergency = read("src/features/shonket/EmergencyActions.tsx");
const css = read("src/features/shonket/care/care.css");
const topic = await import("../../src/features/shonket/topic-content.ts");
const logic = await import("../../src/features/shonket/care/care-flow-logic.ts");

test("4: first-24h reads the same saved plan as Get ready; stale empty draft cannot cover it", () => {
  assert.match(fdw, /useSyncExternalStore\(subscribeWatch, \(\) => readWatch\(scope\)/, "same account-scoped watch store as ready");
  assert.match(fdw, /data-saved-plan/, "saved plan is visible without opening the edit form");
  assert.match(fdw, /planPrintLines\(saved, null, printExtra\)/, "summary comes from the saved plan, not a draft");
  // A draft restored over a plan saved since (e.g. on Get ready) is discarded.
  assert.match(fdw, /samePlan \|\| \(!hasSavedPlan\(restored\) && hasSavedPlan\(current\)\)/);
  assert.match(fdw, /localStorage\.removeItem\(watchDraftKey\(scope\)\)/);
  // Edits still cannot wipe the saved plan silently.
  assert.match(fdw, /confirmEmptySave/);
});

test("4: first-24h shows latest request status in the signed-in surface only", () => {
  assert.match(fdw, /loadMyRequests\(body\.account\.userId/, "same request list as My requests");
  assert.match(fdw, /items\.find\(entry => isOpen\(entry\)\) \?\? items\[0\]/, "open request first");
  assert.match(fdw, /\/app\/care\/status\?id=/);
  assert.match(fdw, /if \(!inApp\) return;/, "public page does not fetch account data");
  assert.match(fdw, /request\.kind === "loading"/, "loading is named, not zero/none");
  assert.match(fdw, /request\.kind === "error"/, "error is not shown as no requests");
});

test("5: mental tab puts 999/16263 crisis block at the top, crisis group first", () => {
  const groups = topic.orderedTopicGroups("perinatal-mental-health");
  assert.equal(groups[0].urgency, "soon", "severe depression / suicidal thoughts group first");
  assert.match(guides, /orderedTopicGroups\(topic\)/, "tab uses crisis-first ordering like the detail page");
  const crisisAt = guides.indexOf('className="crisis-top"');
  const introAt = guides.indexOf("t(content.intro)");
  const groupsAt = guides.indexOf("<SignGroups groups={groups} />");
  assert.ok(crisisAt > -1 && crisisAt < introAt && crisisAt < groupsAt, "crisis block before feelings text and groups");
  const block = guides.slice(crisisAt, introAt);
  assert.match(block, /href="tel:999"/);
  assert.match(block, /href="tel:16263"/);
  assert.ok(block.indexOf("tel:999") < block.indexOf("tel:16263"), "999 dominant, first");
  // Other tabs: urgent strip at the top too, not only a bottom row.
  assert.match(guides, /quiet-urgent/);
  assert.match(css, /\.sk \.crisis-top/);
});

test("6: language choice is re-synced on every mother surface; topic line follows it", () => {
  assert.match(frame, /export function useLanguageSync\(\)/);
  assert.match(frame, /prohor-access-preferences-v1/, "same store key the shell reads");
  assert.match(frame, /pageshow/, "back/forward-cache restore re-syncs");
  assert.match(frame, /useLanguageSync\(\);\n  const \[drawer/, "CareFrame (hub/new/signs/ready/requests) syncs");
  for (const [name, src] of [["first-24h", fdw], ["safety", read("src/features/shonket/SafetyHome.tsx")],
    ["warning signs", read("src/features/shonket/WarningSigns.tsx")]]) {
    assert.match(src, /useLanguageSync\(\)/, `${name} syncs language`);
  }
  // A restored draft carrying the Bangla purpose label localizes in EN mode.
  assert.match(flow, /PURPOSES\.find\(p => p\.en === value \|\| p\.bn === value\)/);
  assert.match(flow, /p\.bn === restored\.purpose\)\?\.en/, "resume normalizes purpose to its key");
});

test("7: leaving/cancelling with a meaningful draft asks; empty draft never prompts", () => {
  const empty = { step: 1, method: null, message: "", concerns: [], to: null, own: "", phone: "", retry: null };
  assert.equal(logic.hasMeaningfulDraft(empty), false, "empty draft: no prompt");
  assert.equal(logic.hasMeaningfulDraft({ ...empty, method: "aac" }), true, "method alone is a draft");
  assert.equal(logic.hasMeaningfulDraft({ ...empty, concerns: ["fever"] }), true);
  assert.match(flow, /const meaningful = hasMeaningfulDraft/);
  assert.match(flow, /if \(meaningful\) \{ setConfirmCancel\(true\); return; \}/, "cancel confirms for any draft");
  assert.match(flow, /addEventListener\("beforeunload", warn\)/);
  assert.match(flow, /document\.addEventListener\("click", intercept, true\)/, "in-app links ask first");
  assert.match(flow, /url\.origin !== window\.location\.origin/, "external/tel links never blocked");
  assert.match(flow, /Leave, keep my draft/, "leaving keeps the draft, honestly stated");
});

test("8: print opens a visible preview first on ready and first-24h", () => {
  for (const [name, src] of [["ready", guides], ["first-24h", fdw]]) {
    assert.match(src, /showPrint/, `${name} has preview state`);
    assert.match(src, /aria-expanded=\{showPrint\}/, `${name} print button announces the preview`);
    assert.match(src, /Print this plan/, `${name} preview has the actual print action`);
    assert.match(src, /no print window opens/, `${name} explains the no-dialog fallback`);
    assert.match(src, /preview shows the saved plan, not your unsaved edit/, `${name} warns about unsaved edits`);
  }
  assert.match(css, /@media print\{\.sk \.print-preview\{display:none!important\}\}/, "preview does not duplicate in print");
});

test("9: no false zero counts or empty states while loading", () => {
  // Requests sheet + bottom count
  assert.match(requests, /if \(items === null\) sheet\.here\[0\]/);
  assert.match(requests, /items === null\n\s+\? t\(error \?/, "bottom count hidden while loading/error");
  // Legacy requests count line
  assert.match(legacy, /\{!loading && !error && <p className="text-sm text-pro-muted"/);
  // Hub / ready readiness ring while the contact is still loading
  assert.match(hub, /ready\.contact\.kind === "loading" \? "…"/);
  assert.match(guides, /contact\.kind === "loading" \? "…"/);
  assert.match(guides, /Checking your saved contact…/, "contact step does not read 'not saved' while loading");
  // First-24h plan/watch before the saved watch is read
  assert.match(fdw, /Loading your saved plan…/);
  assert.match(fdw, /planReady && state\.state === "not_started"/, "no false 'not started' flash");
});

test("10: AAC tools collapse per wizard step; listen reason; location time/accuracy/refresh", () => {
  assert.match(flow, /Communication and access/, "global tools panel is collapsed on step change");
  assert.match(flow, /toggle\?\.click\(\)/);
  assert.match(flow, /setDict\(false\)/, "dictation panel also resets per step");
  assert.match(fdw, /Listen needs a voice installed/, "grey Listen button is explained");
  assert.match(emergency, /position\.timestamp/, "location time is kept");
  assert.match(emergency, /coords\.accuracy/, "location accuracy is kept");
  assert.match(emergency, /Update my location/, "location can be refreshed");
  assert.match(emergency, /maximumAge: refresh \? 0 : 120000/, "refresh is a fresh fix");
  assert.match(emergency, /refreshFailed/, "failed refresh keeps and names the earlier fix");
  assert.match(emergency, /disabled=\{place\.kind === "asking"\}/, "real disabled state while asking");
});
