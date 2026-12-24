import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";
import {
  createDecipheriv,
  createECDH,
  createPublicKey,
  hkdfSync,
  randomBytes,
  verify as cryptoVerify,
} from "node:crypto";

const load = async name => {
  const source = stripTypeScriptTypes(
    readFileSync(new URL(`../../src/lib/notifications/${name}.ts`, import.meta.url), "utf8"),
  );
  return import("data:text/javascript," + encodeURIComponent(source));
};
const config = await load("config");
const push = await load("push");
const sms = await load("sms");
const otp = await load("otp");
const core = await load("notify-core");

const b64url = bytes => Buffer.from(bytes).toString("base64url");
function vapidKeys() {
  const ecdh = createECDH("prime256v1");
  ecdh.generateKeys();
  return {
    publicKey: b64url(ecdh.getPublicKey(null, "uncompressed")),
    privateKey: b64url(ecdh.getPrivateKey()),
  };
}
const keys = vapidKeys();
const fullEnv = {
  NEXT_PUBLIC_VAPID_PUBLIC_KEY: keys.publicKey,
  VAPID_PRIVATE_KEY: keys.privateKey,
  VAPID_SUBJECT: "mailto:team@example.com",
  NOTIFICATIONS_SUPABASE_SERVICE_KEY: "service-key-for-tests",
  SMS_PROVIDER: "generic",
  SMS_API_URL: "https://sms.example.invalid/send",
  SMS_API_KEY: "sms-key-for-tests",
  SMS_SENDER: "PROHOR",
};

test("config: absent or malformed env is honestly not configured, status leaks no secrets", () => {
  const empty = config.readNotificationConfig({});
  assert.equal(empty.push.configured, false);
  assert.equal(empty.sms.configured, false);
  assert.equal(empty.dispatchConfigured, false);
  assert.deepEqual(config.publicNotificationStatus({}), {
    pushConfigured: false,
    smsConfigured: false,
    vapidPublicKey: null,
  });

  const malformed = config.readNotificationConfig({
    ...fullEnv,
    NEXT_PUBLIC_VAPID_PUBLIC_KEY: "not-a-key",
    SMS_API_URL: "http://sms.example.invalid/send",
  });
  assert.equal(malformed.push.configured, false);
  assert.ok(malformed.push.missing.includes("NEXT_PUBLIC_VAPID_PUBLIC_KEY"));
  assert.equal(malformed.sms.configured, false);

  const full = config.readNotificationConfig(fullEnv);
  assert.equal(full.push.configured, true);
  assert.equal(full.sms.configured, true);
  const status = config.publicNotificationStatus(fullEnv);
  assert.deepEqual(status, {
    pushConfigured: true,
    smsConfigured: true,
    vapidPublicKey: keys.publicKey,
  });
  assert.equal(JSON.stringify(status).includes(keys.privateKey), false);
  assert.equal(JSON.stringify(status).includes("sms-key-for-tests"), false);

  // Without the dispatch service key the UI must not promise delivery.
  const noDispatch = { ...fullEnv };
  delete noDispatch.NOTIFICATIONS_SUPABASE_SERVICE_KEY;
  assert.equal(config.publicNotificationStatus(noDispatch).pushConfigured, false);
  assert.equal(config.publicNotificationStatus(noDispatch).smsConfigured, false);

  const twilio = config.readNotificationConfig({
    SMS_PROVIDER: "twilio",
    TWILIO_ACCOUNT_SID: "AC-test",
    TWILIO_AUTH_TOKEN: "token-test",
    TWILIO_FROM_NUMBER: "+8801700000000",
  });
  assert.equal(twilio.sms.configured, true);
  assert.equal(twilio.sms.provider, "twilio");
  const twilioPartial = config.readNotificationConfig({ SMS_PROVIDER: "twilio" });
  assert.equal(twilioPartial.sms.configured, false);
  assert.deepEqual(twilioPartial.sms.missing, [
    "TWILIO_ACCOUNT_SID",
    "TWILIO_AUTH_TOKEN",
    "TWILIO_FROM_NUMBER",
  ]);
});

