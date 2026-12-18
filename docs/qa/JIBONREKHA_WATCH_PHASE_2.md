# Jibonrekha smartwatch connection: Phase 2

Phase 2 replaces the Phase 1 "Test a watch" (ঘড়ি পরীক্ষা করুন) button with a **Connect smartwatch / স্মার্টওয়াচ সংযোগ করুন** card. The card sits directly after the Google Health card in Jibonrekha › Health and uses the same card, header, status-pill and action styling. Google Health, the manual daily log, trends and every other module are unchanged.

Status: **working in local browser tests with a Web Bluetooth test double. No physical watch has been verified.** No reading is saved.

## What was wrong in Phase 1

The owner's screenshot shows the terminal "No watch was selected" state (`NotFoundError` from `requestDevice`). The browser does not say why. These causes were found in the code. Which one the owner hit is still unconfirmed.

1. **The narrow default chooser filter.** The default chooser used `filters: [{ namePrefix: "HONOR Band 7" }, { services: [0x180D] }]`. Many watches do not advertise the Heart Rate service, and the HONOR band is one of them (see the matrix). A band whose advertised name differs from that exact prefix, or that does not advertise a name, gets no match. Chrome then shows an empty chooser, and closing it produces exactly the screenshot's message. The broad chooser was hidden behind "My watch isn't listed".
2. **Every chooser exit shared one message.** User cancel, Bluetooth off or no adapter, a permission block and "nothing matched" all ended as "No watch was selected".
3. **No Bluetooth-availability check or guidance.** `getAvailability` was never consulted, and there were no steps for turning on Bluetooth or granting Android "Nearby devices" access.
4. **The GATT connect timeout was 7 s.** A band that is also connected to its phone companion can take longer, so slow connections ended as "timeout".
5. **A test-only 60 s session.** Hiding the page at any moment also killed the session immediately.

## What the flow does now

Connect smartwatch → panel checks the secure context, `navigator.bluetooth` and the Permissions-Policy, and reads `getAvailability()` (shown as a hint only) → Bluetooth-off guidance with platform steps and "I've turned it on" (re-check) when it reports unavailable → **Search for devices** → the browser's native chooser → choose watch → Connecting → checking services → **Connected** (live pulse) / **Connected · limited data** / a specific failure → Manage connection, Disconnect, Reconnect or Search again.

- **Chooser.** `requestDevice({ acceptAllDevices: true, optionalServices: [0x180D, 0x180F] })` is called synchronously inside the click, before any `await`, so user activation is kept. There are no name or service filters. Copy tells the mother to choose only her own watch. Nothing is scanned or listed by the page.
- **Bluetooth off.** A web page cannot switch Bluetooth on or open OS settings. The panel shows Android, Windows or macOS steps for the detected platform and a re-check button. Search stays available because `getAvailability` is only a hint. When the chooser rejects with "adapter not available", the copy says Bluetooth is *off or not available*, never certainly off.
- **Failure reasons** (`chooserFailure`, `linkFailure`): cancelled (only when the browser says so), no-selection (ambiguous: "No device selected or found…"), bluetooth-unavailable, denied, policy, chooser-open, busy, not-paired (auth or bonding rejection), connect-failed and timeout.
- **Data states.** Connection, service access and sample receipt are separate. Pulse states are checking, waiting, sample, no-data (subscribed, no sample in 20 s), stale (cleared after 10 s), poor-contact, unavailable (service absent), denied, malformed and failed. Battery is device metadata only. It never makes the connection count as "live".
- **Lifecycle.** There is no 60 s cutoff. Each operation is bounded: connect 20 s, each service step 10 s. A foreground session lasts up to 30 min, then the readings clear and a one-click Reconnect is offered. Visibility changes are ignored while choosing or connecting. A connected page that stays hidden for 60 s is disconnected. Disconnect, loss, expiry, route change (unmount), account change (keyed remount), `pagehide` and sign-out all stop notifications and timers, remove listeners, disconnect and clear values. Late chooser or GATT results from an abandoned attempt are discarded, and a late `connect()` is disconnected.
- **Reconnect.** The chosen device handle lives in memory for this page session only. If `getDevices()` is supported, previously permitted handles are offered as buttons. These are not scan results, and copy says they may be off or out of range. `device.forget()` is offered where supported. Disconnecting, revoking the browser permission and deleting records are separate actions, and no records exist.
- **Privacy.** The watch name appears only in this card and panel. It is not written to storage, network, console or URLs, and the Playwright suite asserts this. Individual pulse values are kept out of live regions.

Code: `src/lib/bluetooth/watch-connection.ts` (state machine), `src/lib/bluetooth/watch-decoders.ts` (unchanged), `src/features/jibonrekha/SmartwatchCard.tsx` (card and panel), `src/features/jibonrekha/AccountRecords.tsx` (one-line swap).

## Flag and local run

The existing flag `NEXT_PUBLIC_JIBONREKHA_WATCH_TEST` is reused, and no new flag was added. With it unset, the card is absent everywhere except Vercel **preview** builds (`NEXT_PUBLIC_VERCEL_ENV=preview`), where it is on by default so the branch preview can be tried on a phone over HTTPS. Production builds never enable it implicitly. `false` always disables it. It is inlined at build time.

