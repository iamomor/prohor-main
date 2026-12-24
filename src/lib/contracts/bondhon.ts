import { z } from "zod";
import { coordinationApprovalSchema, coordinationReceiptSchema } from "./coordination";
import {
  communicationMethodSchema, idSchema, nonEmptyText,
  revisionSchema, rowShape, timestampSchema,
} from "./common";
import { shareableRecordSchema, sharedRecordProjectionSchema } from "./sharing";
/** Approved simulated recipients only; no email, credentials or patient directory. */
export const careRecipientSchema = z.strictObject({
  id: idSchema, displayName: z.string().max(120), providerMode: z.literal("simulated"), canReceiveRecords: z.boolean().optional(),
});
export const careRecipientsSchema = z.array(careRecipientSchema).refine(
  values => new Set(values.map(value => value.id)).size === values.length, "Recipients must be unique.",
);
export const revokeConsentResponseSchema = z.strictObject({ id: idSchema, revokedAt: timestampSchema });
// Preserve existing imports while keeping field rules in one place.
export { shareableRecordSchema, sharedRecordProjectionSchema } from "./sharing";
export type { ShareableRecord, SharedRecordProjection } from "./sharing";
const consentGrantShape = {
  granteeUserId: idSchema,
  record: shareableRecordSchema,
  purpose: nonEmptyText(300),
  startsAt: timestampSchema,
  expiresAt: timestampSchema,
};
/** Longest a single consent grant may run; renewal is a fresh reviewed grant. */
export const MAX_CONSENT_GRANT_MS = 30 * 24 * 60 * 60 * 1000;
export const createConsentGrantRequestSchema = z.strictObject({
  ...consentGrantShape,
  reviewConfirmed: z.literal(true),
}).refine(value => Date.parse(value.expiresAt) > Date.parse(value.startsAt), {
  path: ["expiresAt"], message: "Consent must expire after it starts.",
}).refine(value => Date.parse(value.expiresAt) - Date.parse(value.startsAt) <= MAX_CONSENT_GRANT_MS, {
  path: ["expiresAt"], message: "Consent may run for at most 30 days.",
});
// The start must also sit within a day of the server clock (no far-future
// scheduled share she could forget); that half is time-relative, so the care
// handler and the database RPC enforce it, not this structural schema.

export const consentGrantSchema = z.strictObject({
  ...rowShape, ...consentGrantShape,
  revokedAt: timestampSchema.nullable(),
  // Sharing-list labelling (migration 20261224110000): a grant only reaches a
  // provider through a care request (request_grants). `standalone: true`
  // means no request carries it, so nobody can see the record yet — it must
  // never be presented as active sharing. Absent on create/detail DTOs and
  // before the migration runs.
  standalone: z.boolean().optional(),
  requestId: idSchema.nullable().optional(),
  // Grantee's display name from the list RPC (migration 20261224140000), so
  // a share to a supporter/CHW who is not in the care-recipients DTO still
  // shows a name and is never bulk-grouped as "no named recipient".
  granteeDisplayName: z.string().max(120).nullable().optional(),
}).refine(value => Date.parse(value.expiresAt) > Date.parse(value.startsAt), {
  path: ["expiresAt"], message: "Consent must expire after it starts.",
}).refine(value => value.ownerUserId !== value.granteeUserId, {
  path: ["granteeUserId"], message: "Choose a recipient other than the record owner.",
});

/** One page of her active grants (GET /api/consents), with the full total. */
export const consentGrantPageSchema = z.strictObject({
  items: z.array(consentGrantSchema).max(100),
  // Null only while the paged RPC migration is unapplied and the route falls
  // back to the capped legacy list, where the true total is unknowable.
  total: z.number().int().min(0).nullable(),
  nextCursor: z.string().min(1).max(2048).nullable(),
});

export const supportRequestStatuses = ["submitted", "delivered", "acknowledged", "responded", "closed"] as const;
export const supportRequestStatusSchema = z.enum(supportRequestStatuses);
export type SupportRequestStatus = z.infer<typeof supportRequestStatusSchema>;

