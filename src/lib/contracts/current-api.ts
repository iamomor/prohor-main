import { z } from "zod";
import { bartaHistoryResponseSchema } from "../../features/barta/saved-history";
import { moduleDraftSchema } from "./module-drafts";
import { voiceToolCallSchema } from "../../features/voice/voice-intent";
import { apiErrorSchema, nonEmptyText } from "./common";
import { supportTaskActionSchema, supportTaskListSchema, supportTaskStatuses } from "./support-tasks";
import { currentUserSchema } from "./platform";
import { bartaRequestSchema, bartaAnswerSchema, bartaAudioRequestSchema } from "./barta";
import {
  careRecipientsSchema, closeSupportRequestRequestSchema, consentGrantPageSchema, consentGrantSchema, createConsentGrantRequestSchema,
  createSupportRequestRequestSchema, providerAcknowledgeRequestSchema, providerRequestSchema,
  providerRequestSummarySchema, providerRespondRequestSchema, revokeConsentResponseSchema,
  supportRequestEventSummarySchema, supportRequestSchema,
} from "./bondhon";
import { bondhonDetailSchema } from "./bondhon-detail";
import { availableRecordSchema, followUpRequestSchema } from "./coordination";
import { patchAccessPreferencesSchema, preferencesResponseSchema } from "./adapt";
import { apiSuccessSchema, currentUserResponseSchema, pageSchema, paginationQuerySchema } from "./transport";
import { directoryQuerySchema, directoryResponseSchema, nearbyQuerySchema, nearbyResponseSchema, pothErrorSchema } from "./poth-current";
import { createDiaryEntryRequestSchema, createWellnessEntryRequestSchema } from "./wellness";
import { shonketProviderQueueSchema, shonketRequestCreateSchema, shonketRequestListSchema, shonketRequestSchema } from "./shonket-requests";
import { safetyCardsSchema, shareSafetyCardSchema } from "./shonket-safety-card";
import { createBabyRequestSchema, createMaternalConditionRequestSchema, createObservationRequestSchema, createPregnancyRequestSchema, createSymptomNoteRequestSchema } from "./health";
import {
  activityPreferencesRequestSchema, activityPreferencesResponseSchema, createHabitRequestSchema,
  combinedHabitEventsResponseSchema, habitEventRequestSchema, habitEventsResponseSchema, habitsResponseSchema,
  hydrationGetQuerySchema, hydrationRequestSchema, hydrationResponseSchema,
} from "./shusthota-p1";
import { outdoorQuerySchema, outdoorResponseSchema } from "./outdoor";
import { calmSearchRequest, calmSearchResponse } from "./shusthota-calm";
import { reflectionDemoRequest, reflectionDemoResponse } from "./shusthota-reflection";
import { outdoorExplanationRequest, outdoorExplanationResponse } from "./shusthota-outdoor";
import { shusthotaEducationRequest, shusthotaEducationResponse } from "./shusthota-education";
import {
  bluetoothPulseDeleteRequest, bluetoothPulseRequest, healthHistoryQuerySchema, healthHistoryResponse,
  dailyEntrySchema, dailyRangeSchema, dailySaveSchema,
  googleHealthConsentSchema, googleHealthDaysSchema, googleHealthWellbeingSchema,
} from "./jibonrekha-current";
import { phoneBatch, phoneLinkRequest, phoneMetric, phoneSecret, savedPhoneMetric, savedPhoneStep } from "./jibonrekha-phone";
import { appointmentPurposes, appointmentStatuses } from "../appointments/appointments-core";
import { membershipAction, membershipAudience } from "../membership/entitlements";

// Derived from the existing feature schemas; no second domain validation system.
export const starterBartaRequestSchema = bartaRequestSchema.pick({ question: true });
export const starterCareRequestSchema = createSupportRequestRequestSchema.pick({ message: true, method: true });
export const starterBartaResponseSchema = z.strictObject({ message: nonEmptyText(500), status: z.literal("not_connected") });
const bartaErrorSchema = z.strictObject({ message: nonEmptyText(500), reason: z.enum(["consent_off", "forbidden", "unavailable"]).optional() });
const voiceIntentResponseSchema = z.strictObject({
  call: voiceToolCallSchema,
  source: z.enum(["safety", "rules", "model", "fallback"]),
  reason: z.string().max(40).optional(),
});
const transcriptionErrorSchema = z.strictObject({
  code: z.enum(["server-unconfigured", "server-busy", "server-failed", "too-long", "no-speech", "forbidden"]),
  // Present on the Shusthota voice-consent gate refusal (403).
  reason: z.enum(["consent_off", "forbidden", "unavailable"]).optional(),
  message: nonEmptyText(500),
});
// Shusthota history pages: ?offset= pages of 100, shape unchanged per page.
const offsetQuerySchema = z.strictObject({
  offset: z.string().regex(/^\d+$/).transform(Number).pipe(z.number().int().min(0)).optional(),
});
export const currentBartaRequestSchema = z.union([bartaRequestSchema, starterBartaRequestSchema]);
export const currentBartaResponseSchema = z.union([bartaAnswerSchema, starterBartaResponseSchema, bartaErrorSchema]);
export const starterCareResponseSchema = z.strictObject({ message: nonEmptyText(500), status: z.literal("not_sent") });
export const starterHealthResponseSchema = z.strictObject({ message: nonEmptyText(500) });
export const legacyIdentityResponseSchema = z.strictObject({ profile: z.strictObject({
  user_id: currentUserSchema.shape.id, display_name: currentUserSchema.shape.displayName,
  role: currentUserSchema.shape.role,
}) });
export const legacyIdentityErrorSchema = z.strictObject({ code: z.enum(["session-required", "unavailable", "access-denied"]) });

type CurrentRoute = {
  source: string;
  status: "Implemented" | "Limited" | "Mock";
  owners: readonly string[];
  auth: "confirmed-user" | "mother" | "phone-token" | "mother-or-link-code" | "request-participant" | "provider" | "scheduler-secret" | "session-only-stub" | "public-stub" | "public";
  request: z.ZodType;
  responses: Readonly<Record<number, z.ZodType>>;
};

const careErrorResponses = {
  400: apiErrorSchema, 401: apiErrorSchema, 403: apiErrorSchema,
  404: apiErrorSchema, 409: apiErrorSchema, 429: apiErrorSchema, 503: apiErrorSchema,
} as const;

const sessionRequired = z.strictObject({ code: z.literal("session-required") });
const requestDenied = z.strictObject({ code: z.literal("request-denied") });
const unavailable = z.strictObject({ code: z.literal("unavailable") });
const invalidInput = z.strictObject({ code: z.literal("invalid-input") });
const invalidRange = z.strictObject({ code: z.literal("invalid-range") });
const googleHealthReadErrors = { 401: sessionRequired, 503: unavailable };
const googleHealthWriteErrors = { ...googleHealthReadErrors, 403: requestDenied };
const googleHealthConnection = z.strictObject({
  granted_scopes: z.array(z.string()),
  connected_at: z.iso.datetime({ offset: true }),
  last_sync_at: z.iso.datetime({ offset: true }).nullable(),
});
const count = z.number().int().nonnegative();
const wearableUnavailable = z.strictObject({ code: z.enum(["not-configured", "unavailable"]) });
const phoneSessionRequired = z.strictObject({ code: z.literal("phone-session-required") });
const pulseAccessErrors = {
  401: sessionRequired,
  403: z.strictObject({ code: z.enum(["denied", "disabled"]) }),
  503: z.strictObject({ code: z.enum(["session-required", "unavailable"]) }),
};
const googleHealthSchedulerResponses = {
  200: z.strictObject({
    due: count, attempted: count, synced: count, partial: count,
    rateLimited: count, reconnectRequired: count, failed: count,
  }),
  403: requestDenied,
  503: unavailable.extend({ attempted: count.optional() }),
};
// Planned appointments (Batch 5): the row mirrors the route's select list
// exactly (no owner_user_id is ever returned to the mother). Until migration
// 20261225101043 is applied every method answers the honest not-configured
// 503 below instead of pretending the feature is on.
const appointmentRowSchema = z.strictObject({
  id: z.uuid(), subject: z.enum(["mother", "baby"]),
  pregnancy_id: z.uuid().nullable(), baby_id: z.uuid().nullable(),
  purpose: z.enum(appointmentPurposes),
  scheduled_at: z.iso.datetime({ offset: true }),
  place_note: z.string().nullable(), note: z.string().nullable(),
  status: z.enum(appointmentStatuses),
  remind_at: z.iso.datetime({ offset: true }).nullable(),
  reminder_sent_at: z.iso.datetime({ offset: true }).nullable(),
  created_at: z.iso.datetime({ offset: true }),
  updated_at: z.iso.datetime({ offset: true }),
});
const appointmentNotConfigured = z.strictObject({
  code: z.literal("not-configured"), configured: z.literal(false), message: nonEmptyText(500),
});
const appointmentUnavailable = z.union([appointmentNotConfigured, starterHealthResponseSchema]);
// Mirrors the route's createSchema, including its subject/reminder/date
// refinements; purpose/status enums come from appointments-core.
const createAppointmentRequestSchema = z.strictObject({
  subject: z.enum(["mother", "baby"]),
  pregnancyId: z.uuid().nullable(),
  babyId: z.uuid().nullable(),
  purpose: z.enum(appointmentPurposes),
  scheduledAt: z.iso.datetime({ offset: true }),
  placeNote: z.string().trim().min(1).max(300).nullable(),
  note: z.string().trim().min(1).max(2000).nullable(),
  remindAt: z.iso.datetime({ offset: true }).nullable(),
}).refine(value =>
  (value.subject === "mother" && value.babyId === null)
  || (value.subject === "baby" && value.pregnancyId === null && value.babyId !== null))
  .refine(value => value.remindAt === null
    || Date.parse(value.remindAt) <= Date.parse(value.scheduledAt))
  .refine(value => {
    const scheduled = Date.parse(value.scheduledAt);
    const now = Date.now();
    return scheduled >= now - 366 * 86_400_000 && scheduled <= now + 731 * 86_400_000;
  });

