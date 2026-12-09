# Hey Prohor voice actions — design

Date: 9 Dec 2026 · Status: draft for approval · Builds on `src/features/voice/` (Hey Prohor, ~2,000 lines)

## Intent

Anyone using PROHOR can **do** a task by speaking, not only open a page: ask, save, book, share, check, find, call. Bangla is a first-class voice. A mother who cannot read small text, cannot type, or simply prefers to talk, finishes the same journeys as everyone else (AGENTS.md: same care journeys for every mother).

## Goals

- Every core task in the four demo journeys can be done end to end by voice; the other modules follow after judging.
- She can speak **Bangla, English, a mix, or Banglish** (Bangla in Latin letters), in her own words, with Bangla or Latin digits and spoken Bangla numbers ("একশো বিশ বাই আশি").
- When something is missing, Hey Prohor asks for it, one question at a time, in her language.
- "Book me an appointment" = a **Bondhon request to a provider with purpose "visit"**. She hears "sent, not confirmed yet" until the provider accepts or replies, and can ask "is my appointment confirmed?" at any time.
- "Call …" opens the phone dialer with the number filled in; she presses Call.

## Non-goals

- Listening while the phone is locked or the tab is closed (needs a native app).
- Dialing a call without her tap.
- Clinic calendars or real appointment slots (none exist; booking goes through Bondhon).
- Voice for supporters and providers (mothers first; *my call*, later phase).
- Free-form medical advice from the AI. Barta stays source-grounded; the voice layer only routes her question to Barta.
- An AI that operates the screen (approach B, rejected below).

## Anti-goals — failure even if it "works"

- Anything is **saved, sent, shared, booked, or consent changed without her spoken or tapped "yes"** after a read-back.
- A misheard number is saved without being read back to her.
- An emergency decision passes through the AI (danger words stay rule-based and run first).
- Diary or Shusthota private text reaches the AI.
- She hears "booked" or "confirmed" before the server records the provider's acceptance.
- A Bangla speaker is pushed into English to get something done.

## Constraints

