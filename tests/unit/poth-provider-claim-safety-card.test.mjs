import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const read = path => readFileSync(path, "utf8");

// A provider who is not a database reviewer must still reach the facility
// claim form; only the access-evidence reviewer parts stay reviewer-only.
for (const page of ["src/app/account/poth/review/page.tsx", "src/app/app/poth/review/page.tsx"]) {
  test(`provider claim is not blocked by reviewer status: ${page}`, () => {
    const source = read(page);
    assert.match(source, /pothReviewPageAccess/);
    assert.match(source, /import \{ PothFacilityClaim \}/);
    // The "not listed as a reviewer" explanation is only for people who can
    // use neither part of the page.
    assert.match(source, /!status\.reviewer && !status\.provider/);
    // Reviewer -> evidence form; provider-only -> the same claim form alone.
    assert.match(source, /status\.reviewer\s*\n?\s*\? <PothAccessReviewer/);
    assert.match(source, /: <PothFacilityClaim/);
  });
}

test("review page access reports provider independently of reviewer membership", () => {
  const source = read("src/features/poth/reviewer-access.ts");
  assert.match(source, /export async function pothReviewPageAccess/);
  assert.match(source, /profile\.role === "provider"/);
  assert.match(source, /roles\?\.includes\("provider"\)/);
  // A failed reviewer lookup still reports provider, so claiming is not
  // blocked by it; the claim RPC re-checks the role in the database.
  assert.match(source, /if \(row\.error\) return \{ reviewer: false, reason: "unavailable", provider \}/);
  // Existing callers keep the reviewer-only status shape.
  assert.match(source, /export async function pothReviewerStatus/);
});

// The merge dropped these definitions while keeping their usages: the empty
// safety-card section rendered, but a populated list crashed on personLabel
// (and polling/mother save on failures/accountRef), so the card vanished.
test("supporter safety cards define everything the populated state uses", () => {
  const source = read("src/features/shonket/SupporterSafetyCards.tsx");
  assert.match(source, /const accountRef = useRef<string \| null>\(null\)/);
  assert.match(source, /const failures = useRef\(0\)/);
  assert.match(source, /const personLabel = \(name: string \| undefined, id: string/);
  // Definitions come before the render that uses them.
  assert.ok(source.indexOf("const personLabel") < source.indexOf("cards.map"));
  // Backoff counter is wired, not just read by the poll schedule.
  assert.match(source, /failures\.current = 0/);
  assert.match(source, /failures\.current \+= 1/);
  assert.match(source, /15_000 \* 2 \*\* failures\.current/);
  // The session-changed explanation the merge dropped is back too.
  assert.match(source, /sessionChanged/);
  assert.match(source, /last confirmed list/);
  // Empty and populated states both render the same section.
  assert.match(source, /No mother has shared an active safety card with you/);
  assert.match(source, /cards\.map\(card =>/);
});