```bash
npm ci
NEXT_PUBLIC_JIBONREKHA_WATCH_TEST=true npm run dev -- --hostname 127.0.0.1
```

Open `http://127.0.0.1:3000/app/jibonrekha?area=wellbeing` with a synthetic mother account ([Local authentication](../AUTHENTICATION.md)). Use Chrome or Edge on Android, Windows, macOS or ChromeOS. A plain-HTTP LAN address is not a secure context.

Rollback: unset the flag and rebuild, or revert the Phase 2 commit on `prohor-bluetooth`. No migration or data exists to roll back.

## Verification

```bash
node --test tests/unit/jibonrekha-watch.test.mjs
npm run typecheck && npm run lint
NEXT_PUBLIC_JIBONREKHA_WATCH_TEST=true  PROHOR_WATCH_TEST_GOOGLE=false npx playwright test --config playwright.watch.config.ts
NEXT_PUBLIC_JIBONREKHA_WATCH_TEST=true  PROHOR_WATCH_TEST_GOOGLE=true  npx playwright test --config playwright.watch.config.ts
NEXT_PUBLIC_JIBONREKHA_WATCH_TEST=false PROHOR_WATCH_TEST_GOOGLE=false npx playwright test --config playwright.watch.config.ts
```

### Local results (Linux container, Node 22.23.5, Playwright headless Chromium)

| Check | Result |
| --- | --- |
| Baseline before changes: 6 targeted watch/Google/history unit files, typecheck | 40 passed, clean |
| `tests/unit/jibonrekha-watch.test.mjs` | 30 passed |
| `npm run test:unit` (whole repository) | 661 passed, 0 failed |
| `npm run typecheck`, `npm run lint`, `npm run check:contrast` | Passed |
| `npm run build` with the flag on | Passed |
| Browser suite, flag on, Google Health absent | 11 passed |
| Browser suite, flag on, Google Health configured | 11 passed |
| Browser suite, flag off | 2 passed, 9 flag-only tests skipped |

The browser suite checks the following. The card is the direct sibling after `#google-health`, with identical computed radius, border and padding. No "Test a watch" / "ঘড়ি পরীক্ষা করুন" text remains. Card and panel fit at 320/390/768/1440px, and at 200% root text at 320px. Focus moves to the panel heading and returns to the opener, which is "Manage connection" once connected. axe reports zero violations in the panel at 390 and 1440px. Other checks cover Bluetooth-off guidance and re-check, explicit cancel, ambiguous no-device copy, a device with no heart-rate service ("Connected · limited data"), an unsupported browser, and connect with live pulse and battery. Disconnect clears values. Reconnect works without a new chooser. Route unmount and account change disconnect. The device name and pulse never appear in requests, console or storage, and the page sends no mutating request. Visually reviewed: card at 390/1440px (bn/en), connected card, and panel at 390px. Native chooser keyboard and screen-reader behaviour, and physical devices, are untested.

While running these tests a real defect was found and fixed. `featurePolicy.allowsFeature("bluetooth")` returns `false` in a browser build that does not know the feature, which made the card falsely report a policy block. Only a feature the browser lists as known is now treated as blocked.

The browser suite uses a Web Bluetooth **test double**. It proves the UI, state machine and cleanup, not compatibility with any watch.

### Manual hardware acceptance (pending, owner)

On the owner's Android phone (Chrome) and Windows PC (Chrome or Edge), with HONOR Band 7-119:

1. With Bluetooth off, open the panel. Expect the turn-on guidance. Turn Bluetooth on, press "I've turned it on" and confirm the guidance clears.
2. With the band paired to HONOR Health, press Search. Record whether the band is listed and under what label (keep the full broadcast name out of the docs).
3. If it is not listed, turn off the phone's Bluetooth briefly (the HONOR Health pairing is kept) and search again.
4. If it is listed, choose it and record the outcome: connected live / connected limited / not-paired / busy / connect-failed / timeout.
5. Disconnect, Reconnect, then Search again in a second session. Lock the screen for over 60 s and confirm the session ends and the values clear.
6. Repeat 2–5 on a Pixel Watch 2 or later with Connected Fitness → Connect active. This is the positive control for live pulse.

Record only the outcome categories in the matrix below.

## Capability matrix

Evidence key: **U** untested · **D** documented but untested · **N** no documented third-party route found · **S** synthetic test only · **X** blocked or not available in this session. No row is hardware-verified.

Test conditions: firmware, companion version, OS, browser and region are all still to be recorded by the owner.

### Live Bluetooth (browser, foreground)

