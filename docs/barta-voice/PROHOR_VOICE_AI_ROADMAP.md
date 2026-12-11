# PROHOR — AI + Voice roadmap to 14 Dec 2026 (pointer)
Updated 2 Dec 2026 after a code audit of iamomor/prahor-mvp main @ 6b0128c (21 Nov) and the official Participants Guide.
Full roadmap (Claude Docs): https://claude.ai/artifact/Hf79MsxkBqSXpGywvKGHA4

## Verified judging facts
- 450 finalist teams. Judged once on 26 Dec: 1 min transition + 3 min pitch + 1 min scoring; problem → solution → demo → AI → impact, then questions (guide §9.3). Pre-Judging Round 9–11 AM.
- Rubric: Innovation 20, Technical Execution 20, Business Model (+global) 20, Real-World Impact (+ethics) 20, Scalability (+NRB) 10, Presentation 10. ≥5 judges; trimmed mean when ≥4 score.
- §20.4 prohibits "fabricated demos, fake or simulated results"; all AI use must be explainable and documented. §13.2 named roles mandatory. §13.3 women on team = bonus. FAQ: broken/fake demo links can disqualify.
- The guide does not describe AI screening of finalists; CloudCamp used AI-scored judging at an earlier event, so prepare the repo for an automated read anyway.

## P0 findings
1. https://prahor-eight.vercel.app returns 404 DEPLOYMENT_NOT_FOUND (2 Dec). Redeploy, update portal + README + 5 docs.
2. README.md is the UI starter-kit README ("not a finished PROHOR app"). Rewrite for judges.
3. Barta's only LLM call picks 1 of 8 approved questions via OpenRouter, locked to ":free" models, 2.2 s timeout; retrieval is keyword. Upgrade to pgvector RAG + Gemini grounded answer + claim validator (contract already has claims[].chunkId).
4. "simulated" appears 61 times in src/ → rename to "Demo data (synthetic)".
5. AppChrome nav is English-only and always shows "Sign in".

## Voice: reuse what exists
VoiceDictationButton + speech-engine.ts + recorded-dictation.ts (listen), /api/ai/transcribe (Gemini fallback), useSpeechSynthesis + ReadAloudButton (device voice), /api/ai/barta-audio (Azure bn-BD Nabanita), LiveRegion, mount in AppChrome.tsx. New: voice-commands.ts parser (22/22 tests, delivered), /api/voice/agent (Gemini function calling over an allow-list: open_module, fill_field, read_aloud, set_preference, ask_barta, go_back), optional Porcupine wake word.

## Per-module AI (one helper askModel(task, input, schema))
P0: Prohor Voice agent (Adapt), Barta grounded RAG, Jibonrekha speak-an-entry, Bujhi Gemini vision read beside Tesseract. P1: Adapt setup-by-talking, Shonket concern note draft, Jibonrekha visit summary, Poth natural-language filter, Bondhon provider brief. Optional: Shusthota reflection prompt, Bangla/English parity check, "why am I seeing this" chip, offline Shonket, QR visit card.

## Plan
2–3 Dec live URL + README; 3–9 Dec build; 9 Dec scope freeze; 10–12 test; 12–13 fixes + Bangla review; 14 Dec change freeze; 15–25 rehearse.

## Not verified
App not run or clicked (no packages/network in sandbox). Current deployment URL unknown.
