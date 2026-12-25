import { z } from "zod";
import { signupJourneyIsValid } from "./signup-journey";

export const workspaceRoleSchema = z.enum(["mother", "provider", "supporter"]);
export const activeRoleSchema = z.enum(["mother", "provider", "supporter", "member"]);
export const signupPurposeSchema = z.enum(["mother", "supporter", "doctor", "chw"]);
export const roleDetailsSchema = z.strictObject({
  phone: z.string().trim().max(32).default(""),
  district: z.string().trim().max(100).default(""),
  // birth_preparation / early_motherhood (five motherhood stages, Batch 5)
  // are accepted here and in both profile RPCs, but no UI sends them yet:
  // the sign-up/profile selects still offer only the original values, and
  // jr_record_birth writes the legacy "postpartum". Widening the parse side
  // first means a stored new value can never break /auth/account.
  careStage: z.enum(["", "planning", "pregnant", "birth_preparation", "postpartum", "early_motherhood", "prefer_not_to_say"]).default(""),
  supporterType: z.enum(["", "family", "caregiver", "supporter"]).default(""),
  qualification: z.string().trim().max(120).default(""),
  specialty: z.string().trim().max(120).default(""),
  serviceArea: z.string().trim().max(120).default(""),
});
export type RoleDetails = z.infer<typeof roleDetailsSchema>;
export const emptyRoleDetails: RoleDetails = { phone: "", district: "", careStage: "", supporterType: "",
  qualification: "", specialty: "", serviceArea: "" };
const phone = z.string().trim().max(32).regex(/^[0-9০-৯+() -]*$/);
export const bloodGroups = ["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"] as const;
// Signup keeps the narrower roleDetailsSchema; these extra self-reported fields are edited after setup.
// careStage stays the RPC-whitelisted set: the profile UI shows the derived
// five-stage value in its select but maps early_pregnancy /
// pregnancy_continuity / postpartum_recovery to the coarse values below
// before saving (careStageForSave in account-copy.ts), so edit-save works
// at every stage without sending a value the contract/RPC would reject.
export const profileDetailsSchema = roleDetailsSchema.extend({
  area: z.string().trim().max(120).default(""),
  dateOfBirth: z.union([z.literal(""), z.iso.date()]).default(""),
  bloodGroup: z.enum(["", ...bloodGroups]).default(""),
  emergencyName: z.string().trim().max(120).default(""),
  emergencyRelation: z.string().trim().max(60).default(""),
  emergencyPhone: z.string().trim().max(32).default(""),
});
export type ProfileDetails = z.infer<typeof profileDetailsSchema>;
export const onboardingSchema = z.strictObject({
  displayName: z.string().trim().min(1).max(120),
  // One self-declared role per signup; extra roles need operator approval, never self-selection.
  purposes: z.array(signupPurposeSchema).length(1),
  organization: z.string().trim().max(160).default(""),
  registrationNumber: z.string().trim().max(100).default(""),
  details: roleDetailsSchema.default(emptyRoleDetails),
  // Optional motherhood date (EDD / LMP / baby birth date). Outside details
  // on purpose: the profile RPCs reject unknown detail keys. Absent for
  // every other role and whenever the mother skips it.
  journey: z.strictObject({
    kind: z.enum(["", "edd", "lmp", "baby_birth"]).default(""),
    date: z.union([z.literal(""), z.iso.date()]).default(""),
  }).optional(),
}).superRefine((v, ctx) => {
  if (v.journey && (v.journey.kind || v.journey.date) &&
      (!v.purposes.includes("mother") || !signupJourneyIsValid(v.journey, v.details.careStage)))
    ctx.addIssue({ code: "custom", path: ["journey"], message: "Check the date, or leave it blank and add it later." });
  if ((v.purposes.includes("doctor") || v.purposes.includes("chw")) && !v.organization)
    ctx.addIssue({ code: "custom", path: ["organization"], message: "Enter your organization or practice." });
  if (v.purposes.includes("doctor") && !v.registrationNumber)
    ctx.addIssue({ code: "custom", path: ["registrationNumber"], message: "Enter your professional registration number." });
});
export type Onboarding = z.infer<typeof onboardingSchema>;
export type SignupPurpose = z.infer<typeof signupPurposeSchema>;
export type WorkspaceRole = z.infer<typeof workspaceRoleSchema>;
export type ActiveRole = z.infer<typeof activeRoleSchema>;
export const accountAccessSchema = z.strictObject({
  userId: z.uuid(), displayName: z.string().max(120), activeRole: activeRoleSchema,
  onboarded: z.boolean(),
  details: profileDetailsSchema.default({ ...emptyRoleDetails, area: "", dateOfBirth: "", bloodGroup: "",
    emergencyName: "", emergencyRelation: "", emergencyPhone: "" }),
  roles: z.array(z.strictObject({ role: workspaceRoleSchema, status: z.enum(["approved", "pending", "revoked"]) })).max(3),
  provider: z.strictObject({ kinds: z.array(z.enum(["doctor", "chw"])).max(2),
    organization: z.string().max(160), registrationNumber: z.string().max(100),
    status: z.enum(["pending", "approved", "revoked"]), mode: z.literal("simulated"),
  }).nullable(),
});
export type AccountAccess = z.infer<typeof accountAccessSchema>;
// Help areas the mother asks for. They label the relationship only and never expose health/diary/chat data.
export const supporterScopes = ["visit_preparation", "appointment_company", "transport", "medicine_reminders",
  "nutrition_meals", "household_help", "emotional_support", "paperwork_costs", "care_coordination", "baby_care",
  "emergency_contact"] as const;
export const supporterScopeSchema = z.enum(supporterScopes);
export type SupporterScope = z.infer<typeof supporterScopeSchema>;
export const supporterConnectionSchema = z.strictObject({
  id: z.uuid(), motherId: z.uuid(), supporterId: z.uuid(),
  motherName: z.string().max(120), supporterName: z.string().max(120),
  scopes: z.array(supporterScopeSchema).min(1).max(supporterScopes.length),
  status: z.enum(["pending", "active", "revoked", "expired"]), expiresAt: z.iso.datetime({ offset: true }),
});
export type SupporterConnection = z.infer<typeof supporterConnectionSchema>;
export const accountActionSchema = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("onboard"), profile: onboardingSchema }),
  z.strictObject({ action: z.literal("switch"), role: workspaceRoleSchema }),
  z.strictObject({ action: z.literal("invite"), supporterId: z.uuid(),
    scopes: z.array(supporterScopeSchema).min(1).max(supporterScopes.length).refine(v => new Set(v).size === v.length),
    expiresAt: z.iso.datetime({ offset: true }), reviewConfirmed: z.literal(true) }),
  z.strictObject({ action: z.literal("accept"), code: z.string().regex(/^[a-f0-9]{64}$/) }),
  z.strictObject({ action: z.literal("revoke"), connectionId: z.uuid() }),
  z.strictObject({ action: z.literal("profile"), displayName: z.string().trim().min(1).max(120),
    details: profileDetailsSchema.extend({ phone, emergencyPhone: phone }) }),
  z.strictObject({ action: z.literal("email"), email: z.string().trim().toLowerCase().max(254).email() }),
  z.strictObject({ action: z.literal("password"), currentPassword: z.string().min(1).max(128),
    newPassword: z.string().min(12).max(128) }),
]);
