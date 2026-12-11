# Jibonrekha "Maternal Sanctuary" redesign

Branch `feature/jibonrekha-premium-ui`, based on `feature/api-integrations` at `62774cd`. Status: **working prototype**, not clinically reviewed.

## Structure
The Jibonrekha home now has five sections, switched by `AreaNav`. Each one is a link with `?area=`, so it can be bookmarked and works when opened in a new tab. The global PROHOR navigation is unchanged.

| Section | Contents (all existing features unless marked new) |
|---|---|
| Today (`?area=today`) | Greeting; first-steps checklist; life-stage hero (pregnancy, after birth or preparation, **new**); today's tracker summary (at most 6 tiles, entry in place); quick check-in (reading, symptoms/note, mood and diary in Shusthota, visit); this week's care guide; upcoming care (latest visit); privacy note |
| My journey (`?area=journey`) | **New** baby development explorer (`studio/BabyStudio.tsx`); **new** milestone timeline (`studio/JourneyTimeline.tsx`); **new** memories panel (`studio/MemoriesPanel.tsx`); full weekly care guide (existing, opened from the explorer) |
| Wellbeing (`?area=wellbeing`) | Full daily tracker with stage extras; latest blood pressure and weight with change since the previous reading; Google Health card (connect, Sync now, reconnect, disconnect, delete imports, trends) |
| History (`?area=history`) | Recent mother and baby records with provenance and read-aloud; all record actions (history, visit, note, visit packet, Bujhi, profiles); mother and baby profiles |
| Care plan (`?area=care`) | Visits and visit packet; weekly care guide; after-birth section; links to Shonket, Poth, Barta and Bondhon |

Deep links still work:
- `#google-health` and the return from Google sign-in (`?googleHealth=`) open Wellbeing with the Google Health card unfolded.
- Every existing sub-task (forms, guide, records, visit packet) behaves as before.

## Life stages
- The stage comes from `stageOn()` (dated pregnancy and baby records). It is never taken from wearable data.
- No pregnancy recorded: the preparation hero.
- A baby record with a birth date: the after-birth hero. It shows the day count and the WHO postnatal contacts for the first 42 days, and no baby imagery.
- Pregnancy: the existing gestational calculation. If the due date has passed, the hero shows no illustration (the existing "cannot show the week" state).
- There is no pregnancy-outcome or loss field in the database, so loss cannot be detected. Avoiding celebratory imagery in that situation needs a mother-entered status. That is a **future** item and needs product and clinical decisions.

## Design tokens
- No new colour literals were added. The brief's suggested palette maps onto the existing semantic tokens, so all three themes, Higher contrast, and the forced-colours and reduced-motion overlays keep working.
- The mapping:
  - canvas → `--pro-bg`;
  - surfaces → `--pro-elevated` / `--pro-surface`;
  - evergreen → `--pro-primary`;
  - accent → `--pro-accent`;
  - ink → `--pro-text` / `--pro-muted`;
  - warning → `--pro-danger`, used for warnings only.
- Scale:
  - hero week number: `clamp(2.5rem, 10cqi, 4rem)`, i.e. 40–64 px depending on the hero's width;
  - section headings: 24 px;
  - section gaps: 32–40 px;
  - card radius: the existing `rounded-card` and `rounded-hero`.

## Developmental assets (`studio/development-assets.ts`)
| ID | Weeks | Format | Source | Licence | Clinical review |
|---|---|---|---|---|---|
| `early-cells` | 1–4 | inline SVG | Original, drawn in code | Project-owned | Not reviewed |
| `embryo` | 5–9 | inline SVG | Original, drawn in code | Project-owned | Not reviewed |
| `fetus` | 10–41 | inline SVG | Original, drawn in code | Project-owned | Not reviewed |

- **No 3D.** No reviewed GLB/glTF models exist, so no rotation or zoom viewer is offered and nothing is presented as 3D. Adding one needs licensed, clinically reviewed models per week range, plus a lazy-loaded viewer.
- **Weekly notes not shown.** Week-by-week baby development notes, maternal body-change notes and size comparisons stay hidden until clinically reviewed. The draft size table in `weekly-letter.ts` is marked as needing clinician confirmation.
- Every picture carries the educational-illustration label in English and Bangla.

## Memories
- Written memories link to the private Shusthota diary.
- Ultrasound reports link to Bujhi.
- Photo keeping is shown as "not available yet", because PROHOR has no owner-only private image storage. Adding it needs:
  - a private storage bucket with owner-only policies;
  - signed short-lived URLs;
  - deletion;
  - an approved migration.

## Known limitations
- Screen-reader and 200% text checks were not done in this pass.
- Bangla is the main copy language. The new components are bilingual through `useL`; the older parts of the page remain mostly Bangla.
- The illustration does not move (no continuous animation), so it cannot be mistaken for a live image.

## Baby development explorer: viewer rules (`studio/studio-model.ts`)
- The week shown is `explored ?? the record's week`. Choosing the record's week again clears exploring, so the pregnancy record is never changed.
- The viewer is chosen per week:
  - **3D** only when a `glb` asset with `clinicalReview: "reviewed"` covers the week and the device has WebGL, is online, has data saver off and is not low-memory (`deviceMemory` ≤ 2).
  - Otherwise **2D**, with the reason shown to the mother.
  - **Text** when no picture covers the week.
- Today the manifest has no reviewed 3D model, so every week shows 2D with the reason "no clinically reviewed 3D model". No 3D library is installed and none is downloaded.
- **External dependency to enable 3D:**
  - licensed GLB models for each week range, clinically reviewed and recorded in `development-assets.ts`;
  - a lazy-loaded viewer component (for example `<model-viewer>`, or three.js loaded only after the mother asks for 3D).
- Unit tests: `tests/unit/jibonrekha-studio.test.mjs` covers:
  - previous/next limits and return to the current week;
  - early weeks never using a baby shape;
  - the fallbacks for no reviewed model, no WebGL, offline, data saver and low memory;
  - a missing asset falling back to text.
