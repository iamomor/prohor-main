import { z } from "zod";
import { jsonNoStore } from "@/lib/api-response";
import { boundedJson } from "@/lib/auth/validation";
import { requireNotificationUser } from "@/lib/notifications/api";
import { publicNotificationStatus, readNotificationConfig } from "@/lib/notifications/config";
import {
  generateOtpCode,
  hashOtpCode,
  maskPhone,
  normalizePhone,
  otpRequestWaitSeconds,
  OTP_TTL_MS,
} from "@/lib/notifications/otp";
import { sendSms } from "@/lib/notifications/sms";

const schema = z.strictObject({ phone: z.string().min(6).max(24) });

export async function POST(request: Request) {
  const context = await requireNotificationUser(request);
  if ("response" in context) return context.response;
  // No provider, no code: never create a challenge that cannot be delivered.
  if (!publicNotificationStatus().smsConfigured) {
    return jsonNoStore({ code: "sms-not-configured" }, 503);
  }
  let input: unknown;
  try {
    input = await boundedJson(request, 1024);
  } catch {
    return jsonNoStore({ code: "invalid-input" }, 400);
  }
  const parsed = schema.safeParse(input);
  const phone = parsed.success ? normalizePhone(parsed.data.phone) : null;
  if (!phone) return jsonNoStore({ code: "invalid-phone" }, 400);

  const { db, userId } = context;
  const recent = await db
    .from("notification_otp_challenges")
    .select("created_at")
    .eq("user_id", userId)
    .gte("created_at", new Date(Date.now() - 60 * 60 * 1000).toISOString())
    .order("created_at", { ascending: false })
    .limit(10);
  if (recent.error) return jsonNoStore({ code: "unavailable" }, 503);
  const waitSeconds = otpRequestWaitSeconds(recent.data.map(row => row.created_at));
  if (waitSeconds > 0) return jsonNoStore({ code: "otp-rate-limited", waitSeconds }, 429);

  const code = generateOtpCode();
  const pepper = process.env.NOTIFICATIONS_SUPABASE_SERVICE_KEY?.trim() ?? "";
  const inserted = await db
    .from("notification_otp_challenges")
    .insert({
      user_id: userId,
      phone_e164: phone,
      code_hash: hashOtpCode(phone, code, pepper),
      expires_at: new Date(Date.now() + OTP_TTL_MS).toISOString(),
    })
    .select("id")
    .single();
  if (inserted.error) return jsonNoStore({ code: "unavailable" }, 503);

  const sent = await sendSms(
    phone,
    `PROHOR code: ${code}. It works for 10 minutes. Do not share it. প্রহর কোড: ${code}। ১০ মিনিট চলবে। কাউকে দেবেন না।`,
    { config: readNotificationConfig().sms },
  );
  if (!sent.ok) {
    // The code never arrived; consume the challenge so it cannot be guessed.
    await db
      .from("notification_otp_challenges")
      .update({ consumed_at: new Date().toISOString() })
      .eq("id", inserted.data.id)
      .eq("user_id", userId);
    return jsonNoStore({ code: "sms-send-failed" }, 502);
  }
  return jsonNoStore({ code: "otp-sent", maskedPhone: maskPhone(phone) }, 200);
}
