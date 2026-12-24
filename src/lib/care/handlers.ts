import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { bondhonDetailSchema } from "../contracts/bondhon-detail";
import { availableRecordSchema, followUpRequestSchema } from "../contracts/coordination";
import { jsonNoStore } from "../api-response";
import { readIdentity } from "../auth/access";
import { boundedJson, sameOriginPost, siteOrigin } from "../auth/validation";
import {
  careRecipientsSchema, closeSupportRequestRequestSchema, consentGrantSchema, createConsentGrantRequestSchema,
  createSupportRequestRequestSchema, providerAcknowledgeRequestSchema, providerRequestSchema,
  providerRequestSummarySchema, providerRespondRequestSchema, supportRequestEventSummarySchema,
  supportRequestSchema, revokeConsentResponseSchema,
} from "../contracts/bondhon";
import { type ApiError, contractVersion, idSchema, timestampSchema } from "../contracts/common";
import { paginationQuerySchema, pageSchema } from "../contracts/transport";
import { shonketRequestCreateSchema, shonketRequestSchema } from "../contracts/shonket-requests";

/** Local routes; database adoption and hosted acceptance are separate gates. */
export type CareOperation = "recipients" | "create-consent" | "revoke-consent" | "create-request" |
  "request-detail" | "request-events" | "provider-list" | "acknowledge" | "respond" | "close" |
  "request-list" | "shareable-records" | "coordination-detail" | "follow-up" | "revoke-request" | "shonket-open" | "shonket-revoke";
export type CareDependencies = {
  createClient: () => Promise<SupabaseClient | null>;
  siteUrl?: string;
};
const readOperations = new Set<CareOperation>(["recipients", "request-detail", "request-events", "provider-list", "request-list", "shareable-records", "coordination-detail"]);
const providerOperations = new Set<CareOperation>(["provider-list", "acknowledge", "respond", "shonket-open"]);
const motherOperations = new Set<CareOperation>(["recipients", "create-consent", "revoke-consent", "create-request", "request-list", "shareable-records", "revoke-request", "shonket-revoke"]);
const pathOperations = new Set<CareOperation>(["revoke-consent", "request-detail", "request-events", "acknowledge", "respond", "close", "coordination-detail", "follow-up", "revoke-request", "shonket-open", "shonket-revoke"]);
const retryOperations = new Set<CareOperation>(["create-consent", "create-request", "acknowledge", "respond", "close", "follow-up"]);
const providerCursorSchema = z.strictObject({ createdAt: timestampSchema, id: idSchema });
const revisionCursorSchema = z.string().regex(/^[1-9]\d{0,9}$/).transform(Number).pipe(z.number().int().max(2147483647));
const sameIds = (first: readonly string[], second: readonly string[]) => [...first].sort().join(",") === [...second].sort().join(",");
// Legacy Shonket DTO: provider_mode has always been "simulated" in the database
// (support_requests.provider_mode check), it just never reached the client.
// Provider-queue summaries also strip the message body until explicit open, so
// the summary schema allows an empty message. The shared contract file is not
// owned by this slice; clients in this slice parse this extended shape.
const legacyRequestSchema = shonketRequestSchema.extend({
  providerMode: z.literal("simulated").optional(), message: z.string().max(1000),
});
const withProviderMode = (value: unknown): unknown =>
  value !== null && typeof value === "object" && !Array.isArray(value)
    ? { ...(value as Record<string, unknown>), providerMode: "simulated" } : value;
const summaryOnly = (value: unknown): unknown =>
  value !== null && typeof value === "object" && !Array.isArray(value)
    ? { ...(value as Record<string, unknown>), message: "", providerMode: "simulated" } : value;
// Rate limits apply to Shonket writes only (submit/open/revoke). The shared
// Bondhon/Barta operations that also pass through handleCare keep their exact
// existing RPC sequence; limiting those needs their owners' contract change.
const isShonketWrite = (rpcName: string) => rpcName.startsWith("mvp_shonket_");

