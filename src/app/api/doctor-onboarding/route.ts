import { deriveDoctorStatus, validateDoctorApplication } from "./logic";
import { doctorBody, doctorFail, doctorRespond, doctorRpcFailure, doctorSession } from "./server";

/** Own application status (+ whether this account is a registered admin).
 * The RPC reads only the caller's row; status is visible to the applicant. */
export async function GET(request: Request) {
  const gate = await doctorSession(request, false);
  if ("response" in gate) return gate.response;
  const { db, adminViaEnv } = gate.session;
  const result = await db.rpc("prohor_doctor_application_status");
  if (result.error) return doctorRpcFailure(result.error);
  const data = result.data as { application?: Record<string, unknown> | null; isAdmin?: unknown } | null;
  if (!data || typeof data !== "object")
    return doctorFail("unavailable", 503, "Doctor onboarding is unavailable. Try again.");
  const application = data.application ?? null;
  return doctorRespond({ data: {
    application, status: deriveDoctorStatus(application),
    isAdmin: data.isAdmin === true, adminViaEnv,
  }, requestId: crypto.randomUUID() }, 200);
}

/** Apply (or correct a pending application / re-apply after rejection).
 * Approval is separate: this only ever creates a pending application. */
export async function POST(request: Request) {
  const gate = await doctorSession(request, true);
  if ("response" in gate) return gate.response;
  const input = await doctorBody(request);
  const parsed = validateDoctorApplication(input);
  if (!parsed.ok)
    return doctorRespond({ error: { code: "invalid_request",
      message: "Review the highlighted application fields.", fields: parsed.errors },
      requestId: crypto.randomUUID() }, 400);
  const value = parsed.value;
  const result = await gate.session.db.rpc("prohor_doctor_apply", {
    p_full_name: value.fullName, p_qualification: value.qualification,
    p_specialty: value.specialty, p_organization: value.organization,
    p_license_authority: value.licenseAuthority,
    p_registration_number: value.registrationNumber,
    p_service_area: value.serviceArea, p_phone: value.phone, p_statement: value.statement,
  });
  if (result.error) return doctorRpcFailure(result.error);
  const application = result.data as Record<string, unknown> | null;
  return doctorRespond({ data: { application, status: deriveDoctorStatus(application) },
    requestId: crypto.randomUUID() }, 200);
}