const feedbackItemSchema = z.strictObject({
  id: z.uuid(),
  category: z.enum(["idea", "problem", "other"]),
  message: z.string().min(1).refine((value) => [...value].length <= 2000),
  pagePath: z.string().min(1).max(300),
  role: z.enum(["mother", "provider", "supporter", "member"]),
  status: z.enum(["new", "read", "resolved"]),
  displayName: z.string().nullable(),
  email: z.string().nullable(),
  createdAt: z.iso.datetime({ offset: true }),
  updatedAt: z.iso.datetime({ offset: true }),
});
const feedbackErrorSchema = z.strictObject({
  error: z.strictObject({
    code: z.enum(["invalid_request", "unauthenticated", "forbidden", "admin_not_registered",
      "not_found", "conflict", "rate_limited", "migration_pending", "unavailable"]),
    message: nonEmptyText(500),
  }),
  requestId: z.uuid(),
});

const membershipErrorSchema = z.strictObject({
  code: z.enum(["forbidden", "unauthenticated", "unavailable", "account_changed",
    "invalid_request", "rate_limited", "ineligible", "already_used", "demo_unavailable"]),
});
const membershipResponseSchema = z.strictObject({
  account: z.uuid(),
  membership: z.strictObject({
    planId: z.string(),
    entitlement: z.enum(["mother-essential", "mother-premium", "doctor-standard", "doctor-admin"]),
    status: z.enum(["active", "free", "ended", "expired"]),
    demo: z.boolean(),
    startsAt: z.iso.datetime({ offset: true }).nullable(),
    expiresAt: z.iso.datetime({ offset: true }).nullable(),
    expiresInMs: z.number().nullable(),
    demoHours: z.number().int().positive(),
    canActivate: z.boolean(),
    canDowngrade: z.boolean(),
  }),
});

