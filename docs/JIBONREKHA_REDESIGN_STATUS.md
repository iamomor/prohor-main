# Jibonrekha redesign: status against the prototype

Source: `prototypes/jibonrekha-redesign-prototype.html`. Branch `claude/elated-neumann-82505f`.

## Done (checked in a browser with the test mother account unless noted)
- Shell: header, lifeline bar, underline tabs, section rails.
- Journey: rotatable week viewer, week picker, trimester control, care topics with sources.
- Today: pregnancy hero, daily tracker with 7 day chips, mood chips (link to Shusthota).
- Measures: 7-day sleep chart or table (own entry beats Google Health; empty day shows as empty).
- History: records shown inline with mother/baby text tag, Bangla baby record kinds, correction flow kept.
- Notes: inline composer (body, mood, past/ongoing illness).
- Care plan: four tabs, print list as a tab.
- New pregnancy: due date / last period / months-along (approximate, labelled); shadcn calendar everywhere.
- Header switch "me / baby".
- Provider request queue restyled (presentation only).

## Not browser-checked
- Pre-pregnancy and postpartum Today pages (test account has an active pregnancy).
- Provider queue page (needs a provider account).
- Saving any new note, date or measurement.

## Not done
- Provider detail rail ("AAC কী?", expiry list): depends on permission data.
- "My journey" timeline in the old design.
- Full `tsc` typecheck (runs out of memory here); ESLint is clean on all touched files.
- Supporter page already matched the prototype; no change.
- Personalize card was removed on request.
