import { pricingPlans } from "../membership/catalog.ts";
import { careAssumptions } from "../membership/care-benefits.ts";

export const commercialPlans = ["mother_plus", "care_pass", "motherhood_pass", "doctor_pro"].map(id =>
  pricingPlans.find(plan => plan.id === id)!);
const [plus, pass, annual, doctor] = commercialPlans;
export const horizon = 36;

export const base = {
  initialMothers: 500, initialDoctors: 35, newMothers: 300, newDoctors: 24,
  motherConversion: 8, doctorConversion: 15, freeAttrition: 6, motherChurn: 7, doctorChurn: 5,
  careMix: 25, annualMix: 15, renewal: 35, giftPlus: 8, giftCare: 5, giftAnnual: 2, giftAcceptance: 70,
  refund: 3, fee: 3, giftFx: 2, personnel: 60_000, hosting: 7_000, operations: 8_000, marketing: 5_000,
  motherAcquisition: 40, doctorAcquisition: 120, freeCost: 4, paidMotherCost: 12, paidDoctorCost: 35,
  aiOcr: 3, subsidyUse: 25, subsidyVisits: 1, invitationShare: 20, subsidyAverage: 30,
};
export type Assumptions = typeof base;
export type Scenario = "conservative" | "base" | "optimistic";
export const presets: Record<Scenario, Assumptions> = {
  conservative: { ...base, newMothers: 120, newDoctors: 9, motherConversion: 4, doctorConversion: 7,
    motherChurn: 12, doctorChurn: 9, renewal: 18, giftPlus: 3, giftCare: 1, giftAnnual: 0,
    giftAcceptance: 45, fee: 4, refund: 6, aiOcr: 6, subsidyUse: 40 },
  base,
  optimistic: { ...base, newMothers: 650, newDoctors: 50, motherConversion: 14, doctorConversion: 24,
    motherChurn: 5, doctorChurn: 3, renewal: 50, giftPlus: 20, giftCare: 12, giftAnnual: 6, giftAcceptance: 85 },
};

export const percentKeys = new Set<keyof Assumptions>([
  "motherConversion", "doctorConversion", "freeAttrition", "motherChurn", "doctorChurn",
  "careMix", "annualMix", "renewal", "giftAcceptance", "refund", "fee", "giftFx",
  "subsidyUse", "invitationShare",
]);
export const countKeys = new Set<keyof Assumptions>([
  "initialMothers", "initialDoctors", "newMothers", "newDoctors", "giftPlus", "giftCare", "giftAnnual",
]);
export function maxAssumption(key: keyof Assumptions) {
  if (percentKeys.has(key)) return 100;
  if (key === "subsidyAverage") return (careAssumptions.membership + careAssumptions.invitation) / 100;
  if (key === "subsidyVisits") return careAssumptions.maxVisits;
  return 1_000_000;
}
export function validAssumptions(input: Assumptions) {
  return Boolean(input) && (Object.keys(base) as (keyof Assumptions)[]).every(key =>
    Number.isFinite(input[key]) && input[key] >= 0 && input[key] <= maxAssumption(key)
    && (!countKeys.has(key) || Number.isInteger(input[key])))
    && input.careMix + input.annualMix <= 100;
}

type Term = { expires: number; count: number; monthly: number };
const share = (value: number) => value / 100;
const ratio = (numerator: number, denominator: number) => denominator > 0 ? numerator / denominator : null;
const sum = <T>(rows: readonly T[], value: (row: T) => number) => rows.reduce((total, row) => total + value(row), 0);
const termRevenue = (terms: Term[]) => sum(terms, term => term.count * term.monthly);
const termCount = (terms: Term[]) => sum(terms, term => term.count);

