# Jibonrekha life-stage fields

Status: **working (prototype)**. Code: `src/features/jibonrekha/life-stage.ts`. Tests: `tests/unit/jibonrekha-life-stage.test.mjs`, which use synthetic records only.

## How a day's stage is decided
The stage comes only from records the mother entered herself:

| Stage | Source |
|---|---|
| Before pregnancy | No pregnancy covers the day. Shown as "no pregnancy recorded". |
| Pregnancy | Starts at the entered last-period date, or 280 days before the entered due date. It ends at the earliest recorded birth date of a baby linked to that pregnancy. |
| After birth | Runs from a recorded baby birth date until a later pregnancy record starts. |

The stage is never inferred from Google Health or any other wearable data. That rules out inferring pregnancy, delivery, miscarriage, reproductive status or any condition. A passed due date without a baby record stays a pregnancy record, and the tracker asks the mother to add the baby record if her baby was born. It never assumes what happened.

The stage is worked out per date. Older entries keep their original stage after a later pregnancy or birth is recorded, and no history is rewritten.

## Fields per stage
Every field is optional, and none is a compulsory daily task. Cadence labels:
- "Any day you like".
- "Only when you actually measured it".
- "Only if your clinician asked you to".
- "When it happens".

Each field opens an existing PROHOR place:
- the daily tracker;
- the existing measurement form;
- a health note;
- a visit;
- records;
- the separate baby record;
- Shusthota.

No new form was created for these fields.

| Field | Before pregnancy | Pregnancy | After birth |
|---|---|---|---|
| Sleep, steps, active minutes, measured pulse | ✓ | ✓ | ✓ |
| Weight, mood and stress (Shusthota), medicines and supplements | ✓ | ✓ | ✓ |
| Symptoms (note) | ✓ | ✓ | |
| Menstrual cycle notes, medical history and planned appointments | ✓ | | |
| Blood pressure when measured, clinician-directed measurements | | ✓ | ✓ |
| Antenatal visits and examinations | | ✓ | |
| Recovery, pain or bleeding (note), feeding experience (note), follow-up visits | | | ✓ |
| Baby's own record (feeding, sleep, growth, vaccines, visits) | | | ✓ |

The baby has a separate record, and the mother's Google Health data is never linked to it.

Warning-sign fields only link to Shonket's reviewed information at `/app/safety`. No triage logic is duplicated, and no reassurance is given from missing or normal-looking data. No health scores or risk predictions exist.

## States
These four states are kept distinct:
- `not_applicable`: the field does not belong to the day's stage.
- `skipped`: the mother chose to skip it that day.
- `not_recorded`: blank, which is never read as normal.
- `recorded`.

Limitation: skips are stored in the browser on this device only. They are not synced and are not health data.

## Rules that need professional clinical approval (inactive)
| Rule | Status |
|---|---|
| Baby's movements: from which week to suggest noticing them, and the guidance text shown. Currently `approval: "pending"` with `fromWeek: 28`. | **Inactive.** It needs approval by an obstetric clinician against WHO antenatal care recommendations and the Bangladesh national ANC guideline (DGHS / MNCAH). |
| Whether the "after birth" stage should end after the postnatal period (WHO: 6 weeks). Currently it lasts until a new pregnancy record exists. | Product decision with clinical input. Nothing is inferred meanwhile. |
| Postpartum blood-pressure monitoring schedule | Not built. The field only appears as "only when you actually measured it" or "only if your clinician asked you to". |
| Educational text per stage | Uses only existing reviewed content (CareGuide, Shonket). No new clinical text was added. |

## Known limitations
- Medicines and appointments open the existing records view. That view is shared, not stage-filtered.
- Menstrual cycle, pain, bleeding and feeding are captured as the mother's own notes, not as structured clinical scales. Structured fields would need a data model and clinical review.
- Newborn feeding, diapers and sleep use what the existing baby record supports. No new baby tables were added.
