// Provider-agnostic SMS sending. Two shapes are supported, selected purely by
// environment (see config.ts):
//   SMS_PROVIDER=generic  POST SMS_API_URL, JSON {to, from, text},
//                         Authorization: Bearer SMS_API_KEY
//                         (the common shape of Bangladeshi SMS gateways)
//   SMS_PROVIDER=twilio   Twilio Messages API, form-encoded, Basic auth
// When unconfigured this returns { ok:false, error:"not-configured" } and
// sends nothing — callers must report that honestly, never fake delivery.

import type { SmsConfig } from "./config";

export type SendSmsResult = {
  ok: boolean;
  status: number | null;
  provider: "generic" | "twilio" | null;
  error: string | null;
};

const MAX_SMS_CHARS = 480;

export async function sendSms(
  phoneE164: string,
  message: string,
  options: { config: SmsConfig; fetchImpl?: typeof fetch; timeoutMs?: number },
): Promise<SendSmsResult> {
  const { config } = options;
  if (!config.configured || !config.provider) {
    return { ok: false, status: null, provider: config.provider, error: "not-configured" };
  }
  if (!/^\+[1-9][0-9]{7,14}$/.test(phoneE164) || !message.trim() || message.length > MAX_SMS_CHARS) {
    return { ok: false, status: null, provider: config.provider, error: "invalid-input" };
  }
  const fetchImpl = options.fetchImpl ?? fetch;
  const signal = AbortSignal.timeout(options.timeoutMs ?? 10_000);
  try {
    let response: Response;
    if (config.provider === "generic") {
      response = await fetchImpl(config.apiUrl as string, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${config.apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ to: phoneE164, from: config.sender, text: message }),
        signal,
      });
    } else {
      const url = `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(
        config.twilioAccountSid as string,
      )}/Messages.json`;
      const basic = Buffer.from(
        `${config.twilioAccountSid}:${config.twilioAuthToken}`,
        "utf8",
      ).toString("base64");
      response = await fetchImpl(url, {
        method: "POST",
        headers: {
          Authorization: `Basic ${basic}`,
          "Content-Type": "application/x-www-form-urlencoded",
        },
        body: new URLSearchParams({
          To: phoneE164,
          From: config.twilioFromNumber as string,
          Body: message,
        }).toString(),
        signal,
      });
    }
    const ok = response.status >= 200 && response.status < 300;
    return {
      ok,
      status: response.status,
      provider: config.provider,
      error: ok ? null : `sms-provider-${response.status}`,
    };
  } catch {
    // Never surface the phone number or credentials in errors or logs.
    return { ok: false, status: null, provider: config.provider, error: "sms-send-failed" };
  }
}
