import { z } from "zod";
import { demoPlan, pricingPlans, type PricingPlan, type PricingAudience } from "./catalog.ts";

export const membershipAudience = z.enum(["mother", "doctor"]);
const timestamp = z.iso.datetime({ offset: true });
export const membershipSnapshot = z.strictObject({
  allowed: z.boolean(),
  observedAt: timestamp,
  demoHours: z.number().int().positive(),
  record: z.strictObject({
    planId: z.string(),
    status: z.enum(["active", "ended"]),
    startsAt: timestamp,
    expiresAt: timestamp,
  }).nullable(),
});

export const membershipAction = z.discriminatedUnion("action", [
  z.strictObject({
    action: z.literal("activate"),
    audience: membershipAudience,
    planId: z.string().max(40),
    confirmed: z.literal(true),
  }),
  z.strictObject({ action: z.literal("downgrade"), audience: membershipAudience }),
]);

/** Input is the caller's role-checked DB result. Browser time and display data cannot grant access. */
export function resolveMembership(audience: PricingAudience, snapshot: z.infer<typeof membershipSnapshot>) {
  const roleFreePlan = audience === "mother" ? "mother_free" : "doctor_free";
  const free = pricingPlans.find(plan => plan.id === roleFreePlan)!;
  const row = snapshot.record;
  const plan = demoPlan(row?.planId);
  const now = Date.parse(snapshot.observedAt);
  const active = Boolean(plan?.audience === audience && row?.status === "active"
    && Date.parse(row.startsAt) <= now && now < Date.parse(row.expiresAt));
  const effective: PricingPlan = active && plan ? plan : free;
  const status = active ? "active" : !row ? "free" : row.status === "ended" ? "ended"
    : now >= Date.parse(row.expiresAt) ? "expired" : "free";

  return {
    planId: effective.id,
    entitlement: effective.entitlement,
    status,
    demo: active,
    startsAt: active && row ? row.startsAt : null,
    expiresAt: active && row ? row.expiresAt : null,
    expiresInMs: active && row ? Date.parse(row.expiresAt) - now : null,
    demoHours: snapshot.demoHours,
    // No allowlist and no once-only rule: any role-approved account may
    // start (or restart after expiry/Return to Free) the no-charge demo.
    // `allowed` stays in the snapshot for older deployed RPCs; the server
    // still enforces role, plan and expiry on activation.
    canActivate: !active,
    canDowngrade: active,
  } as const;
}

export type MembershipSummary = ReturnType<typeof resolveMembership>;
