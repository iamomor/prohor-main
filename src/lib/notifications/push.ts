// Web Push sending with only node:crypto (no `web-push` dependency exists in
// this repo). Implements:
//   - RFC 8291 "aes128gcm" message encryption (ECDH P-256 + HKDF-SHA256)
//   - RFC 8292 VAPID identification (ES256 JWT)
// Payloads are tiny fixed markers (see notify-core.ts); the service worker
// renders fixed text, so no health or message content ever leaves the server.

import {
  createCipheriv,
  createECDH,
  createPrivateKey,
  hkdfSync,
  randomBytes,
  sign as cryptoSign,
} from "node:crypto";
import type { PushConfig } from "./config";

export type PushSubscriptionKeys = {
  endpoint: string;
  p256dh: string; // base64url, 65-byte uncompressed point
  auth: string; // base64url, 16-byte auth secret
};

export type SendPushResult = {
  ok: boolean;
  status: number | null;
  /** Endpoint is permanently gone (404/410): caller should delete the row. */
  gone: boolean;
  error: string | null;
};

const RECORD_SIZE = 4096;

function base64UrlEncode(bytes: Buffer): string {
  return bytes.toString("base64url");
}

function base64UrlDecode(value: string): Buffer | null {
  if (!/^[A-Za-z0-9_-]+={0,2}$/.test(value.trim())) return null;
  try {
    return Buffer.from(value.trim().replace(/-/g, "+").replace(/_/g, "/"), "base64");
  } catch {
    return null;
  }
}

export function isValidPushSubscription(value: unknown): value is PushSubscriptionKeys {
  if (!value || typeof value !== "object") return false;
  const sub = value as Record<string, unknown>;
  if (typeof sub.endpoint !== "string" || sub.endpoint.length > 2048) return false;
  try {
    const url = new URL(sub.endpoint);
    if (url.protocol !== "https:" || url.username || url.password) return false;
  } catch {
    return false;
  }
  if (typeof sub.p256dh !== "string" || typeof sub.auth !== "string") return false;
  const p256dh = base64UrlDecode(sub.p256dh);
  const auth = base64UrlDecode(sub.auth);
  return Boolean(
    p256dh && p256dh.length === 65 && p256dh[0] === 0x04 && auth && auth.length === 16,
  );
}

/**
 * Encrypt one push payload per RFC 8291 §3. `ephemeral`/`salt` are injectable
 * only so unit tests can decrypt deterministically; production omits them.
 */
export function encryptPushPayload(
  subscription: PushSubscriptionKeys,
  plaintext: Buffer,
  options: { ephemeralPrivateKey?: Buffer; salt?: Buffer } = {},
): Buffer {
  const receiverPublic = base64UrlDecode(subscription.p256dh);
  const authSecret = base64UrlDecode(subscription.auth);
  if (!receiverPublic || receiverPublic.length !== 65 || !authSecret || authSecret.length !== 16) {
    throw new Error("Invalid push subscription keys");
  }
  if (plaintext.length + 1 + 16 > RECORD_SIZE) throw new Error("Push payload too large");

  const ecdh = createECDH("prime256v1");
  if (options.ephemeralPrivateKey) ecdh.setPrivateKey(options.ephemeralPrivateKey);
  else ecdh.generateKeys();
  const senderPublic = ecdh.getPublicKey(null, "uncompressed");
  const sharedSecret = ecdh.computeSecret(receiverPublic);

  // RFC 8291 §3.3: IKM = HKDF(salt=auth_secret, IKM=ECDH secret,
  //   info="WebPush: info" || 0x00 || receiver_public || sender_public)
  const keyInfo = Buffer.concat([
    Buffer.from("WebPush: info\0", "utf8"),
    receiverPublic,
    senderPublic,
  ]);
  const ikm = Buffer.from(hkdfSync("sha256", sharedSecret, authSecret, keyInfo, 32));

  const salt = options.salt ?? randomBytes(16);
  if (salt.length !== 16) throw new Error("Invalid salt");
  // RFC 8291 §3.4 / RFC 8188: CEK and nonce from HKDF(salt, IKM).
  const cek = Buffer.from(
    hkdfSync("sha256", ikm, salt, Buffer.from("Content-Encoding: aes128gcm\0", "utf8"), 16),
  );
  const nonce = Buffer.from(
    hkdfSync("sha256", ikm, salt, Buffer.from("Content-Encoding: nonce\0", "utf8"), 12),
  );

  // Single record: plaintext || 0x02 (final-record delimiter, RFC 8188 §2).
  const cipher = createCipheriv("aes-128-gcm", cek, nonce);
  const ciphertext = Buffer.concat([
    cipher.update(Buffer.concat([plaintext, Buffer.from([0x02])])),
    cipher.final(),
    cipher.getAuthTag(),
  ]);

  const header = Buffer.alloc(16 + 4 + 1);
  salt.copy(header, 0);
  header.writeUInt32BE(RECORD_SIZE, 16);
  header[20] = senderPublic.length;
  return Buffer.concat([header, senderPublic, ciphertext]);
}

