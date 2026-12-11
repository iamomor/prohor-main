# PROHOR finalist build: audit report

Date: 4 December 2026. Branch: `prohor-finalist-build` on the test repository (iamomor/prohor-main), PR #1. The latest commit is `e69f202`.

**How this report was checked:** against the repository, not from memory. That means the git log, the files themselves, the test logs from the last full run here, and CI on PR #1.

**Scope:** nothing was deployed, merged, or sent to production Supabase. All test data is synthetic.

**How to read the evidence:**
- **"Checked"** means an automated test, a build, or a command run here.
- **"Not checked"** means nobody has looked at it yet. That includes real phones, real microphones, screen readers, staging and measured latency.

---

## 1. Summary

| Area | State | Main evidence | Main gap |
|---|---|---|---|
| Homepage (Phase 1) | Done | Commits `3e29c94` and `6855672`; your review of the screenshots | 6 older homepage tests still fail (section 3) |
| Prohor Voice (Phase 2) | Done, prototype | Commit `25ae301`; voice unit tests 127/127; voice e2e tests | No real-device or screen-reader test |
| Hands-free "Hey Prohor" | Done, works only where the browser offers on-device speech | Commit `9c96bb7`; hands-free e2e tests | Wake timings not tuned on a device; most browsers stay on tap-to-talk |
| Eight module upgrades (Phase 3) | Done, with gaps listed below | Commits `4200ea4` to `3826917`; one test file per module | Several pieces from the final-edition PDFs not built (section 5) |
| Fix: CI API catalog | Done | Commit `9bec0cd`; CI passed | None |
| Fix: one "Say it with pictures" entry | Done | Commit `9a84b1f`; new spec with 4 tests; CI passed | Signed-in Barta not tested in a browser |
| Fix: Barta mic records until Stop | Done in code | Commit `3bb277a`; new lifecycle spec | **Not tried with a real microphone** |
| Fix: sign in on localhost | Done | Commits `3bb277a` and `e69f202`; run here against a local Supabase | Needs Docker on your computer |

---

## 2. Each phase: what was done, how it was checked, what was not

### Phase 1: Homepage (`3e29c94`, `6855672`)

**Done:**
- The module grid opens accessible preview dialogs.
- Demo content is labelled "Demo data (synthetic)".

**Checked:**
- Build, lint and typecheck.
- Before and after screenshots at mobile and desktop width. They are in `phase1-evidence/`, and you accepted them.

**Not checked:** screen readers or real phones.

**Still failing:** 6 tests in `homepage.spec.ts`, 2 in `homepage-care.spec.ts` and 2 in `hero.spec.ts`. They expect the older layout: 12 sections and 11 eyebrows, the old hero copy, and practice inputs that are now missing. They were failing before Phase 3. Either the tests or the page needs a decision.

### Phase 2: Prohor Voice (`2a5b369`, `25ae301`)

**Done:**
- The round voice button on every page except `/neutral`.
- A rules parser for commands, with a fallback to `/api/ai/voice-intent`. The fallback lets a model pick one of six tools, checked by Zod. Urgent words never reach a model.
- Voice handoff into the Barta and Poth fields.
- Quiet mode and the `/?voice=1` shortcut.

**Checked:**
- `npm run test:voice`: 127 passed.
- `tests/prohor-voice.spec.ts`, which passes.
- The `voice-intent` route was added to the API catalog after CI caught it missing (`9bec0cd`).

**Not checked:**
- Android TalkBack or iOS VoiceOver.
- Recognition accuracy or latency with real speech.
- The Gemini fallback with a real key.

### Hands-free "Hey Prohor" (`9c96bb7`)

**Done:**
- Wake-word detection, follow-up turns, pause, resume and off.
- One audio owner at a time, and coordination between open tabs.
- Hands-free is off on diary pages.
- The full report is `voice-upgrade/HANDS-FREE-REPORT.md`.

**Checked:** `tests/prohor-voice-handsfree.spec.ts` (passes), with a simulated speech engine.

**Not checked:**
- The wake word with a real microphone.
- Any timing on a device. They are starting values only: 8 s wake window, 1.2 to 3.5 s of silence ends a turn, 15 s cap.

**Limit:** hands-free only works where the browser offers on-device speech recognition. Everywhere else it stays off and tap-to-talk is used.

### Phase 3: eight module upgrades

The full per-module report is `phase3/PHASE3-REPORT.md`. In short:

