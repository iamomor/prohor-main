"use client";
// One view of a mother's requests across both saved workflows:
// - "coordinated" (Bondhon contract): recipient, purpose, permission window, doctor replies and messages.
// - "shonket" (older Shonket rows): status and sharing only, no replies by database design.
import { z } from "zod";
import { careFetch } from "@/features/bondhon/client";
import { supportRequestSchema, type SupportRequestStatus } from "@/lib/contracts/bondhon";
import { pageSchema } from "@/lib/contracts/transport";
import { shonketRequestSchema, type ShonketRequest } from "@/lib/contracts/shonket-requests";
import { truncateAtWord } from "./care-flow-logic";

type SupportRequest = z.infer<typeof supportRequestSchema>;
// Legacy rows now carry providerMode:"simulated" from the API (the column has
// always existed server-side). Parse it locally until the shared contract adds
// it; older payloads without the field still parse.
export const legacyRequestSchema = shonketRequestSchema.extend({
  providerMode: z.literal("simulated").optional(),
  // Provider-queue summaries strip the message body until explicit open.
  message: z.string().max(1000),
});
export type LegacyRequest = z.infer<typeof legacyRequestSchema>;
export const legacyListSchema = z.array(legacyRequestSchema).max(50);
export const legacyPageSchema = pageSchema(legacyRequestSchema);

/** Short human reference; never show a raw UUID to a mother or provider. */
export const shortRef = (id: string) => `#${id.replace(/-/g, "").slice(0, 6).toUpperCase()}`;

export type CareItem = {
  id: string; kind: "coordinated" | "shonket"; message: string; status: SupportRequestStatus;
  createdAt: string; method: "text" | "aac" | "call"; purpose?: string; recipientId?: string;
  expiresAt?: string; revokedAt?: string | null; allowReplies?: boolean;
  concerns: ShonketRequest["concernTypes"]; onset: ShonketRequest["onset"]; revision: number;
  events?: { status: SupportRequestStatus; occurredAt: string }[];
  providerMode: "simulated"; grantCount?: number;
};

export function fromCoordinated(r: SupportRequest): CareItem {
  return { id: r.id, kind: "coordinated", message: r.message, status: r.status, createdAt: r.createdAt, method: r.method,
    purpose: r.purpose, recipientId: r.recipientUserId, expiresAt: r.coordination?.expiresAt, revokedAt: r.coordination?.revokedAt ?? null,
    allowReplies: r.coordination?.allowReplies, concerns: [], onset: null, revision: r.revision,
    providerMode: r.providerMode, grantCount: r.consentGrantIds.length };
}
export function fromShonket(r: LegacyRequest): CareItem {
  return { id: r.id, kind: "shonket", message: r.message, status: r.status, createdAt: r.createdAt, method: r.method,
    expiresAt: r.consent?.expiresAt, revokedAt: r.consent?.revokedAt ?? null, concerns: r.concernTypes, onset: r.onset,
    revision: r.revision, events: r.events, providerMode: "simulated" };
}

// Pagination state for the signed-in mother. Coordinated requests already have
// a server cursor; legacy Shonket rows page through the cursor RPC added by
// migration 20261224060000 and honestly report the 50-row cap before it runs.
export type MyRequestsPageState = {
  coordinatedCursor: string | null; legacyCursor: string | null;
  legacyCapped: boolean; legacyPagingUnavailable: boolean; shown: number;
};
let pageState: MyRequestsPageState = { coordinatedCursor: null, legacyCursor: null, legacyCapped: false, legacyPagingUnavailable: false, shown: 0 };
let loadedItems: CareItem[] = [];
export const myRequestsPageState = () => pageState;

const merge = (lists: CareItem[][]) => {
  const items = new Map<string, CareItem>();
  lists.flat().forEach(item => items.set(item.id, item));
  return [...items.values()].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
};

