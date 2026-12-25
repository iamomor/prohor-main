# Hackathon evidence checklist — capture before judging

Rule: every claim shown to judges needs a saved artifact (screenshot file,
export, or recording) tied to the **frozen commit SHA**. Browser-session
screenshots that were never saved as files do not count. Name files
`YYYY-MM-DD_<sha-short>_<item>.png` and keep them in one folder. No
passwords, tokens, or env values in any capture — crop or retake.

See the [Task 12 integration checklist](BUSINESS_JUDGING_DEMO.md#final-integration-checklist-for-task-12) for the open Poth Plus asset-loading issue, repeated production verification, and Task 11 business evidence.

## Build identity (do first; everything else depends on it)

- [ ] GitHub `main` latest commit SHA (screenshot of commit list)
- [ ] `https://prohor-main.vercel.app/api/version` response showing the
      same full SHA, `branch":"main"`, `environment":"production"`
- [ ] Vercel Deployments list: production deployment + its commit
- [ ] GitHub Actions run **on the frozen SHA**: quality + retrieval jobs
      green (open the run; screenshot job list, not just the PR badge).
      If red: screenshot the failing step and write the honest explanation
      next to it — a red run explained beats a green claim that is false.

## Database

- [ ] Supabase `prahor-mvp` migration verification: Queries A–D from
      `MIGRATION_VERIFICATION.md` with results visible
- [ ] Note any duplicate-timestamp pair proof (schema objects / live
      feature) per that doc §3

## Accounts & authorization

- [ ] Mother demo: sign-in → dashboard
- [ ] Doctor demo: sign-in → provider queue (manual sign-in; no switcher)
- [ ] Owner: doctor-onboarding queue opens; mother account: queue refused
- [ ] Signed-out: `/app` and `/provider` redirect to sign-in, no data
- [ ] Honest admin line ready: no admin workspace; owner-gated onboarding
      queue only (see `DEMO_ACCOUNT_PREP.md` §3)

## Feature journeys (one capture per step, TEST/synthetic data only)

- [ ] Bujhi: upload synthetic report → extraction → correct a value →
      save → reload → corrected value in library (and where else it shows)
- [ ] Jibonrekha: save note/measurement → sign out/in → still there
- [ ] Bondhon: mother sends TEST request → doctor acknowledges → doctor
      responds → mother reads reply → mother revokes/closes → doctor side
      shows closed/no access
- [ ] Shonket: safety card loads; warning signs; 999 call button visible
      (do not place a real emergency call for evidence)
- [ ] Barta: dataset question answered with source; one follow-up that
      uses context; one danger-sign question routed correctly
- [ ] Poth: plan generated; Print/PDF result saved as an actual PDF file
      (present as print-to-PDF, not generated export, unless that changes)
- [ ] Shusthota + Adapt: accessibility panel opens in each module;
      text-size/contrast change visibly applies

## Devices & accessibility (real hardware, not emulation claims)

- [ ] Real phone: mother dashboard + one module, portrait
- [ ] Desktop browser at 200% zoom: dashboard + Bujhi, no clipped controls
- [ ] Keyboard-only: tab through sign-in and one module; focus visible
- [ ] Quote `docs/accessibility/EVIDENCE.md` boundary honestly: external
      validation with disabled participants is pending; no WCAG claim

## Numbers honesty

- [ ] Test counts quoted only as run on the frozen SHA: unit suite
      `npm run test:unit` = **1,396/1,396 pass** (run locally 2026-12-25
      against `main` `60b2084` plus the final-batch branch changes;
      re-run on the exact frozen SHA before quoting). Older Bujhi counts
      (1,214 unit / 151 focused, `docs/bujhi/qa/README.md`) are historical
      logs, not current totals; 1,218/159 not quoted anywhere
- [ ] Any statistic in pitch/slides has its source named on the slide;
      pilot targets labelled as targets, not results
- [ ] Clinical content described as draft/reviewed passages pending
      clinician sign-off, not clinically validated

## Cleanup & leftovers

- [ ] List TEST records created during capture and which cannot be deleted
      via UI (notes/measurements/closed requests) — disclose, don't hide
- [ ] Settings changed during testing restored; demo accounts signed out
