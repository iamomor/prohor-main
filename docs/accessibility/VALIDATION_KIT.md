# PROHOR Adapt — human/hardware validation kit

**Status: NOT RUN.** Nothing in this kit is a result. It exists so the
checks the Adapt Accessibility PDF requires (pp. 6–7) can be run with real
people and real devices, and recorded honestly. Until a row below has a
real date, tester and evidence link, the corresponding claim stays
**unverified** in [EVIDENCE.md](EVIDENCE.md) and in the product UI.

Rules for every session: synthetic accounts and synthetic health data
only; paid, accessible participation for mothers; breaks allowed; stop
any time; never ask for a diagnosis; consent in Bangla in her chosen
format; recordings only with separate consent; collect consented
aggregate counts only — no health text, no recordings by default, no
device identifiers. Small samples are exploratory.

## 1. Physical Braille display (speech off)

Setup record: display model ___ · connection USB/Bluetooth ___ · OS ___ ·
screen reader + version ___ · driver (incl. BRLTTY where used) ___ ·
input table ___ · output table ___ · contraction grade ___ · tester (fluent
Bangla Braille reader) ___ · date ___

Tasks (synthetic Bujhi result, speech muted):
- [ ] Navigate to the result using headings/controls only.
- [ ] Distinguish **10.5** from **105**; read the unit aloud from Braille.
- [ ] Correct one field; find the save confirmation.
- [ ] Bangla input: type a Bangla phrase in Barta; read it back.
- [ ] Bangla output: read a Bangla status message and an error.
- [ ] If translation fails: original text offered; optional reviewed
      English equivalent offered; failure recorded, not hidden.

Pass = all tasks completed independently. Until then: **Bangla Braille
input/output unverified** (the UI already says this).

## 2. Screen readers (named combinations only)

Record OS, browser, AT versions. Publish only combinations actually run.

| Combination | Date | Tester | Result |
|---|---|---|---|
| TalkBack + Android Chrome | | | not run |
| VoiceOver + iOS Safari | | | not run |
| NVDA + Windows Firefox | | | not run |

Tasks: Adapt settings change + confirmation; Barta question, review,
cancel; Bujhi result value+unit+range; urgent help to Call 999; form
error found via described-by; chart summary without speech.

## 3. Eye control / gaze and switch

Setup record: tracker/switch model ___ · OS ___ · dwell/pause settings ___
· calibration done by participant ___ · date ___

Tasks:
- [ ] Select an editable Bangla phrase in Barta, edit it, cancel sharing.
- [ ] Review recipient + content; Send is a separate deliberate action.
- [ ] Cancel is far from Send; a misselection does not send.
- [ ] Hover/look alone never triggers an action; no second dwell timer.
- [ ] Speak is separate from Send; no audio starts automatically.
- [ ] Urgent help opens directly from review.
- [ ] Disconnect tracker mid-draft; finish by keyboard; draft intact.
- [ ] No camera/gaze permission requested by PROHOR.
- [ ] Switch scanning: Adapt toggle, Bujhi Edit→Cancel (focus returns to
      Edit, no adjacent Save fires), double activation = at most one save.

## 4. Paid pilot with disabled mothers (matched synthetic tasks)

Design: old build vs candidate build, same synthetic tasks, order
alternated, breaks allowed, participant chooses her own settings first.
Record per task/language/input method: independent completions over
attempts, median time, assistance requested. Report counts and
percentage-point change; do not report percentages alone.

| Task | Language | Input | Attempts | Independent | Median time | Help asked |
|---|---|---|---|---|---|---|
| Adapt: solid + large targets + message duration | bn/en | touch/keyboard/switch/gaze | | | | |
| Bujhi: enlarge, read value+unit, correct, cancel | bn/en | | | | | |
| Barta: phrase, edit, review, cancel send | bn/en | | | | | |
| Urgent help to Call 999 | bn/en | | | | | |
| Tracker/appointment/diary/consent/handoff journey | bn/en | | | | | |

One outcome per change: missed notices · wrong taps · misread
value–unit pairs · Braille reviews completed with speech off ·
unintended gaze actions. Aggregate, consented counts only.

## 5. Rollout stop/recover record

Block rollout for any: lost draft · unreachable help · unintended send ·
wrong value · trapped focus · broken existing preference save.
Investigate any completion drop for an input method. Recovery: disable
the affected enhancement, preserve drafts and saved choices, restore the
previous component, rerun the failed journey before expanding.

| Date | Trigger | Enhancement disabled | Drafts/choices preserved? | Rerun result |
|---|---|---|---|---|
| | none recorded yet | | | |

## 6. Width / combination evidence (automated + manual)

Widths 320 / 360 / 390 / 768 / 1366 CSS px; combinations of large text,
compact layout, large targets, reduced motion, contrast, both languages,
storage denial, sign-out, old accounts, two tabs. Automated coverage
lives in `tests/adapt-device-access.spec.ts`,
`tests/accessibility-modules.spec.ts` and
`tests/accessibility-closure.spec.ts`; screenshots from a real run are
filed with date + build SHA here, never reused from an older build.