function receiver() {
  const ecdh = createECDH("prime256v1");
  ecdh.generateKeys();
  return {
    ecdh,
    subscription: {
      endpoint: "https://push.example.invalid/sub/abc",
      p256dh: b64url(ecdh.getPublicKey(null, "uncompressed")),
      auth: b64url(randomBytes(16)),
    },
  };
}

// Independent RFC 8291 decryption, as a browser push service receiver would.
function decryptPush(receiverEcdh, authB64, body) {
  const salt = body.subarray(0, 16);
  const recordSize = body.readUInt32BE(16);
  assert.equal(recordSize, 4096);
  const idLength = body[20];
  const senderPublic = body.subarray(21, 21 + idLength);
  const ciphertext = body.subarray(21 + idLength);
  const shared = receiverEcdh.computeSecret(senderPublic);
  const receiverPublic = receiverEcdh.getPublicKey(null, "uncompressed");
  const ikm = Buffer.from(
    hkdfSync(
      "sha256",
      shared,
      Buffer.from(authB64, "base64url"),
      Buffer.concat([Buffer.from("WebPush: info\0"), receiverPublic, senderPublic]),
      32,
    ),
  );
  const cek = Buffer.from(
    hkdfSync("sha256", ikm, salt, Buffer.from("Content-Encoding: aes128gcm\0"), 16),
  );
  const nonce = Buffer.from(
    hkdfSync("sha256", ikm, salt, Buffer.from("Content-Encoding: nonce\0"), 12),
  );
  const decipher = createDecipheriv("aes-128-gcm", cek, nonce);
  decipher.setAuthTag(ciphertext.subarray(ciphertext.length - 16));
  const plain = Buffer.concat([
    decipher.update(ciphertext.subarray(0, ciphertext.length - 16)),
    decipher.final(),
  ]);
  assert.equal(plain[plain.length - 1], 0x02);
  return plain.subarray(0, plain.length - 1).toString("utf8");
}

test("push: RFC8291 payload decrypts at the receiver; VAPID JWT verifies", async () => {
  const { ecdh, subscription } = receiver();
  const body = push.encryptPushPayload(
    subscription,
    Buffer.from(JSON.stringify({ v: 1, kind: "bondhon" })),
  );
  assert.equal(decryptPush(ecdh, subscription.auth, body), '{"v":1,"kind":"bondhon"}');

  const pushConfig = config.readNotificationConfig(fullEnv).push;
  const authorization = push.buildVapidAuthorization(subscription.endpoint, pushConfig, 1_700_000_000);
  const match = authorization.match(/^vapid t=([^,]+), k=(.+)$/);
  assert.ok(match);
  assert.equal(match[2], keys.publicKey);
  const [header, claims, signature] = match[1].split(".");
  assert.deepEqual(JSON.parse(Buffer.from(header, "base64url").toString()), {
    typ: "JWT",
    alg: "ES256",
  });
  const parsedClaims = JSON.parse(Buffer.from(claims, "base64url").toString());
  assert.equal(parsedClaims.aud, "https://push.example.invalid");
  assert.equal(parsedClaims.sub, "mailto:team@example.com");
  assert.ok(parsedClaims.exp > 1_700_000_000 && parsedClaims.exp <= 1_700_000_000 + 24 * 3600);
  const publicBytes = Buffer.from(keys.publicKey, "base64url");
  const publicKey = createPublicKey({
    key: {
      kty: "EC",
      crv: "P-256",
      x: b64url(publicBytes.subarray(1, 33)),
      y: b64url(publicBytes.subarray(33, 65)),
    },
    format: "jwk",
  });
  assert.equal(
    cryptoVerify(
      "sha256",
      Buffer.from(`${header}.${claims}`),
      { key: publicKey, dsaEncoding: "ieee-p1363" },
      Buffer.from(signature, "base64url"),
    ),
    true,
  );
});

