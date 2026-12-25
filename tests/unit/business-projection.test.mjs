import assert from "node:assert/strict";
import test from "node:test";
import { base, presets, project, projectionCsv } from "../../src/lib/business/projection.ts";

const zero = Object.fromEntries(Object.keys(base).map(key => [key, 0]));
const close = (value, expected) => assert.ok(Math.abs(value - expected) < 1e-7, `${value} != ${expected}`);

test("a quarter mix of each prepaid plan uses catalog rates and allocates earned revenue over service", () => {
  const projection = project({ ...zero, initialMothers: 4, motherConversion: 100, careMix: 25, annualMix: 25 });
  close(projection.monthlyEquivalent, (149 * 2 + 799 / 6 + 1499 / 12) / 4);
  const [first] = projection.rows;
  assert.equal(first.payingMothers, 4);
  assert.equal(first.cash, 2596);
  close(first.recognized, 298 + 799 / 6 + 1499 / 12);
  close(first.deferred, first.cash - first.recognized);
  assert.equal(projection.rows[6].prepaidExpired, 1);
  assert.equal(projection.rows[6].cash, 298);
  assert.equal(projection.rows[12].payingMothers, 2);
  assert.equal(projection.annualRows[0].recognized, 298 * 12 + 799 + 1499);
  close(projection.annualRows[0].deferred, 0);
});

test("six-month renewals charge once and refunds remove modeled prepaid starts", () => {
  const { rows } = project({ ...zero, initialMothers: 10, motherConversion: 100, careMix: 100, renewal: 50, refund: 20 });
  assert.equal(rows[0].cash, 7990);
  assert.equal(rows[0].refunds, 1598);
  assert.equal(rows[0].payingMothers, 8);
  assert.equal(rows[6].prepaidExpired, 8);
  assert.equal(rows[6].prepaidRenewed, 3.2);
  assert.equal(rows[6].cash, 3196);
  close(rows[6].recognized, 799 * 3.2 / 6);
});

test("maternal lifetime contribution preserves all months of the paid prepaid term", () => {
  const annual = project({ ...zero, initialMothers: 1, motherConversion: 100, annualMix: 100 }).rows[0];
  assert.equal(annual.motherLTV, 1499);
  const pass = project({ ...zero, initialMothers: 1, motherConversion: 100, careMix: 100, renewal: 50 }).rows[0];
  close(pass.motherLTV, 799 + 799 / 2);
});

test("gift funding, acceptance and service do not count as independent mother subscriptions", () => {
  const { rows } = project({ ...zero, giftPlus: 2, giftCare: 2, giftAnnual: 2, giftAcceptance: 50, fee: 3, giftFx: 2 });
  const giftAmount = 2 * (149 + 799 + 1499);
  assert.equal(rows[0].cash, giftAmount);
  assert.equal(rows[0].recognized, 0);
  assert.equal(rows[0].deferred, giftAmount);
  assert.equal(rows[0].paidEntitlements, 0);
  close(rows[0].processing, giftAmount * .05);
  assert.equal(rows[1].paidEntitlements, 3);
  assert.equal(rows[1].payingMothers, 0);
  assert.equal(rows[1].motherRevenue, 0);
  assert.equal(rows[1].mrr, 0);
  assert.equal(rows[1].refunds, giftAmount / 2);
  close(rows[1].giftRecognized, 149 + 799/6 + 1499/12);
  assert.equal(rows[2].giftExpired, 1);
  assert.equal(rows[7].giftExpired, 2);
});

test("doctor conversion, churn and B2B revenue use eligible accounts and the catalog", () => {
  const { rows } = project({ ...zero, initialDoctors: 10, newDoctors: 2, doctorConversion: 50, doctorChurn: 50,
    paidDoctorCost: 30, freeCost: 5, doctorAcquisition: 40 });
  assert.equal(rows[0].payingDoctors, 6);
  assert.equal(rows[0].doctorRevenue, 3594);
  assert.equal(rows[0].variable, 210);
  assert.equal(rows[0].acquisition, 80);
  assert.equal(rows[0].doctorCAC, 80);
  assert.equal(rows[0].doctorUnit, 569);
  assert.equal(rows[0].doctorLTV, 1138);
  assert.equal(rows[1].doctorChurned, 3);
  assert.equal(rows[1].payingDoctors, 4);
});

