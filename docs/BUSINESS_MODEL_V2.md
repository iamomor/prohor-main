# PROHOR Business Model V2

PROHOR serves mothers who need accessible help organizing maternal care and clinicians who need to handle related administrative work. Essential care, emergency help, safety information, accessibility, provider verification, consent, essential communication and access to user-owned records stay free. Care authorization is independent of payment. Patients retain control of their records.

| Audience | Proposed offer | BDT |
| --- | --- | ---: |
| Mother | Mother Free | 0 |
| Mother | Mother Plus, monthly | 149 |
| Mother | Care Pass, six months prepaid | 799 |
| Mother | Motherhood Pass, twelve months prepaid | 1,499 |
| Doctor | Doctor Free | 0 |
| Doctor | Doctor Pro, monthly | 599 |

The catalog is the only pricing source used by the simulator. The three mother-premium offers share an entitlement. Their proposed value is convenience, including the working Poth Plus organizer in an authorized demo. Doctor Pro demonstrates personal administrative templates. Gift of Care is a public proposal planner for potential family sponsorship. Care Benefits illustrates possible savings without funded subsidies. Eligible demo access lasts 24 hours and produces zero commercial receipts. No real sponsorship, recurring billing or payment processing is implemented.

Future NGO, employer, CSR and institutional partnerships require validation and are excluded from the model. PROHOR’s model excludes advertising and patient-data sales. Expansion starts with a Bangladesh pilot, followed by a separately validated NRB sponsorship channel, then region-by-region evaluation. See the [market validation plan](BUSINESS_MARKET_VALIDATION.md) and [Gift of Care roadmap](GIFT_OF_CARE_ROADMAP.md).

## Repository audit

- The simulator reads the [authoritative membership catalog](../src/lib/membership/catalog.ts) directly. The [public pricing catalog](../src/components/marketing/pricing-catalog.ts) re-exports it. The [entitlement logic](../src/lib/membership/entitlements.ts) and [server](../src/lib/membership/server.ts) handle demo access. [Presentation metadata](../src/lib/membership/presentation.ts) translates that state for account screens.
- [Care Benefits](../src/lib/membership/care-benefits.ts) supplies the illustrative subsidy limits. [Doctor templates](../src/app/api/doctor-templates/route.ts) and the [Poth organizer](../src/features/poth/PersonalOrganizer.tsx) have separate access controls. The [Gift of Care planner](../src/features/gift-of-care/GiftOfCarePlanner.tsx) illustrates proposals without funding them.
- [Account admin](../src/app/account/admin/page.tsx) handles operational account functions. [Poth export](../src/features/poth/poth-pdf.ts) produces a care document. The audit found no shared financial reporting engine or business analytics pipeline. The scenario route uses the existing language initialization and access settings with a separate CSV export for model data.

## Evidence definitions

Registered accounts have an account, active accounts complete an agreed engagement action in the period, and eligible doctors satisfy the existing approval rules. Demo accounts have a time-limited no-charge entitlement. Paying accounts in research require verified funding. Within the projection, billed monthly accounts include service users receiving a modeled billing credit, while funded prepaid cohorts exclude refunded starts. Sponsored accounts are incremental recipients in the model and enter only after hypothetical funding and acceptance. Active paid entitlements are modeled commercial service access, counted once across channels. Commercial outcomes and conversion rates remain unmeasured.

## Privacy-safe measurement definitions

Documentary definitions only. The simulator emits no events. Before collection, approve purpose, retention, access and aggregation. Use idempotent events where server confirmation controls the outcome. Event dimensions should be limited to a plan ID when needed, broad stage and coarse period. Use approved, access-controlled internal linkage only if necessary to compute denominators, with privacy review and retention limits.

| Stage | Meaning |
| --- | --- |
| Pricing viewed, plan selected | Explicit navigation to pricing, then explicit selection |
| Demo activation requested, confirmed | Request submitted, then existing server confirms no-charge access |
| Poth Plus organizer used | Server confirms a saved organizer action |
| Doctor invitation generated, accepted | Server confirms creation, then explicit eligible claim |
| Care Benefits simulation completed | Valid result displayed locally |
| Doctor Pro template created | Server confirms a new row |
| Gift planner opened, proposal generated, proposal exported | Planner entered, local preview produced, then clipboard or download confirmed |
| Checkout initiated, payment verified | Future server-created session, then trusted funding confirmation |
| Paid membership activated, subscription renewed | Future committed entitlement fulfillment or renewal |
| Refund completed, funded gift accepted | Future verified refund or explicit committed recipient acceptance |

Exclude patient and recipient names, medical records, diagnoses, pregnancy details, disability information, template text, proposal messages, clinical communication, consent content, tokens, and payment credentials. A copy or download measures product interaction and provides no evidence of intent to pay.

[Model and outputs](BUSINESS_FINANCIAL_MODEL.md) · [Market evidence and research](BUSINESS_MARKET_VALIDATION.md) · [Judging demo](BUSINESS_JUDGING_DEMO.md)