test("push: sendWebPush posts encrypted body with VAPID headers; 410 is gone; unconfigured sends nothing", async () => {
  const { ecdh, subscription } = receiver();
  const pushConfig = config.readNotificationConfig(fullEnv).push;
  const calls = [];
  const ok = await push.sendWebPush(subscription, { v: 1, kind: "bondhon" }, {
    config: pushConfig,
    fetchImpl: async (url, init) => {
      calls.push({ url, init });
      return new Response(null, { status: 201 });
    },
  });
  assert.deepEqual(ok, { ok: true, status: 201, gone: false, error: null });
  assert.equal(calls[0].url, subscription.endpoint);
  assert.equal(calls[0].init.headers["Content-Encoding"], "aes128gcm");
  assert.match(calls[0].init.headers.Authorization, /^vapid t=/);
  assert.equal(
    decryptPush(ecdh, subscription.auth, Buffer.from(calls[0].init.body)),
    '{"v":1,"kind":"bondhon"}',
  );

  const gone = await push.sendWebPush(subscription, { v: 1, kind: "bondhon" }, {
    config: pushConfig,
    fetchImpl: async () => new Response(null, { status: 410 }),
  });
  assert.equal(gone.gone, true);
  assert.equal(gone.ok, false);

  let called = false;
  const unconfigured = await push.sendWebPush(subscription, { v: 1, kind: "bondhon" }, {
    config: config.readNotificationConfig({}).push,
    fetchImpl: async () => {
      called = true;
      return new Response(null, { status: 201 });
    },
  });
  assert.equal(unconfigured.error, "not-configured");
  assert.equal(called, false);
  assert.equal(push.isValidPushSubscription({ ...subscription, endpoint: "http://x.invalid" }), false);
  assert.equal(push.isValidPushSubscription(subscription), true);
});

test("sms: generic and twilio shapes with mocked fetch; unconfigured/failure are honest", async () => {
  const generic = config.readNotificationConfig(fullEnv).sms;
  const calls = [];
  const sent = await sms.sendSms("+8801712345678", "hello", {
    config: generic,
    fetchImpl: async (url, init) => {
      calls.push({ url, init });
      return new Response("{}", { status: 200 });
    },
  });
  assert.equal(sent.ok, true);
  assert.equal(calls[0].url, "https://sms.example.invalid/send");
  assert.equal(calls[0].init.headers.Authorization, "Bearer sms-key-for-tests");
  assert.deepEqual(JSON.parse(calls[0].init.body), {
    to: "+8801712345678",
    from: "PROHOR",
    text: "hello",
  });

  const twilio = config.readNotificationConfig({
    SMS_PROVIDER: "twilio",
    TWILIO_ACCOUNT_SID: "AC-test",
    TWILIO_AUTH_TOKEN: "token-test",
    TWILIO_FROM_NUMBER: "+8801700000000",
  }).sms;
  const twilioCalls = [];
  await sms.sendSms("+8801712345678", "hello", {
    config: twilio,
    fetchImpl: async (url, init) => {
      twilioCalls.push({ url, init });
      return new Response("{}", { status: 201 });
    },
  });
  assert.equal(
    twilioCalls[0].url,
    "https://api.twilio.com/2010-04-01/Accounts/AC-test/Messages.json",
  );
  assert.equal(
    twilioCalls[0].init.headers.Authorization,
    `Basic ${Buffer.from("AC-test:token-test").toString("base64")}`,
  );
  const form = new URLSearchParams(twilioCalls[0].init.body);
  assert.equal(form.get("To"), "+8801712345678");
  assert.equal(form.get("From"), "+8801700000000");
  assert.equal(form.get("Body"), "hello");

  const unconfigured = await sms.sendSms("+8801712345678", "hello", {
    config: config.readNotificationConfig({}).sms,
    fetchImpl: async () => {
      throw new Error("must not be called");
    },
  });
  assert.equal(unconfigured.error, "not-configured");
  const failed = await sms.sendSms("+8801712345678", "hello", {
    config: generic,
    fetchImpl: async () => new Response("no", { status: 500 }),
  });
  assert.deepEqual(failed, { ok: false, status: 500, provider: "generic", error: "sms-provider-500" });
});

