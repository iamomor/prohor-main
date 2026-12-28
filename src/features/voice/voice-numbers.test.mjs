// Run: node --test src/features/voice/voice-numbers.test.mjs   (Node 22.13+, no dependencies)
import { test } from "node:test";
import assert from "node:assert/strict";
import { loadTs } from "./load-ts.mjs";

const { parseSpokenNumber, parseMeasurement, findNumbers, parseWater, parsePregnancyAge } = await loadTs(new URL("./voice-numbers.ts", import.meta.url));
const plain = (value) => JSON.parse(JSON.stringify(value));

test("spoken Bangla and English numbers, Bangla and Latin digits", () => {
  for (const [said, want] of [["এগারো দশমিক দুই", "11.2"], ["১১.২", "11.2"], ["11.2", "11.2"], ["eleven point two", "11.2"],
    ["একশো বিশ", "120"], ["আশি", "80"], ["ছয় দশমিক পাঁচ", "6.5"], ["শূন্য", "0"], ["বাষট্টি", "62"], ["নিরানব্বই", "99"],
    ["one hundred and twenty", "120"], ["sixty two", "62"], ["দুইশো", "200"], ["এক শো দশ", "110"]])
    assert.equal(parseSpokenNumber(said), want, said);
  assert.equal(parseSpokenNumber("অনেক"), null);
  assert.equal(parseSpokenNumber(""), null);
});

test("every number in a sentence, in order", () => {
  assert.deepEqual(plain(findNumbers("প্রেশার একশো বিশ বাই আশি")), ["120", "80"]);
  assert.deepEqual(plain(findNumbers("রক্তচাপ ১২০/৮০")), ["120", "80"]);
  assert.deepEqual(plain(findNumbers("কিছু না")), []);
});

test("measurements from what she says", () => {
  assert.deepEqual(plain(parseMeasurement("আমার হিমোগ্লোবিন এগারো দশমিক দুই")), { kind: "hemoglobin", values: ["11.2"], unit: "g/dL" });
  assert.deepEqual(plain(parseMeasurement("hb 11.2")), { kind: "hemoglobin", values: ["11.2"], unit: "g/dL" });
  for (const s of ["প্রেশার একশো বিশ বাই আশি", "BP 120 by 80 likho", "blood pressure 120/80", "রক্তচাপ ১২০/৮০"])
    assert.deepEqual(plain(parseMeasurement(s)), { kind: "blood_pressure", values: ["120", "80"], unit: "mm[Hg]" }, s);
  assert.deepEqual(plain(parseMeasurement("ওজন বাষট্টি কেজি")), { kind: "weight", values: ["62"], unit: "kg" });
  assert.deepEqual(plain(parseMeasurement("my weight is 62 kg")), { kind: "weight", values: ["62"], unit: "kg" });
});

test("questions, missing numbers and half a blood pressure are not measurements", () => {
  for (const s of ["আমার হিমোগ্লোবিন কেমন?", "what is a normal blood pressure", "হিমোগ্লোবিন", "BP 120", "ওজন কত হওয়া উচিত"])
    assert.equal(parseMeasurement(s), null, s);
});

test("water she drank, in millilitres; an amount without a unit is never guessed", () => {
  for (const [said, want] of [["ajke ami 500ml pani khelam", 500], ["আজকে আমি ৫০০ মিলি পানি খেলাম", 500], ["আমি পাঁচশো মিলি পানি খেলাম", 500],
    ["দুই গ্লাস পানি খেয়েছি", 500], ["pani khaisi 2 glass", 500], ["এক লিটার পানি খাইছি", 1000], ["আধা লিটার পানি শেষ করলাম", 500],
    ["দেড় লিটার পানি খেলাম", 1500], ["i drank 300 ml of water", 300], ["আধা ঘণ্টা আগে ২৫০ মিলি পানি খেলাম", 250],
    ["পানি খেয়েছি ৫০০", null], ["অনেক পানি খেয়েছি", null], ["৯০ লিটার পানি", null]])
    assert.equal(parseWater(said), want, said);
});

test("how far along she is: months or weeks she said, else null", () => {
  for (const [said, want] of [["amar 7 mash cholche", { unit: "month", value: 7 }], ["আমার সাত মাস চলছে", { unit: "month", value: 7 }],
    ["আমি ২৮ সপ্তাহের গর্ভবতী", { unit: "week", value: 28 }], ["i am five months pregnant", { unit: "month", value: 5 }], ["ami 32 week pregnant", { unit: "week", value: 32 }],
    ["আমার সাড়ে সাত মাস চলছে", null], ["৬ মাস ২ সপ্তাহ", null], ["১২ মাস চলছে", null], ["৫০ সপ্তাহ", null], ["আমি গর্ভবতী", null]])
    assert.deepEqual(plain(parsePregnancyAge(said)), want, said);
});