| Module | Commit | Built | Test |
|---|---|---|---|
| Adapt | `4200ea4` | Setup by talking, Context Wallet, life-stage modes (including after a loss), voice settings card | `adapt-final-edition.spec.ts` |
| Barta | `d961825` | Care Graph next step for 5 topics, warm opener, night mode (10 pm to 6 am), never ends empty-handed | `barta-final-edition.spec.ts`, `barta-care-graph.test.mjs` |
| Shonket | `6492794` | First 24 Hours watch, blood-donor helpers, works offline (service worker v6) | `shonket-final-edition.spec.ts`, unit test |
| Jibonrekha | `5153d16` | Weekly letter, 40-day programme, "Baby is here", letters to my baby | `jibonrekha-final-edition.spec.ts`, unit test |
| Bujhi | `f908614` | Bangla OCR (eng+ben model), doctor questions, read aloud | `bujhi-final-edition.spec.ts`, parser unit test |
| Shusthota | `83f5d52` | Five minutes for me, someone to talk to, weekly recap | `shusthota-final-edition.spec.ts`, unit test |
| Poth | `3826917` | Count of unknown facts, ask-before-night notes, "where I'll give birth" | `poth-final-edition.spec.ts` |
| Bondhon | `3826917` | Preview roles with a never-shared list, supporter note built from the WHO danger signs | `bondhon-final-edition.spec.ts`, unit test |

**Measured:**
- **Barta parity:** translated Bangla and English question pairs get the same decision in 86.4% of cases (228 of 264). See `phase3/barta-parity-20261204.json`.
- **Bujhi OCR:** one local sample. With English only, it read "১১.২" as 55.2; with eng+ben it read the value correctly. This is not a benchmark.

**Not checked:**
- The signed-in `/app/*` pages in the browser test suite. The test server has no Supabase, so new features were also put on public pages and tested there.
- Real phones and screen readers.

### Later fixes

**CI API catalog (`9bec0cd`).** `POST /api/ai/voice-intent` was registered in the catalog and in `docs/architecture/api-contracts.md`.
- Checked: all 255 contract tests pass, and CI went green.
- A follow-up in `9a84b1f` fixed an import path that another test needed.

**One picture entry point in Barta (`9a84b1f`).** The small "Use symbols" button, its code and its unused styles were removed. The full-width "Say it with pictures" panel is the only entry.
- Checked: new `barta-pictures-entry.spec.ts` (4 tests). It covers one launcher, the keyboard flow, nothing sent until Ask, English and Bangla, 320 px and 640 px. 4 older picture-panel tests that used to fail now pass. CI went green.
- Not checked: signed-in `/app/ask` in a browser, and dark or high-contrast mode with an automated check.
- Known issue: on mobile, the round voice button sits over the panel's arrow.

**Barta mic records until Stop (`3bb277a`).**
- Cause: Chrome's speech engine ran with `continuous = false`. Its own end of speech at the first pause closed Barta's session, so the rest of the question was lost.
- Fix: Barta now uses an explicit-stop mode:
  - it keeps listening and restarts quietly after the engine's own end;
  - "Recording" shows only once the mic is really on;
  - the words go into the box once, after Stop;
  - Ask stays locked until the words are in the box;
  - an elapsed-time counter, with a 2-minute cap that keeps the words;
  - one audio owner, which also pauses hands-free;
  - Auto sends `lang=auto`, so the server keeps Bangla, English or a mix.
- Other screens keep the old behaviour.
- Checked: new `barta-dictation-lifecycle.spec.ts` (2 tests) with a simulated engine that ends by itself after a pause. Also checked:
  - one restart after the pause;
  - nothing is sent while recording;
  - exactly one chat request after Ask;
  - cancel keeps typed text;
  - the 2-minute cap.
- **Not checked:** a real microphone, a phone, transcription accuracy, or the server recording path, which needs a Gemini key. Your live test is still needed. The brief asked for 20 to 30 seconds with a 5-second pause, in Bangla, English and Banglish.

**Sign in on localhost (`3bb277a`, `e69f202`).**
- Cause: there are no Supabase settings in `.env.local`, so every sign-in answered 503.
- Fix: `npm run local:demo` does four things:
  - starts a local Supabase in Docker, and all 29 migrations apply;
  - writes `.env.local` only if you don't already have one;
  - creates synthetic mother and supporter accounts on your computer;
  - makes a random password on your computer and prints it. GitGuardian flagged the first version, which had a fixed password in the code.
- Checked here: after a database reset, both accounts were created, the rerun worked, and both sign in. Signed in as the mother, these pages returned 200: Jibonrekha, Shonket (`/app/safety`), Shusthota, Bondhon and Barta.

---

## 3. Tests and CI

### Gates at the latest commit

