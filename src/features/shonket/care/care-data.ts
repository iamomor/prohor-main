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
// Account-keyed with a generation guard: signing out/in as another account in
// the same tab must never show the previous mother's requests or cursors.
let stateAccount: string | null = null;
let generation = 0;
export const myRequestsPageState = (account?: string) =>
  account && account !== stateAccount
    ? { coordinatedCursor: null, legacyCursor: null, legacyCapped: false, legacyPagingUnavailable: false, shown: 0 }
    : pageState;
function claim(account: string) {
  if (stateAccount !== account) {
    stateAccount = account;
    pageState = { coordinatedCursor: null, legacyCursor: null, legacyCapped: false, legacyPagingUnavailable: false, shown: 0 };
    loadedItems = [];
  }
  return ++generation;
}

const merge = (lists: CareItem[][]) => {
  const items = new Map<string, CareItem>();
  lists.flat().forEach(item => items.set(item.id, item));
  return [...items.values()].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
};

/** Both lists load together; one failing still shows the other, and `partial` says so. */
export async function loadMyRequests(account: string, signal?: AbortSignal): Promise<{ items: CareItem[]; partial: boolean }> {
  const gen = claim(account);
  const [coordinated, shonket] = await Promise.allSettled([
    careFetch("/api/care-requests?limit=50", pageSchema(supportRequestSchema), account, { signal }),
    careFetch("/api/care-requests?workflow=shonket&limit=50", legacyListSchema, account, { signal }),
  ]);
  if (coordinated.status === "rejected" && shonket.status === "rejected") throw coordinated.reason;
  const legacy = shonket.status === "fulfilled" ? shonket.value : [];
  const items = merge([
    legacy.map(fromShonket),
    coordinated.status === "fulfilled" ? coordinated.value.items.map(fromCoordinated) : [],
  ]);
  // A newer load (or another account) superseded this one: return its own
  // result to its caller but never commit it over the current state.
  if (gen === generation && stateAccount === account) {
    loadedItems = items;
    pageState = {
      coordinatedCursor: coordinated.status === "fulfilled" ? coordinated.value.nextCursor : null,
      // Exactly 50 may or may not have older rows; the cursor lets her check,
      // and the copy says "may not be shown", never a fabricated total.
      legacyCursor: legacy.length === 50
        ? JSON.stringify({ createdAt: legacy[legacy.length - 1].createdAt, id: legacy[legacy.length - 1].id }) : null,
      legacyCapped: legacy.length === 50, legacyPagingUnavailable: false, shown: items.length,
    };
  }
  return { items, partial: coordinated.status === "rejected" || shonket.status === "rejected" };
}

/** Fetch the next page of each workflow that still has one. Cursors advance
 * only after the page merges; a failed page keeps its cursor for retry and
 * is reported (`partial`), never swallowed as "no older requests". */
export async function loadMoreMyRequests(account: string): Promise<{ items: CareItem[]; partial: boolean }> {
  if (stateAccount !== account) { claim(account); return { items: [], partial: true }; }
  const gen = generation;
  const jobs: Promise<{ items: CareItem[]; commit: () => void }>[] = [];
  if (pageState.coordinatedCursor) {
    const cursor = pageState.coordinatedCursor;
    jobs.push(careFetch(`/api/care-requests?limit=50&cursor=${encodeURIComponent(cursor)}`,
      pageSchema(supportRequestSchema), account).then(page => ({
        items: page.items.map(fromCoordinated),
        commit: () => { pageState = { ...pageState, coordinatedCursor: page.nextCursor }; },
      })));
  }
  if (pageState.legacyCursor) {
    const cursor = pageState.legacyCursor;
    jobs.push(careFetch(`/api/care-requests?workflow=shonket&limit=50&cursor=${encodeURIComponent(cursor)}`,
      legacyPageSchema, account).then(page => ({
        items: page.items.map(fromShonket),
        commit: () => { pageState = { ...pageState, legacyCursor: page.nextCursor, legacyCapped: page.nextCursor !== null }; },
      })));
  }
  const settled = await Promise.allSettled(jobs);
  const pages = settled.filter((r): r is PromiseFulfilledResult<{ items: CareItem[]; commit: () => void }> => r.status === "fulfilled");
  const partial = pages.length !== settled.length;
  if (gen !== generation || stateAccount !== account) return { items: loadedItems, partial: true };
  loadedItems = merge([loadedItems, ...pages.map(page => page.value.items)]);
  pages.forEach(page => page.value.commit());
  if (partial && settled.some(r => r.status === "rejected"))
    pageState = { ...pageState, legacyPagingUnavailable: pageState.legacyPagingUnavailable };
  pageState = { ...pageState, shown: loadedItems.length };
  return { items: loadedItems, partial };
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
