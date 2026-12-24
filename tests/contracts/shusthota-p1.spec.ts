import { expect, test } from "@playwright/test";
import { prepareDemoSeed } from "../../src/features/shusthota/demo/seed-demo";
import { parseCalmSelection } from "../../src/lib/contracts/shusthota-calm";
import { outdoorExplanationRequest } from "../../src/lib/contracts/shusthota-outdoor";
import { reflectionArrangement, reflectionDemoRequest } from "../../src/lib/contracts/shusthota-reflection";
import { createObservationRequestSchema } from "../../src/lib/contracts/health";
import {
  activityPreferencesRequestSchema, createHabitRequestSchema, habitEventRequestSchema,
  hydrationGetQuerySchema, hydrationRequestSchema,
} from "../../src/lib/contracts/shusthota-p1";
import {
  getPublishedActivityPlans,
  getPublishedReviewedResources,
  validateClinicianApprovedPlan,
  validateReviewedResource,
  validateWellnessTrendInput,
} from "../../src/features/shusthota/reviewed-content";

const id = "a6000000-0000-4000-8000-000000000011";
const reviewerId = "a6000000-0000-4000-8000-000000000022";
const timestamp = "2026-11-20T08:30:00.000Z";

test("demo seeding uses the Dhaka day and resumes the failed write with its original retry key", async () => {
  const originalFetch = globalThis.fetch;
  const now = Date.parse("2026-12-13T18:03:00Z");
  const track: { path: string; key: string | null }[] = [];
  let pause = true;
  const savedWellness: unknown[] = [];
  try {
    globalThis.fetch = async (input, init) => {
      const path = String(input);
      if (init?.method !== "POST") return Response.json(path === "/api/jibonrekha"
        ? { pregnancies: [], babies: [], observations: [], conditions: [], symptomNotes: [], visits: [], corrections: [] }
        : { [path === "/api/wellness-habits" ? "habits" : "entries"]: path === "/api/wellness" ? savedWellness : [] });
      const body = JSON.parse(String(init.body));
      if (body.occurredAt) expect(Date.parse(body.occurredAt)).toBeLessThanOrEqual(now);
      if (path === "/api/wellness" && !track.length) {
        expect(body.occurredAt >= "2026-12-13T18:00:00.000Z").toBe(true);
      }
      if (body.type === "observation") expect(createObservationRequestSchema.safeParse(body.record).success).toBe(true);
      if (body.type === "visit") expect(body.record).toMatchObject({ subject: "mother", parentId: id });
      track.push({ path, key: new Headers(init.headers).get("Idempotency-Key") });
      if (path === "/api/wellness" && !savedWellness.length) {
        savedWellness.push({ id, occurred_at: body.occurredAt, mood: body.mood, energy: body.energy,
          activity_note: body.activityNote, rest_note: body.restNote, created_at: body.occurredAt });
        throw new TypeError("response lost after save");
      }
      if (body.type === "condition" && pause) { pause = false; return new Response(null, { status: 503 }); }
      return Response.json({ saved: true, id });
    };
    const seed = await prepareDemoSeed(now);
    await expect(seed()).rejects.toThrow("response lost after save");
    await expect(seed()).rejects.toThrow("/api/jibonrekha 503");
    const attempted = track.length;
    await expect(seed()).resolves.toBeGreaterThan(attempted);
    expect(track[attempted]).toEqual(track[attempted - 1]);
    expect(track.filter(item => item.path === "/api/wellness")).toHaveLength(10);
    expect(track.filter(item => item.path === "/api/hydration")).toHaveLength(10);
    expect(track.filter(item => item.path.endsWith("/events"))).toHaveLength(11);
    expect(track.filter(item => item.path === "/api/jibonrekha")).toHaveLength(13);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("an account with older wellness entries still gets today's mood and water without replacing its pregnancy", async () => {
  const originalFetch = globalThis.fetch;
  const now = Date.parse("2026-12-13T18:03:00Z");
  const previousDay = "2026-12-13T07:00:00.000Z";
  const saved: string[] = [];
  try {
    globalThis.fetch = async (input, init) => {
      const path = String(input);
      if (init?.method === "POST") {
        const body = JSON.parse(String(init.body));
        if (body.occurredAt >= "2026-12-13T18:00:00.000Z" || path === "/api/jibonrekha") saved.push(path);
        return Response.json({ saved: true, id });
      }
      if (path === "/api/jibonrekha") return Response.json({
        pregnancies: [{ id, label: "Existing pregnancy", estimated_due_date: null, last_menstrual_period_date: null }],
        babies: [], observations: [], conditions: [], symptomNotes: [], visits: [], corrections: [],
      });
      if (path === "/api/wellness") return Response.json({ entries: [{ id, mood: "mixed", energy: null, occurred_at: previousDay, created_at: previousDay, activity_note: null, rest_note: null }] });
      if (path === "/api/wellness-habits") return Response.json({ habits: [] });
      return Response.json({ entries: [] });
    };
    await (await prepareDemoSeed(now))();
    expect(saved.filter(path => path === "/api/wellness")).toHaveLength(1);
    expect(saved.filter(path => path === "/api/hydration")).toHaveLength(2);
    expect(saved).not.toContain("/api/jibonrekha");
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("a configured showcase account adds separately owned sample records alongside existing records", async () => {
  const originalFetch = globalThis.fetch;
  const source = { pregnancies: [{ id, label: "Existing pregnancy", estimated_due_date: null, last_menstrual_period_date: null }],
    babies: [{ id, label: "Existing baby", pregnancy_id: null, birth_date: null }],
    observations: [], conditions: [], symptomNotes: [], visits: [], corrections: [] };
  const sampleId = "a6000000-0000-4000-8000-000000000033";
  const sampleBabyId = "a6000000-0000-4000-8000-000000000044";
  const writes: { type: string; record: Record<string, unknown> }[] = [];
  try {
    globalThis.fetch = async (input, init) => {
      const path = String(input);
      if (init?.method !== "POST") return Response.json(path === "/api/jibonrekha" ? source
        : { [path === "/api/wellness-habits" ? "habits" : "entries"]: [] });
      const body = JSON.parse(String(init.body));
      if (path === "/api/jibonrekha") writes.push(body);
      return Response.json({ id: body.type === "baby" ? sampleBabyId : sampleId });
    };
    await (await prepareDemoSeed(Date.parse(timestamp), true))();
    expect(writes).toEqual(expect.arrayContaining([
      expect.objectContaining({ type: "pregnancy", record: expect.objectContaining({ label: "Current pregnancy (demo)" }) }),
      expect.objectContaining({ type: "baby", record: expect.objectContaining({ label: "Baby record (demo)" }) }),
      expect.objectContaining({ type: "observation", record: expect.objectContaining({ destination: { subject: "mother", pregnancyId: sampleId } }) }),
      expect.objectContaining({ type: "observation", record: expect.objectContaining({ destination: { subject: "baby", babyId: sampleBabyId } }) }),
    ]));
    expect(writes.every(write => !JSON.stringify(write).includes(id))).toBe(true);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("AI demo contracts reject private context and invented model selections", () => {
  expect(reflectionDemoRequest.safeParse({ diary: "private" }).success).toBe(false);
  expect(outdoorExplanationRequest.safeParse({ language: "en", facts: ["us_aqi"], district: "Dhaka" }).success).toBe(false);
  expect(parseCalmSelection(JSON.stringify({ resourceId: id }), [reviewerId])).toEqual({ mode: "unavailable" });
  expect(reflectionArrangement.safeParse({ items: [{ factId: "7-water-total", templateId: "days_with_answer" }] }).success).toBe(false);
});

test("hydration schema bounds amounts, rejects owner injection and limits query keys", () => {
  expect(hydrationRequestSchema.safeParse({ amountMl: 250, occurredAt: timestamp, retryKey: id }).success).toBe(true);
  expect(hydrationRequestSchema.safeParse({ amountMl: 0, occurredAt: timestamp, retryKey: id }).success).toBe(false);
  expect(hydrationRequestSchema.safeParse({ amountMl: 5001, occurredAt: timestamp, retryKey: id }).success).toBe(false);
  expect(hydrationRequestSchema.safeParse({ amountMl: 250, occurredAt: timestamp, retryKey: id, ownerUserId: id }).success).toBe(false);
  expect(hydrationGetQuerySchema.safeParse({ scope: "history" }).success).toBe(true);
  expect(hydrationGetQuerySchema.safeParse({ scope: "all" }).success).toBe(false);
  expect(hydrationGetQuerySchema.safeParse({ page: "2" }).success).toBe(false);
});

test("habits require a user-authored label and allowlisted symbol", () => {
  expect(createHabitRequestSchema.safeParse({ label: "My routine", icon: "care", retryKey: id }).success).toBe(true);
  expect(createHabitRequestSchema.safeParse({ label: " ", icon: "care", retryKey: id }).success).toBe(false);
  expect(createHabitRequestSchema.safeParse({ label: "My routine", icon: "clinical-plan", retryKey: id }).success).toBe(false);
});

test("activity preferences are optional, unique and non-inferential; habit undo references an event", () => {
  expect(activityPreferencesRequestSchema.safeParse({ preferences: [], occurredAt: timestamp, retryKey: id }).success).toBe(false);
  expect(activityPreferencesRequestSchema.safeParse({ preferences: ["none"], occurredAt: timestamp, retryKey: id }).success).toBe(true);
  expect(activityPreferencesRequestSchema.safeParse({ preferences: ["walking", "walking"], occurredAt: timestamp, retryKey: id }).success).toBe(false);
  expect(activityPreferencesRequestSchema.safeParse({ preferences: ["none", "resting"], occurredAt: timestamp, retryKey: id }).success).toBe(false);
  expect(habitEventRequestSchema.safeParse({ eventType: "completion_undone", occurredAt: timestamp, retryKey: id, relatedEventId: id }).success).toBe(true);
  expect(habitEventRequestSchema.safeParse({ eventType: "completion_undone", occurredAt: timestamp, retryKey: id }).success).toBe(false);
});

test("relaxation resource approval gate enforces review provenance and publication status", () => {
  const validApproved = {
    id,
    language: "en" as const,
    category: "breathing" as const,
    title: "Gentle diaphragmatic breathing",
    body: "Take a slow, deep breath in through your nose for 4 seconds, then gently exhale.",
    sourceReference: "WHO Recommendations on Maternal and Perinatal Health (2020)",
    contentVersion: "1.0",
    review: {
      status: "approved" as const,
      reviewerId,
      reviewerRole: "Certified Midwife Specialist",
      reviewedAt: timestamp,
    },
    publicationStatus: "published" as const,
    educationalOnly: true as const,
  };

  const passCheck = validateReviewedResource(validApproved);
  expect(passCheck.ok).toBe(true);

  // Draft review status rejected
  const draftReview = { ...validApproved, review: { ...validApproved.review, status: "draft" } };
  expect(validateReviewedResource(draftReview).ok).toBe(false);

  // Unpublished publicationStatus rejected
  const unpublished = { ...validApproved, publicationStatus: "unpublished" };
  expect(validateReviewedResource(unpublished).ok).toBe(false);

  // Missing reviewer credentials rejected
  const noReviewer = { ...validApproved, review: { status: "approved" } };
  expect(validateReviewedResource(noReviewer).ok).toBe(false);

  // Repository returns empty array when no verified items exist
  expect(getPublishedReviewedResources()).toEqual([]);
});

test("clinician-approved plan approval gate strictly enforces medical credentials", () => {
  const validPlan = {
    id,
    language: "en" as const,
    title: "Second Trimester Gentle Mobility Guide",
    instructions: "Perform supported seated shoulder rolls and gentle ankle circles while seated comfortably.",
    version: "1.0",
    sourceReference: "ACOG Committee Opinion No. 804: Physical Activity and Exercise During Pregnancy",
    review: {
      status: "approved" as const,
      clinicianId: reviewerId,
      qualification: "Consultant Obstetrician & Gynecologist, MBBS, FCPS",
      approvedAt: timestamp,
    },
    publicationStatus: "published" as const,
  };

  const passCheck = validateClinicianApprovedPlan(validPlan);
  expect(passCheck.ok).toBe(true);

  // Missing qualification rejected
  const missingQual = { ...validPlan, review: { ...validPlan.review, qualification: "" } };
  expect(validateClinicianApprovedPlan(missingQual).ok).toBe(false);

  // Unapproved plan rejected
  const unapproved = { ...validPlan, review: { ...validPlan.review, status: "in_review" } };
  expect(validateClinicianApprovedPlan(unapproved).ok).toBe(false);

  // Repository returns empty array when no verified plans exist
  expect(getPublishedActivityPlans()).toEqual([]);
});

test("wellness trend summary input validator excludes diary entries and provider information", () => {
  const valid = {
    consented: true as const,
    fields: ["mood", "energy", "hydration"] as const,
    records: [{ occurredAt: timestamp, mood: "comfortable", energy: "high", hydrationMl: 300 }],
  };
  expect(validateWellnessTrendInput(valid).ok).toBe(true);

  // Missing consent rejected
  expect(validateWellnessTrendInput({ ...valid, consented: false }).ok).toBe(false);

  // Diary text inclusion strictly rejected
  expect(validateWellnessTrendInput({ ...valid, diaryText: "Private thoughts" }).ok).toBe(false);

  // Provider information inclusion strictly rejected
  expect(validateWellnessTrendInput({ ...valid, providerId: reviewerId }).ok).toBe(false);

  // Disallowed fields rejected
  expect(validateWellnessTrendInput({ ...valid, fields: ["mood", "exercisePrescription"] }).ok).toBe(false);
});
