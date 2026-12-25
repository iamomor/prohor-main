# Gift of Care sponsorship roadmap

Gift of Care lets family, friends, and other supporters plan a proposed PROHOR membership sponsorship from Bangladesh or abroad. The public planner uses the existing mother-premium catalog and keeps optional display names, relationship and a short message in the current page. The sponsor decides whether to share the downloaded or copied plain-text proposal. There is no recipient account lookup, message delivery, eligibility decision, or change to a membership. Sponsorship confers no clinical or caregiver access. An independent Bondhon consent process remains necessary for any authorized sharing.

## Available in the planner

| Proposed package | Commercial term | Proposed BDT cost | Savings versus the same number of Mother Plus monthly payments |
| --- | --- | ---: | ---: |
| Mother Plus | One month | 149 | — |
| Care Pass | Six months, upfront | 799 | 95 |
| Motherhood Pass | Twelve months, upfront | 1,499 | 289 |

The UI reads prices and duration from the membership catalog. The prepaid comparisons use the catalog calculation. Each proposal clearly states that it is illustrative, unfunded, and non-redeemable. Commercial terms are separate from the existing 24-hour demos, and the proposed gift duration is fixed. The Care Benefits calculator is a separate simulation. Actual consultation subsidies require their own funding, eligibility and settlement policy.

## Proposed funded lifecycle

1. Validate the commercial policies, merchant eligibility and settlement model. Keep the authoritative product, currency, price and commercial duration on the server.
2. After an explicit sponsor action, create checkout on the server with an approved provider. Use a hosted payment surface appropriate to the validated operating model. Show payment status only from trustworthy server evidence.
3. Verify provider event signatures and freshness with the provider’s supported verification process. Deduplicate delivery and reconcile amount, currency, order and final status. Treat browser return URLs as navigation, not payment confirmation.
4. Issue one funded gift only after verified funding. Maintain distinct payment, gift and entitlement state so payment retries cannot issue multiple gifts. Make the recipient claim private and avoid putting recipient details into payment or operational logs.
5. Require an authenticated, eligible recipient and explicit acceptance. Validate payment, gift and recipient state on the server at claim time. Claim and activate atomically with a unique fulfillment operation. A gift claim never supplies a sponsor with patient access or verification privileges.
6. Define and enforce expiry, cancellations, refunds, disputes and unclaimed gift handling. Reconcile provider settlements, refunds and chargebacks against gift issuance and entitlement fulfillment. Keep a finance audit trail without clinical data.

These steps describe future architecture. There is no funded gift, checkout, claim, ledger or payment handler in Task 10.

## Recipient and exception decisions

Approve eligibility, notices and scheduled activation before implementation. Preserve the recipient’s current entitlements and avoid double billing while conflicts are reviewed.

| Scenario | Candidate policy for approval |
| --- | --- |
| Mother Free | Offer explicit acceptance with the proposed start and end dates. |
| Active authorized demo | Preserve demo access and its original expiry. Decide whether a gift may be scheduled afterward. |
| Active paid membership | Disclose the overlap and coordinate billing and renewal with the recipient’s approval. Hold fulfillment while the overlap is unresolved. |
| Another unclaimed funded gift | Let the recipient choose which gift to accept. Define queueing, return and expiry policy before accepting a second gift. |
| Recipient declines | Keep the recipient’s account unchanged and apply the approved return or refund policy. |
| No account or incompatible role | Allow a private invitation to the ordinary account flow. Recheck eligibility after sign-in and let the recipient decline. Do not infer pregnancy or create a role. |
| Sponsor cancellation | Define the cutoff, fees and notification rules for unclaimed and accepted gifts. |
| Refund or dispute | Freeze unfulfilled claims where policy permits, reconcile the funds, and apply approved rules to any already active term. Preserve essential care and clinical permissions. |
| Expired unclaimed gift | Define reminder limits, the hold period, refund or credit treatment if permitted, and data retention. |

## International readiness and reconciliation

BDT is the sole proposal currency. Validate merchant eligibility in Bangladesh, international card acceptance, eligible regions, settlement currencies and FX disclosure, provider fees, tax, consumer protection, refunds, chargeback liability, cross-border restrictions and data protection with qualified advisers and the selected provider. Confirm data retention and deletion policy before collecting sponsor or recipient details. Define finance reporting for gross receipts, fees, refunds, chargebacks, outstanding unclaimed gifts and fulfilled terms. Determine when revenue is recognized with the accounting team, especially for prepaid terms and unsettled or refundable payments. Membership sponsorship is the product under consideration.

Gross sponsorship receipts are the sum of funded gift quantities times applicable commercial prices. Illustrative assumptions only:

| Package | Hypothetical quantity | Gross BDT receipts |
| --- | ---: | ---: |
| Mother Plus at BDT 149 | 20 | 2,980 |
| Care Pass at BDT 799 | 30 | 23,970 |
| Motherhood Pass at BDT 1,499 | 50 | 74,950 |
| Total | 100 | 101,900 |

Treat prepaid receipts separately from monthly recurring revenue. A sponsored membership counts once. Fees, refunds, costs and accounting adjustments are outside the gross illustration. This example represents neither adoption nor a profit forecast. Task 11 owns validated financial modeling.

## Acquisition evidence

Use synthetic proposals for a demonstration. No analytics are emitted by the planner. If measurement is approved later, record only the minimal event and plan identifier where needed, with individual privacy and retention review. Exclude names, relationships, messages, medical data, claim secrets and payment credentials.

| Stage | Meaning |
| --- | --- |
| Planner opened | Public planner viewed |
| Plan selected | User chooses a mother-premium plan for exploration |
| Proposal generated | User submits valid preview inputs locally |
| Proposal copied or downloaded | Browser reports successful clipboard copy or starts a download |
| Future checkout initiated | Server creates an approved checkout session |
| Future payment verified | Server confirms funding from authorized payment evidence |
| Future gift accepted | Eligible recipient explicitly accepts |
| Future entitlement activated | Exactly one entitlement is fulfilled for the accepted gift |

## Demonstration and deployment

Open the existing Plans section while signed out and choose **Explore Gift of Care**. Compare the one-, six-, and twelve-month proposals in BDT. Add synthetic names and a short message, create the proposal, then copy or download the same disclosure-bearing text. Edit or reset the proposal. Sign in with a synthetic mother or doctor to show the same planner entry and confirm that the selected proposal leaves actual membership unchanged.

Task 10 requires no migration. Prior Tasks 04, 06, 07 and 09 migrations and the hosted migration ledger remain subject to authorized rollout and reconciliation. Real hosted sessions and complete hosted verification remain separate from the local fixture tests.