- **Lint:** 0 errors. 5 warnings were already there before this work.
- **Typecheck:** clean.
- **Contract tests:** 255 passed.
- **Unit tests:**

| Suite | Passed |
|---|---|
| Voice | 127 |
| Barta | 13 |
| Shonket | 3 |
| Jibonrekha | 4 |
| Shusthota | 2 |
| Bondhon roles | 2 |
| Public worker | 8 |

- **Contrast check:** passes.
- **Full browser run on the commit before the password change:** 187 passed and 41 failed. All 41 failures are older ones (below). No test that passed before this work fails now.
- **CI on PR #1:** green for `9bec0cd` and `9a84b1f`. For `3bb277a`, GitGuardian failed on the fixed demo password. The fix, `e69f202`, was still running when this report was written.

**GitGuardian finding:** the password is still in the history of commit `3bb277a`. It is a local-only demo password that was never used on any real service. You can mark the finding in GitGuardian as a test credential. Removing it from history would need a force push to the branch, and I won't do that without your go-ahead.

### Known failing tests (41), grouped by cause

All of these were already failing before this work. In this environment they fail the same way.

| Group | Tests | Cause |
|---|---|---|
| Homepage and hero | 10 | Tests expect the older homepage layout and copy (sections, eyebrows, hero text, practice inputs). Needs a decision: update the tests or the page. |
| Care-request starter API | 6 (`care-request-contract`), plus 3 in `api.spec.ts` and `navigation.spec.ts` | Tests expect the old starter answers (501, 400, 403). The route now answers differently. The tests are stale. |
| Microphone tests from older work | 5 (`barta-audio` ×2, `day3` ×2, `module-communication`) | They look for "Start microphone"; the current button says "Speak instead of typing". Stale names, not a broken mic. |
| Barta safety API | 3 | Status and clarification expectations differ from the current Barta pipeline. Needs a look by the Barta owner, because it touches safety wording. |
| Poth focus and draft | 4 (`accessibility-integration` ×3, `adapt-foundation`) | Search focus and keeping the draft after a preference change. These look like real Poth behaviour gaps and need fixing. |
| Axe at 320 px | 4 (Barta and Poth) | Colour contrast on the Barta starter buttons. They pass in some runs, likely because the check catches them mid-animation. Not confirmed. |
| Barta voice input in `accessibility-integration` | 1 | Looks for a button named exactly "Stop". |
| Service-worker CSS | 2 (`public-assets`) | Stale-CSS checks against the production build. |
| Navigation polish | 1 | Expects 4 primary links. |
| Shonket private form | 1 | Expects a redirect to sign-in, which needs Supabase. |
| Barta and Poth handoff | 1 | Passes on its own and fails only in the full run. Timing under load. |

---

## 4. Not verified, and needs a human

**Not verified at all:**
- Real phones (Android or iPhone).
- Real microphones.
- Screen readers (TalkBack, VoiceOver, NVDA).
- HTTPS staging.
- Measured latency.
- Gemini transcription and voice-intent with a real key.
- Hands-free wake on a device.
- Offline behaviour on a device.

**Needs human review:**
- All Bangla copy written in this work.
- All clinical wording: Care Graph steps, the 40-day programme, danger signs, the supporter note, weekly-letter baby sizes.
- The Care Graph edges are drafts, with `reviewed_by` empty.

**Clinical status:** nothing here is clinically validated. Do not call it production-ready.

---

## 5. What is left

**Design pieces from the final-edition PDFs that were not built:**
- **Barta:** Context Wallet is not used in answers; the family card (V3) and supporter mode (V6) are not built.
- **Shonket:** "I reached care" (V2) is not built. There is no sync across devices and no push reminders. Audio uses the device voice.
- **Jibonrekha:** no voice entry of BP and weight. Backend fixes F1 to F5 are not done.
- **Bujhi:** no vision-model fallback. Extra field saves (F2) are not done. The OCR files are not pre-cached by the service worker.
- **Shusthota:** no recorded human-voice audio.
- **Poth:** community verification (V3) is not built.
- **Bondhon:** roles are a preview only. Real grants, receipts (V3) and V4 are not built.

**Phase 4:** not started, as you asked.

**Risks:**
1. The mic fix is tested only with a simulated engine.
2. The 41 older failing tests hide real gaps, especially the Poth focus and draft group and the Barta safety API group.
3. The demo password is in the history of commit `3bb277a`.
4. Bangla and clinical copy is unreviewed.
5. Gemini cost: the transcribe route can run up to 4 model calls per clip when Google is slow.
6. The voice button covers part of the pictures panel on mobile.