- AGENTS.md rules: consent before sharing, review before sending, no PHI to unapproved AI, honest delivery state, keyboard and screen-reader paths for every voice action (voice is never the only way).
- Existing safety order stays: danger words (rules) → rules parser → model. Voice-intent's per-client limit counts only the model path (fixed on `demo-p0-hardening`).
- Microphone works only on HTTPS or `localhost`. Hands-free wake word works only where the browser has on-device recognition; elsewhere she taps the Hey Prohor button.
- Model: Gemini, already used by `/api/ai/voice-intent` and `/api/ai/transcribe` (Bangla-capable; best Bangla accuracy in the team's Nov 2026 comparison).
- Judging within 7 days, feature freeze at the end of Day 5 (`2026-12-09-demo-priority-design.md`). Phase 1 below must fit before the freeze or be cut, not stretched past it.

## Approaches

| | Approach | Trade-off | Decision |
|---|---|---|---|
| **A** | **Allowlisted actions.** Each task is a named action that calls the same API the button uses. The AI only picks the action and fills its details; PROHOR asks for missing details, reads back, waits for "yes". | Predictable, testable, keeps every consent and server check. Each task is wired one by one. | **Chosen** |
| B | AI operates the screen (reads the page, taps, types). | Works anywhere without wiring, but unpredictable, sends private pages to the AI, can skip read-back, hard to test. Conflicts with AGENTS.md. | Rejected |
| C | Server-side agent chaining several APIs per request. | Multi-step in one go, but mid-chain consent is hard, slower, costlier, more data through the AI. A can queue two actions later, each with its own "yes". | Rejected for now |

## How it works (approach A)

```
mic → speech-to-text (browser bn-BD/en-US; Gemini /api/ai/transcribe fallback, auto mixed script)
    → normalise (NFKC, Bangla ↔ Latin digits, spoken Bangla numbers, common Banglish words)
    → danger words (rules, no AI) ── match → help + Call 999 button, stop
    → rules parser (voice-commands.ts, extended per action)
    → model fallback (/api/ai/voice-intent: one tool call from the allowlist, Zod-validated)
    → planner (voice-actions.ts): ask for missing details → read back → wait for "yes"
    → execute in the browser through the existing API route with her session
    → speak the server's real result
```

- The model sees **only her words** (never record values, never private pages) and returns one tool call. Execution and the read-back use data from PROHOR's own APIs, not from the model.
- Server routes stay the authority: sign-in, role, consent, idempotency keys and RLS are unchanged.
- Every voice action also has an on-screen card with Yes / No / Edit buttons, so keyboard and screen-reader users get the same step.

### Action catalogue

**Phase 1 — the four demo journeys (before the freeze)**

| Action | She might say | Details it needs (asks if missing) | Needs "yes"? | Calls |
|---|---|---|---|---|
| `ask_barta` | "বার্তাকে জিজ্ঞেস করো আয়রন কেন দরকার" | question | No — read-only question, shown on screen as it is sent *(my call)* | `POST /api/ai/chat` |
| `save_measurement` | "আমার হিমোগ্লোবিন এগারো দশমিক দুই", "BP 120 by 80 likho" | kind (hemoglobin, blood pressure, weight), value, unit, date (default today) | Yes — numbers read back slowly | `POST /api/jibonrekha` (observation) |
| `book_visit` | "ডাক্তারের সাথে অ্যাপয়েন্টমেন্ট নাও", "book me a visit next Tuesday" | provider (from her approved list), preferred day/time (free words), optional note | Yes — reads provider, purpose, time, what is shared, expiry | `GET /api/care-recipients`, `POST /api/care-requests` |
| `share_record` | "ডাক্তারকে আমার হিমোগ্লোবিন পাঠাও" | record (from her shareable list), provider | Yes — reads exactly which fields go | `GET /api/care-records`, `POST /api/care-requests` |
| `request_status` | "আমার অ্যাপয়েন্টমেন্ট কনফার্ম হয়েছে?" | — | No | `GET /api/care-requests` |
| `stop_sharing` | "ডাক্তারের সাথে শেয়ার বন্ধ করো" | which request (if more than one) | Yes | `POST /api/care-requests/[id]/revoke` |
| `find_care` / `call_place` | "কাছের হাসপাতাল", "প্রথমটায় ফোন করো" | place words; which result | Dialer opens on "yes"; she taps Call | existing Poth search; `tel:` |
| `call_emergency` | "৯৯৯ এ ফোন করো", danger words | — | No read-back delay: big focused **Call 999** button + spoken line; her tap calls | rules only |
| existing | open module, draft, help, read aloud, text size, quiet mode, back | — | as today | as today |

**Phase 2 — after judging:** Shusthota check-ins and hydration (rules only, never the model, because those pages are private), Jibonrekha visits and symptom notes, Bujhi "read my report" (opens the camera step), Adapt settings, supporter invitations, every action from every page.

### Asking for missing details

- One question at a time, in the language she spoke, e.g. "কোন ডাক্তার? আপনার তালিকায় আছেন: ডেমো প্রোভাইডার।" (Which doctor? On your list: Demo Provider.)
- Choices are read as a short numbered list; she can say the name or the number.
- After 3 unanswered or unclear turns, Hey Prohor shows the normal form with what it already filled in.

### Read-back and "yes"

- Yes words: হ্যাঁ, হা, জি, জ্বি, ঠিক আছে, পাঠাও, রাখো, yes, ok, sure. No words: না, থাক, বাতিল, no, cancel, stop.
- Numbers are read digit by digit ("এগারো দশমিক দুই গ্রাম পার ডেসিলিটার") and shown in large text on the card.
- A "yes" counts only while the card is showing and only for that action. Any other words cancel and nothing is saved.

## Bangla quality — what "works perfectly" means here

"Perfect" cannot be promised for speech, so it is measured:

1. **Phrase set.** `tests/fixtures/voice-bn-corpus.tsv` holds, for every Phase 1 action, at least 20 real phrasings: standard Bangla, colloquial, Banglish, Bangla mixed with English medical words, Bangla and Latin digits, spoken Bangla numbers, plus negatives ("বুক করো না") that must **not** act.
2. **Gates.**
   - Danger phrases: 100% go to help, by rules alone, in CI.
   - Rules parser: every corpus line it claims is correct, in CI.
   - Model fallback: at least 95% correct action on the whole corpus, run by a script with a real key before the freeze (not in CI).
   - Zero actions executed without "yes", in CI.
   - Spoken-number parser: unit-tested for 0–999, decimals, "বাই"/"by"/"/" for blood pressure.
3. **Real voices.** The team tester runs every Phase 1 action aloud in Bangla on this computer (Chrome, `localhost`) and on two phones over HTTPS staging; every miss becomes a corpus line.

## Phasing and time

- Phase 1 is about 4 working days for one developer (engine changes, 7 actions, number parser, corpus, tests). It competes with the P0/P1 list in the demo priority design; the team decides what it displaces.
- If Phase 1 is not passing its gates by the freeze, the demo uses only the actions that pass; the rest wait for Phase 2.

## Calls settled in review (mine, correct if wrong)

- **Booking expiry:** a voice booking shares access for **7 days** (the form's options are 1 hour, 24 hours, 7 days, 30 days). 24 hours would expire before a visit "next week" and hide the request from the provider's queue. Replies are allowed; method is text; her spoken day/time goes into the message.
- **Which pregnancy record:** `save_measurement` uses her only pregnancy record. With several, it asks which one. With none, it says so and opens the Jibonrekha form instead of saving.
- **Blood pressure** is saved as two observations (systolic and diastolic, mm[Hg]) after one read-back of "120 by 80". Voice saves are `self_reported`, never `user_verified` (that stays Bujhi's report-review path).
- **`ask_barta`** opens Barta, puts her question in the box, sends it and reads the sourced answer aloud. This changes today's rule that voice drafts are never sent, only for Barta questions, which are educational and not stored.

## Decided with the product owner

1. **Voice in and out: device first, cloud fallback, combined.**
   - *Speaking (read-backs and answers):* use the device's own voice (`speechSynthesis`) when it has a voice for her language. Otherwise play Azure `bn-BD-NabanitaNeural` / `en-GB-SoniaNeural` through `/api/ai/barta-audio`, which already calls Azure when `BARTA_AZURE_SPEECH_KEY` and `BARTA_AZURE_SPEECH_REGION` are set. With neither available, the read-back text stays on the card, large, and the "yes" buttons still work.
   - *Read-back audio access (my call):* read-backs are built from her own data in the browser, so they cannot carry today's server-signed Barta ticket. A signed-in mother may request read-back audio without a ticket, under the same rules that now guard the other voice routes: same-site only, the per-client `audio` limit (60/min), at most 300 characters. Signed-out callers keep needing a ticket. This stops the route turning into an open text-to-speech proxy again.
   - *Listening:* the device's speech recognition (`bn-BD` / `en-US`) where it works, otherwise Gemini transcription through `/api/ai/transcribe` (already built; most accurate on Bangla in the team's Nov 2026 comparison).
   - *Accuracy check:* the tester's run covers each path. Device voice on/off, and Azure on/off, are part of the Phase 1 test list.
2. **Schedule (proposed 9 Dec; part of this approval):** Day 1, fix the four stage bugs found on 9 Dec (off-screen Adjust panel, Bangla bleeding phrases with clinician wording, Bujhi "Create record", raw text on consent screens). Days 2–5, Phase 1 voice actions. After judging: the visual polish pass and remaining P1 items.

## Left to the builder

The exact wording of spoken prompts, the card's visual design (reuse the existing Hey Prohor confirm panel), the model prompt text, the Banglish word list, and file layout inside `src/features/voice/`.
