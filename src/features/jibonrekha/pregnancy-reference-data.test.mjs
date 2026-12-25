import test from "node:test";
import assert from "node:assert/strict";
import { pregnancyReferenceGroups, pregnancyReferenceSources } from "./pregnancy-reference-data.ts";

const banglaScript = /[\u0980-\u09FF]/u;
const digitsOf = (text) => [...text.replace(/[০-৯]/gu, (d) => String("০১২৩৪৫৬৭৮৯".indexOf(d))).matchAll(/\d+(?:[./-]\d+)*/gu)].map((m) => m[0]);

test("every reference group and item has English fields with no Bangla script and identical numbers", () => {
  assert.ok(pregnancyReferenceGroups.length > 0);
  for (const group of pregnancyReferenceGroups) {
    for (const field of ["titleEn", "introEn"]) {
      assert.ok(group[field]?.trim(), `${group.id}.${field} missing`);
      assert.doesNotMatch(group[field], banglaScript, `${group.id}.${field} contains Bangla script`);
    }
    assert.deepEqual(digitsOf(group.introEn), digitsOf(group.intro), `${group.id} intro numbers differ`);
    assert.ok(group.items.length > 0);
    for (const item of group.items) {
      for (const field of ["titleEn", "contextEn"]) {
        assert.ok(item[field]?.trim(), `${group.id}/${item.title}.${field} missing`);
        assert.doesNotMatch(item[field], banglaScript, `${group.id} item ${field} contains Bangla script`);
      }
      assert.equal(item.detailsEn.length, item.details.length, `${group.id}/${item.title} detail count differs`);
      item.detailsEn.forEach((detail, index) => {
        assert.ok(detail.trim());
        assert.doesNotMatch(detail, banglaScript);
        assert.deepEqual(digitsOf(detail), digitsOf(item.details[index]), `${group.id}/${item.title} detail ${index} numbers differ`);
      });
      for (const source of item.sources) assert.ok(pregnancyReferenceSources[source]?.url.startsWith("https://"));
    }
  }
});
