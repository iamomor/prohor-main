# PROHOR market evidence and validation plan

## Sourced denominator inputs

| Source and publication | Geography and metric | Use and limitation |
| --- | --- | --- |
| United Nations Population Division, World Population Prospects 2024, [number of births dataset](https://data.un.org/Data.aspx?d=PopDiv&f=variableID%3A51) and [UNICEF Bangladesh births view](https://data.unicef.org/how-many/how-many-babies-are-born-in-bangladesh-each-year/) | Bangladesh annual live births, both sexes, dataset unit in thousands | Extract Bangladesh estimates for a named year and preserve the estimate/projection variant. Births are a proxy for maternal journeys and do not enumerate pregnancies, mothers, eligible users or paid demand. |
| World Bank, World Development Indicators, ITU data, [internet use series](https://databank.worldbank.org/id/203f007?Report_Name=Individuals-using-the-Internet-) | Bangladesh, 2023, 44.50% of the population used the internet | Context for channel reach. The all-population rate is not specific to mothers, access-needs groups, pilot districts or shared-device availability. |
| World Bank WDI metadata, UNICEF and DHS source series, [skilled birth attendance indicator](https://databank.worldbank.org/metadataglossary/world-development-indicators/series/SH.STA.BRTC.ZS) | National survey measure of deliveries attended by skilled staff | Care-delivery context, not a count of all prenatal healthcare users or paid consumers. Keep survey year and definition where a value is used. |
| Bangladesh Medical & Dental Council, [official registration authority](https://www.bmdc.org.bd/) | Bangladesh, current registration service for medical and dental practitioners | A register establishes registration records. It does not supply an active, maternal-care, reachable or paying doctor denominator. Obtain a validated eligible practice count separately. |
| United Nations Population Division, [International Migrant Stock 2024](https://www.un.org/development/desa/pd/content/international-migrant-stock/) | Estimates of international migrant stock by origin and destination across 233 countries and areas through 2024 | Map origin/destination corridors for research. Foreign-resident Bangladeshi-origin people, citizenship, family sponsorship intent, and merchant eligibility are different metrics. |

## TAM, SAM and SOM

- **TAM.** Count separately annual maternal journeys, relevant eligible active providers and potential sponsors within the geographic horizon. Use same-year live births only as a labeled maternal proxy where pregnancies or maternal users are unavailable. Do not multiply all births by price or add providers and sponsors into a single buyer count. A numerical payer TAM is pending.
- **SAM.** Narrow to selected Bangladesh districts and eligible service users. Measure distinct reachable mothers through pilot channels, language preference, access needs, reliable or assisted access, and fit for the offered workflows. Build a separate clinic and doctor frame by specialty and location. For NRB, restrict to verified sponsor corridors, reachable supporting families, merchant coverage and appropriate local consent. Maternal-specific reach and provider counts are pending. Avoid using national internet penetration as the actual share of reachable mothers.
- **SOM.** Build bottom-up by channel. Multiply distinct people reachable per staff-month by observed outreach response, successful onboarding, repeat use and paid conversion. Cap by support and verification capacity, remove overlapping referral and outreach audiences, and model churn. For gifts, count only distinct verified funding and accepted recipients. The simulator's acquisition inputs are capacity hypotheses until pilots establish denominators and rates.

## Acquisition and patient privacy

| Channel | Proposed path | Validate and budget for | Safeguard |
| --- | --- | --- | --- |
| Maternal communities | Voluntary session → Free signup → Poth use → optional upgrade interest | Staff time, retention by cohort and willingness to pay | Share general links and let people opt in outside group chats |
| Bring Your Own Doctor | Mother chooses to invite known doctor → doctor accepts → independent verification | Invitation acceptance, verification completion and support cost | Invite exposes no records. Use existing consent separately. |
| Consented provider referrals | Verified clinic offers public information → voluntary referral → user activation | Clinic effort, qualified reach, administrative template value | Patient choice and no clinical priority or paid referral commission |
| Gift of Care | Sponsor explores → proposal → future verified order → recipient accepts | Corridor demand, fees, refund risk and unclaimed rate | No recipient lookup, no account-state disclosure and no sponsor access to clinical records |
| Accessibility organizations | Co-design and assisted demos → voluntary enrollment → retention | Compensation, accessibility support, assistive technology feedback | No requirement to disclose disability |
| NGO, employers and CSR | Explore each partner’s cohort, funding and support capacity | Agreements, eligibility and cost per funded participant | No individual medical data in partner reporting |

## Demand validation

Use small purposive interviews with mothers, clinicians and NRB/local sponsors, stating sample frame and limitations. Ask mothers to plan and reopen a Poth visit, compare prepaid terms and explain the simulation disclosure. Ask doctors to create, find and reuse a nonclinical template with a synthetic scenario. Measure time, completion and errors rather than inferring productivity. Compare stated willingness to pay across price points and test a nonpayment interest signal with explicit consent. Interview sponsors about trust, recipient autonomy and preferred corridors. Include paid participation for accessibility testing with assistive-technology users, low-connectivity environments and Bangla speakers. Explore subsidy affordability with clinics and independent finance review.

No completed demand interviews, measured paid conversion, measured productivity uplift, customer acquisition metrics or partnerships were established in Task 11. Local product and synthetic browser evidence demonstrate functionality only. Predefine pilot success/fail criteria and report denominators, refunds, uncertainty and representative failure cases.

Start with controlled Bangladesh validation. Evaluate NRB sponsorship market by market with legal, payments and consumer-protection review. International clinical expansion additionally requires localized guidance and emergency resources, accessible language support, jurisdiction-specific verification, privacy controls, local support and regulatory assessment. See [future payment prerequisites](GIFT_OF_CARE_ROADMAP.md).
