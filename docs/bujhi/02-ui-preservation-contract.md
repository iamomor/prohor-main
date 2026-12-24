# Bujhi UI preservation contract

## Design authority and approval

This contract applies throughout Phase 2C and every subsequent Bujhi phase. The latest Bujhi UI in the local working tree is the authoritative design reference. Use older screenshots, conceptual mockups and diagrams as functional or historical references only.

Before implementing a Bujhi change, inspect the current interface and its components, capture the affected flow and relevant protected screens, and identify the layouts, styles and interactions to reuse. Make the smallest local change inside those existing components. Use the established report review interface for document review. Preserve card and section order, typography, colors, spacing, illustrations, navigation, responsive behavior, themes and Adapt preferences. Preserve the homepage, pregnancy kit, global CSS and design tokens.

If a feature requires a significant visual or structural change, stop before implementing that change and request the user's explicit approval. Capture the same routes and states after implementation using matching viewport, language, theme, Adapt preferences and synthetic inputs. Compare the images and resolve unintended changes before reporting completion.

## Protected experience

The user should be able to choose between Pregnancy Kit and Medical Report, complete the same task with keyboard or pointer, check the source and destination before saving, and see clear recovery when an input or save fails. Kit copy and its urgent handoff are safety sensitive. Report source and reviewed observations are private data.

| Surface | Preserve |
| --- | --- |
| Shell | AuthShell, sidebar, header, primary navigation, mobile navigation, route hierarchy and active states. Preserve preview and authenticated entry distinctions. |
| Hub | BujhiTasks, stage choice, primary task and secondary paths, glossary, capabilities information, existing artwork, order, spacing and animated entry. |
| Kit | KitExperience, one question at a time, illustrated options and their accessible labels, back/next, urgent-first result, date picker focus restoration, restart and help links. |
| Report | Photo/typed/transcript alternatives where offered, explicit consent, progress and cancel, source beside fields at desktop widths, current order on mobile, text equivalent, review and confirmation before save. |
| Save and history | Preserve status and error announcements, retry, confirmation only after the applicable write, and Jibonrekha/library links. A local or preview save must be described at its actual scope. |

`src/app/globals.css`, `src/styles/prohor-tokens.css`, `src/features/bujhi/bujhi.css`, `bujhi-reference.css`, and the existing Adapt and shell components define the regression surface. Keep the current card hierarchy, typography, Bangla and Latin fallback behavior, color roles, border radii, shadows, spacing, illustrations and motion. Retain independent theme and contrast, focused view, density, type scale, text spacing, reduced motion, forced colors, language and read-aloud behavior. Avoid remounting active forms for changes in these settings. New feature panels belong inside existing local route and component boundaries. Global CSS, Barta layout, Jibonrekha 3D and wearable surfaces are outside this work.

## Regression criteria

- Compare current and future builds at 360, 390, 768, 1366 and 1440 CSS pixels, plus 320 reflow and 200% text. Check long Bangla labels, clipping, focus obscured by sticky regions, and source-panel order.
- Snapshot hub, kit entry/question/result, report upload/review/explanation/confirmation, failed and successful save, and Jibonrekha. Label previews and mocks, and use synthetic inputs exclusively.
- Run default and independent high contrast over all supported themes. Exercise focused view, spacious density, reduced motion, large type and language changes while a draft is open. Use axe, manual keyboard and assistive technology. Preserve native controls, visible focus, labels, text alternatives and live announcements.
- Cover pointer and keyboard journeys and report failure recovery. Confirm explicit save, error status, retry, restored focus, intact unsaved inputs and a functional typed alternative to camera and voice.
- Interpret existing screenshots in `docs/bujhi/qa/` as historical evidence. Current captures and coverage limits are in [baseline validation](04-baseline-validation.md).

Authority: `AGENTS.md`, `design.md`, `.claude/skills/prohor-premium-uiux/SKILL.md`, and `docs/design-system/{PROHOR_DESIGN_SPEC,TOKENS,UX_FLOWS,ACCESSIBILITY,COMPONENT_STANDARDS,AI_MEDICAL_CONTENT,QA_CHECKLIST}.md`.
