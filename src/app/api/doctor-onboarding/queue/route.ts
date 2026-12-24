import { deriveDoctorStatus, parseQueueFilter } from "../logic";
import { doctorFail, doctorRespond, doctorRpcFailure, doctorSession } from "../server";

/** Owner/admin approval queue. The RPC re-checks public.prohor_admins, so a
 * non-admin gets 403 from the database, not just from this route. An
 * ADMIN_EMAILS owner who is not registered yet gets the bootstrap code. */
export async function GET(request: Request) {
  const gate = await doctorSession(request, false);
  if ("response" in gate) return gate.response;
  const filter = parseQueueFilter(new URL(request.url).searchParams.get("status"));
  if (!filter) return doctorFail("invalid_request", 400, "Use a supported queue filter.");
  const result = await gate.session.db.rpc("prohor_doctor_application_queue",
    { p_status: filter, p_limit: 50 });
  if (result.error) {
    if (result.error.code === "42501" && gate.session.adminViaEnv)
      return doctorFail("admin_not_registered", 403,
        "Your email is in ADMIN_EMAILS, but this account is not registered in prohor_admins yet. Run the one insert shown in the migration, then reload.");
    return doctorRpcFailure(result.error);
  }
  const items = Array.isArray(result.data) ? result.data as Record<string, unknown>[] : null;
  if (!items) return doctorFail("unavailable", 503, "The approval queue is unavailable. Try again.");
  return doctorRespond({ data: { items: items.map(item => ({ ...item, status: deriveDoctorStatus(item) })) },
    requestId: crypto.randomUUID() }, 200);
}
