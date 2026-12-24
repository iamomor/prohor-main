// Run: node --test src/features/poth/poth-text.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { loadTs } from "../voice/load-ts.mjs";

const { isPlausibleBdPhone, normalizeBdPhones, firstBdPhone } =
  await loadTs(new URL("./poth-text.ts", import.meta.url));

test("fake short numbers are refused", () => {
  for (const fake of ["123456", "111111", "999999", "0123456789", "01012345678", "0171234567", "call 01712345678"]) {
    assert.equal(isPlausibleBdPhone(fake), false, fake);
  }
});
test("real mobile, landline and short codes pass", () => {
  for (const real of ["01712345678", "০১৭১২৩৪৫৬৭৮", "+8801712345678", "8801712345678",
    "02-9612345", "031-612345", "0721-712345", "999", "16263"]) {
    assert.equal(isPlausibleBdPhone(real), true, real);
  }
});
test("extension never merges into the main number", () => {
  assert.equal(normalizeBdPhones("01712345678 ext 12"), "01712345678 ext 12");
  assert.equal(normalizeBdPhones("০১৭১২৩৪৫৬৭৮ ext ১২"), "01712345678 ext 12");
  assert.equal(firstBdPhone("01712345678 ext 12"), "01712345678");
});
test("two numbers separated by slash are kept, fakes are not half-kept", () => {
  assert.equal(normalizeBdPhones("01712345678 / 01812345678"), "01712345678 / 01812345678");
  assert.equal(normalizeBdPhones("01712345678/123456"), null);
  assert.equal(normalizeBdPhones("123456"), null);
  assert.equal(firstBdPhone("123456 / 01712345678"), "01712345678");
});
