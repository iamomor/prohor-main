# Poth demo v2 — "ভোর" (Bhor / Dawn) theme

Clickable prototype for owner review. All facilities are synthetic ("নমুনা"). Calls and AI answers are simulated.

Run `node scripts/poth-v2-preview.mjs` from the repository root and open <http://localhost:8125/#find>.

The preview reads the public browser key `MAP_API_KEY` from `.env.local`. Choose **মানচিত্র** for the MapTiler Streets basemap of Dhaka, with the existing zoom, pan and reset buttons. The numbered facility pins belong to the schematic in the list view. If the basemap fails to load, the schematic and facility list remain available. The real basemap requires internet access and WebGL.

Run the browser smoke check with `node --test tests/poth-v2-preview.browser.mjs` while the preview is running.

## Why this theme for a real maternal product

| Decision | Reason |
|---|---|
| Name "ভোর" (dawn) | Ties to the brand: প্রহর = a watch of time; dawn = new life, hope. Gives one memorable visual motif (sun on a horizon line) instead of generic blobs. |
| Plum ink `#5C2D62` as primary | Warm, adult, clinical-trust colour that is not pink-only and not hospital-blue. About 11:1 on white, so buttons and links pass easily. |
| Dawn apricot `#F0A273` as accent | Warmth and care; used only for decoration, highlights and the plan bar call-to-action (dark text on it). Never for body text. |
| Warm paper `#FAF6F1` background | Softer than pure white for long reading at night; less glare. |
| Sage `#2E6B4F` only for "verified" | Colour carries one meaning: verified / done. Always paired with text and a symbol. |
| Indigo `#4338A8` only for AI | Every AI surface looks the same (✦ + "AI খসড়া") so she always knows what a machine wrote. |
| Tiro Bangla for headings, Noto Sans Bengali for body | Editorial Bangla serif gives character for a real launch; body stays a highly legible sans. |
| Small radii (6px / 10px), hairline rules, rows instead of boxed cards | Replaces the soft "bubble" look. Reads as a premium, calm, information product. Fewer nested boxes, clearer scanning. |
| Same tokens for every theme | Adapt themes only swap values: ভোর (default), সবুজ শান্ত (calm green), রাত (dark — night feeds and late-night searching). High contrast is a separate setting. |

## Accessibility settings kept (from Adapt)
Theme · contrast (device / normal / more) · text size (3 steps) · spacing density (3 steps) · reduce motion · simplified reviewed text · focused view · "Listen" buttons (never autoplay) · quiet mode · text or AAC picture-and-text · language · restore defaults. Plus the communication tools: AAC board, sign & written help, braille, voice assistant.

## Where every current feature went

| Current feature (live `/poth`) | v2 location |
|---|---|
| Name / area / district search | Ask bar (one input) |
| Natural-language search (`poth-intent`) | Ask bar + "AI যা বুঝেছে" removable chips |
| Speak instead of typing | Mic button in ask bar |
| Division / district filter | "বিভাগ" + "এলাকা" selects under the ask bar |
| Women's / maternity care chip, type filter | "কিসের জন্য?" need chips + type list with counts in the filter rail |
| Information source filter | Filter rail → তথ্যের উৎস |
| Access filters (step-free, toilet, hearing loop) | Filter rail → আমার প্রবেশ ও যোগাযোগের প্রয়োজন (+ match line on every row) |
| "শুধু যাচাইকৃত প্রবেশ সুবিধা" | Filter rail checkbox |
| Emergency map tag | Filter rail + red tag on rows |
| Nearby: area, radius, GPS, coordinates, privacy | Area select, "আমার অবস্থান", "অবস্থান ও গোপনীয়তা" (coordinates inside); radius in filter rail |
| Two result lists (directory + nearby) | One numbered list + map (desktop side by side; mobile toggle) |
| Map with keyboard zoom / pan / recenter | Map controls (+ − ↑ ↓ ◎) |
| Details, access & source | Detail panel: facts table, access table with "who said it", source note |
| Editable call-ahead script | Detail panel → AI draft script (editable, copy, add to plan) |
| "Prepare a visit" | Detail panel → choose: next visit / birth place / backup |
| Questions saved from Barta | My plan → ০৩ |
| 8-item checklist, save in tab, print, clear, "what is saved?" | My plan → ০৪ (same 8 items) |
| Birth-ready: where I'll give birth ✓, ask before the night, what they told you, transport and blood donors | My plan → ০১ birth slot ✓ and ০৫ night plan (AI turns "what they told you" into a table she confirms) |
| Understand facility types | "ধরনগুলোর পার্থক্য" dialog |
| Emergency: 999, saved contact, address, edit, copy SOS, clear, number source | Emergency sheet (any view) + My plan → ০৬ |
| Ask Barta / Bondhon | Contextual links in the plan summary |
| Adjust how you use PROHOR, language | "Aa ব্যবহারের ধরন" panel |
| Communication tools dock (AAC, braille, sign/written, voice) | "✋ যোগাযোগ সহায়তা" panel |

## AI additions (all labelled, all editable, none clinical)
1. **Understanding chips** — shows how the sentence was read; each chip removable.
2. **Call script draft** — built only from her search and needs.
3. **Visit note / English note** — re-arranges her own questions; adds no medical content.
4. **"What they told you" structuring** — turns her note into rows she must tick to keep.
Never: triage, "best hospital for you", symptom advice, AI in the emergency sheet.

Status: prototype. Not tested with screen readers, 400% zoom, forced colours or real users. Contrast values are design targets, not audited.
