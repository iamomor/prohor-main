import { handleCareRequest } from "@/lib/care/server";

/**
 * Provider queue (list only): the message body is removed server-side so a
 * queue refresh never ships request text before the provider explicitly
 * opens the request (detail keeps the body). The list RPC strips it too
 * (migration 20261224110000) and the summary contract transforms it to "";
 * deleting the key here keeps the wire payload body-free even against a
 * database that predates the migration. The Shonket workflow on this route
 * already returns message: "" by contract, so it is left untouched.
 */
export async function GET(request: Request) {
  const response = await handleCareRequest(request, "provider-list");
  if (response.status !== 200 || new URL(request.url).searchParams.has("workflow")) return response;
  try {
    const body = await response.clone().json() as { data?: { items?: Record<string, unknown>[] } };
    if (!Array.isArray(body.data?.items)) return response;
    for (const item of body.data.items) delete item.message;
    const stripped = new Response(JSON.stringify(body), { status: response.status });
    response.headers.forEach((value, key) => stripped.headers.set(key, value));
    return stripped;
  } catch { return response; }
}
