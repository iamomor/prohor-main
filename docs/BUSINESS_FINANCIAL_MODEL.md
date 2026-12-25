# PROHOR 36-month financial model

Use the isolated local route `/business-scenario`. All figures are illustrative BDT planning assumptions. The [calculation engine](../src/lib/business/projection.ts) powers the UI, CSV, tests and reported results. Inputs never enter storage or account or clinical APIs. Fractional expected accounts represent cohorts, and currency is rounded only for display/export. Opening balances are zero and there is no tax, financing, capital expenditure, settlement lag or bad debt beyond the modeled assumptions. This is a simplified service allocation for planning.

## Assumptions

The scenario editor and CSV include every assumption. Conservative/base/optimistic monthly acquisitions are 120/300/650 mothers and 9/24/50 eligible doctors. Mother conversions are 4%/8%/14%, doctor conversions 7%/15%/24%, Mother Plus churn 12%/7%/5%, and Doctor Pro churn 9%/5%/3%. Prepaid renewal is 18%/35%/50%, gift acceptance 45%/70%/85%, refunds 6%/3%/3% and processing 4%/3%/3%. Shared opening cohorts are 500 active mothers and 35 eligible doctors, all Free. Mother Plus receives the remaining mix after 25% Care Pass and 15% Motherhood Pass. These assumptions are deliberately illustrative and should not be read as targets or observed demand.

Fixed expenses total BDT 80,000 monthly before acquisition and usage. Personnel includes development and maintenance. Operations includes security, administration, compliance and support baseline. Variable account costs proxy for database, storage, maps, messaging and support, with AI/OCR priced separately per active account. These are assumptions, not vendor invoices. Marginal acquisition costs use new accounts multiplied by the configured BDT per acquisition. No consultant/provider gross fees are booked as PROHOR revenue.

## Cohorts and accounting

- New paid conversions equal new acquisitions times the segment conversion rate, plus the surviving opening Free cohort in month one. The model applies Free attrition to opening Free accounts each month. Customers leaving billed or prepaid cohorts are assumed to leave the active pool. It does not reconvert existing Free users after month one or model reactivation.
- Subscription churn applies before the month’s bill. Mother Plus and Doctor Pro recognize monthly receipts after assumed bill credits. Credits reduce receipts and revenue without cancelling service for that month. Therefore billed accounts may include credited subscriptions, and credited accounts still incur service costs.
- Prepaid cohorts receive a full six- or twelve-month term. Renewal is modeled only at expiry, with a separate renewal rate. Immediate prepaid refunds reduce cohort starts and revenue. Allocate the remaining cash evenly over service months. Monthly equivalents are 149, 799/6 and 1499/12 for the three maternal plans. Weighted equivalent is the sum of plan mixes times their equivalents.
- Gift quantities represent future independently funded orders. Cash occurs in the order month, and accepted recipients start the next month. At that boundary, the model refunds all unaccepted gifts and the configured refunded share of otherwise accepted gifts. Fees are modeled on gross original receipts and assumed unrecovered, with FX cost only on gift receipts. Accepted recipients are incremental to the direct cohorts and do not renew here. This is an explicit non-overlap assumption that requires validation. Proposals yield no actual cash or revenue.
- Gross receipts include recurring bills, prepaid sales and renewals, and hypothetical gift orders. Net receipts subtract refunds. Recognized revenue is net subscription revenue plus the active prepaid and gift service allocation. Deferred revenue is cumulative net receipts less cumulative recognized revenue. MRR is net recurring Mother Plus and Doctor Pro billing only. The annualized recurring run rate is year-end MRR times 12 and differs from earned revenue for the year.
- Operating result subtracts fixed, acquisition, variable service, processing, FX and subsidy costs from recognized revenue. Cash flow replaces recognized revenue with net receipts. Annual results sum the 12 constituent months and carry period-end deferred cash and cash balance.

## Unit economics and sustainability

Month-level revenue per billed account uses each segment’s recognized revenue divided by billed subscribers. Revenue per active account includes both free and commercial accounts. Contribution deducts all variable service costs, processing, FX and subsidy costs, before fixed expense and acquisition. The segment contribution proxy uses recognized revenue per billed account less segment service and AI/OCR costs, a catalog-based processing estimate and the maternal subsidy where applicable. It excludes shared Free-account overhead, which remains in the monthly operating calculation.

Acquisition per new registration and cost per new paid conversion are different. Paid CAC divides monthly acquisition expense by new-account conversions from the same acquisition volume. Opening cohort conversions and sponsor orders are excluded. Mother LTV sums twelve months of expected contribution using monthly subscription survival and prepaid renewal at actual term boundaries. Doctor LTV divides monthly contribution by assumed churn. Invalid denominators and zero-churn recurring LTV display as unavailable. Negative margin can render payback unavailable. None of these modeled ratios validates pricing or lifetime retention.

Care Benefits uses the existing illustrative BDT 500 fee, BDT 25 membership maximum and BDT 25 invitation maximum. BDT 450 illustrates the remaining mother payment if both apply. Modeled subsidy equals eligible maternal paid and sponsored accounts times participation times subsidized visits times the lesser of the average assumed subsidy and the weighted cap. The cap is BDT 25 plus BDT 25 times invitation eligibility share. The full-participation exposure uses the same frequency and the policy cap. It is a scenario exposure, not a patient benefit or a promised limit. Verify actual funding, redemption eligibility, medical-need safeguards, abuse controls and settlement independently.

Operating break-even is the first nonnegative monthly result. Sustained break-even is the first month of the final uninterrupted nonnegative sequence through month 36. Cash break-even is the first nonnegative cumulative cash month. A scenario can reach one before another. A theoretical paid volume threshold can be misleading when blended contribution is nonpositive, so the UI uses the projected monthly results. Edit conversion, acquisition, churn, refunds, AI/OCR, overhead, fees, participation, average subsidy, or acceptance and compare with the original preset. Conversion and retention dominate recurring revenue, while acceptance and prepaid mix affect timing and deferred balances. A sensitivity is a model comparison rather than empirical causality.

## Scenario results

Rounded whole BDT from the default 36-month run. Year 3 recognized revenue sums months 25–36.

| Scenario | Year 1 recognized | Year 2 recognized | Year 3 recognized | Month 36 cumulative cash | Operating / sustained / cash break-even |
| --- | ---: | ---: | ---: | ---: | --- |
| Conservative | 90,131 | 113,443 | 119,302 | −3,352,649 | None in 36 months |
| Base | 462,072 | 816,261 | 964,166 | −2,257,288 | None in 36 months |
| Optimistic | 1,597,878 | 3,288,731 | 4,211,503 | 2,385,188 | 9 / 9 / 13 |

At month 36, the base case has about BDT 85,619 deferred and a monthly operating loss of BDT 55,310. Its estimated subsidy expense is BDT 2,617 against full-participation exposure of BDT 10,468 at the selected frequency and mix. Optimistic outcomes require inputs that are unvalidated.

Run `node --test tests/unit/business-projection.test.mjs` for independently specified cash, revenue, churn, renewal, gift, subsidy and boundary fixtures. CSV includes all 36 periods, inputs, BDT currency, scenario, hypothetical status, channel breakdown, costs, cash and result. Blank cells represent undefined metrics.
