# Poth v4 "Her sentence" Implementation Plan

> For agentic workers: implement task-by-task (native execution, one session).

**Goal:** Replace the Poth preview UI with the sentence-first design.
**Architecture:** Same static vanilla-JS preview (`window.PothCreate`), new views and CSS; synthetic data in `data.js` unchanged.
**Tech Stack:** HTML/CSS/JS, Google Fonts (preview only), inline SVG.
**Spec:** `docs/superpowers/specs/2026-12-10-poth-sentence-ui-design.md`

## Global Constraints
- Synthetic data only; calls, messages, writes disabled and labelled.
- Only `docs/design/poth-preview/**` changes. No `src/` edits.
- Never infer ability; needs are optional, user-chosen.
- Targets 44px, visible focus, reduced motion, Bangla and English equal care.
- Fonts are preview web fonts; shipping would self-host.

## Review Focus
- Long Bangla labels wrap inside the sentence controls without clipping.
- 150% text, high contrast and all three themes do not overflow at 390px.
- Keyboard-only path completes the sentence and reaches a place page.
- Empty/no-match, error, offline, storage-blocked states still show.
- Emergency dialog traps focus and returns it.

### Task 1: Fonts and tokens (`index.html`, `styles.css`)
- Load Fraunces + Noto Serif Bengali (headlines), Plus Jakarta Sans + Hind Siliguri (body). Verify Bangla glyphs render in a screenshot.
### Task 2: Views (`app.js`)
- `view`: `why` (3 cards, first run), `home` (sentence), `plan` (Your plan), `detail`, plus nearby and visit prep. Produces `acts.sentence`, `acts.legend`, `acts.why`.
### Task 3: Illustrations
- Inline SVG mothers: wheelchair, cane, hearing aid, sign, plain; used in Why cards and home.
### Task 4: Verify
- Run personas Rima, Shirin, Anika at 390px, en and bn; keyboard path; contrast; console clean.
### Task 5: Ship
- Update README, commit, push, republish artifact.
