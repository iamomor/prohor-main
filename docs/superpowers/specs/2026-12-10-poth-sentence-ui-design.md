# Poth v4: "Her sentence" design (preview only, no src/ changes)

## Intent and why
Poth exists so a mother learns, before she travels, whether a place will work for her body, her language and her situation, and what to ask them. Two earlier previews organised the screen around the directory (filters, evidence states) and read as a data tool. v4 organises it around her question. Poth becomes the template for the other seven modules, so it must be a distinct, modern, global-maternal-app language, not the repo's default look.

## Users (all one flow, no tiers, never labelled)
- Rima: 8 months, wheelchair user. Needs door, bed transfer, toilet answers.
- Shirin: deaf. Needs interpreter or written-communication answers.
- Anika: first baby, no disability. Needs night care, what to bring.
Same screens for all; optional "what would help" choices change emphasis only.

## Goals
- Within 5 seconds a new user can say why Poth exists and what to do first.
- She never wonders "is this verified, who says, how old?": one legend, same everywhere.
- Every screen headline answers one of: why am I here / what does this place know about me / what do I ask / can I trust it.
- Distinct visual language that can be reused for other modules.

## Non-goals / anti-goals
- No real facility data, calls, messages, writes. Synthetic fixtures stay marked.
- No new repo code, tokens file edits, backend. Preview folder only.
- Not a clinical triage or recommendation engine: "closest fit" = how much is known about what she chose, never "safe/best care".
- Failure even if it works: looks like v2/v3, or an inference about her ability.

## Approaches considered
A. Her sentence (chosen): she completes "I'm ___ months pregnant, I live in ___, and it would help if ___." Result is "Your plan". Trade-off: needs good sentence controls for screen readers and Bangla grammar.
B. Journey by stage (now / birth day / after): used as labels inside A, not the spine.
C. Magazine feed: rejected, hides purpose.

## Design (the parts decided)
1. First run "Why Poth" (3 swipeable cards, skippable, re-openable via "How Poth works"): (a) Know before you go. (b) We show what is known, who said it, when. (c) You decide what to ask; nothing is sent.
2. Home = the sentence. Three inline fields (stage: weeks/trimester/not sure/after birth; where: district; help: optional multi-choice from the 15 needs, plus "nothing in particular"). Fields are real selects/dialogs, readable as one sentence by screen readers. Small links: "Around me", "Prepare for a visit".
3. Result = "Your plan": top "Closest fit for what you told us" place, other places, each with plain verdict lines per chosen need (Confirmed on [date] by [source] / Reported, not confirmed / Not known: ask), plus "Ask them" list and "Bring" list for her stage.
4. One legend, always one tap away and shown first time: three states, icon + text + colour, never colour alone.
5. Place page: who/where, then "For you" (chosen needs first), then contact, then ask list; "Plan a visit" and "Planned birth place" as before (device-only, not a booking).
6. Nearby: map-first with list; Plan: path with progress.
7. Emergency, Adjust (language, 3 themes, contrast, text size, motion), and Bangla/English switch always visible.
8. Visual language: warm paper background, characterful serif for headlines, rounded humanist sans for body and UI (final fonts chosen after a Bangla glyph check; not the Noto+Manrope default). Original SVG illustrations of mothers incl. wheelchair, cane, hearing aid, sign language, varied dress; no stock faces. Large type, generous space, one accent per screen. Fonts are preview-only web fonts; shipping would self-host (AGENTS.md: do not ship font files to users).
9. Copy rule: plain Bangla and English with equal care; no jargon like "evidence state".

## Constraints
AGENTS.md: synthetic data, honest status labels, WCAG 2.2 AA target not claimed, 44px targets, keyboard path, reduced motion, no ability inference, no invented facilities/features.

## Left to builder
Exact illustration drawing, final font pick, sentence-control interaction details, reviewer-board text updates.

## Success check
Walk three persona journeys (Rima, Shirin, Anika) at 390px in English and Bangla, run design-review and accessibility checks, record untested items (screen readers, forced colors, real users).
