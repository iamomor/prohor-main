# Jibonrekha Bluetooth watch test

> **Superseded by [Phase 2](JIBONREKHA_WATCH_PHASE_2.md).** The "Test a watch" button and dialog described below were replaced by the "Connect smartwatch" card. This file is kept as the Phase 1 record.

Phase 1 is a limited, opt-in compatibility check for a signed-in mother. Health retains its manual daily log and Google Health card. The separate **Test a watch** action opens a keyboard-accessible dialog in the user's selected language. The browser opens its device picker only after a second, explicit action. The result reflects what was available during that session.

## Run locally

From `prohor-bluetooth`, use the repository's Node and npm versions and lockfile. Follow the local authentication guide for an isolated synthetic mother account. [Local authentication](../AUTHENTICATION.md)

Run these commands in PowerShell.

```powershell
npm.cmd ci
$env:NEXT_PUBLIC_JIBONREKHA_WATCH_TEST = 'true'
npm.cmd run dev -- --hostname 127.0.0.1
```

Open `http://127.0.0.1:3000/app/jibonrekha?area=wellbeing`, sign in with the synthetic account, and choose **Test a watch**. Read the permission explanation, choose your own device, and observe the pulse and battery results. Use **Stop & clear** and retry once. If the watch is missing, use **My watch isn’t listed** and read the explanation before opening the broader system picker. The app only requests standard Heart Rate and Battery services. Browser Bluetooth permissions may persist until revoked in browser settings.

To roll back the interface, stop the local server, remove the flag or set it to `false`, and restart. The flag is public and inlined by Next.js for a production build. Reload the page after changing it. The feature creates no records or migrations to roll back.

Web Bluetooth requires a supported browser and a secure context. Localhost and the loopback address are intended for local testing. An ordinary HTTP LAN address is unsuitable. Browser or host Permissions Policy may still restrict Bluetooth. Phase 1 leaves repository and hosting headers in place. [Web Bluetooth chooser](https://developer.mozilla.org/en-US/docs/Web/API/Bluetooth/requestDevice)

## Verification commands

```powershell
node --test tests/unit/jibonrekha-watch.test.mjs
npm.cmd run typecheck
npm.cmd run lint
npm.cmd run build

$env:NEXT_PUBLIC_JIBONREKHA_WATCH_TEST = 'true'
$env:PROHOR_WATCH_TEST_GOOGLE = 'false'
npm.cmd run test:e2e -- --config playwright.watch.config.ts

$env:PROHOR_WATCH_TEST_GOOGLE = 'true'
npm.cmd run test:e2e -- --config playwright.watch.config.ts

$env:NEXT_PUBLIC_JIBONREKHA_WATCH_TEST = 'false'
$env:PROHOR_WATCH_TEST_GOOGLE = 'false'
npm.cmd run test:e2e -- --config playwright.watch.config.ts
```

The Playwright suite uses the actual app route and workspace checks, an isolated loopback fixture for synthetic authentication and records, and a browser-level Bluetooth test double. It does not authorize a Google account or verify a watch. The dialog exposes state changes to assistive technology, keeps individual pulse values out of live regions, and returns focus to the opener on close. Exercise native picker keyboard and screen-reader behavior on the actual device and operating system.

### Local results

Windows, Node 24.22.0, npm 11.19.1 and Playwright Chromium.

| Check | Result |
| --- | --- |
| Locked dependency install, `npm ci --no-audit --prefer-offline` | Passed |
| `npm run typecheck` and `npm run lint` | Passed |
| Bluetooth, account history and Google Health unit regressions | 40 passed |
| Local production build with the flag enabled | Passed, including all 82 static pages. An earlier attempt started during installation and failed prerendering. |
| Browser smoke with the flag enabled, Google Health absent | 7 passed |
| Browser smoke with the flag enabled, Google Health configured | 7 passed |
| Browser smoke with the flag disabled | 2 passed, 5 flag-enabled checks intentionally skipped |
| Full repository `npm run test:unit` | 638 passed. Six tests in the existing MCP suite timed out waiting for initialization. |

The enabled browser runs covered keyboard navigation and focus return, Bangla and English, 320/390/768/1440px layouts, 200% text resize at 320px, account and area navigation, and sensor-data privacy. The axe scans found zero dialog violations at 390px and 1440px. Native screen-reader and physical-device tests remain outstanding. The tested localhost response had no Bluetooth-denying Permissions Policy. Hosting-level policy was unverified.

Run this command to reproduce the 40 targeted unit regressions.

```powershell
node --test tests/unit/jibonrekha-watch.test.mjs tests/unit/jibonrekha-google-health.test.mjs tests/unit/jibonrekha-google-health-metrics.test.mjs tests/unit/jibonrekha-google-health-scheduler.test.mjs src/features/jibonrekha/account-history.test.mjs src/features/jibonrekha/account-journey.test.mjs
```

## Physical compatibility matrix

All rows start **untested**. Fill them using the actual firmware and companion versions. Record whether the picker lists the watch separately from whether it connects, subscribes and returns readings. Keep account details, identifiers and individual readings out of the test report.

| Device family | Firmware | Browser / OS | Companion version | Sharing mode | Chooser visibility | GATT connection | Heart-rate notifications | Battery | Stop / retry | Next route |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| HONOR Band 7-119 | — | — | HONOR Health, version pending | Paired normally | Untested | Untested | Untested | Untested | Untested | Try with companion closed |
| HONOR Band 7-119 | — | — | Same installation | Companion closed, still paired | Untested | Untested | Untested | Untested | Untested | Assess authorized phone-side export |
| Google Pixel Watch 2 or later | — | — | Version pending | Connected Fitness → Connect, if available | Untested | Untested | Untested | Untested | Untested | Record exact model and sharing availability |
| Haylou, exact model pending | — | — | Version pending | Confirm available sharing mode for the exact model | Untested | Untested | Untested | Untested | Untested | Verify model and documented services |

References for physical testing and interpretation. [HONOR Band 7 specifications](https://www.honor.com/za/wearables/honor-band-7/spec/) · [Google Pixel Watch Connected Fitness](https://support.google.com/product-documentation/answer/16923066) · [Bluetooth SIG Heart Rate Service](https://www.bluetooth.com/wp-content/uploads/Files/Specification/HTML/HRS_v1.0/out/en/index-en.html)

## Follow-up feasibility

- Investigate HONOR Health → authorized phone store or official vendor export using a Bangladesh account. Verify source attribution for steps, walking distance, sleep, latest and resting heart rate, workouts, SpO₂ and HRV. Check current Google Health scopes and support for distance. Confirm whether a measure represents total distance or walking distance. Validate phone-store access separately from browser BLE access.
- Before considering storage, check `RecentMeasures.tsx` for same-day blood-pressure grouping collisions, the date-only timestamp in `AccountRecords.tsx`, Dhaka day boundaries, and the empty Google array passed to `SleepWeek`. Preserve mother/baby isolation and idempotency.
- Shusthota owns mood, Shonket owns SOS, Bondhon owns consented contacts, and Adapt owns access preferences. Barta, Bujhi and Poth receive only purposeful requests. Phase 1 sends watch data to none of these modules.
