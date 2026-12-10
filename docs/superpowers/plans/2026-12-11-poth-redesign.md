# Poth Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox syntax.

**Goal:** Replace the two Poth routes' long page with Find, Choose, and Prepare.

**Architecture:** The shared client shell owns URL, plan, and dialog state. Existing APIs remain the source of facility facts. Feature components own discovery rendering, place details, comparison and preparation.

**Tech Stack:** Next.js, React, TypeScript, Zod, CSS modules, Playwright.

**Spec:** ../specs/2026-12-11-poth-redesign-design.md

## Global constraints

Keep public access and dashboard chrome. Use Bangla and English, token-driven UI, keyboard-operable dialogs, validated local storage, and source-specific facts. Emergency contacts are opt-in for print.

## Review focus

Permission denial, cross-source duplicate IDs, unknown evidence, malformed saved data, and keyboard focus after dismissing a sheet.

## Build sequence

- [x] Introduce a shared result adapter and test that duplicate map entries retain the original access-source metadata.
- [x] Build URL-backed Find, Choose and Prepare navigation in PothDirectoryMvp. Assert Back restores the previous tab.
- [x] Compose Find around the existing parsers, facility APIs and map. Assert the result list survives GPS denial and keep the list available when map tiles fail.
- [x] Add detail, shortlist comparison and exclusive role assignment. Assert unknown access stays unknown and a seventh saved facility is rejected.
- [x] Reuse visit questions, checklist, SOS and birth preparation. Assert malformed storage recovers and emergency data stays out of default print.
- [x] Verify keyboard and focus recovery, then run typecheck, lint and unit tests.

## Verification

- Chromium covered keyboard search through visit preparation, modal focus and Escape, GPS denial, live map consent, reload, source labels, private print opt-in, appearance preferences, Bangla and English, and Barta and Bujhi handoffs.
- Axe checked Find and Emergency. The Find layout fit at 320, 360, 390, 430, 768, 1024, 1280 and 1440px. The five main states were captured at 390px in Bangla and 1440px in English.
- The authenticated dashboard and reviewer routes passed static checks. Physical devices, an authenticated reviewer session, and manual screen-reader operation were outside the browser run.

## Delivery status

- **Working** · Shared search results and map, comparison, device-local plan, editable call-ahead drafts, printing, existing Adapt and communication tools, and an emergency dialog with a direct call link.
- **Limited** · Phone and access details depend on the original sources. Some facilities have only list entries. Details found exclusively in a live map refresh can be reopened in the same tab or from the saved shortlist on this browser. Cross-device links depend on the directory having the record.
- **Limited** · The note helpers format the user's text locally. Saved questions imported from Barta or Bujhi keep the existing tab storage, which does not record their individual origins.
- **Prototype** · The hospital-bag list is marked as pending clinician review.