test("otp: BD phone normalisation, masking, hashed codes, expiry/attempt/rate limits", () => {
  assert.equal(otp.normalizePhone("01712-345678"), "+8801712345678");
  assert.equal(otp.normalizePhone("8801712345678"), "+8801712345678");
  assert.equal(otp.normalizePhone("+8801712345678"), "+8801712345678");
  assert.equal(otp.normalizePhone("01212345678"), null);
  assert.equal(otp.normalizePhone("hello"), null);
  assert.equal(otp.maskPhone("+8801712345678"), "+88017•••••5678");

  const hash = otp.hashOtpCode("+8801712345678", "123456", "pepper");
  assert.match(hash, /^[0-9a-f]{64}$/);
  assert.equal(hash.includes("123456"), false);
  assert.equal(otp.otpCodeMatches("+8801712345678", "123456", hash, "pepper"), true);
  assert.equal(otp.otpCodeMatches("+8801712345678", "123457", hash, "pepper"), false);
  assert.equal(otp.otpCodeMatches("+8801712345678", "123456", hash, "other"), false);
  assert.match(otp.generateOtpCode(), /^[0-9]{6}$/);

  const now = new Date("2026-12-24T00:00:00Z");
  assert.equal(
    otp.otpChallengeProblem(
      { expiresAt: "2026-12-24T00:10:00Z", consumedAt: null, attempts: 0 },
      now,
    ),
    null,
  );
  assert.equal(
    otp.otpChallengeProblem(
      { expiresAt: "2026-12-23T23:59:00Z", consumedAt: null, attempts: 0 },
      now,
    ),
    "expired",
  );
  assert.equal(
    otp.otpChallengeProblem(
      { expiresAt: "2026-12-24T00:10:00Z", consumedAt: null, attempts: 5 },
      now,
    ),
    "too-many-attempts",
  );
  assert.equal(otp.otpRequestWaitSeconds([], now), 0);
  assert.ok(otp.otpRequestWaitSeconds(["2026-12-23T23:59:30Z"], now) > 0);
  const fiveInHour = [5, 15, 25, 35, 45].map(
    minutes => new Date(now.getTime() - minutes * 60_000).toISOString(),
  );
  assert.ok(otp.otpRequestWaitSeconds(fiveInHour, now) > 0);
});

