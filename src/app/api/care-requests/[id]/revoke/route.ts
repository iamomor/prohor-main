import { handleCareRequest } from "@/lib/care/server";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  return handleCareRequest(request, "revoke-request", (await context.params).id);
}
// Notification dispatch is wired in src/lib/care/handlers.ts after success.