function queryInput(request: Request): Record<string, string> | null {
  const result: Record<string, string> = Object.create(null);
  for (const [key, value] of new URL(request.url).searchParams) {
    if (Object.hasOwn(result, key)) return null;
    result[key] = value;
  }
  return result;
}

/** Reuses confirmed identity, cookie-bound client, bounded bodies and existing DTOs. */
export async function handleCare(
  request: Request, operation: CareOperation, dependencies: CareDependencies, resourceId?: string,
) {
  const requestId = crypto.randomUUID();
  const reading = readOperations.has(operation);
  function respond(body: unknown, status: number) {
    const response = jsonNoStore(body, status);
    response.headers.set("Cache-Control", "private, no-store");
    response.headers.set("Referrer-Policy", "no-referrer");
    return response;
  }
  function fail(code: ApiError["error"]["code"], status: number, message: string) {
    return respond({ error: { code, message }, requestId } satisfies ApiError, status);
  }
  function unavailable() {
    return fail("unavailable", 503, reading ? "Care information is unavailable. Try again." :
      "The action could not be confirmed. Keep your draft and retry the same action with the same retry key.");
  }
  const method = reading ? "GET" : "POST";
  if (request.method !== method) {
    const response = fail("invalid_request", 405, "Unsupported method.");
    response.headers.set("Allow", method);
    return response;
  }
  if (!reading) {
    const origin = siteOrigin(dependencies.siteUrl);
    if (!origin) return unavailable();
    if (!sameOriginPost(request, origin)) return fail("forbidden", 403, "This request is not permitted.");
  }
  if (pathOperations.has(operation) && !idSchema.safeParse(resourceId).success) {
    return fail("invalid_request", 400, "Use a valid resource identifier.");
  }
  const retryKey = request.headers.get("Idempotency-Key");
  if (retryOperations.has(operation) && !idSchema.safeParse(retryKey).success) {
    return fail("invalid_request", 400, "Use one UUID retry key and keep it for retries of this action.");
  }
  try {
    const client = await dependencies.createClient();
    const identity = await readIdentity(client);
    if (identity.status === 401) return fail("unauthenticated", 401, "Authentication required.");
    if (identity.status !== 200 || !client) return unavailable();
    const { user_id: actorId, role, roles } = identity.profile;
    const approvedMother = role === "mother" || (roles?.includes("mother") ?? false);
    if ((providerOperations.has(operation) && role !== "provider") || (motherOperations.has(operation) && !approvedMother)) {
      return fail("forbidden", 403, "This action is not permitted for your account.");
    }
    const expectedAccount = request.headers.get("X-Prohor-Account");
    if (expectedAccount !== null && expectedAccount !== actorId) {
      return fail("conflict", 409, "Your signed-in account changed. Reload and review before continuing.");
    }
    let input: unknown;
    if (!reading && !["revoke-consent", "revoke-request", "shonket-revoke"].includes(operation)) {
      if (!request.headers.get("content-type")?.startsWith("application/json")) return fail("invalid_request", 400, "Send a JSON request.");
      try { input = await boundedJson(request); } catch { return fail("invalid_request", 400, "Send a valid request within the supported size."); }
    } else if (request.body !== null) {
      // HTTP servers may expose an empty POST stream even without payload bytes.
      const reader = request.body.getReader();
      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          if (value.byteLength > 0) {
            await reader.cancel();
            return fail("invalid_request", 400, "This operation accepts no request body.");
          }
        }
      } finally { reader.releaseLock(); }
    }
    const query = queryInput(request);
    if (query === null) return fail("invalid_request", 400, "Use each query parameter once.");
    const shonketList = (operation === "request-list" || operation === "provider-list") && query.workflow === "shonket";
    const doctorConsult = operation === "recipients"
      && query.workflow === "barta" && Object.keys(query).length === 1;
    if (!doctorConsult && !["provider-list", "request-events", "request-list"].includes(operation) && Object.keys(query).length > 0) {
      return fail("invalid_request", 400, "This operation accepts no query parameters.");
    }
    if (shonketList && Object.keys(query).some(key => !["workflow", "limit", "cursor"].includes(key)))
      return fail("invalid_request", 400, "Use only the supported workflow, result limit and cursor.");
    let rpcName: string;
    let params: Record<string, unknown>;
    let responseSchema: z.ZodType;
    let created = false;
    let transform: ((value: unknown) => unknown) | null = null;
    let verifyRecords: { type: string; id: string; fields: readonly string[] }[] = [];
    switch (operation) {
      case "recipients":
        rpcName = doctorConsult ? "mvp_barta_doctors" : "mvp_care_recipients";
        params = {};
        responseSchema = careRecipientsSchema;
        break;
      case "shareable-records":
        rpcName = "mvp_care_shareable_records";
        params = {};
        responseSchema = z.array(availableRecordSchema).max(100);
        break;
      case "coordination-detail":
      case "revoke-request":
        rpcName = operation === "coordination-detail" ? "mvp_care_coordination_detail" : "mvp_care_revoke_request";
        params = { p_id: resourceId };
        responseSchema = bondhonDetailSchema.refine(value => value.request.id === resourceId &&
          (role === "mother" ? "ownerUserId" in value.request && value.request.ownerUserId === actorId :
            !("ownerUserId" in value.request) && value.grants.length === 0 && value.audit.length === 0));
        break;
      case "follow-up": {
        const parsed = followUpRequestSchema.safeParse(input);
        if (!parsed.success) return fail("invalid_request", 400, "Review the message and request revision.");
        rpcName = "mvp_care_follow_up";
        params = { p_id: resourceId, p_message: parsed.data.message, p_expected_revision: parsed.data.expectedRevision, p_idempotency_key: retryKey };
        responseSchema = bondhonDetailSchema.refine(value => value.request.id === resourceId &&
          (role === "mother" ? "ownerUserId" in value.request && value.request.ownerUserId === actorId :
            !("ownerUserId" in value.request) && value.grants.length === 0 && value.audit.length === 0));
        break;
      }
      case "create-consent": {
        const parsed = createConsentGrantRequestSchema.safeParse(input);
        if (!parsed.success) return fail("invalid_request", 400, "Review the recipient, record fields, purpose and consent dates.");
        const value = parsed.data;
        verifyRecords = [value.record];
        rpcName = "mvp_care_create_consent";
        params = { p_grantee_user_id: value.granteeUserId, p_record_type: value.record.type,
          p_record_id: value.record.id, p_fields: value.record.fields, p_purpose: value.purpose,
          p_starts_at: value.startsAt, p_expires_at: value.expiresAt,
          p_review_confirmed: value.reviewConfirmed, p_idempotency_key: retryKey };
        responseSchema = consentGrantSchema.refine(value => value.ownerUserId === actorId &&
          value.granteeUserId === parsed.data.granteeUserId && value.record.id === parsed.data.record.id &&
          value.record.type === parsed.data.record.type && sameIds(value.record.fields, parsed.data.record.fields) &&
          value.purpose === parsed.data.purpose && Date.parse(value.startsAt) === Date.parse(parsed.data.startsAt) &&
          Date.parse(value.expiresAt) === Date.parse(parsed.data.expiresAt));
        created = true;
        break;
      }
      case "create-request": {
        const isShonket = input !== null && typeof input === "object" &&
          ("concernTypes" in input || "onset" in input);
        if (isShonket) {
          const parsed = shonketRequestCreateSchema.safeParse(input);
          if (!parsed.success) return fail("invalid_request", 400, "Review the concern, message, onset and contact method.");
          rpcName = "mvp_shonket_submit_request";
          params = { p_message: parsed.data.message, p_method: parsed.data.method,
            p_concern_types: parsed.data.concernTypes, p_onset: parsed.data.onset, p_language: parsed.data.language,
            p_review_confirmed: parsed.data.reviewConfirmed, p_idempotency_key: retryKey };
          responseSchema = shonketRequestSchema.refine(stored => stored.message === parsed.data.message &&
            stored.method === parsed.data.method && stored.onset === parsed.data.onset &&
            stored.concernTypes.length === parsed.data.concernTypes.length &&
            stored.concernTypes.every((value, index) => value === parsed.data.concernTypes[index]));
          created = true;
          break;
        }
        const parsed = createSupportRequestRequestSchema.safeParse(input);
        if (!parsed.success) return fail("invalid_request", 400, "Review the recipient, message, purpose, explicit permission and expiry.");
        const value = parsed.data;
        if (value.consentGrantIds.length > 0)
          return fail("invalid_request", 400, "Review selected records in this request instead of reusing grants.");
        const { consult, ...coordination } = value.coordination;
        verifyRecords = coordination.records;
        if (consult && coordination.records.length)
          return fail("invalid_request", 400, "Doctor consultations share only your question.");
        // The consult RPC verifies the doctor under lock in the same transaction.
        rpcName = consult ? "mvp_barta_doctor_consult" : "mvp_care_create_coordinated_request";
        params = { p_payload: { ...value, coordination }, p_idempotency_key: retryKey };
        responseSchema = supportRequestSchema.refine(stored => stored.ownerUserId === actorId &&
          stored.recipientUserId === value.recipientUserId && stored.message === value.message &&
          stored.method === value.method && stored.purpose === value.purpose && !!stored.coordination &&
          Date.parse(stored.coordination.expiresAt) === Date.parse(value.coordination.expiresAt) &&
          stored.coordination.allowReplies === value.coordination.allowReplies &&
          stored.coordination.language === value.coordination.language &&
          sameIds(stored.coordination.accommodations, value.coordination.accommodations) &&
          stored.consentGrantIds.length === value.coordination.records.length);
        created = true;
        break;
      }
      case "revoke-consent":
        rpcName = "mvp_care_revoke_consent";
        params = { p_id: resourceId };
        responseSchema = revokeConsentResponseSchema.refine(value => value.id === resourceId);
        break;
      case "request-detail":
        rpcName = "mvp_care_get_request";
        params = { p_id: resourceId };
        responseSchema = role === "provider" ? providerRequestSchema.refine(value => value.id === resourceId) :
          supportRequestSchema.refine(value => value.ownerUserId === actorId && value.id === resourceId);
        break;
      case "request-list":
      case "provider-list": {
        if (shonketList) {
          const limit = z.coerce.number().int().min(1).max(50).safeParse(query.limit ?? "50");
          if (!limit.success) return fail("invalid_request", 400, "Use a result limit between 1 and 50.");
          if (query.cursor) {
            // Cursor paging for legacy rows (migration 20261224060000). Before it
            // runs the RPC is missing and this answers 503 honestly; the client
            // keeps showing the latest 50 with a plain note instead of hiding it.
            let cursor: z.infer<typeof providerCursorSchema>;
            try { cursor = providerCursorSchema.parse(JSON.parse(query.cursor)); }
            catch { return fail("invalid_request", 400, "Use the cursor from your previous request page."); }
            rpcName = operation === "request-list" ? "mvp_shonket_my_requests_page" : "mvp_shonket_provider_requests_page";
            params = { p_limit: limit.data, p_after_created_at: cursor.createdAt, p_after_id: cursor.id };
            responseSchema = pageSchema(legacyRequestSchema);
            transform = value => {
              const page = value as { items?: unknown[]; nextCursor?: unknown };
              return { ...page, items: (page.items ?? []).map(operation === "provider-list" ? summaryOnly : withProviderMode) };
            };
            break;
          }
          rpcName = operation === "request-list" ? "mvp_shonket_my_requests" : "mvp_shonket_provider_requests";
          params = { p_limit: limit.data };
          responseSchema = z.array(legacyRequestSchema).max(50);
          // The provider queue is a summary: no message body before explicit open.
          transform = value => Array.isArray(value)
            ? value.map(operation === "provider-list" ? summaryOnly : withProviderMode) : value;
          break;
        }
        if (Object.hasOwn(query, "workflow")) return fail("invalid_request", 400, "Use a supported request workflow.");
        const parsed = paginationQuerySchema.safeParse(query);
        if (!parsed.success) return fail("invalid_request", 400, "Use a supported page limit and cursor.");
        let cursor: z.infer<typeof providerCursorSchema> | null = null;
        if (parsed.data.cursor) {
          try { cursor = providerCursorSchema.parse(JSON.parse(parsed.data.cursor)); }
          catch { return fail("invalid_request", 400, "Use the cursor from your previous request page."); }
        }
        rpcName = operation === "request-list" ? "mvp_care_owner_requests" : "mvp_care_provider_requests";
        params = { p_limit: parsed.data.limit, p_after_created_at: cursor?.createdAt ?? null, p_after_id: cursor?.id ?? null };
        responseSchema = pageSchema(operation === "request-list" ? supportRequestSchema.refine(value => value.ownerUserId === actorId) : providerRequestSummarySchema).refine(value => value.items.length <= parsed.data.limit && (value.nextCursor === null ||
          (() => { try { return providerCursorSchema.safeParse(JSON.parse(value.nextCursor!)).success; } catch { return false; } })()));
        break;
      }
      case "request-events": {
        const parsed = paginationQuerySchema.safeParse(query);
        if (!parsed.success) return fail("invalid_request", 400, "Use a supported page limit and cursor.");
        const cursor = parsed.data.cursor ? revisionCursorSchema.safeParse(parsed.data.cursor) : null;
        if (cursor && !cursor.success) return fail("invalid_request", 400, "Use the cursor from your previous event page.");
        rpcName = "mvp_care_request_events";
        params = { p_id: resourceId, p_limit: parsed.data.limit, p_after_revision: cursor?.success ? cursor.data : 0 };
        responseSchema = pageSchema(supportRequestEventSummarySchema.refine(value => value.requestId === resourceId))
          .refine(value => value.items.length <= parsed.data.limit && (value.nextCursor === null || revisionCursorSchema.safeParse(value.nextCursor).success));
        break;
      }
      case "acknowledge":
      case "respond":
      case "close": {
        const validator = operation === "respond" ? providerRespondRequestSchema : operation === "close" ? closeSupportRequestRequestSchema : providerAcknowledgeRequestSchema;
        const parsed = validator.safeParse(input);
        if (!parsed.success) return fail("invalid_request", 400, "Review the request revision and action fields.");
        rpcName = operation === "acknowledge" ? "mvp_care_acknowledge" : operation === "respond" ? "mvp_care_respond" : "mvp_care_close";
        params = { p_id: resourceId, p_expected_revision: parsed.data.expectedRevision, p_idempotency_key: retryKey,
          ...("message" in parsed.data ? { p_message: parsed.data.message } : {}) };
        responseSchema = role === "provider" ? providerRequestSchema.refine(value => value.id === resourceId &&
          (operation === "close" ? value.status === "closed" && value.consentedRecords.length === 0 :
            operation === "respond" ? value.status === "responded" : ["acknowledged", "responded"].includes(value.status))) :
          supportRequestSchema.refine(value => value.ownerUserId === actorId && value.id === resourceId && value.status === "closed");
        break;
      }
      case "shonket-open":
        if (input === null || typeof input !== "object" || Array.isArray(input) || Object.keys(input).length > 0)
          return fail("invalid_request", 400, "Opening a request accepts an empty JSON object.");
        rpcName = "mvp_shonket_open_request";
        params = { p_id: resourceId };
        responseSchema = legacyRequestSchema;
        transform = withProviderMode;
        break;
      case "shonket-revoke":
        rpcName = "mvp_shonket_revoke_request";
        params = { p_id: resourceId };
        responseSchema = legacyRequestSchema.refine(value => value.id === resourceId && !!value.consent?.revokedAt);
        transform = withProviderMode;
        break;
    }
    if (!reading && isShonketWrite(rpcName)) {
      // Window limits live in migration 20261224060000. Until the owner runs it
      // the RPC is missing: log that plainly and let the existing flow proceed
      // rather than pretending a limit exists. A real "false" is a hard 429.
      try {
        const limited = await client.rpc("mvp_shonket_rate_limit", { p_action: operation });
        if (limited.error) console.warn("shonket rate limit unavailable; allowing existing flow", limited.error.code ?? "unknown");
        else if (limited.data === false)
          return fail("rate_limited" as ApiError["error"]["code"], 429,
            "Too many requests in a short time. Please wait a little and try again. / অল্প সময়ে অনেক অনুরোধ হয়েছে। একটু অপেক্ষা করে আবার চেষ্টা করুন।");
      } catch { console.warn("shonket rate limit check failed; allowing existing flow"); }
    }
    if (verifyRecords.length > 0) {
      // Server-side consent check: every selected record id/type/field must be
      // one of this mother's own shareable records, not just client-asserted.
      const available = await client.rpc("mvp_care_shareable_records", {});
      const parsedAvailable = z.array(availableRecordSchema).max(100).safeParse(available.data);
      if (available.error || !parsedAvailable.success) return unavailable();
      const owned = new Map(parsedAvailable.data.map(entry =>
        [`${entry.record.type}/${entry.record.id}`,
          new Set(Object.entries(entry.record.fields).filter(([, v]) => v !== undefined).map(([k]) => k))]));
      const unverified = verifyRecords.some(record => {
        const fields = owned.get(`${record.type}/${record.id}`);
        return !fields || record.fields.some(field => !fields.has(field));
      });
      if (unverified) return fail("invalid_request", 400, "Review the selected records; one could not be verified as yours.");
    }
    const result = await client.rpc(rpcName, params);
    if (result.error) {
      const code = result.error.code;
      if (code === "PT429" || code === "54000") return fail("rate_limited" as ApiError["error"]["code"], 429,
        "Too many requests in a short time. Please wait a little and try again. / অল্প সময়ে অনেক অনুরোধ হয়েছে। একটু অপেক্ষা করে আবার চেষ্টা করুন।");
      if (code === "42501") return fail("forbidden", 403, "This action is not permitted.");
      if (code === "P0002" || code === "23503") return fail("not_found", 404, "This resource is unavailable.");
      if (code === "PT409" || code === "40001" || code === "23505") return fail("conflict", 409, "The revision or retry payload changed. Reload and review before continuing.");
      if (["22023", "23514", "23502", "22P02", "22008"].includes(code)) return fail("invalid_request", 400, "Review the request fields and try again.");
      return unavailable();
    }
    // The open RPC returns a denial (instead of raising) so its audit row commits; never reveal why.
    if ((result.data as { denied?: unknown } | null)?.denied === true)
      return fail("not_found", 404, "This resource is unavailable.");
    const parsed = responseSchema.safeParse(transform ? transform(result.data) : result.data);
    if (!parsed.success) return unavailable();
    // Notifications fire only after the write is confirmed. Content-free:
    // push/SMS only ever say a new message waits inside PROHOR.
    try {
      const { notifyCareCounterpart, notifyUser } = await import("../notifications/server");
      if (operation === "create-request" && rpcName !== "mvp_shonket_submit_request") {
        const recipient = (parsed.data as { recipientUserId?: unknown }).recipientUserId;
        if (typeof recipient === "string") await notifyUser(recipient, "bondhon-request");
      } else if (["respond", "acknowledge", "follow-up", "close", "revoke-request"].includes(operation) && resourceId) {
        await notifyCareCounterpart(resourceId, actorId, "bondhon-message");
      }
    } catch { /* notifications never break the care flow */ }
    return respond({ data: parsed.data, requestId, contractVersion }, created ? 201 : 200);
  } catch { return unavailable(); }
}