/** Both lists load together; one failing still shows the other, and `partial` says so. */
export async function loadMyRequests(account: string, signal?: AbortSignal): Promise<{ items: CareItem[]; partial: boolean }> {
  const [coordinated, shonket] = await Promise.allSettled([
    careFetch("/api/care-requests?limit=50", pageSchema(supportRequestSchema), account, { signal }),
    careFetch("/api/care-requests?workflow=shonket&limit=50", legacyListSchema, account, { signal }),
  ]);
  if (coordinated.status === "rejected" && shonket.status === "rejected") throw coordinated.reason;
  const legacy = shonket.status === "fulfilled" ? shonket.value : [];
  pageState = {
    coordinatedCursor: coordinated.status === "fulfilled" ? coordinated.value.nextCursor : null,
    legacyCursor: legacy.length === 50
      ? JSON.stringify({ createdAt: legacy[legacy.length - 1].createdAt, id: legacy[legacy.length - 1].id }) : null,
    legacyCapped: legacy.length === 50, legacyPagingUnavailable: false, shown: 0,
  };
  loadedItems = merge([
    legacy.map(fromShonket),
    coordinated.status === "fulfilled" ? coordinated.value.items.map(fromCoordinated) : [],
  ]);
  pageState = { ...pageState, shown: loadedItems.length };
  return { items: loadedItems, partial: coordinated.status === "rejected" || shonket.status === "rejected" };
}

/** Fetch the next page of each workflow that still has one. Returns the full merged list. */
export async function loadMoreMyRequests(account: string): Promise<CareItem[]> {
  const jobs: Promise<CareItem[]>[] = [];
  if (pageState.coordinatedCursor) {
    const cursor = pageState.coordinatedCursor;
    jobs.push(careFetch(`/api/care-requests?limit=50&cursor=${encodeURIComponent(cursor)}`,
      pageSchema(supportRequestSchema), account).then(page => {
        pageState = { ...pageState, coordinatedCursor: page.nextCursor };
        return page.items.map(fromCoordinated);
      }));
  }
  if (pageState.legacyCursor) {
    const cursor = pageState.legacyCursor;
    jobs.push(careFetch(`/api/care-requests?workflow=shonket&limit=50&cursor=${encodeURIComponent(cursor)}`,
      legacyPageSchema, account).then(page => {
        pageState = { ...pageState, legacyCursor: page.nextCursor, legacyCapped: page.nextCursor !== null };
        return page.items.map(fromShonket);
      }).catch(() => {
        // Pre-migration the cursor RPC does not exist: keep the honest cap note.
        pageState = { ...pageState, legacyCursor: null, legacyPagingUnavailable: true };
        return [];
      }));
  }
  const pages = await Promise.all(jobs);
  loadedItems = merge([loadedItems, ...pages]);
  pageState = { ...pageState, shown: loadedItems.length };
  return loadedItems;
}

export const isOpen = (item: CareItem, now = Date.now()) => item.status !== "closed" && !item.revokedAt && !(item.expiresAt && Date.parse(item.expiresAt) <= now);

/** Concerns and onset ride inside the coordinated request's purpose (max 300), so a doctor sees them without a schema change. */
export function composePurpose(topic: string, concerns: string[], onset: string | null, sinceLabel: string): string {
  // Budgeted at a word boundary (max 300), never slice()d mid-word: the
  // onset tail is reserved first, concerns are added whole or left out,
  // and only the topic is shortened, at a word boundary with ….
  const tail = onset ? `${sinceLabel}: ${onset}` : "";
  const kept: string[] = [];
  let used = topic.trim().length + (tail ? tail.length + 3 : 0);
  for (const concern of concerns) {
    if (used + concern.length + 3 > 300) break;
    kept.push(concern); used += concern.length + 3;
  }
  const rest = [kept.join(", "), tail].filter(Boolean).join(" · ");
  const topicBudget = 300 - (rest ? rest.length + 3 : 0);
  const head = truncateAtWord(topic, topicBudget);
  return [head, rest].filter(Boolean).join(" · ");
}