export function project(input: Assumptions) {
  if (!validAssumptions(input)) throw new RangeError("Invalid financial assumptions");
  const a = input;
  const mixes = [1 - share(a.careMix + a.annualMix), share(a.careMix), share(a.annualMix)];
  const giftCounts = [a.giftPlus, a.giftCare, a.giftAnnual];
  const motherPlans = [plus, pass, annual];
  const monthlyEquivalent = sum(motherPlans, (plan) => plan.price / plan.durationMonths! * mixes[motherPlans.indexOf(plan)]);
  const giftCash = sum(motherPlans, plan => plan.price * giftCounts[motherPlans.indexOf(plan)]);
  const policyCap = (careAssumptions.membership + share(a.invitationShare) * careAssumptions.invitation) / 100;
  const subsidyPerEntitlement = share(a.subsidyUse) * a.subsidyVisits * Math.min(a.subsidyAverage, policyCap);
  const twelveMonthContribution = mixes[0] > 0 && !a.motherChurn ? null : sum(motherPlans, plan => {
    const recurring = plan.billing === "monthly";
    const duration = plan.durationMonths!;
    const factor = recurring ? 1 - share(a.motherChurn) : share(a.renewal) * (1 - share(a.refund));
    const monthlyPrice = plan.price / duration;
    const net = monthlyPrice * (recurring ? 1 - share(a.refund) : 1) - monthlyPrice * share(a.fee)
      - a.paidMotherCost - a.aiOcr - subsidyPerEntitlement;
    const retainedMonths = sum(Array.from({ length: 12 }, (_, index) => index),
      index => factor ** (recurring ? index : Math.floor(index / duration)));
    return mixes[motherPlans.indexOf(plan)] * net * retainedMonths;
  });
  let freeMothers = a.initialMothers, freeDoctors = a.initialDoctors, monthlyMothers = 0, payingDoctors = 0;
  let careTerms: Term[] = [], annualTerms: Term[] = [], sponsoredTerms: Term[] = [];
  let cumulativeCash = 0, deferred = 0;
  const rows = Array.from({ length: horizon }, (_, index) => {
    const month = index + 1;
    const openingMothers = freeMothers + monthlyMothers + termCount(careTerms) + termCount(annualTerms) + termCount(sponsoredTerms);
    const openingDoctors = freeDoctors + payingDoctors;
    const priorMothers = monthlyMothers + termCount(careTerms) + termCount(annualTerms);
    const priorDoctors = payingDoctors;
    const motherAttrition = freeMothers * share(a.freeAttrition);
    const doctorAttrition = freeDoctors * share(a.freeAttrition);
    freeMothers -= motherAttrition;
    freeDoctors -= doctorAttrition;
    const conversionsM = (a.newMothers + (index === 0 ? freeMothers : 0)) * share(a.motherConversion);
    const conversionsD = (a.newDoctors + (index === 0 ? freeDoctors : 0)) * share(a.doctorConversion);
    freeMothers += a.newMothers - conversionsM;
    freeDoctors += a.newDoctors - conversionsD;

    const motherChurned = monthlyMothers * share(a.motherChurn);
    const doctorChurned = payingDoctors * share(a.doctorChurn);
    monthlyMothers += conversionsM * mixes[0] - motherChurned;
    payingDoctors += conversionsD - doctorChurned;

    const expiringCare = termCount(careTerms.filter(term => term.expires === month));
    const expiringAnnual = termCount(annualTerms.filter(term => term.expires === month));
    const giftExpired = termCount(sponsoredTerms.filter(term => term.expires === month));
    careTerms = careTerms.filter(term => term.expires > month);
    annualTerms = annualTerms.filter(term => term.expires > month);
    sponsoredTerms = sponsoredTerms.filter(term => term.expires > month);
    const prepaidExpired = expiringCare + expiringAnnual;
    const careRenewal = expiringCare * share(a.renewal);
    const annualRenewal = expiringAnnual * share(a.renewal);
    const prepaidRenewed = (careRenewal + annualRenewal) * (1 - share(a.refund));
    const careSales = careRenewal + conversionsM * mixes[1];
    const annualSales = annualRenewal + conversionsM * mixes[2];
    const prepaidCash = careSales * pass.price + annualSales * annual.price;
    const careStarts = careSales * (1 - share(a.refund));
    const annualStarts = annualSales * (1 - share(a.refund));
    careTerms.push({ expires: month + pass.durationMonths!, count: careStarts, monthly: pass.price / pass.durationMonths! });
    annualTerms.push({ expires: month + annual.durationMonths!, count: annualStarts, monthly: annual.price / annual.durationMonths! });
    const acceptedGiftRate = share(a.giftAcceptance) * (1 - share(a.refund));
    const giftsActivated = index ? sum(giftCounts, count => count) * acceptedGiftRate : 0;
    if (index) {
      motherPlans.forEach((plan, i) => sponsoredTerms.push({
        expires: month + plan.durationMonths!, count: giftCounts[i] * acceptedGiftRate, monthly: plan.price / plan.durationMonths!,
      }));
    }
    const sponsored = termCount(sponsoredTerms);
    const giftRecognized = termRevenue(sponsoredTerms);
    const motherRecurringCash = monthlyMothers * plus.price;
    const doctorRecurringCash = payingDoctors * doctor.price;
    const motherRevenue = motherRecurringCash * (1 - share(a.refund)) + termRevenue(careTerms) + termRevenue(annualTerms);
    const doctorRevenue = doctorRecurringCash * (1 - share(a.refund));
    const recognized = motherRevenue + doctorRevenue + giftRecognized;
    const refunds = (motherRecurringCash + doctorRecurringCash + prepaidCash) * share(a.refund)
      + (index ? giftCash * (1 - acceptedGiftRate) : 0);
    const cash = motherRecurringCash + doctorRecurringCash + prepaidCash + giftCash;
    const netCash = cash - refunds;
    deferred += netCash - recognized;

    const payingMothers = monthlyMothers + termCount(careTerms) + termCount(annualTerms);
    const activeMothers = freeMothers + payingMothers + sponsored;
    const activeDoctors = freeDoctors + payingDoctors;
    const paidEntitlements = payingMothers + payingDoctors + sponsored;
    const processing = cash * share(a.fee) + giftCash * share(a.giftFx);
    const freeService = (freeMothers + freeDoctors) * a.freeCost;
    const aiOcr = (activeMothers + activeDoctors) * a.aiOcr;
    const variable = freeService + aiOcr + (payingMothers + sponsored) * a.paidMotherCost + payingDoctors * a.paidDoctorCost;
    const subsidyEligible = payingMothers + sponsored;
    const subsidyExposure = subsidyEligible * a.subsidyVisits * policyCap;
    const subsidy = subsidyEligible * subsidyPerEntitlement;
    const fixed = a.personnel + a.hosting + a.operations + a.marketing;
    const acquisition = a.newMothers * a.motherAcquisition + a.newDoctors * a.doctorAcquisition;
    const totalCosts = variable + subsidy + processing + acquisition + fixed;
    const contribution = recognized - variable - subsidy - processing;
    const result = recognized - totalCosts;
    cumulativeCash += netCash - totalCosts;
    const motherMargin = ratio(motherRevenue, payingMothers);
    const doctorMargin = ratio(doctorRevenue, payingDoctors);
    const motherUnit = motherMargin === null ? null : motherMargin - a.paidMotherCost - a.aiOcr
      - monthlyEquivalent * share(a.fee) - subsidyPerEntitlement;
    const doctorUnit = doctorMargin === null ? null : doctorMargin - a.paidDoctorCost - a.aiOcr - doctor.price * share(a.fee);
    const motherCAC = ratio(a.newMothers * a.motherAcquisition, a.newMothers * share(a.motherConversion));
    const doctorCAC = ratio(a.newDoctors * a.doctorAcquisition, a.newDoctors * share(a.doctorConversion));
    const motherLTV = motherUnit === null ? null : twelveMonthContribution;
    const doctorLTV = doctorUnit === null || !a.doctorChurn ? null : doctorUnit / share(a.doctorChurn);
    return {
      month, openingMothers, openingDoctors, newMothers: a.newMothers, newDoctors: a.newDoctors,
      motherAttrition, doctorAttrition, conversionsM, conversionsD, priorMothers, priorDoctors, motherChurned, doctorChurned,
      prepaidExpired, prepaidRenewed, giftExpired, giftsActivated, sponsored, activeMothers, activeDoctors, payingMothers, payingDoctors, paidEntitlements,
      cash, prepaidCash, giftCash, refunds, netCash, recognized, motherRevenue, doctorRevenue, giftRecognized,
      mrr: (motherRecurringCash + doctorRecurringCash) * (1 - share(a.refund)),
      annualizedRecurringRunRate: (motherRecurringCash + doctorRecurringCash) * (1 - share(a.refund)) * 12, deferred,
      processing, variable, freeService, aiOcr, subsidy, subsidyExposure, subsidyEligible, fixed, acquisition, totalCosts,
      contribution, result, cumulativeCash, motherMargin, doctorMargin, arpa: ratio(recognized, activeMothers + activeDoctors),
      subsidyPerMother: ratio(subsidy, subsidyEligible), subsidyShare: ratio(subsidy, motherRevenue + giftRecognized),
      contributionRate: ratio(contribution, recognized), motherUnit, doctorUnit, motherCAC, doctorCAC, motherLTV, doctorLTV,
      motherRatio: motherLTV === null || motherCAC === null ? null : ratio(motherLTV, motherCAC),
      doctorRatio: doctorLTV === null || doctorCAC === null ? null : ratio(doctorLTV, doctorCAC),
      motherPayback: motherCAC === null || motherUnit === null ? null : ratio(motherCAC, motherUnit),
      doctorPayback: doctorCAC === null || doctorUnit === null ? null : ratio(doctorCAC, doctorUnit),
    };
  });
  const annualRows = [1, 2, 3].map(year => {
    const months = rows.slice((year - 1) * 12, year * 12);
    const end = months[11];
    return { year, cash: sum(months, row => row.cash), netCash: sum(months, row => row.netCash),
      recognized: sum(months, row => row.recognized), refunds: sum(months, row => row.refunds),
      costs: sum(months, row => row.totalCosts), subsidy: sum(months, row => row.subsidy),
      result: sum(months, row => row.result), cumulativeCash: end.cumulativeCash, deferred: end.deferred,
      paidEntitlements: end.paidEntitlements, runRate: end.annualizedRecurringRunRate };
  });
  const first = (predicate: (row: typeof rows[number]) => boolean) => rows.find(predicate)?.month ?? null;
  const lastOperatingLoss = rows.findLast(row => row.result < -1e-8)?.month ?? 0;
  return { rows, annualRows, monthlyEquivalent,
    operatingBreakEven: first(row => row.result >= -1e-8),
    sustainedBreakEven: lastOperatingLoss < horizon ? lastOperatingLoss + 1 : null,
    cashBreakEven: first(row => row.cumulativeCash >= -1e-8) };
}

export function projectionCsv(scenario: Scenario, assumptions: Assumptions, projection = project(assumptions)) {
  const columns = Object.keys(projection.rows[0]) as (keyof typeof projection.rows[number])[];
  const keys = Object.keys(base) as (keyof Assumptions)[];
  return [
    ["scenario", "currency", "status", ...keys, ...columns].join(","),
    ...projection.rows.map(row => [scenario, "BDT", "hypothetical", ...keys.map(key => assumptions[key]),
      ...columns.map(key => row[key] === null ? "" : Number(row[key]!.toFixed(6)))].join(",")),
  ].join("\r\n") + "\r\n";
}