/** Build the RFC 8292 `Authorization: vapid t=…, k=…` header value. */
export function buildVapidAuthorization(
  endpoint: string,
  config: PushConfig,
  nowSeconds: number = Math.floor(Date.now() / 1000),
): string {
  if (!config.configured || !config.publicKey || !config.privateKey || !config.subject) {
    throw new Error("VAPID is not configured");
  }
  const audience = new URL(endpoint).origin;
  const header = base64UrlEncode(Buffer.from(JSON.stringify({ typ: "JWT", alg: "ES256" }), "utf8"));
  const claims = base64UrlEncode(
    Buffer.from(
      JSON.stringify({ aud: audience, exp: nowSeconds + 12 * 60 * 60, sub: config.subject }),
      "utf8",
    ),
  );
  const signingInput = `${header}.${claims}`;
  const publicBytes = base64UrlDecode(config.publicKey);
  if (!publicBytes || publicBytes.length !== 65) throw new Error("Invalid VAPID public key");
  const privateKey = createPrivateKey({
    key: {
      kty: "EC",
      crv: "P-256",
      d: config.privateKey,
      x: base64UrlEncode(publicBytes.subarray(1, 33)),
      y: base64UrlEncode(publicBytes.subarray(33, 65)),
    },
    format: "jwk",
  });
  const signature = cryptoSign("sha256", Buffer.from(signingInput, "utf8"), {
    key: privateKey,
    dsaEncoding: "ieee-p1363",
  });
  return `vapid t=${signingInput}.${base64UrlEncode(signature)}, k=${config.publicKey}`;
}

export async function sendWebPush(
  subscription: PushSubscriptionKeys,
  payload: Record<string, unknown>,
  options: {
    config: PushConfig;
    fetchImpl?: typeof fetch;
    ttlSeconds?: number;
    urgency?: "very-low" | "low" | "normal" | "high";
    timeoutMs?: number;
  },
): Promise<SendPushResult> {
  if (!options.config.configured) {
    return { ok: false, status: null, gone: false, error: "not-configured" };
  }
  if (!isValidPushSubscription(subscription)) {
    return { ok: false, status: null, gone: false, error: "invalid-subscription" };
  }
  try {
    const body = encryptPushPayload(
      subscription,
      Buffer.from(JSON.stringify(payload), "utf8"),
    );
    const fetchImpl = options.fetchImpl ?? fetch;
    const response = await fetchImpl(subscription.endpoint, {
      method: "POST",
      headers: {
        Authorization: buildVapidAuthorization(subscription.endpoint, options.config),
        "Content-Encoding": "aes128gcm",
        "Content-Type": "application/octet-stream",
        TTL: String(options.ttlSeconds ?? 24 * 60 * 60),
        Urgency: options.urgency ?? "normal",
      },
      body: new Uint8Array(body),
      signal: AbortSignal.timeout(options.timeoutMs ?? 10_000),
    });
    const gone = response.status === 404 || response.status === 410;
    return {
      ok: response.status >= 200 && response.status < 300,
      status: response.status,
      gone,
      error: response.status >= 200 && response.status < 300 ? null : `push-service-${response.status}`,
    };
  } catch {
    // Never surface endpoint/key material in errors or logs.
    return { ok: false, status: null, gone: false, error: "push-send-failed" };
  }
}
