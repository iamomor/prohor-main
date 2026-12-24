import { z } from "zod";
import { dateSchema, idSchema, languageSchema, nonEmptyText, timestampSchema } from "./common";

export const knowledgeSourceSchema = z.strictObject({
  id: idSchema, version: nonEmptyText(100), title: nonEmptyText(300), publisher: nonEmptyText(200),
  url: z.url({ protocol: /^https$/ }), language: languageSchema,
  publishedOn: dateSchema.nullable(), reviewedAt: timestampSchema.nullable(),
  reviewedByUserId: idSchema.nullable(),
  reviewStatus: z.enum(["pending", "approved", "rejected", "withdrawn"]),
}).refine(value => value.reviewStatus !== "approved" || Boolean(value.reviewedAt && value.reviewedByUserId), {
  message: "Approval requires a recorded reviewer and review timestamp.",
});

export const citationSchema = z.strictObject({
  sourceId: idSchema, chunkId: idSchema, sourceVersion: nonEmptyText(100),
  title: nonEmptyText(300), publisher: nonEmptyText(200),
  url: z.url({ protocol: /^https$/ }), locator: nonEmptyText(200),
  // Absent only on an answer with origin "web": nobody has reviewed that page for PROHOR.
  reviewedAt: timestampSchema.optional(),
  publicationYear: z.number().int().min(1900).max(2100).optional(),
  page: z.number().int().positive().optional(),
});

const bartaFollowUpSchema = z.enum(["headache_stage", "symptom_stage"]);
export type BartaFollowUp = z.infer<typeof bartaFollowUpSchema>;

export const bartaRequestSchema = z.strictObject({
  question: nonEmptyText(1200), language: languageSchema,
  // Her own last few messages in this tab, so Barta can use the context she
  // already gave (weeks, topic) instead of asking again. Bounded, ephemeral:
  // the server reads slots from it and never stores or logs the raw text.
  recentUserMessages: z.array(nonEmptyText(300)).max(6).optional(),
  previousChunkId: idSchema.optional(),
  // Explicit opt-in before her question may be sent to an AI/web-search
  // service for an internet answer. Absent/false = never sent.
  webConsent: z.boolean().optional(),
  followUpContext: bartaFollowUpSchema.optional(),
  retention: z.discriminatedUnion("mode", [
    z.strictObject({ mode: z.literal("ephemeral") }),
    z.strictObject({ mode: z.literal("saved"), conversationId: idSchema.nullable(), confirmed: z.literal(true) }),
  ]).default({ mode: "ephemeral" }),
});

const audioTicket = z.string().regex(/^\d{13}\.[a-f0-9]{64}$/u).optional();

const audioText = nonEmptyText(4000).optional();
const audioClipUrl = z.string().regex(/^\/barta-voice\/[a-f0-9]{64}\.mp3$/u).optional();

/** Ids from Barta's action registry (src/features/barta/barta-actions.ts). Never a route or URL. */
export const bartaActionIdSchema = z.enum(["journey", "visitPrep", "carePlan", "records", "reports", "poth", "safety", "doctorConsult", "careRequest", "wellbeing"]);

const decisionFields = {
  actions: z.array(bartaActionIdSchema).max(2).optional(),
  audioText,
  audioTicket,
  audioClipUrl,
  action_level: z.enum(["info", "see_provider", "urgent"]).optional(),
  abstained: z.boolean().optional(),
  confidence: z.enum(["source_supported", "high", "medium", "low"]).optional(),
  answer_bn: nonEmptyText(12000).optional(),
  answer_en: nonEmptyText(12000).optional(),
  // Fixed-rule extras (never model-written): a warm opener and Care Graph next steps.
  opener: nonEmptyText(200).optional(),
  careLinks: z.strictObject({
    action: z.strictObject({ href: z.string().regex(/^\/(?:safety\/information\/[a-z-]+|bujhi)$/u), label: nonEmptyText(200), note: nonEmptyText(300) }).optional(),
    questions: z.array(nonEmptyText(200)).max(2),
    caesareanQuestions: z.array(nonEmptyText(200)).max(6).optional(),
    links: z.number().int().min(0).max(3),
    reviewed: z.boolean(),
  }).optional(),
};

/** Citation existence, source approval and statement support must also be verified on the server. */
export const bartaAnswerSchema = z.discriminatedUnion("status", [
  z.strictObject({
    ...decisionFields,
    status: z.literal("grounded"), answer: nonEmptyText(12000),
    // "web" = found on a trusted health site, not in the reviewed dataset. Always shown with its label.
    origin: z.literal("web").optional(),
    citations: z.array(citationSchema).min(1).max(20),
    limitations: z.array(nonEmptyText(500)).min(1).max(10),
    followUp: nonEmptyText(200).optional(),
    claims: z.array(z.strictObject({
      text: nonEmptyText(12000), chunkId: idSchema, chunk_ids: z.array(idSchema).min(1).optional(),
    })).min(1).optional(),
    actionLevel: z.literal("education").optional(),
  }),
  z.strictObject({
    ...decisionFields,
    status: z.literal("abstained"), answer: z.null(), citations: z.array(z.never()).length(0),
    reason: z.enum([
      "insufficient_evidence", "outside_education_scope", "sources_unavailable",
      "urgent_care", "crisis_support", "mental_health_support",
    ]),
    message: nonEmptyText(500),
    suggestions: z.array(nonEmptyText(200)).max(3).optional(),
  }),
  z.strictObject({
    ...decisionFields,
    status: z.literal("clarification"),
    answer: z.null(),
    citations: z.array(z.never()).length(0),
    message: nonEmptyText(500),
    // Up to 6: a symptom question offers one answer chip per symptom she
    // was asked about, plus "none of these" — she answers by tapping.
    suggestions: z.array(nonEmptyText(200)).max(6),
    followUpContext: bartaFollowUpSchema.optional(),
  }),
  z.strictObject({
    actions: z.array(bartaActionIdSchema).max(2).optional(),
    status: z.literal("conversation"),
    audioTicket,
    audioText,
    audioClipUrl,
    answer: z.null(),
    citations: z.array(z.never()).length(0),
    message: nonEmptyText(500),
  }),
  z.strictObject({ status: z.literal("not_connected"), answer: z.null(), message: nonEmptyText(500) }),
]).refine(answer => answer.status !== "grounded" || answer.origin === "web" || answer.citations.every(citation => citation.reviewedAt), {
  message: "A reviewed answer needs the review date of every source.",
});

export type KnowledgeSource = z.infer<typeof knowledgeSourceSchema>;
export type BartaRequest = z.infer<typeof bartaRequestSchema>;
export type BartaAnswer = z.infer<typeof bartaAnswerSchema>;
export type Citation = z.infer<typeof citationSchema>;

/** Optional generated speech; tickets authorize the exact server-issued text. */
export const bartaAudioRequestSchema = z.union([
  z.strictObject({ text: z.string().min(1).max(4000), language: languageSchema, ticket: z.string().length(78) }),
  z.strictObject({ language: languageSchema, help: z.literal(true) }),
  // Hey Prohor read-backs carry live names and numbers, so they cannot be pre-signed; the route requires a signed-in mother.
  z.strictObject({ text: z.string().min(1).max(300), language: languageSchema, readBack: z.literal(true) }),
]);
