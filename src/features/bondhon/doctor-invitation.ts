import { z } from "zod";

export const invitationToken = z.string().regex(/^[0-9a-f]{64}$/);
export const invitationAction = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("create"), id: z.string().uuid() }),
  z.strictObject({ action: z.literal("accept"), token: invitationToken }),
  z.strictObject({ action: z.literal("revoke"), id: z.string().uuid() }),
  z.strictObject({ action: z.literal("continue"), id: z.string().uuid() }),
]);
export type InvitationAction = z.infer<typeof invitationAction>;
export const invitationsResponse = z.object({ invitations: z.array(z.object({
  id: z.string().uuid(),
  createdAt: z.string(),
  expiresAt: z.string(),
  acceptedAt: z.string().nullable(),
  status: z.enum(["pending", "accepted", "expired", "revoked"]),
  name: z.string().nullable(),
  verification: z.enum(["pending", "verified", "unavailable"]).nullable(),
})) });
export type DoctorInvitation = z.infer<typeof invitationsResponse>["invitations"][number];

export async function invitationFetch(account: string, action?: InvitationAction) {
  const response = await fetch("/api/doctor-invitations", {
    cache: "no-store",
    method: action ? "POST" : "GET",
    headers: { "X-Prohor-Account": account, ...(action ? { "Content-Type": "application/json" } : {}) },
    body: action ? JSON.stringify(action) : undefined,
    signal: AbortSignal.timeout(15_000),
  });
  return { status: response.status, data: await response.json() };
}
