# PROHOR ecosystem design audit (Package 8A)

Date: 2026-12-12 · Branch: `feature/jibonrekha-premium-ui`
Method: walked through every module signed in as a test mother account (synthetic data only) in the in-app browser, at 360, 390 and 1280 px, with default settings and with extra-large text + high contrast + reduced motion. Each screen was judged against five questions: Where am I? What can I do here? What matters now? How do I finish? Can I undo it?

This is a design and usability audit. It is **not** a WCAG certification, clinical review, screen-reader test or real-device test.

## Summary

| Area | Verdict before | What changed | After |
|---|---|---|---|
| Home (`/app`) | Wrong pregnancy shown; decorative chart; duplicate wellbeing card | Fixed and trimmed | Good |
| Jibonrekha | Wrong pregnancy on Today; faint picker label | Fixed | Good |
| Shusthota | Very congested (21,591 px, 26 sections) | Daily items open, rest folded | Good |
| Shonket | Call 999 pushed below the fold at large text | Actions directly under the title | Good |
| Bondhon | Empty "Practical help" first; jargon in the circle | Circle first; plain wording | Fair (see open issues) |
| Barta | Fine after Package 6 | Feature list kept at the end | Good |
| Adapt | Feature list before settings | Moved to the end | Good |
| Bujhi | Clear | None (owner's area) | Fair |
| Poth | Long but orderly | None | Fair |
| Feature/status box (all modules) | Mixed-language title, sales-style badges | Plain title, one quiet status line | Good |

## Findings and fixes

### 1. Wrong information (bugs)
- **Home and Jibonrekha showed the wrong pregnancy.** Both took the first pregnancy in the list. With several pregnancies, the home card asked her to "add dates" and Jibonrekha said "dates can't be shown yet", while the wellbeing line on the same screen said "24 weeks". **Fixed:** with nothing picked, both open on the pregnancy that covers today (the same rule as the stage line), then any with dates. Her own pick on Jibonrekha still wins.
- **Home greeting ended in a stray full stop** after her name ("Ayesha (test mother)."). **Fixed.**

### 2. Only for show, not serving
- **Home "recent weeks" bar chart.** Seven bars rising in height looked like her data but were drawn from a formula; the progress line under them already shows the same thing. **Removed.**
- **Home "Time for a gentle pause" card.** A picture, a slogan and one link, directly above a Shusthota card that links to the same place with useful rows (last check-in, diary, care circle). **Removed;** the useful card stays.
- **Feature-and-status box on every module.** Title read like a spec sheet ("Shusthota · সুস্থতা · সুবিধা ও অবস্থা"), with coloured badges ("5 Available · 2 Coming Soon") and the same "planned for a future update" sentence under every planned item. **Changed:** title "What you can do here / এই অংশে কী কী করা যায়", one muted line ("2 work now · 1 with limits · 1 planned"), labels "Works now / Works with limits / Planned". Honest status is kept, as AGENTS.md requires. It sits at the end of each page.
- **Shusthota "MODULE 06" eyebrow.** Internal numbering. **Replaced** with "Shusthota · optional, at your pace".

### 3. Congestion and hierarchy
- **Shusthota** had every tool open at once. **Changed:** five-minute break, someone to talk to, check-in, outdoors, water and food stay open; history, movement, private diary, calm and sharing/summaries/reminders sit in five closed groups under "When you want more". Groups are native `<details>` with an `h2`, a focus outline and a reduced-motion chevron; content stays mounted so unsaved text survives. Height at 390 px: **21,591 → 9,668 px**.
- **Bondhon** opened on an empty practical-help box. **Changed:** her sharing circle and requests first.
- **Shonket:** at 360 px with extra-large text the decorative intro pushed "Call 999" under the bottom bar. **Changed:** title → emergency actions → explanation. Nothing removed.

### 4. Wording
- Bondhon circle heading "More sharing needs review" → "Some earlier permissions need a look". Description rewritten without "these controls cover the listed requests".

### 5. Visual defects
- Shusthota decorative leaf ran through the title at 360 px with large text. **Hidden below 640 px.**
- Jibonrekha pregnancy-picker label was low-contrast on the green card. **Uses the card's full text colour.**

## Verification
- 360 px, extra-large text + high contrast + reduced motion, signed in: no sideways scroll and no element past the screen edge on all eight modules.
- Keyboard: new Shusthota groups open with Space/Enter and show a 2.7 px focus outline; first Tab after the Shonket title is "Call 999".
- Home at 390 px: 3,655 → 3,258 px; shows week 24 for the current pregnancy.
- Full unit regression 598/0; module suites (voice, adapt, barta, shonket, shusthota, RLS guards, PWA privacy, Jibonrekha) pass; typecheck, lint and production build pass; trial merge with `main` has 0 conflicts.

## Open issues (not changed, with reason)
| Issue | Why not changed | Owner / next step |
|---|---|---|
| Bondhon notification settings show "could not be loaded" | Table `notification_opt_ins` is missing in the connected database; needs a migration | Omor; needs explicit approval for a DB change |
| Floating voice button covers some text at 360 px | Shared voice component, teammate-owned | programmerbanna |
| Bujhi shows its three steps twice (chooser card and step tracker) | Bujhi verification UI is Apubo's area | Apubo |
| Home still has three link groups (quick actions, "Your care, in one place", all modules) | Removing navigation needs a product decision | Team |
| Poth is long (about 18,700 px at 360 px with extra-large text) | It is a directory list; filters exist | Samin |
| Voice assistant still says "Coming soon" when reading features aloud | Voice-owned wording | programmerbanna |

## Not tested
Real phones and tablets, NVDA/TalkBack/VoiceOver, Braille displays, tablet widths (768–1024 px) as a separate pass, pre-pregnancy and after-birth views (test account is mid-pregnancy), slow networks.
