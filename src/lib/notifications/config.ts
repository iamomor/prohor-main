// Notification provider configuration, parsed from environment variables.
//
// Nothing here invents credentials: a channel is "configured" only when every
// required variable is present AND well-formed. Malformed values are treated
// exactly like missing ones so the UI can honestly say "not configured"
// instead of promising a message that can never arrive.
//
// Env names (see .env.example):
//   NEXT_PUBLIC_VAPID_PUBLIC_KEY  base64url uncompressed P-256 point (65 bytes)
//   VAPID_PRIVATE_KEY             base64url P-256 private scalar (32 bytes), server-only
//   VAPID_SUBJECT                 "mailto:you@example.com" or an https: URL
//   NOTIFICATIONS_SUPABASE_SERVICE_KEY  server-only; lets the server read the
//                                 recipient's subscriptions/verified phone and
//                                 prune dead subscriptions. Same value as the
//                                 Supabase service-role key, kept under its own
//                                 name like GOOGLE_HEALTH_SUPABASE_SERVICE_KEY.
//   SMS_PROVIDER                  "generic" | "twilio"
//   SMS_API_URL, SMS_API_KEY, SMS_SENDER            (generic provider)
//   TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_FROM_NUMBER  (twilio)

export type PushConfig = {
  configured: boolean;
  publicKey: string | null;
  privateKey: string | null;
  subject: string | null;
  missing: string[];
};

export type SmsConfig = {
  configured: boolean;
  provider: "generic" | "twilio" | null;
  apiUrl: string | null;
  apiKey: string | null;
  sender: string | null;
  twilioAccountSid: string | null;
  twilioAuthToken: string | null;
  twilioFromNumber: string | null;
  missing: string[];
};

export type NotificationConfig = {
  push: PushConfig;
  sms: SmsConfig;
  /** True when the server may dispatch to other users (service key present). */
  dispatchConfigured: boolean;
};

type Env = Record<string, string | undefined>;

const BASE64URL = /^[A-Za-z0-9_-]+={0,2}$/;

export function decodeBase64Url(value: string): Buffer | null {
  const trimmed = value.trim();
  if (!BASE64URL.test(trimmed)) return null;
  try {
    return Buffer.from(trimmed.replace(/-/g, "+").replace(/_/g, "/"), "base64");
  } catch {
    return null;
  }
}

export function isValidVapidPublicKey(value: string | undefined): value is string {
  if (!value) return false;
  const bytes = decodeBase64Url(value);
  return bytes !== null && bytes.length === 65 && bytes[0] === 0x04;
}

export function isValidVapidPrivateKey(value: string | undefined): value is string {
  if (!value) return false;
  const bytes = decodeBase64Url(value);
  return bytes !== null && bytes.length === 32;
}

function isValidSubject(value: string | undefined): value is string {
  if (!value) return false;
  const trimmed = value.trim();
  if (/^mailto:[^@\s]+@[^@\s]+\.[^@\s]+$/.test(trimmed)) return true;
  try {
    const url = new URL(trimmed);
    return url.protocol === "https:" && !url.username && !url.password;
  } catch {
    return false;
  }
}

function isValidSmsApiUrl(value: string | undefined): value is string {
  if (!value) return false;
  try {
    const url = new URL(value.trim());
    if (url.username || url.password) return false;
    if (url.protocol === "https:") return true;
    // Plain HTTP only for a local mock gateway during development.
    return url.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  } catch {
    return false;
  }
}

const E164 = /^\+[1-9][0-9]{7,14}$/;
// Alphanumeric sender IDs are capped at 11 characters by most gateways.
const SENDER_ID = /^[A-Za-z0-9 ._-]{1,11}$/;

function readPushConfig(env: Env): PushConfig {
  const missing: string[] = [];
  const publicKey = isValidVapidPublicKey(env.NEXT_PUBLIC_VAPID_PUBLIC_KEY)
    ? env.NEXT_PUBLIC_VAPID_PUBLIC_KEY.trim()
    : null;
  if (!publicKey) missing.push("NEXT_PUBLIC_VAPID_PUBLIC_KEY");
  const privateKey = isValidVapidPrivateKey(env.VAPID_PRIVATE_KEY)
    ? env.VAPID_PRIVATE_KEY.trim()
    : null;
  if (!privateKey) missing.push("VAPID_PRIVATE_KEY");
  const subject = isValidSubject(env.VAPID_SUBJECT) ? env.VAPID_SUBJECT.trim() : null;
  if (!subject) missing.push("VAPID_SUBJECT");
  return {
    configured: missing.length === 0,
    publicKey,
    privateKey,
    subject,
    missing,
  };
}

function readSmsConfig(env: Env): SmsConfig {
  const base: SmsConfig = {
    configured: false,
    provider: null,
    apiUrl: null,
    apiKey: null,
    sender: null,
    twilioAccountSid: null,
    twilioAuthToken: null,
    twilioFromNumber: null,
    missing: [],
  };
  const provider = env.SMS_PROVIDER?.trim().toLowerCase();
  if (provider === "generic") {
    base.provider = "generic";
    if (isValidSmsApiUrl(env.SMS_API_URL)) base.apiUrl = env.SMS_API_URL.trim();
    else base.missing.push("SMS_API_URL");
    if (env.SMS_API_KEY?.trim()) base.apiKey = env.SMS_API_KEY.trim();
    else base.missing.push("SMS_API_KEY");
    const sender = env.SMS_SENDER?.trim();
    if (sender && (E164.test(sender) || SENDER_ID.test(sender))) base.sender = sender;
    else base.missing.push("SMS_SENDER");
  } else if (provider === "twilio") {
    base.provider = "twilio";
    if (env.TWILIO_ACCOUNT_SID?.trim()) base.twilioAccountSid = env.TWILIO_ACCOUNT_SID.trim();
    else base.missing.push("TWILIO_ACCOUNT_SID");
    if (env.TWILIO_AUTH_TOKEN?.trim()) base.twilioAuthToken = env.TWILIO_AUTH_TOKEN.trim();
    else base.missing.push("TWILIO_AUTH_TOKEN");
    const from = env.TWILIO_FROM_NUMBER?.trim();
    if (from && E164.test(from)) base.twilioFromNumber = from;
    else base.missing.push("TWILIO_FROM_NUMBER");
  } else {
    base.missing.push("SMS_PROVIDER");
  }
  base.configured = base.missing.length === 0;
  return base;
}

export function readNotificationConfig(env: Env = process.env): NotificationConfig {
  return {
    push: readPushConfig(env),
    sms: readSmsConfig(env),
    dispatchConfigured: Boolean(env.NOTIFICATIONS_SUPABASE_SERVICE_KEY?.trim()),
  };
}

/**
 * The only configuration facts safe to send to the browser. Never includes
 * the VAPID private key, SMS credentials or the service key.
 * A channel counts as configured for the UI only when it can actually
 * deliver end to end, which also needs the dispatch service key.
 */
export function publicNotificationStatus(env: Env = process.env) {
  const config = readNotificationConfig(env);
  return {
    pushConfigured: config.push.configured && config.dispatchConfigured,
    smsConfigured: config.sms.configured && config.dispatchConfigured,
    vapidPublicKey: config.push.configured ? config.push.publicKey : null,
  };
}
