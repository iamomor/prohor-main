import test from "node:test";
import assert from "node:assert/strict";
import { extractReviewCandidates, validateSourceUrl } from "./discover-source.mjs";

test("source discovery allows exact approved hosts and queues only pending passages", () => {
  for (const url of ["http://www.nhs.uk/x", "https://www.nhs.uk.evil.test/x", "https://www.nhs.uk@evil.test/x", "https://127.0.0.1/x"]) {
    assert.throws(() => validateSourceUrl(url));
  }
  const content = "<title>Synthetic reference</title><script><p>" + "untrusted ".repeat(20)
    + "</p></script><p>" + "Synthetic source paragraph for testing an extraction boundary. ".repeat(2) + "</p>";
  const rows = extractReviewCandidates(content, "https://www.nhs.uk/example", "postnatalVisits");
  assert.equal(rows.length, 1);
  assert.equal(rows[0].reviewStatus, "pending");
  assert.equal(rows[0].reviewedBy, null);
  assert.equal(rows[0].text.includes("untrusted"), false);
});
