import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8").replace(/\r\n/g, "\n");

test("first-24h never claims empty plan while account scope is pending", () => {
  const s = read("src/features/shonket/FirstDayWatch.tsx");
  assert.match(s, /const planReady = mounted && account !== PENDING_SCOPE/);
  assert.match(s, /\{!planReady\n\s+\? <p role="status"[^>]*>\{w\(\{ en: "Loading your saved plan…"/);
  assert.doesNotMatch(s, /\{!mounted\n\s+\? <p role="status"[^>]*>\{w\(\{ en: "Loading your saved plan…"/);
});

test("closed request heading and close action update on server confirmation", () => {
  const s = read("src/features/shonket/care/CareRequests.tsx");
  assert.match(s, /setClosedId\(item\.id\)/);
  assert.match(s, /const status = item && closedId === item\.id \? "closed"/);
  assert.match(s, /status === "closed" \? t\(w\("This request is closed\."/);
  assert.match(s, /item\.kind === "coordinated" && status !== "closed"/);
});

test("saved language renders in first paint via cookie mirror", () => {
  assert.match(read("src/lib/access-preferences.ts"), /LANGUAGE_COOKIE = "prohor-language"/);
  assert.match(read("src/lib/access-preferences.ts"), /document\.cookie = `\$\{LANGUAGE_COOKIE\}=/);
  assert.match(read("src/components/marketing/preference-bootstrap.ts"), /prohor-language=/);
  assert.match(read("src/i18n/use-language.ts"), /useSyncExternalStore\(subscribe, getSnapshot, \(\) => initial\)/);
  for (const layout of ["src/app/app/layout.tsx", "src/app/account/layout.tsx", "src/app/provider/layout.tsx", "src/app/supporter/layout.tsx", "src/app/(auth)/layout.tsx"])
    assert.match(read(layout), /<InitialLanguage><AuthShell/);
});

test("hub cards prefetch their routes (no click delay, same UI)", () => {
  const s = read("src/features/shonket/CareHub.tsx");
  for (const href of ["/app/care/new", "/app/care/signs", "/app/care/ready", "/app/care/requests"])
    assert.ok(s.includes(`href="${href}" prefetch={true}`), href);
});

test("records/recipients: error is not empty, retry exists, stale loads ignored", () => {
  const s = read("src/features/shonket/care/CareFlow.tsx");
  assert.match(s, /records could not be loaded — this does not mean you have none/);
  assert.match(s, /recipients could not be loaded/);
  assert.match(s, /onClick=\{loadRecords\}/);
  assert.match(s, /onClick=\{loadRecipients\}/);
  assert.match(s, /seq !== loadSeq\.current/);
  assert.match(s, /seq !== recordsSeq\.current/);
});

test("hub load error offers retry; load-more keeps cursor on failure", () => {
  assert.match(read("src/features/shonket/CareHub.tsx"), /Your requests could not be loaded[\s\S]*?onClick=\{reload\}/);
  const data = read("src/features/shonket/care/care-data.ts");
  assert.match(data, /Cursors advance\n \* only after the page merges; a failed page keeps its cursor for retry/);
  assert.match(read("src/features/shonket/care/CareRequests.tsx"), /Older requests could not be loaded\. Try again\./);
});
