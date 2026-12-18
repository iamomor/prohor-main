"use client";
// One view of a mother's requests across both saved workflows:
// - "coordinated" (Bondhon contract): recipient, purpose, permission window, doctor replies and messages.
// - "shonket" (older Shonket rows): status and sharing only, no replies by database design.
import { z } from "zod";
import { careFetch } from "@/features/bondhon/client";
import { supportRequestSchema, type SupportRequestStatus } from "@/lib/contracts/bondhon";
import { pageSchema } from "@/lib/contracts/transport";
import { shonketRequestListSchema, type ShonketRequest } from "@/lib/contracts/shonket-requests";

type SupportRequest = z.infer<typeof supportRequestSchema>;
export type CareItem = {
  id: string; kind: "coordinated" | "shonket"; message: string; status: SupportRequestStatus;
  createdAt: string; method: "text" | "aac" | "call"; purpose?: string; recipientId?: string;
  expiresAt?: string; revokedAt?: string | null; allowReplies?: boolean;
  concerns: ShonketRequest["concernTypes"]; onset: ShonketRequest["onset"]; revision: number;
  events?: { status: SupportRequestStatus; occurredAt: string }[];
};

export function fromCoordinated(r: SupportRequest): CareItem {
  return { id: r.id, kind: "coordinated", message: r.message, status: r.status, createdAt: r.createdAt, method: r.method,
    purpose: r.purpose, recipientId: r.recipientUserId, expiresAt: r.coordination?.expiresAt, revokedAt: r.coordination?.revokedAt ?? null,
    allowReplies: r.coordination?.allowReplies, concerns: [], onset: null, revision: r.revision };
}
export function fromShonket(r: ShonketRequest): CareItem {
  return { id: r.id, kind: "shonket", message: r.message, status: r.status, createdAt: r.createdAt, method: r.method,
    expiresAt: r.consent?.expiresAt, revokedAt: r.consent?.revokedAt ?? null, concerns: r.concernTypes, onset: r.onset, revision: r.revision, events: r.events };
}

/** Both lists load together; one failing still shows the other, and `partial` says so. */
export async function loadMyRequests(account: string, signal?: AbortSignal): Promise<{ items: CareItem[]; partial: boolean }> {
  const [coordinated, shonket] = await Promise.allSettled([
    careFetch("/api/care-requests?limit=50", pageSchema(supportRequestSchema), account, { signal }),
    careFetch("/api/care-requests?workflow=shonket&limit=50", shonketRequestListSchema, account, { signal }),
  ]);
  if (coordinated.status === "rejected" && shonket.status === "rejected") throw coordinated.reason;
  const items = new Map<string, CareItem>();
  if (shonket.status === "fulfilled") shonket.value.forEach(r => items.set(r.id, fromShonket(r)));
  if (coordinated.status === "fulfilled") coordinated.value.items.forEach(r => items.set(r.id, fromCoordinated(r)));
  return { items: [...items.values()].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)), partial: coordinated.status === "rejected" || shonket.status === "rejected" };
}

export const isOpen = (item: CareItem, now = Date.now()) => item.status !== "closed" && !item.revokedAt && !(item.expiresAt && Date.parse(item.expiresAt) <= now);

/** Concerns and onset ride inside the coordinated request's purpose (max 300), so a doctor sees them without a schema change. */
export function composePurpose(topic: string, concerns: string[], onset: string | null, sinceLabel: string): string {
  const parts = [topic.trim(), concerns.join(", "), onset ? `${sinceLabel}: ${onset}` : ""].filter(Boolean);
  return parts.join(" · ").slice(0, 300);
}
