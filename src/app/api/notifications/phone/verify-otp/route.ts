import { z } from "zod";
import { jsonNoStore } from "@/lib/api-response";
import { boundedJson } from "@/lib/auth/validation";
import { requireNotificationUser } from "@/lib/notifications/api";
import {
  maskPhone,
  normalizePhone,
  otpChallengeProblem,
  otpCodeMatches,
  OTP_MAX_ATTEMPTS,
} from "@/lib/notifications/otp";

const schema = z.strictObject({
  phone: z.string().min(6).max(24),
  code: z.string().regex(/^[0-9]{6}$/),
});

export async function POST(request: Request) {
  const context = await requireNotificationUser(request);
  if ("response" in context) return context.response;
  let input: unknown;
  try {
    input = await boundedJson(request, 1024);
  } catch {
    return jsonNoStore({ code: "invalid-input" }, 400);
  }
  const parsed = schema.safeParse(input);
  const phone = parsed.success ? normalizePhone(parsed.data.phone) : null;
  if (!parsed.success || !phone) return jsonNoStore({ code: "invalid-input" }, 400);

  const { db, userId } = context;
  const challenge = await db
    .from("notification_otp_challenges")
    .select("id,code_hash,attempts,expires_at,consumed_at")
    .eq("user_id", userId)
    .eq("phone_e164", phone)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (challenge.error) return jsonNoStore({ code: "unavailable" }, 503);
  if (!challenge.data) return jsonNoStore({ code: "otp-not-requested" }, 400);

  const problem = otpChallengeProblem({
    expiresAt: challenge.data.expires_at,
    consumedAt: challenge.data.consumed_at,
    attempts: challenge.data.attempts,
  });
  if (problem === "expired") return jsonNoStore({ code: "otp-expired" }, 400);
  if (problem === "too-many-attempts") return jsonNoStore({ code: "otp-too-many-attempts" }, 429);
  if (problem === "consumed") return jsonNoStore({ code: "otp-not-requested" }, 400);

  const pepper = process.env.NOTIFICATIONS_SUPABASE_SERVICE_KEY?.trim() ?? "";
  if (!otpCodeMatches(phone, parsed.data.code, challenge.data.code_hash, pepper)) {
    const attempts = challenge.data.attempts + 1;
    await db
      .from("notification_otp_challenges")
      .update({
        attempts,
        consumed_at: attempts >= OTP_MAX_ATTEMPTS ? new Date().toISOString() : null,
      })
      .eq("id", challenge.data.id)
      .eq("user_id", userId);
    return jsonNoStore(
      { code: "otp-incorrect", attemptsLeft: Math.max(0, OTP_MAX_ATTEMPTS - attempts) },
      400,
    );
  }

  const now = new Date().toISOString();
  const consumed = await db
    .from("notification_otp_challenges")
    .update({ consumed_at: now })
    .eq("id", challenge.data.id)
    .eq("user_id", userId)
    .is("consumed_at", null);
  if (consumed.error) return jsonNoStore({ code: "unavailable" }, 503);
  const saved = await db.from("notification_phones").upsert({
    user_id: userId,
    phone_e164: phone,
    verified_at: now,
    updated_at: now,
  });
  if (saved.error) return jsonNoStore({ code: "unavailable" }, 503);
  return jsonNoStore({ code: "phone-verified", maskedPhone: maskPhone(phone) }, 200);
}