/** Actual exported /api route methods; care uses a simulated queue with separate UI acceptance. */
export const currentApiContracts = {
  "GET /api/me": {
    source: "src/app/api/me/route.ts", status: "Implemented", owners: ["Omor", "Apurbo"], auth: "confirmed-user",
    request: z.undefined(), responses: { 200: currentUserResponseSchema, 401: apiErrorSchema, 404: apiErrorSchema, 500: apiErrorSchema },
  },
  "GET /api/preferences": {
    source: "src/app/api/preferences/route.ts", status: "Implemented", owners: ["Omor", "Apurbo"], auth: "confirmed-user",
    request: z.undefined(), responses: { 200: preferencesResponseSchema, 401: apiErrorSchema, 403: apiErrorSchema, 409: apiErrorSchema, 500: apiErrorSchema },
  },
  "PATCH /api/preferences": {
    source: "src/app/api/preferences/route.ts", status: "Implemented", owners: ["Omor", "Apurbo"], auth: "confirmed-user",
    request: patchAccessPreferencesSchema,
    responses: { 200: preferencesResponseSchema, 400: apiErrorSchema, 401: apiErrorSchema, 403: apiErrorSchema, 409: apiErrorSchema, 500: apiErrorSchema },
  },
  "GET /api/auth/me": {
    source: "src/app/api/auth/me/route.ts", status: "Implemented", owners: ["Omor", "Apurbo"], auth: "confirmed-user",
    request: z.undefined(), responses: { 200: legacyIdentityResponseSchema, 401: legacyIdentityErrorSchema, 503: legacyIdentityErrorSchema },
  },
  "GET /api/auth/provider": {
    source: "src/app/api/auth/provider/route.ts", status: "Implemented", owners: ["Omor", "Samin"], auth: "provider",
    request: z.undefined(), responses: { 200: legacyIdentityResponseSchema, 401: legacyIdentityErrorSchema, 403: legacyIdentityErrorSchema, 503: legacyIdentityErrorSchema },
  },
  "GET /api/barta/history": {
    source: "src/app/api/barta/history/route.ts", status: "Limited", owners: ["Iftee", "Omor"], auth: "confirmed-user",
    request: z.undefined(), responses: { 200: bartaHistoryResponseSchema, 401: sessionRequired, 503: z.strictObject({ code: z.enum(["session-required", "history-unavailable"]) }) },
  },
  "DELETE /api/barta/history": {
    source: "src/app/api/barta/history/route.ts", status: "Limited", owners: ["Iftee", "Omor"], auth: "confirmed-user",
    // Own-conversation delete only (user_id filter + RLS delete policy from
    // migration 20261225010000); idempotent count 0, honest 503 until the
    // migration is applied.
    request: z.strictObject({ conversationId: z.uuid() }),
    responses: { 200: z.strictObject({ deleted: z.literal(true), conversationId: z.uuid(), count: z.number().int().min(0) }),
      400: z.strictObject({ code: z.literal("invalid-conversation"), message: z.string() }),
      401: z.strictObject({ code: z.literal("session-required"), message: z.string() }),
      403: z.strictObject({ code: z.literal("request-rejected"), message: z.string() }),
      503: z.strictObject({ code: z.enum(["session-required", "history-delete-not-available", "history-unavailable"]), message: z.string() }) },
  },
  "GET /api/module-drafts": {
    source: "src/app/api/module-drafts/route.ts", status: "Limited", owners: ["Omor"], auth: "confirmed-user",
    request: z.undefined(), responses: { 200: z.strictObject({ userId: z.uuid(), drafts: z.array(z.strictObject({ module: z.enum(["barta", "poth", "shonket", "bujhi"]), payload: z.unknown(), updated_at: z.iso.datetime({ offset: true }) })) }), 401: sessionRequired, 503: z.strictObject({ code: z.enum(["session-required", "unavailable"]) }) },
  },
  "PUT /api/module-drafts": {
    source: "src/app/api/module-drafts/route.ts", status: "Limited", owners: ["Omor"], auth: "confirmed-user",
    request: moduleDraftSchema, responses: { 200: z.strictObject({ saved: z.literal(true) }), 400: invalidInput, 401: sessionRequired, 403: requestDenied, 409: z.strictObject({ code: z.literal("account-changed") }), 503: z.strictObject({ code: z.enum(["session-required", "save-unconfirmed"]) }) },
  },
  "GET /api/membership": {
    source: "src/app/api/membership/route.ts", status: "Limited", owners: ["Omor"], auth: "confirmed-user",
    // Demo membership only: the server resolves the effective plan from the
    // caller's own role-checked record; browser time cannot grant access.
    request: z.strictObject({ audience: membershipAudience }),
    responses: { 200: membershipResponseSchema, 400: membershipErrorSchema, 401: membershipErrorSchema, 403: membershipErrorSchema, 409: membershipErrorSchema, 503: membershipErrorSchema },
  },
  "POST /api/membership": {
    source: "src/app/api/membership/route.ts", status: "Limited", owners: ["Omor"], auth: "confirmed-user",
    request: membershipAction,
    responses: { 200: membershipResponseSchema, 400: membershipErrorSchema, 401: membershipErrorSchema, 403: membershipErrorSchema, 409: membershipErrorSchema, 429: membershipErrorSchema, 503: membershipErrorSchema },
  },
  "POST /api/demo/seed": {
    source: "src/app/api/demo/seed/route.ts", status: "Limited", owners: ["Omor"], auth: "confirmed-user",
    // Seeding can grant the demo-provider permission, so the client must send
    // an explicit { confirm: true } after its confirmation dialog; anything
    // else is 400 confirmation-required and nothing is seeded.
    request: z.strictObject({ confirm: z.literal(true) }),
    responses: { 200: z.strictObject({ saved: z.literal(true), role: z.enum(["mother", "provider", "supporter", "member"]) }), 400: z.strictObject({ code: z.literal("confirmation-required") }), 401: sessionRequired, 403: z.strictObject({ code: z.enum(["request-denied", "demo-account-required"]) }), 409: z.strictObject({ code: z.literal("sample-permission-expired") }), 503: z.strictObject({ code: z.enum(["session-required", "seed-unconfirmed", "preferences-unavailable", "preferences-unconfirmed", "request-unconfirmed"]) }) },
  },
  "GET /api/health": {
    source: "src/app/api/health/route.ts", status: "Mock", owners: ["Ifty", "Omor"], auth: "session-only-stub",
    request: z.undefined(), responses: { 401: starterHealthResponseSchema, 501: starterHealthResponseSchema, 503: starterHealthResponseSchema },
  },
  "GET /api/version": {
    source: "src/app/api/version/route.ts", status: "Implemented", owners: ["Omor"], auth: "public",
    // Deployment identity only (commit/branch/environment). No secrets, no
    // user data; "unknown"/"local" when the platform env is absent.
    request: z.undefined(), responses: { 200: z.strictObject({
      service: z.literal("prohor"),
      commit: z.string().regex(/^(?:[0-9a-f]{40}|unknown)$/),
      branch: z.string().min(1).max(200),
      environment: z.enum(["production", "preview", "development", "local", "unknown"]),
      deploymentUrl: z.string().max(300).nullable(),
    }) },
  },
  "GET /api/jibonrekha": {
    source: "src/app/api/jibonrekha/route.ts", status: "Limited", owners: ["Ifty", "Omor"], auth: "mother",
    request: z.undefined(), responses: {
      200: z.strictObject({
        pregnancies: z.array(z.object({ id: z.uuid(), label: z.string() })),
        babies: z.array(z.object({ id: z.uuid(), label: z.string() })),
        observations: z.array(z.object({ id: z.uuid(), subject: z.enum(["mother", "baby"]), kind: z.string(), value: z.string() })),
        conditions: z.array(z.object({ id: z.uuid(), label: z.string() })),
        symptomNotes: z.array(z.object({ id: z.uuid(), note: z.string() })),
        visits: z.array(z.object({ id: z.uuid(), subject: z.enum(["mother", "baby"]) })),
        corrections: z.array(z.object({ id: z.uuid(), old_observation_id: z.uuid(), new_observation_id: z.uuid() })),
        truncated: z.strictObject({
          pregnancies: z.boolean(), babies: z.boolean(), observations: z.boolean(),
          conditions: z.boolean(), symptomNotes: z.boolean(), visits: z.boolean(), corrections: z.boolean(),
        }),
      }),
      401: starterHealthResponseSchema, 403: starterHealthResponseSchema, 503: starterHealthResponseSchema,
    },
  },
  "POST /api/jibonrekha": {
    source: "src/app/api/jibonrekha/route.ts", status: "Limited", owners: ["Ifty", "Omor"], auth: "mother",
    request: z.discriminatedUnion("type", [
      z.strictObject({ type: z.literal("pregnancy"), record: createPregnancyRequestSchema }),
      z.strictObject({ type: z.literal("baby"), record: createBabyRequestSchema }),
      z.strictObject({ type: z.literal("edit_pregnancy"), record: createPregnancyRequestSchema.extend({ id: z.uuid() }) }),
      z.strictObject({ type: z.literal("edit_baby"), record: createBabyRequestSchema.extend({ id: z.uuid() }) }),
      z.strictObject({ type: z.literal("observation"), record: createObservationRequestSchema }),
      z.strictObject({ type: z.literal("blood_pressure_pair"), record: z.strictObject({
        pregnancyId: z.uuid().nullable(), observedAt: z.iso.datetime({ offset: true }),
        systolic: z.number().min(20).max(400), diastolic: z.number().min(10).max(300),
      }).refine(value => value.systolic > value.diastolic) }),
      z.strictObject({ type: z.literal("condition"), record: createMaternalConditionRequestSchema }),
      z.strictObject({ type: z.literal("symptom_note"), record: createSymptomNoteRequestSchema }),
      z.strictObject({ type: z.literal("visit"), record: z.strictObject({ subject: z.enum(["mother", "baby"]), parentId: z.uuid().nullable(), occurredAt: z.iso.datetime({ offset: true }), placeNote: z.string().trim().min(1).max(300).nullable(), note: z.string().trim().min(1).max(2000).nullable() }) }),
      z.strictObject({ type: z.literal("correction"), record: z.strictObject({ subject: z.enum(["mother", "baby"]), observationId: z.uuid(), value: z.string().trim().min(1).max(2000), unit: z.string().trim().max(20).nullable(), reason: z.string().trim().min(1).max(500) }) }),
    ]),
    responses: { 201: z.strictObject({ saved: z.literal(true), id: z.uuid() }), 400: starterHealthResponseSchema, 401: starterHealthResponseSchema, 403: starterHealthResponseSchema, 409: starterHealthResponseSchema, 503: starterHealthResponseSchema },
  },
  "DELETE /api/jibonrekha": {
    source: "src/app/api/jibonrekha/route.ts", status: "Limited", owners: ["Ifty", "Omor"], auth: "mother",
    request: z.strictObject({ id: z.uuid() }),
    responses: { 200: z.strictObject({ deleted: z.literal(true) }), 400: starterHealthResponseSchema, 401: starterHealthResponseSchema, 403: starterHealthResponseSchema, 404: starterHealthResponseSchema, 503: starterHealthResponseSchema },
  },
  "DELETE /api/reports/library": {
    source: "src/app/api/reports/library/route.ts", status: "Limited", owners: ["Ifty", "Omor"], auth: "mother",
    request: z.strictObject({ reviewId: z.uuid(), fieldId: z.string().min(1).max(200) }),
    responses: { 200: z.strictObject({ deleted: z.literal(true) }), 400: starterHealthResponseSchema, 401: starterHealthResponseSchema, 403: starterHealthResponseSchema, 404: starterHealthResponseSchema, 503: starterHealthResponseSchema },
  },
  "GET /api/jibonrekha/daily": {
    source: "src/app/api/jibonrekha/daily/route.ts", status: "Limited", owners: ["Ifty", "Omor"], auth: "mother",
    request: dailyRangeSchema,
    responses: {
      200: z.strictObject({
        entries: z.array(dailyEntrySchema).max(500),
        phoneStatus: z.enum(["ready", "error"]).optional(),
        phoneSteps: z.array(savedPhoneStep).max(63).optional(),
        phoneMetrics: z.array(savedPhoneMetric).max(378).optional(),
      }),
      400: invalidRange, 401: sessionRequired, 403: sessionRequired,
      503: z.strictObject({ code: z.enum(["session-required", "unavailable"]) }),
    },
  },
  "PUT /api/jibonrekha/daily": {
    source: "src/app/api/jibonrekha/daily/route.ts", status: "Limited", owners: ["Ifty", "Omor"], auth: "mother",
    request: dailySaveSchema,
    responses: {
      200: z.strictObject({ entry: dailyEntrySchema.nullable() }),
      400: invalidInput, 401: sessionRequired, 403: z.union([sessionRequired, requestDenied]),
      409: z.union([
        z.strictObject({ code: z.literal("day-closed") }),
        z.strictObject({ code: z.literal("conflict"), entry: dailyEntrySchema.nullable() }),
      ]),
      503: z.strictObject({ code: z.enum(["session-required", "unavailable"]) }),
    },
  },
  "GET /api/jibonrekha/health-history": {
    source: "src/app/api/jibonrekha/health-history/route.ts", status: "Limited", owners: ["Ifty", "Omor"], auth: "mother",
    request: healthHistoryQuerySchema,
    responses: {
      200: healthHistoryResponse, 400: invalidRange, 401: sessionRequired,
      403: z.strictObject({ code: z.literal("mother-required") }),
      404: z.strictObject({ code: z.literal("missing-pregnancy") }),
      503: z.strictObject({ code: z.enum(["session-required", "unavailable"]) }),
    },
  },
  "POST /api/jibonrekha/bluetooth-pulse": {
    source: "src/app/api/jibonrekha/bluetooth-pulse/route.ts", status: "Limited", owners: ["Ifty", "Omor"], auth: "mother",
    request: bluetoothPulseRequest,
    responses: {
      200: z.strictObject({ saved: z.literal(true) }),
      400: z.strictObject({ code: z.enum(["invalid", "stale"]) }), ...pulseAccessErrors,
    },
  },
  "DELETE /api/jibonrekha/bluetooth-pulse": {
    source: "src/app/api/jibonrekha/bluetooth-pulse/route.ts", status: "Limited", owners: ["Ifty", "Omor"], auth: "mother",
    request: bluetoothPulseDeleteRequest,
    responses: {
      200: z.strictObject({ deleted: z.literal(true) }),
      400: z.strictObject({ code: z.literal("confirmation-required") }), ...pulseAccessErrors,
    },
  },
  "GET /api/jibonrekha/phone-sync": {
    source: "src/app/api/jibonrekha/phone-sync/route.ts", status: "Limited", owners: ["Ifty", "Omor"], auth: "public",
    request: z.undefined(),
    responses: {
      200: z.discriminatedUnion("configured", [
        z.strictObject({ configured: z.literal(false) }),
        z.strictObject({ configured: z.literal(true), connection: z.strictObject({
          state: z.enum(["linked", "unlinked", "expired"]), pending: z.boolean(),
          lastSavedAt: z.iso.datetime({ offset: true }).nullable(), savedTypes: z.array(z.union([z.literal("steps"), phoneMetric.shape.metric])),
        }).optional(), connectionError: z.literal(true).optional() }),
      ]),
    },
  },
  "POST /api/jibonrekha/phone-sync": {
    source: "src/app/api/jibonrekha/phone-sync/route.ts", status: "Limited", owners: ["Ifty", "Omor"], auth: "mother-or-link-code",
    request: phoneLinkRequest,
    responses: {
      200: z.union([z.strictObject({ linked: z.literal(true) }), z.strictObject({ revoked: z.literal(true) })]),
      201: z.strictObject({ code: phoneSecret, expiresIn: z.literal(300) }), 400: invalidInput,
      401: z.strictObject({ code: z.literal("invalid-or-expired-link") }),
      403: z.strictObject({ code: z.enum(["mother-session-required", "real-sync-disabled"]) }), 503: wearableUnavailable,
    },
  },
  "PUT /api/jibonrekha/phone-sync": {
    source: "src/app/api/jibonrekha/phone-sync/route.ts", status: "Limited", owners: ["Ifty", "Omor"], auth: "phone-token",
    request: phoneBatch,
    responses: {
      200: z.strictObject({
        status: z.literal("accepted"), processed: count, metricsProcessed: count.optional(), observationsProcessed: count.optional(),
      }),
      400: invalidInput, 401: phoneSessionRequired,
      403: z.strictObject({ code: z.enum(["real-sync-disabled", "synthetic-review-only"]) }), 503: wearableUnavailable,
    },
  },
  "DELETE /api/jibonrekha/phone-sync": {
    source: "src/app/api/jibonrekha/phone-sync/route.ts", status: "Limited", owners: ["Ifty", "Omor"], auth: "phone-token",
    request: z.undefined(),
    responses: { 200: z.strictObject({ revoked: z.literal(true) }), 401: phoneSessionRequired, 503: wearableUnavailable },
  },
  "GET /api/google-health/connection": {
    source: "src/app/api/google-health/connection/route.ts", status: "Limited", owners: ["Ifty", "Omor"], auth: "mother",
    request: z.undefined(),
    responses: {
      200: z.union([
        z.strictObject({ configured: z.literal(false) }),
        z.strictObject({ configured: z.literal(true), connection: googleHealthConnection.nullable() }),
        z.strictObject({ configured: z.literal(true), connection: z.null(), reconnect: z.literal(true) }),
      ]),
      ...googleHealthReadErrors,
    },
  },
  "POST /api/google-health/connection": {
    source: "src/app/api/google-health/connection/route.ts", status: "Limited", owners: ["Ifty", "Omor"], auth: "mother",
    request: googleHealthConsentSchema,
    responses: {
      200: z.strictObject({ authorize: z.url() }),
      400: invalidInput, 429: z.strictObject({ code: z.literal("too-many-attempts") }),
      ...googleHealthWriteErrors,
    },
  },
  "DELETE /api/google-health/connection": {
    source: "src/app/api/google-health/connection/route.ts", status: "Limited", owners: ["Ifty", "Omor"], auth: "mother",
    request: z.undefined(),
    responses: {
      200: z.strictObject({ disconnected: z.literal(true), providerRevoked: z.boolean().nullable() }),
      ...googleHealthWriteErrors,
      // Disconnect keeps the connection row on failure so it can be retried.
      503: z.strictObject({ code: z.literal("unavailable"), providerRevoked: z.boolean().optional() }),
    },
  },
  "GET /api/google-health/callback": {
    source: "src/app/api/google-health/callback/route.ts", status: "Limited", owners: ["Ifty", "Omor"], auth: "mother",
    request: z.object({ state: z.string().optional(), code: z.string().optional(), error: z.string().optional() }),
    // The callback reports its outcome in the Location header and returns an empty body.
    responses: { 307: z.null(), 503: unavailable },
  },
  "GET /api/google-health/scheduler": {
    source: "src/app/api/google-health/scheduler/route.ts", status: "Limited", owners: ["Ifty", "Omor"], auth: "scheduler-secret",
    request: z.undefined(), responses: googleHealthSchedulerResponses,
  },
  "POST /api/google-health/scheduler": {
    source: "src/app/api/google-health/scheduler/route.ts", status: "Limited", owners: ["Ifty", "Omor"], auth: "scheduler-secret",
    request: z.undefined(), responses: googleHealthSchedulerResponses,
  },
  "GET /api/google-health/wellbeing": {
    source: "src/app/api/google-health/wellbeing/route.ts", status: "Limited", owners: ["Ifty", "Omor"], auth: "mother",
    request: z.strictObject({ days: googleHealthDaysSchema.default("7") }),
    responses: { 200: googleHealthWellbeingSchema, 400: invalidRange, ...googleHealthReadErrors },
  },
  "POST /api/google-health/wellbeing": {
    source: "src/app/api/google-health/wellbeing/route.ts", status: "Limited", owners: ["Ifty", "Omor"], auth: "mother",
    request: z.undefined(),
    responses: {
      ...googleHealthWriteErrors,
      200: z.strictObject({ status: z.enum(["synced", "partial", "empty", "permission-required", "authorization-required"]) }),
      409: z.strictObject({ status: z.literal("not-ready") }),
      429: z.strictObject({ status: z.literal("rate-limited") }),
      503: z.union([unavailable, z.strictObject({ status: z.literal("unavailable") })]),
    },
  },
  "DELETE /api/google-health/wellbeing": {
    source: "src/app/api/google-health/wellbeing/route.ts", status: "Limited", owners: ["Ifty", "Omor"], auth: "mother",
    request: z.undefined(), responses: { 200: z.strictObject({ deleted: z.literal(true) }), ...googleHealthWriteErrors },
  },
  "POST /api/jibonrekha/consent": {
    source: "src/app/api/jibonrekha/consent/route.ts", status: "Limited", owners: ["Apurbo", "Omor"], auth: "mother",
    // Print/share consent event only; no health values accepted or stored.
    request: z.strictObject({ kind: z.enum(["print", "share"]), document: z.string().trim().min(1).max(80) }),
    responses: {
      200: z.strictObject({ recorded: z.boolean() }),
      400: z.strictObject({ code: z.literal("invalid-input") }),
      401: z.strictObject({ code: z.literal("session-required") }),
      403: z.strictObject({ code: z.enum(["request-denied", "session-required"]) }),
      429: z.strictObject({ code: z.literal("rate-limited") }),
      503: unavailable,
    },
  },
  "GET /api/jibonrekha/documents": {
    source: "src/app/api/jibonrekha/documents/route.ts", status: "Limited", owners: ["Apurbo", "Omor"], auth: "mother",
    // Own files in the private jr-documents bucket, newest first, max 100.
    request: z.undefined(),
    responses: {
      200: z.strictObject({ documents: z.array(z.strictObject({
        path: z.string().min(1), name: z.string().min(1),
        createdAt: z.string().nullable(), size: z.number().nullable(),
      })).max(100) }),
      401: starterHealthResponseSchema, 403: starterHealthResponseSchema,
      503: z.union([starterHealthResponseSchema, z.strictObject({ code: z.literal("not-enabled"), message: z.string().min(1) })]),
    },
  },
  "POST /api/jibonrekha/documents": {
    source: "src/app/api/jibonrekha/documents/route.ts", status: "Limited", owners: ["Apurbo", "Omor"], auth: "mother",
    // Multipart file upload, PDF/photo <=10 MB, own folder only.
    request: z.instanceof(FormData),
    responses: {
      201: z.strictObject({ saved: z.literal(true), path: z.string().min(1), name: z.string().min(1) }),
      400: starterHealthResponseSchema, 401: starterHealthResponseSchema,
      403: starterHealthResponseSchema,
      503: z.union([starterHealthResponseSchema, z.strictObject({ code: z.literal("not-enabled"), message: z.string().min(1) })]),
    },
  },
  "DELETE /api/jibonrekha/documents": {
    source: "src/app/api/jibonrekha/documents/route.ts", status: "Limited", owners: ["Apurbo", "Omor"], auth: "mother",
    // Own-folder path only; storage RLS enforces the same rule.
    request: z.strictObject({ path: z.string().min(1).max(300) }),
    responses: {
      200: z.strictObject({ deleted: z.literal(true) }),
      400: starterHealthResponseSchema, 401: starterHealthResponseSchema,
      403: starterHealthResponseSchema, 404: starterHealthResponseSchema,
      503: z.union([starterHealthResponseSchema, z.strictObject({ code: z.literal("not-enabled"), message: z.string().min(1) })]),
    },
  },
  "GET /api/appointments": {
    source: "src/app/api/appointments/route.ts", status: "Limited", owners: ["Apurbo", "Omor"], auth: "mother",
    // Own planned appointments only (RLS), soonest first, at most 100;
    // 503 not-configured until migration 20261225101043 is applied.
    request: z.undefined(),
    responses: {
      200: z.strictObject({ configured: z.literal(true), appointments: z.array(appointmentRowSchema).max(100) }),
      401: starterHealthResponseSchema, 403: starterHealthResponseSchema, 503: appointmentUnavailable,
    },
  },
  "POST /api/appointments": {
    source: "src/app/api/appointments/route.ts", status: "Limited", owners: ["Apurbo", "Omor"], auth: "mother",
    // Same-origin JSON <=8 KiB; a saved plan is not a booking with any
    // facility. At most 500 appointments per account (400 beyond that).
    request: createAppointmentRequestSchema,
    responses: {
      201: z.strictObject({ configured: z.literal(true), saved: z.literal(true), appointment: appointmentRowSchema }),
      400: starterHealthResponseSchema, 401: starterHealthResponseSchema,
      403: starterHealthResponseSchema, 503: appointmentUnavailable,
    },
  },
  "PATCH /api/appointments": {
    source: "src/app/api/appointments/route.ts", status: "Limited", owners: ["Apurbo", "Omor"], auth: "mother",
    // Status only (planned -> done/missed/cancelled, or undo to planned);
    // rescheduling is cancel + create anew. 409 when the transition is not
    // possible or the row changed concurrently.
    request: z.strictObject({ id: z.uuid(), status: z.enum(appointmentStatuses) }),
    responses: {
      200: z.strictObject({ configured: z.literal(true), saved: z.literal(true), appointment: appointmentRowSchema }),
      400: starterHealthResponseSchema, 401: starterHealthResponseSchema,
      403: starterHealthResponseSchema, 404: starterHealthResponseSchema,
      409: starterHealthResponseSchema, 503: appointmentUnavailable,
    },
  },
  "GET /api/reminders/dispatch": {
    source: "src/app/api/reminders/dispatch/route.ts", status: "Limited", owners: ["Apurbo", "Omor"], auth: "scheduler-secret",
    // Vercel Cron (daily 02:00 UTC) with Bearer CRON_SECRET, same scheduler
    // auth as google-health. Counts only; configured:false with 200 while
    // the appointments migration is pending, 503 when the service env is
    // absent or the query fails.
    request: z.undefined(),
    responses: {
      200: z.strictObject({ configured: z.boolean(), due: count, claimed: count, notified: count, released: count }),
      403: requestDenied,
      503: z.strictObject({ code: z.literal("unavailable"), configured: z.boolean() }),
    },
  },
  "POST /api/reports/commit": {
    source: "src/app/api/reports/commit/route.ts", status: "Limited", owners: ["Ifty", "Omor"], auth: "mother",
    request: z.strictObject({ reviewId: z.uuid(), fieldId: z.uuid(), confirmSave: z.literal(true) }),
    responses: {
      200: z.strictObject({ saved: z.literal(true), observationId: z.string().uuid() }),
      400: starterHealthResponseSchema, 401: starterHealthResponseSchema, 403: starterHealthResponseSchema,
      409: starterHealthResponseSchema, 503: starterHealthResponseSchema,
    },
  },
  "POST /api/reports/reviews": {
    source: "src/app/api/reports/reviews/route.ts", status: "Limited", owners: ["Ifty", "Omor"], auth: "mother",
    request: z.strictObject({
      reportId: z.uuid(), pregnancyId: z.uuid(), fieldId: z.uuid(), sourceSha256: z.string().regex(/^[0-9a-f]{64}$/),
      rawLabel: z.string().trim().min(1).max(120), rawValue: z.string().max(40), rawUnit: z.string().max(20),
      reviewedValue: z.string().max(40), reviewedUnit: z.string().max(20), observedOn: z.iso.date(),
      decision: z.enum(["verified", "pending", "rejected"]),
    }),
    responses: { 201: z.strictObject({ reviewId: z.uuid(), fieldId: z.uuid(), decision: z.enum(["verified", "pending", "rejected"]), savedToAccount: z.literal(false) }), 400: starterHealthResponseSchema, 401: starterHealthResponseSchema, 403: starterHealthResponseSchema, 409: starterHealthResponseSchema, 503: starterHealthResponseSchema },
  },
  "POST /api/auth/phone": {
    source: "src/app/api/auth/phone/route.ts", status: "Limited", owners: ["Omor", "Apurbo"], auth: "public",
    request: z.union([
      z.strictObject({ action: z.literal("request"), phone: z.string().regex(/^\+8801[3-9][0-9]{8}$/), assistedBy: z.uuid().optional() }),
      z.strictObject({ action: z.literal("verify"), phone: z.string().regex(/^\+8801[3-9][0-9]{8}$/), token: z.string().regex(/^[0-9]{6,8}$/) }),
    ]),
    responses: { 200: z.strictObject({ code: z.literal("phone-verified"), accountId: z.uuid(), onboardingRequired: z.literal(true) }), 202: z.strictObject({ code: z.literal("otp-request-accepted"), delivered: z.literal(false) }), 400: z.strictObject({ code: z.string() }), 403: z.strictObject({ code: z.literal("request-denied") }), 429: z.strictObject({ code: z.literal("rate-limited") }), 501: z.strictObject({ code: z.literal("assisted-registration-unavailable") }), 503: z.strictObject({ code: z.enum(["auth-unconfigured", "otp-unavailable"]) }) },
  },
  "GET /api/notifications/preferences": {
    source: "src/app/api/notifications/preferences/route.ts", status: "Limited", owners: ["Omor", "Samin"], auth: "mother",
    request: z.undefined(), responses: { 200: z.strictObject({ providerConfigured: z.boolean(), channels: z.array(z.strictObject({ channel: z.enum(["sms", "push"]), optedIn: z.boolean(), updatedAt: z.iso.datetime({ offset: true }).nullable() })) }), 401: starterHealthResponseSchema, 403: starterHealthResponseSchema, 503: starterHealthResponseSchema },
  },
  "PUT /api/notifications/preferences": {
    source: "src/app/api/notifications/preferences/route.ts", status: "Limited", owners: ["Omor", "Samin"], auth: "mother",
    request: z.strictObject({ channel: z.enum(["sms", "push"]), optedIn: z.boolean() }),
    responses: { 200: z.strictObject({ channel: z.enum(["sms", "push"]), optedIn: z.boolean(), providerConfigured: z.boolean() }), 400: starterHealthResponseSchema, 401: starterHealthResponseSchema, 403: starterHealthResponseSchema, 409: z.strictObject({ code: z.enum(["phone-not-verified", "no-push-subscription"]) }), 503: starterHealthResponseSchema },
  },
  "GET /api/notifications/status": {
    source: "src/app/api/notifications/status/route.ts", status: "Limited", owners: ["Omor", "Samin"], auth: "mother",
    request: z.undefined(), responses: { 200: z.strictObject({ pushConfigured: z.boolean(), smsConfigured: z.boolean(), vapidPublicKey: z.string().nullable(), storageReady: z.boolean(), pushDevices: z.number().int().min(0), phone: z.strictObject({ masked: z.string(), verifiedAt: z.iso.datetime({ offset: true }).nullable() }).nullable() }), 401: starterHealthResponseSchema, 403: starterHealthResponseSchema, 503: starterHealthResponseSchema },
  },
  "POST /api/notifications/push/subscribe": {
    source: "src/app/api/notifications/push/subscribe/route.ts", status: "Limited", owners: ["Omor", "Samin"], auth: "mother",
    request: z.strictObject({ endpoint: z.url().max(2048), keys: z.strictObject({ p256dh: z.string().min(1).max(512), auth: z.string().min(1).max(512) }) }),
    responses: { 200: z.strictObject({ code: z.literal("subscribed") }), 400: z.strictObject({ code: z.literal("invalid-input") }), 401: starterHealthResponseSchema, 403: starterHealthResponseSchema, 409: z.strictObject({ code: z.literal("endpoint-in-use") }), 503: z.strictObject({ code: z.enum(["push-not-configured", "unavailable"]) }) },
  },
  "DELETE /api/notifications/push/subscribe": {
    source: "src/app/api/notifications/push/subscribe/route.ts", status: "Limited", owners: ["Omor", "Samin"], auth: "mother",
    request: z.strictObject({ endpoint: z.url().max(2048) }),
    responses: { 200: z.strictObject({ code: z.literal("unsubscribed") }), 400: z.strictObject({ code: z.literal("invalid-input") }), 401: starterHealthResponseSchema, 403: starterHealthResponseSchema, 503: z.strictObject({ code: z.literal("unavailable") }) },
  },
  "POST /api/notifications/phone/request-otp": {
    source: "src/app/api/notifications/phone/request-otp/route.ts", status: "Limited", owners: ["Omor", "Samin"], auth: "mother",
    request: z.strictObject({ phone: z.string().min(6).max(20) }),
    responses: { 200: z.strictObject({ code: z.literal("otp-sent"), maskedPhone: z.string() }), 400: z.strictObject({ code: z.enum(["invalid-input", "invalid-phone"]) }), 401: starterHealthResponseSchema, 403: starterHealthResponseSchema, 429: z.strictObject({ code: z.literal("otp-rate-limited"), waitSeconds: z.number() }), 502: z.strictObject({ code: z.literal("sms-send-failed") }), 503: z.strictObject({ code: z.enum(["sms-not-configured", "unavailable"]) }) },
  },
  "POST /api/notifications/phone/verify-otp": {
    source: "src/app/api/notifications/phone/verify-otp/route.ts", status: "Limited", owners: ["Omor", "Samin"], auth: "mother",
    request: z.strictObject({ phone: z.string().min(6).max(20), code: z.string().regex(/^[0-9]{6}$/) }),
    responses: { 200: z.strictObject({ code: z.literal("phone-verified"), maskedPhone: z.string() }), 400: z.strictObject({ code: z.enum(["invalid-input", "otp-not-requested", "otp-expired", "otp-mismatch"]) }), 401: starterHealthResponseSchema, 403: starterHealthResponseSchema, 429: z.strictObject({ code: z.literal("otp-too-many-attempts") }), 503: z.strictObject({ code: z.literal("unavailable") }) },
  },
  "DELETE /api/notifications/phone": {
    source: "src/app/api/notifications/phone/route.ts", status: "Limited", owners: ["Omor", "Samin"], auth: "mother",
    request: z.undefined(), responses: { 200: z.strictObject({ code: z.literal("phone-removed") }), 401: starterHealthResponseSchema, 403: starterHealthResponseSchema, 503: z.strictObject({ code: z.literal("unavailable") }) },
  },
  "GET /api/doctor-onboarding": {
    source: "src/app/api/doctor-onboarding/route.ts", status: "Limited", owners: ["Omor", "Samin"], auth: "confirmed-user",
    request: z.undefined(), responses: { 200: z.looseObject({}), 401: starterHealthResponseSchema, 403: starterHealthResponseSchema, 503: starterHealthResponseSchema },
  },
  "POST /api/doctor-onboarding": {
    source: "src/app/api/doctor-onboarding/route.ts", status: "Limited", owners: ["Omor", "Samin"], auth: "confirmed-user",
    request: z.looseObject({}), responses: { 200: z.looseObject({}), 400: starterHealthResponseSchema, 401: starterHealthResponseSchema, 403: starterHealthResponseSchema, 409: starterHealthResponseSchema, 503: starterHealthResponseSchema },
  },
  "GET /api/doctor-onboarding/queue": {
    source: "src/app/api/doctor-onboarding/queue/route.ts", status: "Limited", owners: ["Omor", "Samin"], auth: "confirmed-user",
    request: z.undefined(), responses: { 200: z.looseObject({}), 401: starterHealthResponseSchema, 403: starterHealthResponseSchema, 503: starterHealthResponseSchema },
  },
  "POST /api/doctor-onboarding/review": {
    source: "src/app/api/doctor-onboarding/review/route.ts", status: "Limited", owners: ["Omor", "Samin"], auth: "confirmed-user",
    request: z.looseObject({}), responses: { 200: z.looseObject({}), 400: starterHealthResponseSchema, 401: starterHealthResponseSchema, 403: starterHealthResponseSchema, 409: starterHealthResponseSchema, 503: starterHealthResponseSchema },
  },
  "POST /api/feedback": {
    source: "src/app/api/feedback/route.ts", status: "Limited", owners: ["Omor", "Apurbo"], auth: "confirmed-user",
    // Identity/role are derived server-side (auth.uid()); the client sends
    // no name/email/role. retryKey makes a lost-response retry idempotent
    // (200 duplicate instead of a second row). 503 migration_pending until
    // migration 20261225040000 runs; 429 at 5/hour or 20/day per account.
    request: z.strictObject({
      category: z.enum(["idea", "problem", "other"]),
      message: z.string().trim().min(1).refine((value) => [...value].length <= 2000),
      pagePath: z.string().min(1).max(300),
      retryKey: z.uuid(),
    }),
    responses: {
      200: z.strictObject({ data: z.strictObject({ item: feedbackItemSchema, duplicate: z.literal(true) }), requestId: z.uuid() }),
      201: z.strictObject({ data: z.strictObject({ item: feedbackItemSchema, duplicate: z.literal(false) }), requestId: z.uuid() }),
      400: feedbackErrorSchema, 401: feedbackErrorSchema, 403: feedbackErrorSchema,
      409: feedbackErrorSchema, 429: feedbackErrorSchema, 503: feedbackErrorSchema,
    },
  },
  "GET /api/feedback/admin": {
    source: "src/app/api/feedback/admin/route.ts", status: "Limited", owners: ["Omor", "Apurbo"], auth: "confirmed-user",
    // Admin inbox (prohor_admins re-checked in the RPC); ?status=new|all.
    request: z.undefined(),
    responses: {
      200: z.strictObject({ data: z.strictObject({ items: z.array(feedbackItemSchema).max(50) }), requestId: z.uuid() }),
      400: feedbackErrorSchema, 401: feedbackErrorSchema, 403: feedbackErrorSchema, 503: feedbackErrorSchema,
    },
  },
  "POST /api/feedback/admin": {
    source: "src/app/api/feedback/admin/route.ts", status: "Limited", owners: ["Omor", "Apurbo"], auth: "confirmed-user",
    request: z.strictObject({ id: z.uuid(), status: z.enum(["read", "resolved"]) }),
    responses: {
      200: z.strictObject({ data: z.strictObject({ item: feedbackItemSchema }), requestId: z.uuid() }),
      400: feedbackErrorSchema, 401: feedbackErrorSchema, 403: feedbackErrorSchema,
      404: feedbackErrorSchema, 409: feedbackErrorSchema, 503: feedbackErrorSchema,
    },
  },
  "GET /api/poth/access-evidence": {
    source: "src/app/api/poth/access-evidence/route.ts", status: "Limited", owners: ["Samin", "Omor"], auth: "public",
    request: z.strictObject({ facilityId: z.array(z.string().regex(/^(dghs\/|(?:node|way|relation)\/)[A-Za-z0-9_-]{1,80}$/)).min(1).max(20) }),
    responses: { 200: z.strictObject({ claims: z.array(z.strictObject({ facility_id: z.string(), attribute: z.enum(["wheelchair", "accessibleToilet", "hearingLoop"]), value: z.enum(["reported_available", "reported_limited", "reported_unavailable", "unknown"]), verification_status: z.literal("verified"), verification_source: z.null(), verified_on: z.iso.date().nullable(), updated_at: z.iso.datetime({ offset: true }) })), absentClaims: z.literal("unknown") }), 400: pothErrorSchema, 503: pothErrorSchema },
  },
  "GET /api/poth/access-evidence/review": {
    source: "src/app/api/poth/access-evidence/review/route.ts", status: "Limited", owners: ["Samin", "Omor"], auth: "confirmed-user",
    request: z.undefined(), responses: { 200: z.strictObject({ reviewer: z.boolean() }) },
  },
  "POST /api/poth/access-evidence/review": {
    source: "src/app/api/poth/access-evidence/review/route.ts", status: "Limited", owners: ["Samin", "Omor"], auth: "confirmed-user",
    request: z.strictObject({ facilityId: z.string().regex(/^(dghs\/|(?:node|way|relation)\/)[A-Za-z0-9_-]{1,80}$/), attribute: z.enum(["wheelchair", "accessibleToilet", "hearingLoop"]), value: z.enum(["reported_available", "reported_limited", "reported_unavailable", "unknown"]), status: z.enum(["verified", "withdrawn"]), source: z.string().trim().max(300) }),
    responses: { 200: z.strictObject({ code: z.literal("saved") }), 400: z.strictObject({ code: z.literal("invalid-claim") }), 403: z.strictObject({ code: z.literal("access-denied") }), 503: z.strictObject({ code: z.literal("unavailable") }) },
  },
  "GET /api/wellness": {
    source: "src/app/api/wellness/route.ts", status: "Limited", owners: ["Samin", "Omor"], auth: "mother",
    request: z.undefined(), responses: {
      // Mirrors the route's select list exactly (snake_case wire rows, max 100, newest first).
      200: z.strictObject({ entries: z.array(z.strictObject({
        id: z.uuid(), occurred_at: z.iso.datetime({ offset: true }), created_at: z.iso.datetime({ offset: true }),
        mood: createWellnessEntryRequestSchema.shape.mood, energy: createWellnessEntryRequestSchema.shape.energy,
        activity_note: z.string().nullable(), rest_note: z.string().nullable(),
      })).max(100) }),
      400: starterHealthResponseSchema, 401: starterHealthResponseSchema, 403: starterHealthResponseSchema, 503: starterHealthResponseSchema,
    },
  },
  "POST /api/wellness": {
    source: "src/app/api/wellness/route.ts", status: "Limited", owners: ["Samin", "Omor"], auth: "mother",
    request: createWellnessEntryRequestSchema,
    responses: { 201: z.strictObject({ saved: z.literal(true), id: z.uuid() }), 400: starterHealthResponseSchema, 401: starterHealthResponseSchema, 403: starterHealthResponseSchema, 409: starterHealthResponseSchema, 429: starterHealthResponseSchema, 503: starterHealthResponseSchema },
  },
  "DELETE /api/wellness": {
    source: "src/app/api/wellness/route.ts", status: "Limited", owners: ["Samin", "Omor"], auth: "mother",
    request: z.undefined(),
    responses: { 200: z.strictObject({ deleted: z.literal(true), count: z.number().int().nonnegative() }), 401: starterHealthResponseSchema, 403: starterHealthResponseSchema, 409: starterHealthResponseSchema, 503: starterHealthResponseSchema },
  },
  "GET /api/diary": {
    source: "src/app/api/diary/route.ts", status: "Limited", owners: ["Samin", "Omor"], auth: "mother",
    request: z.undefined(), responses: {
      // total is the exact count of all her pages (for "showing X of Y");
      // optional so responses from before it existed still validate.
      200: z.strictObject({ entries: z.array(z.strictObject({
        id: z.uuid(), text: z.string(), privacy: z.literal("owner_only"),
        occurred_at: z.iso.datetime({ offset: true }), created_at: z.iso.datetime({ offset: true }),
      })).max(100), total: z.number().int().nonnegative().optional() }),
      400: starterHealthResponseSchema, 401: starterHealthResponseSchema, 403: starterHealthResponseSchema, 503: starterHealthResponseSchema,
    },
  },
  "POST /api/diary": {
    source: "src/app/api/diary/route.ts", status: "Limited", owners: ["Samin", "Omor"], auth: "mother",
    request: createDiaryEntryRequestSchema,
    responses: { 201: z.strictObject({ saved: z.literal(true), id: z.uuid() }), 400: starterHealthResponseSchema, 401: starterHealthResponseSchema, 403: starterHealthResponseSchema, 409: starterHealthResponseSchema, 429: starterHealthResponseSchema, 503: starterHealthResponseSchema },
  },
  "DELETE /api/diary": {
    source: "src/app/api/diary/route.ts", status: "Limited", owners: ["Samin", "Omor"], auth: "mother",
    request: z.strictObject({ id: z.uuid() }),
    responses: { 200: z.strictObject({ deleted: z.literal(true), id: z.uuid() }), 400: starterHealthResponseSchema, 401: starterHealthResponseSchema, 403: starterHealthResponseSchema, 404: starterHealthResponseSchema, 503: starterHealthResponseSchema },
  },
  "GET /api/hydration": {
    source: "src/app/api/hydration/route.ts", status: "Limited", owners: ["Apurbo"], auth: "mother",
    request: hydrationGetQuerySchema, responses: { 200: hydrationResponseSchema, 400: starterHealthResponseSchema, 401: starterHealthResponseSchema, 403: starterHealthResponseSchema, 503: starterHealthResponseSchema },
  },
  "POST /api/hydration": {
    source: "src/app/api/hydration/route.ts", status: "Limited", owners: ["Apurbo"], auth: "mother", request: hydrationRequestSchema,
    responses: { 201: z.strictObject({ saved: z.literal(true), id: z.uuid() }), 400: starterHealthResponseSchema, 401: starterHealthResponseSchema, 403: starterHealthResponseSchema, 409: starterHealthResponseSchema, 429: starterHealthResponseSchema, 503: starterHealthResponseSchema },
  },
  "DELETE /api/hydration": {
    source: "src/app/api/hydration/route.ts", status: "Limited", owners: ["Apurbo"], auth: "mother",
    request: z.strictObject({ id: z.uuid() }),
    responses: { 200: z.strictObject({ deleted: z.literal(true), id: z.uuid() }), 400: starterHealthResponseSchema, 401: starterHealthResponseSchema, 403: starterHealthResponseSchema, 404: starterHealthResponseSchema, 503: starterHealthResponseSchema },
  },
  "GET /api/wellness-habits": {
    source: "src/app/api/wellness-habits/route.ts", status: "Limited", owners: ["Apurbo"], auth: "mother",
    // Stable order by id; ?offset= pages of 100.
    request: offsetQuerySchema, responses: { 200: habitsResponseSchema, 400: starterHealthResponseSchema, 401: starterHealthResponseSchema, 403: starterHealthResponseSchema, 503: starterHealthResponseSchema },
  },
  "POST /api/wellness-habits": {
    source: "src/app/api/wellness-habits/route.ts", status: "Limited", owners: ["Apurbo"], auth: "mother", request: createHabitRequestSchema,
    responses: { 200: z.strictObject({ saved: z.literal(true), id: z.uuid(), duplicate: z.literal(true), iconMismatch: z.literal(true).optional() }), 201: z.strictObject({ saved: z.literal(true), id: z.uuid() }), 400: starterHealthResponseSchema, 401: starterHealthResponseSchema, 403: starterHealthResponseSchema, 409: starterHealthResponseSchema, 429: starterHealthResponseSchema, 503: starterHealthResponseSchema },
  },
  "GET /api/wellness-habits/:id/events": {
    source: "src/app/api/wellness-habits/[id]/events/route.ts", status: "Limited", owners: ["Apurbo"], auth: "mother",
    request: z.undefined(), responses: { 200: habitEventsResponseSchema, 400: starterHealthResponseSchema, 401: starterHealthResponseSchema, 403: starterHealthResponseSchema, 404: starterHealthResponseSchema, 503: starterHealthResponseSchema },
  },
  "POST /api/wellness-habits/:id/events": {
    source: "src/app/api/wellness-habits/[id]/events/route.ts", status: "Limited", owners: ["Apurbo"], auth: "mother", request: habitEventRequestSchema,
    responses: { 201: z.strictObject({ saved: z.literal(true), id: z.uuid() }), 400: starterHealthResponseSchema, 401: starterHealthResponseSchema, 403: starterHealthResponseSchema, 404: starterHealthResponseSchema, 429: starterHealthResponseSchema, 503: starterHealthResponseSchema },
  },
  "GET /api/wellness-habit-events": {
    source: "src/app/api/wellness-habit-events/route.ts", status: "Limited", owners: ["Apurbo"], auth: "mother",
    request: z.undefined(), responses: { 200: combinedHabitEventsResponseSchema, 401: starterHealthResponseSchema, 403: starterHealthResponseSchema, 503: starterHealthResponseSchema },
  },
  "GET /api/wellness/activity-preferences": {
    source: "src/app/api/wellness/activity-preferences/route.ts", status: "Limited", owners: ["Apurbo"], auth: "mother",
    request: offsetQuerySchema, responses: { 200: activityPreferencesResponseSchema, 401: starterHealthResponseSchema, 403: starterHealthResponseSchema, 503: starterHealthResponseSchema },
  },
  "POST /api/wellness/activity-preferences": {
    source: "src/app/api/wellness/activity-preferences/route.ts", status: "Limited", owners: ["Apurbo"], auth: "mother", request: activityPreferencesRequestSchema,
    responses: { 201: z.strictObject({ saved: z.literal(true), id: z.uuid() }), 400: starterHealthResponseSchema, 401: starterHealthResponseSchema, 403: starterHealthResponseSchema, 409: starterHealthResponseSchema, 429: starterHealthResponseSchema, 503: starterHealthResponseSchema },
  },
  "POST /api/ai/chat": {
    source: "src/app/api/ai/chat/route.ts", status: "Limited", owners: ["Iftee", "Omor"], auth: "public",
    request: currentBartaRequestSchema,
    responses: { 200: bartaAnswerSchema, 400: currentBartaResponseSchema, 501: currentBartaResponseSchema, 503: currentBartaResponseSchema },
  },
  "POST /api/ai/barta-audio": {
    source: "src/app/api/ai/barta-audio/route.ts", status: "Limited", owners: ["Iftee", "Omor"], auth: "public",
    request: bartaAudioRequestSchema,
    responses: { 200: z.instanceof(Uint8Array), 400: bartaErrorSchema, 403: bartaErrorSchema, 404: bartaErrorSchema, 429: bartaErrorSchema, 502: bartaErrorSchema, 503: bartaErrorSchema },
  },
  "GET /api/ai/transcribe": {
    source: "src/app/api/ai/transcribe/route.ts", status: "Limited", owners: ["Iftee", "Omor"], auth: "public",
    // Only whether Whisper is on and through which service (consent names it); never a key.
    request: z.undefined(),
    responses: { 200: z.strictObject({ whisper: z.boolean(), via: z.enum(["openai", "openrouter"]).nullable() }) },
  },
  "POST /api/ai/transcribe": {
    source: "src/app/api/ai/transcribe/route.ts", status: "Limited", owners: ["Iftee", "Omor"], auth: "public",
    request: z.instanceof(Uint8Array).refine(audio => audio.byteLength > 0 && audio.byteLength <= 3_000_000),
    responses: {
      200: z.strictObject({ text: z.string().max(2000), model: z.string() }),
      // Strict Origin/Referer for every caller; x-prohor-purpose:
      // shusthota-voice additionally requires her voice consent (403
      // reason consent_off). Other callers keep their existing behaviour.
      400: transcriptionErrorSchema, 403: transcriptionErrorSchema, 413: transcriptionErrorSchema, 415: transcriptionErrorSchema,
      429: transcriptionErrorSchema, 502: transcriptionErrorSchema, 503: transcriptionErrorSchema,
    },
  },
  "POST /api/ai/voice-intent": {
    source: "src/app/api/ai/voice-intent/route.ts", status: "Limited", owners: ["Iftee", "Omor"], auth: "public",
    // The transcript is read once for one tool choice and never stored or logged.
    request: z.strictObject({ transcript: z.string().trim().min(1).max(300) }),
    responses: { 200: voiceIntentResponseSchema, 400: voiceIntentResponseSchema, 403: z.strictObject({ code: z.literal("forbidden") }), 429: voiceIntentResponseSchema },
  },
  "POST /api/ai/shusthota-calm": {
    source: "src/app/api/ai/shusthota-calm/route.ts", status: "Limited", owners: ["Samin", "Omor"], auth: "public",
    request: calmSearchRequest,
    responses: { 200: calmSearchResponse, 400: calmSearchResponse, 403: calmSearchResponse, 429: calmSearchResponse },
  },
  "POST /api/ai/shusthota-reflection-demo": {
    source: "src/app/api/ai/shusthota-reflection-demo/route.ts", status: "Limited", owners: ["Samin", "Omor"], auth: "public",
    request: reflectionDemoRequest,
    responses: { 200: reflectionDemoResponse, 400: reflectionDemoResponse, 403: reflectionDemoResponse, 429: reflectionDemoResponse },
  },
  "POST /api/ai/shusthota-outdoor": {
    source: "src/app/api/ai/shusthota-outdoor/route.ts", status: "Limited", owners: ["Samin", "Omor"], auth: "public",
    request: outdoorExplanationRequest,
    responses: { 200: outdoorExplanationResponse, 400: outdoorExplanationResponse, 403: outdoorExplanationResponse, 429: outdoorExplanationResponse },
  },
  "POST /api/ai/shusthota-education": {
    source: "src/app/api/ai/shusthota-education/route.ts", status: "Limited", owners: ["Samin", "Omor"], auth: "public",
    // purpose ("finder" | "stage") is required and names the one AI consent
    // that authorises the call; neither consent stands in for the other.
    request: shusthotaEducationRequest,
    responses: { 200: shusthotaEducationResponse, 400: shusthotaEducationResponse, 403: shusthotaEducationResponse, 429: shusthotaEducationResponse },
  },
  "GET /api/ai/shusthota-consent": {
    source: "src/app/api/ai/shusthota-consent/route.ts", status: "Limited", owners: ["Samin", "Omor"], auth: "mother",
    // Her persisted per-feature AI consent (the store the AI routes check
    // server-side). A missing row reads as every feature OFF.
    request: z.undefined(),
    responses: {
      200: z.strictObject({ enabled: z.strictObject({ reflection: z.boolean(), finder: z.boolean(), outdoor: z.boolean(), stage: z.boolean(), voice: z.boolean() }), updatedAt: z.string().nullable() }),
      401: z.strictObject({ code: z.literal("forbidden") }), 403: z.strictObject({ code: z.literal("forbidden") }),
      503: z.strictObject({ code: z.enum(["forbidden", "consent-unavailable"]) }),
    },
  },
  "PUT /api/ai/shusthota-consent": {
    source: "src/app/api/ai/shusthota-consent/route.ts", status: "Limited", owners: ["Samin", "Omor"], auth: "mother",
    // expectedUpdatedAt (required, null = no row when read) preconditions the write;
    // a moved row is a 409 and the client re-pulls instead of overwriting.
    request: z.strictObject({ enabled: z.strictObject({ reflection: z.boolean(), finder: z.boolean(), outdoor: z.boolean(), stage: z.boolean(), voice: z.boolean() }), expectedUpdatedAt: z.string().nullable() }),
    responses: {
      200: z.strictObject({ enabled: z.strictObject({ reflection: z.boolean(), finder: z.boolean(), outdoor: z.boolean(), stage: z.boolean(), voice: z.boolean() }), updatedAt: z.string().nullable() }),
      400: z.strictObject({ code: z.literal("invalid") }),
      401: z.strictObject({ code: z.literal("forbidden") }), 403: z.strictObject({ code: z.literal("forbidden") }),
      409: z.strictObject({ code: z.literal("conflict") }),
      429: z.strictObject({ code: z.literal("busy") }),
      503: z.strictObject({ code: z.enum(["forbidden", "consent-unavailable"]) }),
    },
  },
  "PATCH /api/ai/shusthota-consent": {
    source: "src/app/api/ai/shusthota-consent/route.ts", status: "Limited", owners: ["Samin", "Omor"], auth: "mother",
    // Per-feature toggle: updates only that consent column.
    request: z.strictObject({ feature: z.enum(["reflection", "finder", "outdoor", "stage", "voice"]), enabled: z.boolean(), expectedUpdatedAt: z.string().nullable() }),
    responses: {
      200: z.strictObject({ enabled: z.strictObject({ reflection: z.boolean(), finder: z.boolean(), outdoor: z.boolean(), stage: z.boolean(), voice: z.boolean() }), updatedAt: z.string().nullable() }),
      400: z.strictObject({ code: z.literal("invalid") }),
      401: z.strictObject({ code: z.literal("forbidden") }), 403: z.strictObject({ code: z.literal("forbidden") }),
      409: z.strictObject({ code: z.literal("conflict") }),
      429: z.strictObject({ code: z.literal("busy") }),
      503: z.strictObject({ code: z.enum(["forbidden", "consent-unavailable"]) }),
    },
  },
  "POST /api/tts/cartesia": {
    source: "src/app/api/tts/cartesia/route.ts", status: "Limited", owners: ["Iftee"], auth: "public",
    request: z.strictObject({ text: z.string().min(1).max(2500), language: z.enum(["en", "bn"]) }),
    // Strict Origin/Referer; x-prohor-purpose: shusthota-voice requires her
    // voice consent (403 reason consent_off).
    responses: { 200: z.instanceof(Uint8Array), 400: z.strictObject({ error: z.literal("invalid_request") }), 403: z.strictObject({ error: z.literal("forbidden"), reason: z.enum(["consent_off", "forbidden", "unavailable"]).optional() }), 422: z.strictObject({ error: z.literal("voice_unavailable") }), 429: z.strictObject({ error: z.literal("rate_limited") }), 502: z.strictObject({ error: z.enum(["voice_unavailable", "provider_failed"]) }), 503: z.strictObject({ error: z.literal("voice_unavailable") }) },
  },
  "GET /api/poth/facilities": {
    source: "src/app/api/poth/facilities/route.ts", status: "Limited", owners: ["Iftee", "Samin", "Omor"], auth: "public",
    request: directoryQuerySchema, responses: { 200: directoryResponseSchema, 400: pothErrorSchema },
  },
  "GET /api/poth/address": {
    source: "src/app/api/poth/address/route.ts", status: "Limited", owners: ["Samin", "Omor"], auth: "public",
    request: z.strictObject({ lat: z.string(), lon: z.string(), lang: z.enum(["bn", "en"]).optional() }),
    responses: { 200: z.looseObject({ address: z.string().nullable() }), 400: z.looseObject({ address: z.null(), code: z.string() }), 429: z.looseObject({ address: z.null(), code: z.string() }) },
  },
  "GET /api/poth/facility-claim": {
    source: "src/app/api/poth/facility-claim/route.ts", status: "Limited", owners: ["Samin", "Omor"], auth: "confirmed-user",
    request: z.undefined(), responses: { 200: z.looseObject({}), 401: apiErrorSchema, 429: apiErrorSchema, 503: apiErrorSchema },
  },
  "POST /api/poth/facility-claim": {
    source: "src/app/api/poth/facility-claim/route.ts", status: "Limited", owners: ["Samin", "Omor"], auth: "confirmed-user",
    request: z.looseObject({ facilityId: z.string(), facilityName: z.string() }),
    responses: { 200: z.looseObject({ status: z.literal("pending") }), 400: apiErrorSchema, 401: apiErrorSchema, 409: apiErrorSchema, 429: apiErrorSchema, 503: apiErrorSchema },
  },
  "PATCH /api/poth/facility-claim": {
    source: "src/app/api/poth/facility-claim/route.ts", status: "Limited", owners: ["Samin", "Omor"], auth: "confirmed-user",
    request: z.looseObject({ claimId: z.uuid() }),
    responses: { 200: z.looseObject({}), 400: apiErrorSchema, 401: apiErrorSchema, 403: apiErrorSchema, 429: apiErrorSchema, 503: apiErrorSchema },
  },
  "GET /api/poth/nearby": {
    source: "src/app/api/poth/nearby/route.ts", status: "Limited", owners: ["Iftee", "Samin", "Omor"], auth: "public",
    request: nearbyQuerySchema, responses: { 200: nearbyResponseSchema, 400: pothErrorSchema, 429: pothErrorSchema, 503: pothErrorSchema },
  },
  "GET /api/care-recipients": {
    source: "src/app/api/care-recipients/route.ts", status: "Limited", owners: ["Omor", "Samin"], auth: "mother",
    request: z.undefined(), responses: { 200: apiSuccessSchema(careRecipientsSchema), ...careErrorResponses },
  },
  "GET /api/consents": {
    source: "src/app/api/consents/route.ts", status: "Limited", owners: ["Omor", "Samin"], auth: "mother",
    // Her own currently-active grants only (not revoked, inside their
    // start/expiry window), newest first, paged (?limit=1..100 default 50,
    // ?cursor=) with the full total; total is null only on the legacy
    // capped fallback before migration 20261224080000 is applied.
    request: z.strictObject({
      limit: z.string().regex(/^\d{1,3}$/).transform(Number).pipe(z.number().int().min(1).max(100)).optional(),
      cursor: z.string().min(1).max(2048).optional(),
    }),
    responses: { 200: apiSuccessSchema(consentGrantPageSchema), ...careErrorResponses },
  },
  "POST /api/consents": {
    source: "src/app/api/consents/route.ts", status: "Limited", owners: ["Omor", "Samin"], auth: "mother",
    request: createConsentGrantRequestSchema, responses: { 201: apiSuccessSchema(consentGrantSchema), ...careErrorResponses },
  },
  "POST /api/consents/:id/revoke": {
    source: "src/app/api/consents/[id]/revoke/route.ts", status: "Limited", owners: ["Omor", "Samin"], auth: "mother",
    request: z.undefined(), responses: { 200: apiSuccessSchema(revokeConsentResponseSchema), ...careErrorResponses },
  },
  "POST /api/care-requests": {
    source: "src/app/api/care-requests/route.ts", status: "Limited", owners: ["Omor", "Samin"], auth: "mother",
    request: z.union([createSupportRequestRequestSchema, shonketRequestCreateSchema]), responses: { 201: apiSuccessSchema(z.union([supportRequestSchema, shonketRequestSchema])), ...careErrorResponses },
  },
  "GET /api/care-records": {
    source: "src/app/api/care-records/route.ts", status: "Limited", owners: ["Omor", "Samin"], auth: "mother",
    request: z.undefined(), responses: { 200: apiSuccessSchema(z.array(availableRecordSchema).max(100)), ...careErrorResponses },
  },
  "GET /api/care-requests": {
    source: "src/app/api/care-requests/route.ts", status: "Limited", owners: ["Omor", "Samin"], auth: "mother",
    request: z.union([paginationQuerySchema, z.strictObject({ workflow: z.literal("shonket"), limit: z.coerce.number().int().min(1).max(50).optional() })]),
    responses: { 200: apiSuccessSchema(z.union([pageSchema(supportRequestSchema), shonketRequestListSchema])), ...careErrorResponses },
  },
  "GET /api/care-requests/:id": {
    source: "src/app/api/care-requests/[id]/route.ts", status: "Limited", owners: ["Omor", "Samin"], auth: "request-participant",
    request: z.undefined(), responses: { 200: apiSuccessSchema(z.union([supportRequestSchema, providerRequestSchema])), ...careErrorResponses },
  },
  "GET /api/care-requests/:id/coordination": {
    source: "src/app/api/care-requests/[id]/coordination/route.ts", status: "Limited", owners: ["Omor", "Samin"], auth: "request-participant",
    request: z.undefined(), responses: { 200: apiSuccessSchema(bondhonDetailSchema), ...careErrorResponses },
  },
  "POST /api/care-requests/:id/messages": {
    source: "src/app/api/care-requests/[id]/messages/route.ts", status: "Limited", owners: ["Omor", "Samin"], auth: "request-participant",
    request: followUpRequestSchema, responses: { 200: apiSuccessSchema(bondhonDetailSchema), ...careErrorResponses },
  },
  "POST /api/care-requests/:id/revoke": {
    source: "src/app/api/care-requests/[id]/revoke/route.ts", status: "Limited", owners: ["Omor", "Samin"], auth: "mother",
    request: z.undefined(), responses: { 200: apiSuccessSchema(bondhonDetailSchema), ...careErrorResponses },
  },
  "POST /api/care-requests/:id/shonket-revoke": {
    source: "src/app/api/care-requests/[id]/shonket-revoke/route.ts", status: "Limited", owners: ["Omor", "Samin"], auth: "mother",
    request: z.undefined(), responses: { 200: apiSuccessSchema(shonketRequestSchema), ...careErrorResponses },
  },
  "GET /api/care-requests/:id/events": {
    source: "src/app/api/care-requests/[id]/events/route.ts", status: "Limited", owners: ["Omor", "Samin"], auth: "request-participant",
    request: z.undefined(), responses: { 200: apiSuccessSchema(pageSchema(supportRequestEventSummarySchema)), ...careErrorResponses },
  },
  "GET /api/shonket/safety-cards": {
    source: "src/app/api/shonket/safety-cards/route.ts", status: "Limited", owners: ["Samin", "Omor"], auth: "confirmed-user",
    request: z.undefined(), responses: {
      200: z.strictObject({ cards: safetyCardsSchema }),
      401: z.strictObject({ code: z.literal("session-required") }),
      403: z.strictObject({ code: z.literal("access-denied") }),
      503: z.strictObject({ code: z.literal("unavailable") }),
    },
  },
  "POST /api/shonket/safety-cards": {
    source: "src/app/api/shonket/safety-cards/route.ts", status: "Limited", owners: ["Samin", "Omor"], auth: "confirmed-user",
    request: shareSafetyCardSchema, responses: {
      200: z.strictObject({ saved: z.literal(true) }),
      400: z.strictObject({ code: z.literal("invalid-input") }),
      401: z.strictObject({ code: z.literal("session-required") }),
      403: z.strictObject({ code: z.literal("access-denied") }),
      503: z.strictObject({ code: z.literal("unavailable") }),
    },
  },
  "GET /api/provider/requests": {
    source: "src/app/api/provider/requests/route.ts", status: "Limited", owners: ["Omor", "Samin"], auth: "provider",
    request: z.union([z.undefined(), paginationQuerySchema, z.strictObject({ workflow: z.literal("shonket"), limit: z.coerce.number().int().min(1).max(50).optional() })]),
    responses: { 200: apiSuccessSchema(z.union([pageSchema(providerRequestSummarySchema), shonketProviderQueueSchema])), ...careErrorResponses },
  },
  "POST /api/provider/requests/:id/open": {
    source: "src/app/api/provider/requests/[id]/open/route.ts", status: "Limited", owners: ["Samin", "Omor"], auth: "provider",
    request: z.strictObject({}), responses: { 200: apiSuccessSchema(shonketRequestSchema), ...careErrorResponses },
  },
  "POST /api/provider/requests/:id/acknowledge": {
    source: "src/app/api/provider/requests/[id]/acknowledge/route.ts", status: "Limited", owners: ["Omor", "Samin"], auth: "provider",
    request: providerAcknowledgeRequestSchema, responses: { 200: apiSuccessSchema(providerRequestSchema), ...careErrorResponses },
  },
  "POST /api/provider/requests/:id/respond": {
    source: "src/app/api/provider/requests/[id]/respond/route.ts", status: "Limited", owners: ["Omor", "Samin"], auth: "provider",
    request: providerRespondRequestSchema, responses: { 200: apiSuccessSchema(providerRequestSchema), ...careErrorResponses },
  },
  "POST /api/care-requests/:id/close": {
    source: "src/app/api/care-requests/[id]/close/route.ts", status: "Limited", owners: ["Omor", "Samin"], auth: "request-participant",
    request: closeSupportRequestRequestSchema, responses: { 200: apiSuccessSchema(z.union([supportRequestSchema, providerRequestSchema])), ...careErrorResponses },
  },
  "GET /api/outdoor-conditions": {
    source: "src/app/api/outdoor-conditions/route.ts", status: "Limited", owners: ["Omor"], auth: "public",
    request: outdoorQuerySchema, responses: { 200: outdoorResponseSchema, 400: starterHealthResponseSchema, 503: starterHealthResponseSchema },
  },
  "GET /api/support-tasks": {
    source: "src/app/api/support-tasks/route.ts", status: "Limited", owners: ["Omor", "Samin"], auth: "confirmed-user",
    // Mother sees her tasks; a supporter sees tasks only while the connection is active (checked in the database).
    request: z.strictObject({}), responses: { 200: z.strictObject({ tasks: supportTaskListSchema }), 401: z.strictObject({ code: z.literal("session-required") }), 503: z.strictObject({ code: z.string() }) },
  },
  "POST /api/support-tasks": {
    source: "src/app/api/support-tasks/route.ts", status: "Limited", owners: ["Omor", "Samin"], auth: "confirmed-user",
    request: supportTaskActionSchema,
    responses: { 200: z.union([z.strictObject({ id: z.uuid(), status: z.literal("assigned") }), z.strictObject({ status: z.enum(supportTaskStatuses) })]),
      400: z.strictObject({ code: z.literal("invalid-input") }), 401: z.strictObject({ code: z.literal("session-required") }), 403: z.strictObject({ code: z.literal("access-denied") }),
      404: z.strictObject({ code: z.literal("not-found") }), 409: z.strictObject({ code: z.literal("already-done") }), 503: z.strictObject({ code: z.string() }) },
  },
} as const satisfies Record<string, CurrentRoute>;

export type CurrentApiRoute = keyof typeof currentApiContracts;
type CurrentOperation<K extends CurrentApiRoute> = {
  request: z.input<(typeof currentApiContracts)[K]["request"]>;
  response: z.output<(typeof currentApiContracts)[K]["responses"][keyof (typeof currentApiContracts)[K]["responses"]]>;
};
export type CurrentApiOperations = { [K in CurrentApiRoute]: CurrentOperation<K> };
export type CurrentApiRequest<K extends CurrentApiRoute> = CurrentApiOperations[K]["request"];
export type CurrentApiResponse<K extends CurrentApiRoute> = CurrentApiOperations[K]["response"];
