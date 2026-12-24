# Bondhon notifications (push + SMS)

Real Web Push and SMS for Bondhon, code-complete behind environment
configuration. Until the env below is set **and**
`supabase/migrations/20261224090000_bondhon_push_sms.sql` is run, every
channel honestly reports "not configured / not connected yet" and nothing is
sent. In-app Bondhon messages remain the source of truth; a notification may
only ever say that a new message waits inside PROHOR — never names, health
details, message text or identifier-bearing links.

## Pieces

| File | Job |
| --- | --- |
| `config.ts` | Env parsing; a channel is configured only when complete + well-formed |
| `push.ts` | RFC 8291 `aes128gcm` encryption + RFC 8292 VAPID, node:crypto only (no `web-push` dependency in this repo) |
| `sms.ts` | Generic gateway (JSON + Bearer) or Twilio, by env |
| `otp.ts` | BD/E.164 phone normalisation, hashed OTP, expiry/attempt/rate-limit rules |
| `notify-core.ts` | Dispatch logic with injected side effects (unit-tested with mocks) |
| `server.ts` | `notifyUser()` / `notifyUsers()` wired to Supabase + providers |
| `client.ts` | Browser PushManager subscribe/unsubscribe for the preferences UI |
| `call-link.tsx` | `CallPhoneLink` tel: action with BN/EN dialer disclosure |
| `api.ts` | Same-origin + signed-in gate for the notification routes |

Routes: `GET /api/notifications/status`,
`POST|DELETE /api/notifications/push/subscribe`,
`POST /api/notifications/phone/request-otp`,
`POST /api/notifications/phone/verify-otp`,
`DELETE /api/notifications/phone`, plus the existing
`GET|PUT /api/notifications/preferences` (now reports real
`providerConfigured`; SMS opt-in requires a verified phone and push opt-in a
stored subscription when that channel is configured).

The service worker (`public/sw.js`) accepts only `{v:1, kind:"reminder"|"bondhon"}`
markers, renders fixed text, and opens a fixed route (`/app/account` or
`/app/bondhon`) on click.

## Coordinator integration points

Call **after** the Bondhon write succeeds; it never throws and returns
per-channel outcomes (`sent`, `not-opted-in`, `not-configured`, …) for
logs/QA only — never show "delivered" from it.

```ts
import { notifyUser, notifyUsers } from "@/lib/notifications/server";

// care request created        -> await notifyUser(recipientUserId, "bondhon-request");
// reply / follow-up saved     -> await notifyUser(otherUserId, "bondhon-message");
// support task assigned       -> await notifyUser(assigneeUserId, "bondhon-task");
// personal reminder due       -> await notifyUser(userId, "reminder");
```

Where a phone number is already known **and shared with the viewer**, render
the call action with its built-in disclosure:

```tsx
import { CallPhoneLink } from "@/lib/notifications/call-link";
<CallPhoneLink phoneE164={sharedPhoneE164} />
```

## Environment (exact names; values never in git)

Push: `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`
(`mailto:…` or https URL).
Dispatch: `NOTIFICATIONS_SUPABASE_SERVICE_KEY` (Supabase service-role key
under its own name, server-only; also peppers OTP hashes, so rotating it
invalidates codes younger than 10 minutes).
SMS: `SMS_PROVIDER=generic` with `SMS_API_URL`, `SMS_API_KEY`, `SMS_SENDER`,
or `SMS_PROVIDER=twilio` with `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`,
`TWILIO_FROM_NUMBER`.

## Known limits

- No `pushsubscriptionchange` re-subscribe in the worker (the VAPID key is
  env, not available to the static `sw.js`); a rotated subscription is
  pruned on 404/410 and the user re-enables from NotificationPreferences.
- iOS Safari push needs the installed PWA; the UI says so when unsupported.
- SMS acceptance by the provider is not delivery proof; UI copy never
  claims a message was seen.