export const createSupportRequestRequestSchema = z.strictObject({
  coordination: coordinationApprovalSchema,
  recipientUserId: idSchema, message: nonEmptyText(1000), method: communicationMethodSchema,
  purpose: nonEmptyText(300),
  consentGrantIds: z.array(idSchema).max(20).refine(
    value => new Set(value).size === value.length, "Reference each grant once.",
  ),
  reviewConfirmed: z.literal(true),
});
export const supportRequestSchema = z.strictObject({
  ...rowShape, ...createSupportRequestRequestSchema.omit({ reviewConfirmed: true, coordination: true }).shape,
  coordination: coordinationReceiptSchema.optional(),
  status: supportRequestStatusSchema, providerMode: z.literal("simulated"),
});

export const providerRequestSummarySchema = z.strictObject({
  purpose: nonEmptyText(300).optional(),
  coordination: coordinationReceiptSchema.optional(),
  id: idSchema, createdAt: timestampSchema, updatedAt: timestampSchema,
  revision: revisionSchema, status: supportRequestStatusSchema,
  providerMode: z.literal("simulated"), method: communicationMethodSchema,
  // Queue summaries never carry the message body: the list RPC strips it
  // (migration 20261224110000) and this transform drops it again server-side
  // if an older database still sends it, so the body cannot reach a queue
  // client before the provider explicitly opens the request. Output stays
  // "" so existing queue rendering (excerpt guards) keeps working.
  message: z.string().max(1000).optional().transform(() => "" as const),
});
export const providerRequestSchema = providerRequestSummarySchema.extend({
  // Detail (explicit open / acknowledge / respond) keeps the real body.
  message: nonEmptyText(1000),
  consentedRecords: z.array(sharedRecordProjectionSchema).max(20),
});
export const supportRequestEventSummarySchema = z.strictObject({
  id: idSchema, requestId: idSchema, status: supportRequestStatusSchema,
  occurredAt: timestampSchema, requestRevision: revisionSchema,
});

const eventShape = {
  id: idSchema, requestId: idSchema, actorUserId: idSchema,
  occurredAt: timestampSchema, requestRevision: revisionSchema,
};
export const supportRequestEventSchema = z.discriminatedUnion("status", [
  z.strictObject({ ...eventShape, status: z.literal("submitted") }),
  z.strictObject({ ...eventShape, status: z.literal("delivered"), deliveryReceiptId: idSchema }),
  z.strictObject({ ...eventShape, status: z.literal("acknowledged"), assignmentId: idSchema }),
  z.strictObject({ ...eventShape, status: z.literal("responded"), assignmentId: idSchema, responseMessageId: idSchema }),
  z.strictObject({ ...eventShape, status: z.literal("closed"), reason: z.enum(["owner_closed", "provider_closed"]) }),
]);

const nextStatuses: Record<SupportRequestStatus, readonly SupportRequestStatus[]> = {
  submitted: ["delivered", "closed"],
  delivered: ["acknowledged", "closed"],
  acknowledged: ["responded", "closed"],
  responded: ["closed"],
  closed: [],
};
/** Structural rule only. Server transaction must additionally verify actor, assignment and evidence. */
export function isPermittedSupportTransition(from: SupportRequestStatus, to: SupportRequestStatus): boolean {
  return nextStatuses[from].includes(to);
}
export const providerAcknowledgeRequestSchema = z.strictObject({ expectedRevision: revisionSchema });
export const providerRespondRequestSchema = z.strictObject({
  expectedRevision: revisionSchema, message: nonEmptyText(2000),
});
export const closeSupportRequestRequestSchema = z.strictObject({ expectedRevision: revisionSchema });

export type ConsentGrant = z.infer<typeof consentGrantSchema>;
export type CreateSupportRequestRequest = z.infer<typeof createSupportRequestRequestSchema>;
export type SupportRequest = z.infer<typeof supportRequestSchema>;
export type SupportRequestEvent = z.infer<typeof supportRequestEventSchema>;
export type SupportRequestEventSummary = z.infer<typeof supportRequestEventSummarySchema>;
export type ProviderRequestSummary = z.infer<typeof providerRequestSummarySchema>;
export type ProviderRequest = z.infer<typeof providerRequestSchema>;
