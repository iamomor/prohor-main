# PROHOR judged-demo priority list — design

Date: 9 Dec 2026 · Judging: within 7 days · Stage time: 7 minutes
Inputs: `PROHOR-AUDIT-2026-12.pdf` (5 Dec, feature view) + code audit of `main` @ `d87e925` (9 Dec, risk view).

## Intent

Rank the remaining work so the team walks into judging with four journeys that work on a real phone, live, every time. A feature that is not on stage does not move up the list, however unfinished it is.

- **Goal:** the four demo journeys below run end to end on HTTPS staging, on a real Android phone and an iPhone, with a judge holding the phone.
- **Non-goals before judging:** site-wide Hey Prohor, Poth, Shusthota extras, competitor ideas (PDF P4), Bangla/English parity beyond the demo questions.
- **Anti-goals (failure even if it "works"):** voice stops mid-demo; a screen claims a provider got something that was not delivered; demo shows AI deciding an emergency; new feature merged after the freeze breaks a journey.

## Approaches considered

| Approach | Trade-off | Decision |
|---|---|---|
| **A. Demo journeys first** | Fewer features, each one proven on a device | **Chosen** |
| B. PDF order (finish Barta + Jibonrekha fully, then Hey Prohor, then visuals) | Widest coverage; real-device testing lands last, where demos fail | Rejected |
| C. Judging-rubric weighting | Most precise, needs the rubric | Can be layered on A if a rubric appears |

## The 7-minute run (stage plan)

| Time | Journey | What judges see | Modules | Owner |
|---|---|---|---|---|
| 0:00–0:30 | Opening | One sentence: the same care journeys for every mother | — | Omor |
| 0:30–1:30 | **J1 Adapt** | "Adjust how you use PROHOR" by talking → bigger text + read-aloud; setting follows into every module; typed text is not lost | Adapt | Iftee |
| 1:30–3:30 | **J2 Barta** | Bangla voice question → sourced answer with citation, read aloud. Then a danger-sign question → straight to Shonket help, no AI in the decision | Barta, Shonket | Ifty |
| 3:30–5:30 | **J3 Bujhi → Jibonrekha** | Photo of a synthetic report → check the extracted value → save → appears in her record and weekly letter | Bujhi, Jibonrekha | Apubo |
| 5:30–7:00 | **J4 Bondhon** | Mother sends a care request with consent → provider on a second device acknowledges → mother sees the true status → revokes consent | Bondhon | Samin |

Verified in code: J3's save path writes to `health_observations` (`bujhi_commit_verified_field`), which Jibonrekha reads. Not yet verified: the value showing in the weekly letter.

## Priority list

### P0 — can break a journey live (Day 1–2, all must close)

1. **Shared voice limits.** `barta-audio` allows 12 clips/min, `voice-intent` 60/min and `transcribe` 90/min, each one counter per server shared by everyone. Judges on one venue Wi-Fi can exhaust audio in seconds. Fix: reuse `src/features/barta/chat-rate-limit.ts` (per-client, Redis-backed) for those three routes, with caps sized for a room on one IP. Also make that limiter use the platform's client IP rather than the first `X-Forwarded-For` value, which a caller can fake. *Owner: Omor.* Breaks: J1, J2.
2. **Open Cartesia voice route.** `src/app/api/tts/cartesia/route.ts` speaks any text for anyone: no same-site check, no limit, unbounded body. Once the staging URL is shown on a projector, anyone can drain the credit. Fix: add `isSameOriginRequest`, the limiter from item 1, and `boundedJson`. *Owner: Omor.* Breaks: J1 read-aloud.
3. **HTTPS staging + two real phones.** The microphone needs a secure page. Deploy staging, then run all four journeys on Android Chrome and iPhone Safari, including mic-until-Stop (PDF: code-only so far). *Owner: Omor deploys, Samin runs.* Breaks: J1–J3.
4. **Demo password.** The PDF reports one in commit `3bb277a`. That commit is not in this checkout, so it is probably still on the original remote. Rotate the password now; decide about rewriting history after judging. *Owner: Omor.*
5. **CI runs the real tests.** `.github/workflows/ci.yml` runs only lint, typecheck, contracts, build and contrast. Add every offline `node --test` file as one `test:unit` script (426 tests; the 13 existing suites held 271) so the freeze week cannot break Barta or voice silently. *Owner: Omor.*

### P1 — gaps inside a journey (Day 2–4)

6. **J2:** make sure every question used on stage (Bangla + English) gets a grounded answer with a citation. Lock the script to those questions. Do not chase overall parity (86.4%). *Owner: Ifty.*
7. **J3:** confirm the saved value appears in the weekly letter; fix it if it does not. Make sure Bujhi reads the demo report with no hand correction. The Jibonrekha F1–F5 list is not in this repo: bring it and keep only the items that touch J3. *Owner: Apubo.*
8. **J4:** two-device run: provider sees the request, acknowledges it, and the mother's status updates without a reload trick. Revoking consent must remove what the provider can see. *Owner: Samin.*
9. **J1:** change the setting mid-form in Barta and Bondhon, and confirm typed text survives (an AGENTS.md rule). *Owner: Iftee.*
10. **Fallback for each journey.** A browser without on-device speech must show tap-to-talk clearly, not drop to it silently (PDF P2 item, kept only for the demo screens). Record a backup video of each journey. *Owner: each journey owner.*

### P2 — polish, demo screens only (Day 4–5)

11. Visual pass on the screens the four journeys touch (PDF P3, narrowed to those screens).
12. Keyboard-only and TalkBack pass on the four journeys. Judges of an accessibility product may try it.
13. Rehearse at the 7:00 limit twice a day from Day 5.

### Feature freeze — end of Day 5

After the freeze: bug fixes on the four journeys only, each one through a PR into `develop` with CI green.

### After judging (not before)

- Site-wide Hey Prohor (PDF P2), Poth community verification (`PothAccessReviewer` and `PothCallAhead` are built but not shown), Shusthota voice audio.
- Cleanup: ~1,660 lines of components nothing imports, 156 MB of QA screenshots in git, stale `docs/CODE_MAP.md` (still says Barta returns 501).
- History rewrite for the demo password, if wanted.
- Competitor ideas (PDF P4).

## Day plan

| Day | Focus |
|---|---|
| 1 (Wed 9) | P0 1, 2, 4, 5 merged; staging deploy started |
| 2 | P0 3: first full run on two phones; log every break as a P1 ticket |
| 3–4 | P1 6–10 |
| 5 | P2; **freeze at end of day**; first timed rehearsal |
| 6 | Fixes only; second device run; backup videos |
| 7 | Rehearse, rest, no merges |

## Current state (9 Dec)

Typecheck clean; lint 0 errors / 5 warnings; 271 unit and database tests (13 suites) and 255 contract tests pass. Not yet tried: real phones, real microphones, screen readers, HTTPS staging.

## Left to the builder

The exact rate-limit caps, the staging host, and which synthetic report and questions are used, as long as they meet the goal above.
