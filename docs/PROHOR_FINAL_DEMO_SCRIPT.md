# PROHOR V2 judging demonstration

Stage this on the verified local build with synthetic data. For an authorized future preview, prepare Mother A, Mother B, approved Doctor A and B, and one restricted doctor. Enroll Mother A and Doctor A for the no-charge demos. Prepare the existing `prohor-synthetic-lab-v1.pdf`, a test pregnancy, and one synthetic Jibonrekha record eligible for Bondhon sharing. Keep patient records, credentials, invite secrets, and test-session traces out of the presenter folder.

The supported slices are a Bujhi review and save into Jibonrekha, and separately a Bondhon consent flow for supported records. A reviewed report does not automatically reach a doctor. If the build cannot complete the end-to-end handoff, demonstrate the local synthetic report flow and show the separate consent test evidence with its environment label.

| Time | Three-minute condensed demo |
| --- | --- |
| 0:00–0:35 | Open `/demo/bujhi`. Choose a synthetic sample, select the maternal subject and review the extracted values. Explain why the user confirms the source and destination. |
| 0:35–1:20 | Show the resulting synthetic timeline entry through the save receipt. Use `/app/bondhon` and `/provider` only with a verified synthetic setup. Show that the doctor sees the approved scope and explain what happens on revocation. Use the consent test report if live account setup is unavailable. |
| 1:20–2:15 | Open `/#plans`. Compare the six proposed prices and choose the mother demo. Open `/app/poth?tab=plan#personal-organizer` and show a prepared visit. Explain that basic preparation and PDF access stay free. |
| 2:15–3:00 | Open `/business-scenario`. Show base case losses, switch to Optimistic, and offer the CSV. Identify both as planning assumptions and state the hosted limitations. |

| Time | Five-minute standard demo |
| --- | --- |
| 0:00–0:35 | Introduce care fragmentation. Demonstrate Adapt preferences at `/accessibility`, and use `/safety` to show guidance independent of AI or membership. |
| 0:35–1:45 | Follow the synthetic report and timeline sequence above. Show correction before saving, and identify the resulting entry as synthetic. |
| 1:45–2:45 | Use Mother A and Doctor A for Bondhon review, explicit sharing and revocation when the environment supports it. Show the denial for Doctor B in test evidence. |
| 2:45–3:55 | Show `/#plans` and `/app/account#membership`. Preview Mother Plus, reopen a layout at `/app/poth?tab=plan#personal-organizer`, then show or describe retained access after downgrade. Open `/app/account#care-benefits` and explain the simulated consultation cost. |
| 3:55–5:00 | Open `/gift-of-care` and generate a sample proposal. Open `/business-scenario`, distinguish cash from recognized revenue, and download the CSV. State that funding and paid demand remain unvalidated. |

| Time | Eight-minute extended demo |
| --- | --- |
| 0:00–1:00 | Show the five-minute opening, then introduce the eight modules and open existing education at `/ask`. If no approved AI service is available, show the route and labeled historical source-grounded response evidence. |
| 1:00–3:00 | Complete the synthetic report, timeline and scoped Bondhon sequence. Identify the mother as the person who approves sharing. Show that revocation changes what the provider can access. |
| 3:00–4:30 | Demonstrate Poth Plus layout reuse, reload and retained notes after downgrade. Contrast the commercial six-month term with the actual 24-hour no-charge demo in the UI by stating both terms. |
| 4:30–5:35 | From `/app/bondhon` explain invitation creation and explicit doctor acceptance at `/doctor-invite`. Explain verification and consent as separate steps. Show a synthetic administrative template at `/provider/templates` on an approved doctor account. |
| 5:35–6:35 | Demonstrate Care Benefits and Gift of Care using synthetic values. Describe local clinic and NRB research channels and the consent safeguards. |
| 6:35–8:00 | Compare the conservative, base and optimistic projections. Increase subsidy participation and inspect the effect. Download the CSV and close with the staged rollout gates and the distinction between illustrative economics and observed demand. |

## Offline fallback

Export the pricing, organizer, invitation, template, and simulator evidence specified in the [final integration report](PROHOR_FINAL_INTEGRATION_REPORT.md). Pair captures with their environment and date. Use the three default CSVs and [business assumptions](BUSINESS_FINANCIAL_MODEL.md) to explain revenue timing without opening the app. Use the database check output to explain consent boundaries and the [Bujhi baseline](bujhi/04-baseline-validation.md) for the reviewed report. Identify screenshots, recordings, and earlier build evidence explicitly when presenting them.