| Metric | HONOR Band 7-119 | Pixel Watch (2 or later, generation to confirm) | Haylou (model to confirm) | Notes |
| --- | --- | --- | --- | --- |
| Appears in broad chooser | U | U | U | The band may not advertise while held by its phone companion. |
| GATT connection | U | U | U | Pixel Watch 3+ may ask for a pairing PIN. A refusal maps to "not-paired". |
| Live pulse, HRS 0x180D/0x2A37 | **N**: HONOR documents HR only in HONOR Health and on the band. Huawei's "HR data broadcasts" applies to Huawei devices, not confirmed for HONOR. | **D**: Google documents standard Heart Rate Profile broadcast via Connected Fitness → Connect. | U: needs exact model docs | Browser receipt time only, not device measurement time. S: decoder and states unit-tested. |
| Battery, BAS 0x180F/0x2A19 | U | U | U | Device metadata. Not evidence of any health-data access. |
| Steps, distance, sleep, resting HR, HRV, SpO₂, temperature, respiration, workouts, energy | N: not via standard BLE in this app | N | N | No standard browser-readable history. Proprietary protocols are out of scope. |
| Blood pressure | N | N | N | Needs a separate validated cuff. Never from a watch. |

### History and daily data routes

| Metric | Google Health (existing integration) | HONOR Health → Health Connect / HONOR Health Kit | Native store bridge |
| --- | --- | --- | --- |
| Steps (daily) | Implemented (`steps` dailyRollUp). Origin of a phone vs watch step is not separated. | D/U: whether the Bangladesh app version writes to Health Connect is unconfirmed. Health Kit needs developer-program approval, not verified for Bangladesh. | Health Connect `StepsRecord` would need a native Android app. Not started in Phase 2. |
| Total distance | **Not implemented.** Deferred: response shape not verified in this session, and total vs walking distance cannot yet be told apart. | U | Health Connect `DistanceRecord` (native only) |
| Walking-only distance | Not implemented. No false claim made. | U | Native only |
| Sleep duration/stages | Implemented (`sleep`). `SleepWeek` still receives `google={[]}` (Phase 1 observation, unchanged). | U | Native only |
| Active minutes / workouts / energy | Requested types exist (`active-minutes`, `exercise`, `active-energy-burned`, `total-calories`) | U | Native only |
| Resting HR / HRV | Implemented (`daily-resting-heart-rate`, `daily-heart-rate-variability`) | U | Native only |
| Latest HR (provider) | Implemented (`heart-rate`) | U | Native only |
| SpO₂ / temperature / respiration | Not requested | U | Native only |

A HONOR watch reaches Google Health only if HONOR Health writes to an authorized store that Google Health reads. That hop is **unverified**, and PROHOR does not claim HONOR history arrives through Google Health. The first missing hop to test: watch → HONOR Health (companion sync) → Health Connect write permission in HONOR Health → Google Health / Fitbit reading Health Connect → PROHOR import. Record the record origin at each step.

## What is implemented, disabled or deferred

- **Implemented:** the Connect smartwatch card and panel, Bluetooth guidance, broad native chooser, typed connection state machine, live pulse and battery display, disconnect, reconnect, permitted-device reconnect, forget, and cleanup.
- **Disabled by design:** saving a spot pulse (6.B). There is no physical evidence of a standard pulse route on the primary device, so the UI says "Not saved to your records" and no write path, schema or API was added.
- **Deferred:** Google Health distance (6.C), because the response shape and total-vs-walking semantics are unverified in this environment and the existing scopes and sync were left untouched. Also deferred: the `SleepWeek` empty Google array and the `RecentMeasures` same-day BP grouping noted in Phase 1. They are unrelated to the live reader and were left unchanged.
- **Not started (Phase 3 or later):** background ingestion, a native bridge, proprietary protocols, any cross-module data flow.

## Before automatic daily ingestion (Phase 3)

1. Physical results for the rows above, especially whether HONOR Health writes to Health Connect in the target region.
2. A documented, verified Google Health distance type and response fixture, with total vs walking distinguished, metres as the canonical unit, missing ≠ zero, and per-source precedence so overlapping phone and watch totals are never summed.
3. Asia/Dhaka local-day boundaries and wake-date attribution for overnight sleep, tested at the UTC boundary.
4. If a native bridge is chosen: a read-only Android app with Health Connect permissions, consent copy, origin labels and deletion. A web page cannot read the phone's health store.
5. For any saved pulse: owner-only RLS, idempotency keys, a review step and expiry, provenance, and no fetal, baby or resting-HR mapping.

References: [HONOR Band 7](https://www.honor.com/global/wearables/honor-band-7/) · [HONOR heart rate](https://www.honor.com/uk/support/content/en-us15808541) · [Huawei HR broadcasts (Huawei devices only)](https://consumer.huawei.com/en/support/content/en-us15827504/) · [Pixel Watch heart-rate sharing](https://support.google.com/googlepixelwatch/answer/12759285?hl=en) · [MDN requestDevice](https://developer.mozilla.org/en-US/docs/Web/API/Bluetooth/requestDevice) · [MDN getAvailability](https://developer.mozilla.org/en-US/docs/Web/API/Bluetooth/getAvailability) · [MDN getDevices](https://developer.mozilla.org/en-US/docs/Web/API/Bluetooth/getDevices) · [Bluetooth Heart Rate Service](https://www.bluetooth.com/wp-content/uploads/Files/Specification/HTML/HRS_v1.0/out/en/index-en.html)
