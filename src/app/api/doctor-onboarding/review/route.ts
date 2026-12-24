import { deriveDoctorStatus, validateReview } from "../logic";
import { doctorBody, doctorFail, doctorRespond, doctorRpcFailure, doctorSession } from "../server";

/** Approve (assigns the provider role; the existing sync trigger then puts
 * the doctor in mothers' Bondhon recipient list) or reject with a reason
 * the applicant can read. Admin-only and never self-review, in the RPC. */
export async function POST(request: Request) {
  const gate = await doctorSession(request, true);
  if ("response" in gate) return gate.response;
  const parsed = validateReview(await doctorBody(request));
  if (!parsed.ok)
    return doctorFail("invalid_request", 400, parsed.error === "reason_required"
      ? "Write the reason for rejection; the applicant will read it."
      : "Review the decision and reason, then try again.");
  const { userId, decision, reason } = parsed.value;
  if (userId === gate.session.profile.user_id)
    return doctorFail("forbidden", 403, "You cannot review your own application.");
  const result = await gate.session.db.rpc("prohor_doctor_review",
    { p_user: userId, p_approve: decision === "approve", p_reason: reason });
  if (result.error) {
    if (result.error.code === "42501" && gate.session.adminViaEnv)
      return doctorFail("admin_not_registered", 403,
        "Your email is in ADMIN_EMAILS, but this account is not registered in prohor_admins yet. Run the one insert shown in the migration, then reload.");
    return doctorRpcFailure(result.error);
  }
  const application = result.data as Record<string, unknown> | null;
  return doctorRespond({ data: { application, status: deriveDoctorStatus(application) },
    requestId: crypto.randomUUID() }, 200);
}