test("notify core: opt-in, verified phone, fixed payloads, gone-subscription pruning", async () => {
  const sub = { id: "s1", endpoint: "https://push.example.invalid/1", p256dh: "x", auth: "y" };
  const base = {
    pushConfigured: true,
    smsConfigured: true,
    loadTargets: async () => ({
      pushOptedIn: true,
      smsOptedIn: true,
      subscriptions: [sub],
      verifiedPhone: "+8801712345678",
    }),
    sendPush: async () => ({ ok: true, gone: false }),
    sendSms: async () => ({ ok: true }),
    deleteSubscription: async () => {},
  };

  const payloads = [];
  const messages = [];
  const sent = await core.notifyUserWithDeps(
    {
      ...base,
      sendPush: async (subscription, payload, urgency) => {
        payloads.push({ payload, urgency });
        return { ok: true, gone: false };
      },
      sendSms: async (phone, message) => {
        messages.push(message);
        return { ok: true };
      },
    },
    "user-1",
    "bondhon-request",
  );
  assert.deepEqual(sent, {
    userId: "user-1",
    event: "bondhon-request",
    push: "sent",
    sms: "sent",
    prunedSubscriptions: 0,
  });
  assert.deepEqual(payloads, [{ payload: { v: 1, kind: "bondhon" }, urgency: "high" }]);
  assert.equal(messages[0], core.BONDHON_SMS_TEXT);
  assert.equal(/health|diagnos|blood|pregnan/i.test(messages[0]), false);

  const optedOut = await core.notifyUserWithDeps(
    {
      ...base,
      loadTargets: async () => ({
        pushOptedIn: false,
        smsOptedIn: false,
        subscriptions: [sub],
        verifiedPhone: "+8801712345678",
      }),
    },
    "user-1",
    "bondhon-message",
  );
  assert.equal(optedOut.push, "not-opted-in");
  assert.equal(optedOut.sms, "not-opted-in");

  const noTargets = await core.notifyUserWithDeps(
    {
      ...base,
      loadTargets: async () => ({
        pushOptedIn: true,
        smsOptedIn: true,
        subscriptions: [],
        verifiedPhone: null,
      }),
    },
    "user-1",
    "bondhon-task",
  );
  assert.equal(noTargets.push, "no-subscription");
  assert.equal(noTargets.sms, "no-verified-phone");

  const deleted = [];
  const pruned = await core.notifyUserWithDeps(
    {
      ...base,
      sendPush: async () => ({ ok: false, gone: true }),
      deleteSubscription: async id => deleted.push(id),
    },
    "user-1",
    "bondhon-message",
  );
  assert.equal(pruned.push, "failed");
  assert.equal(pruned.prunedSubscriptions, 1);
  assert.deepEqual(deleted, ["s1"]);

  const unconfigured = await core.notifyUserWithDeps(
    { ...base, pushConfigured: false, smsConfigured: false },
    "user-1",
    "bondhon-message",
  );
  assert.equal(unconfigured.push, "not-configured");
  assert.equal(unconfigured.sms, "not-configured");
  assert.deepEqual(core.pushPayloadFor("reminder"), { v: 1, kind: "reminder" });
});

test("source: worker fixed text, migration RLS, env names, honest UI copy", () => {
  const read = path => readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");
  const worker = read("public/sw.js");
  assert.match(worker, /bondhon: \{/);
  assert.match(worker, /You have a new message in Bondhon\. Open PROHOR to read it\./);
  assert.match(worker, /path: "\/app\/bondhon"/);
  assert.match(worker, /prohor-personal-reminder/);
  assert.equal(worker.includes("payload.url"), false);
  assert.equal(worker.includes("payload.body"), false);

  const migration = read("supabase/migrations/20261224090000_bondhon_push_sms.sql");
  for (const table of [
    "notification_push_subscriptions",
    "notification_phones",
    "notification_otp_challenges",
  ]) {
    assert.match(migration, new RegExp(`create table if not exists public\\.${table}`));
    assert.match(migration, new RegExp(`alter table public\\.${table} force row level security`));
  }
  assert.match(migration, /code_hash text not null check/);
  assert.match(migration, /attempts integer not null default 0 check \(attempts between 0 and 10\)/);
  assert.equal(migration.includes("phone_e164 text not null unique"), false);

  const envExample = read(".env.example");
  for (const name of [
    "NEXT_PUBLIC_VAPID_PUBLIC_KEY",
    "VAPID_PRIVATE_KEY",
    "VAPID_SUBJECT",
    "NOTIFICATIONS_SUPABASE_SERVICE_KEY",
    "SMS_PROVIDER",
    "SMS_API_URL",
    "SMS_API_KEY",
    "SMS_SENDER",
    "TWILIO_ACCOUNT_SID",
    "TWILIO_AUTH_TOKEN",
    "TWILIO_FROM_NUMBER",
  ]) {
    assert.match(envExample, new RegExp(`^${name}=$`, "m"), name);
  }

  const ui = read("src/features/bondhon/NotificationPreferences.tsx");
  assert.match(ui, /no SMS or push service is available yet, so alerts are off for your account/);
  assert.match(ui, /subscribeToPush/);
  assert.match(ui, /request-otp/);
  assert.match(ui, /verify-otp/);
  assert.match(ui, /one-time-code/);
  const callLink = read("src/lib/notifications/call-link.tsx");
  assert.match(callLink, /tel:\$\{phoneE164\}/);
  assert.match(callLink, /opens your phone dialer/);
  assert.match(callLink, /ডায়ালার খুলবে/);
});
