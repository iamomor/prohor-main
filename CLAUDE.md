# PROHOR — BARTA VOICE DEVELOPMENT RULES

## Scope

Work exclusively on Barta and the shared voice infrastructure required for Barta. Do not independently upgrade the other seven modules.

## Mandatory requirements

Before working, read docs/barta-voice/MASTER-SPECIFICATION.md, REQUIREMENT-TRACEABILITY-MATRIX.md, IMPLEMENTATION-PLAN.md, and IMPLEMENTATION-STATUS.md when available.

The original reference documents remain authoritative inputs. Never silently omit their requirements.

## Non-negotiable rules

- PROHOR Voice Assistant is an action-executing assistant, not a replacement chatbot.
- Preserve existing manual Barta functionality.
- Preserve medical safety, privacy, consent, and validated API contracts.
- Never invent medical answers, citations, execution results, or test results.
- Use typed, allow-listed action handlers.
- Never mark incomplete requirements as completed.
- Never skip a mandatory child requirement.
- Never weaken or delete tests to hide failures.
- Never modify unrelated modules without explicit approval.
- Never expose API keys or patient information.
- Never deploy, merge, force push, or modify main without approval.
- Never claim real-device verification based on simulated tests.

## Development process

Work one approved phase at a time.

Before changing code, identify the affected requirement IDs, files, dependencies, and regression risks.

After each implementation batch, run relevant tests and update the persistent implementation status and traceability matrix.

Create checkpoint commits at verified phase boundaries.

Stop when encountering a blocker, requirement conflict, safety issue, or unauthorized scope expansion.

## Definition of done

A mandatory requirement is complete only when:

1. The real functionality is implemented.
2. Its implementation location is documented.
3. Its acceptance tests pass.
4. Existing functionality remains intact.
5. Safety and accessibility requirements are satisfied.
6. Verification evidence is recorded.
7. Remaining limitations are disclosed.

A parent requirement cannot be completed until every mandatory child requirement is verified.

Never equate code written with work completed.