test("free operating costs and subsidy caps are included before break-even", () => {
  const { rows, sustainedBreakEven, cashBreakEven } = project({
    ...zero, initialMothers: 10, motherConversion: 50, freeCost: 3, paidMotherCost: 8, aiOcr: 2,
    subsidyUse: 100, subsidyVisits: 2, subsidyAverage: 50, invitationShare: 40, personnel: 500,
  });
  const first = rows[0];
  assert.equal(first.subsidy, 350);
  assert.equal(first.subsidyExposure, 350);
  assert.equal(first.freeService, 15);
  assert.equal(first.variable, 75);
  assert.equal(first.contribution, 320);
  assert.equal(first.result, -180);
  assert.equal(first.motherLTV, null);
  assert.equal(first.motherCAC, null);
  assert.equal(sustainedBreakEven, null);
  assert.equal(cashBreakEven, null);
  const gifts = project({ ...zero, giftPlus: 1, giftAcceptance: 100, personnel: 120 });
  assert.equal(gifts.cashBreakEven, 1);
  assert.equal(gifts.operatingBreakEven, 2);
  assert.equal(gifts.sustainedBreakEven, 2);
});

test("zero customers and zero conversion avoid undefined arithmetic", () => {
  const empty = project(zero).rows[0];
  assert.equal(empty.recognized, 0);
  assert.equal(empty.totalCosts, 0);
  assert.equal(empty.arpa, null);
  assert.equal(empty.contributionRate, null);
  assert.equal(empty.motherPayback, null);
  const free = project({ ...zero, initialMothers: 2, newMothers: 1, freeCost: 10 }).rows[0];
  assert.equal(free.recognized, 0);
  assert.equal(free.result, -30);
  assert.equal(free.motherCAC, null);
  assert.equal(free.subsidy, 0);
});

test("invalid or missing assumptions fail closed", () => {
  for (const invalid of [{ careMix: 101 }, { careMix: 65, annualMix: 36 }, { newMothers: .5 },
    { fee: -1 }, { initialDoctors: 1_000_001 }, { refund: Infinity }, { subsidyAverage: 51 }, { initialMothers: undefined }]) {
    assert.throws(() => project({ ...zero, ...invalid }), RangeError);
  }
});

test("36 monthly rows reconcile annual results, deferred cash and CSV", () => {
  for (const [name, assumptions] of Object.entries(presets)) {
    const projection = project(assumptions);
    const { rows, annualRows } = projection;
    assert.equal(rows.length, 36);
    assert.equal(annualRows.length, 3);
    for (const row of rows) {
      close(row.netCash, row.cash - row.refunds);
      close(row.deferred, rows.slice(0, row.month).reduce((total, item) => total + item.netCash - item.recognized, 0));
      close(row.cumulativeCash, rows.slice(0, row.month).reduce((total, item) => total + item.netCash - item.totalCosts, 0));
      assert.ok(row.deferred >= -1e-7);
    }
    for (const { year, recognized } of annualRows)
      close(recognized, rows.slice(year * 12 - 12, year * 12).reduce((sum, row) => sum + row.recognized, 0));
    const [header, first, ...csv] = projectionCsv(name, assumptions, projection).trimEnd().split("\r\n").map(line => line.split(","));
    assert.equal(csv.length, 35);
    assert.deepEqual(first.slice(0, 3), [name, "BDT", "hypothetical"]);
    assert.equal(Number(first[header.indexOf("cash")]), Number(rows[0].cash.toFixed(6)));
    assert.equal(Number(csv[34][header.indexOf("recognized")]), Number(rows[35].recognized.toFixed(6)));
  }
});
