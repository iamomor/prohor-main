# Poth care discovery redesign

A mother can find a facility, compare its available evidence, prepare her questions and checklist, and reach emergency help on either Poth route.

## Approaches

Keep the long page and restyle it, or replace it with three views backed by the existing data. The approved design uses three views so saved choices have a home and preparation is always one step away.

## Approved experience

- Find combines the registry and nearby results with one search, shared list and map, source and access evidence, and opt-in GPS.
- Choose holds up to six places for comparison and assigns each place at most one of the three plan roles.
- Prepare keeps place roles and personal notes on this device. Old checklist, questions and emergency information remain readable. Printed emergency contacts are opt-in.
- Place detail opens from results, the map, or saved places. Emergency is reachable from every view, with a direct 999 action and a link to reviewed guidance. Bondhon owns the consent flow.
- The final UI handoff governs the three tabs. The prototype supplies supporting behavior. The dashboard retains its existing shell. The public route remains open.

## Implementation boundaries

Use semantic tokens, existing Adapt preferences, the existing facility APIs and real source metadata. Preserve reported, reviewed, and unknown distinctions. Public search state may appear in the URL. Private plan data and precise coordinates stay out of that URL. Draft helpers use the user's inputs and preserve them on failure. The prototype hospital bag has a review-pending label.

Keyboard completion, responsive reflow, source integrity, draft recovery, and accurate save and send status determine readiness.
