import { pricingPlans } from "./catalog.ts";

export const careAssumptions = {
  fee: 50_000,
  membership: 2_500,
  invitation: 2_500,
  maxFee: 10_000_000,
  defaultVisits: 1,
  maxVisits: 30,
} as const;

export const motherPlans = pricingPlans.filter(plan => plan.audience === "mother");

function digits(input: string) {
  return input.trim().replace(/[০-৯]/g, digit => String(digit.charCodeAt(0) - 0x09e6));
}

export function parseConsultationFee(input: string) {
  const text = digits(input);
  if (!/^\d{1,6}(?:\.\d{1,2})?$/.test(text)) return null;
  const [whole, fraction = ""] = text.split(".");
  const minor = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
  return minor <= careAssumptions.maxFee ? minor : null;
}

export function parseConsultationCount(input: string) {
  const text = digits(input);
  if (!/^\d{1,2}$/.test(text)) return null;
  const count = Number(text);
  return count <= careAssumptions.maxVisits ? count : null;
}

export function calculateCareBenefits(fee: number, visits: number, planId: string, withInvitation: boolean) {
  const plan = motherPlans.find(item => item.id === planId);
  if (!plan || !Number.isSafeInteger(fee) || fee < 0 || fee > careAssumptions.maxFee ||
      !Number.isSafeInteger(visits) || visits < 0 || visits > careAssumptions.maxVisits) return null;

  const membership = plan.entitlement === "mother-premium" ? Math.min(fee, careAssumptions.membership) : 0;
  const invitation = withInvitation ? Math.min(fee - membership, careAssumptions.invitation) : 0;
  const savings = membership + invitation;
  const payment = fee - savings;
  const freeInvitation = withInvitation ? Math.min(fee, careAssumptions.invitation) : 0;
  // Blueprint cap: one discounted consultation per paid membership month and
  // the invitation component once per verified connection, total cap BDT 50.
  // Extra consultations in the month are at the full illustrative fee.
  const eligible = Math.min(visits, 1);
  const extraSavings = (savings - freeInvitation) * eligible;
  const gross = fee * visits;
  const consultation = gross - savings * eligible;
  const months = plan.durationMonths ?? 1;
  const price = plan.price * 100;
  // Keep prepaid costs as numerator/denominator pairs until formatting.
  return {
    plan, months, fee, membership, invitation, savings, payment,
    monthly: {
      gross,
      membership: membership * eligible,
      invitation: invitation * eligible,
      savings: savings * eligible,
      consultation,
      freeConsultation: gross - freeInvitation * eligible,
      extraSavings,
      price,
      combined: consultation * months + price,
      netPrice: price - extraSavings * months,
    },
  };
}
