# irs-taxpayer-mcp Roadmap

_Last updated: 2026-12-31._

## Current Baseline

Version 1.6.1 is a privacy-first deterministic TY2024 through TY2026 estimation and planning engine with 45 MCP tools plus direct no-model local onboarding. It is not tax preparation or filing software.

### P0 accuracy and transport work completed

- Corrected TY2024 and TY2025 EITC parameters using IRS Revenue Procedures 2023-34 and 2024-40.
- Corrected unused standard-deduction allocation for capital gains, the QBI taxable-income limit, and nonrefundable CTC ordering.
- Added qualified-dividend treatment and preserved refundable EITC in full-report refund estimates.
- Corrected Social Security wage-base selection by tax year.
- Added TY2026 brackets, deductions, capital-gains thresholds, CTC, EITC, AMT, SALT, and Social Security data from official IRS and SSA sources.
- Modeled AMT 28% thresholds separately for MFS and other filing statuses.
- Improved MFJ versus MFS dependent allocation and mandatory itemization behavior.
- Corrected OBBB tips, overtime, senior, and auto-loan phase-outs using the applicable IRC sections.
- Removed unsafe graduated-state top-rate fallback calculations. Unsupported state paths now fail closed.
- Replaced the ambiguous state income input with an explicit pre-deduction contract and a deprecated compatibility alias.
- Added exact-year state calculation profiles and required every numeric state call to select a supported tax year.
- Added California TY2024 married brackets. Other graduated married paths remain unsupported unless explicit brackets are present.
- Replaced shared legacy SSE with stateless Streamable HTTP while retaining stdio.
- Restricted HTTP to loopback hosts, added exact Origin allowlists, and enabled SDK Host validation.
- Pinned direct runtime and development dependencies to exact versions.
- Added `generate_tax_plan` with domain structured results, local engine guarantees, assumptions, official sources, a calculation trace, and explicit unsupported boundaries.
- Added strict versioned TaxpayerFacts JSON, guided local intake, validation, and direct no-model planning commands.
- Added separate CTC and EITC child facts plus fail-closed retirement, QBI, state, and annual-source requirements.
- Added an executable filing-engine investment gate and privacy-safe opt-in feedback intake.
- Added tag-driven OIDC releases for npm, GitHub Releases, and the MCP Registry.
- Expanded the suite to 315 tests, including IRS numeric regressions, real structured planner contracts, direct local intake/import, privacy boundaries, capital-loss carryovers, filing investment gates, release metadata gates, npm 11/12 pack compatibility, monthly dashboard aggregation, AMT preferential-rate coverage, and Streamable HTTP MCP initialization.

## Supported Today

### Federal estimates

- Seven ordinary income-tax brackets across four federal filing statuses.
- Preferential long-term capital-gain rates and qualified-dividend handling in supported tools.
- Self-employment tax, NIIT, Additional Medicare Tax, simplified AMT, and simplified QBI.
- CTC, EITC, standard versus itemized deductions, quarterly estimates, and W-4 planning.
- TY2025 OBBB deductions with modeled eligibility and phase-outs.

### State estimates

- Reference metadata for all 50 states and DC.
- Exact-year no-broad-income-tax profiles for applicable TY2024 through TY2026 paths, plus Washington TY2026 (wages untaxed; long-term gains above $278,000 fail closed).
- TY2026 profiles declare how they treat federally taxable Social Security and retirement distributions; undeclared treatments fail closed.
- Audited California TY2024 single and married brackets from official FTB schedules.
- Unsupported state-year and filing-status combinations return an error.

### Explicit boundary

The project does not currently generate, sign, or transmit a tax return. It does not determine filing eligibility, implement every Form 1040 line or schedule, validate every dependency rule, or transmit MeF data.

## Filing-Engine Investment Gate

Filing-grade federal work, state filing plugins, and MeF investment remain blocked until `scripts/evaluate-filing-gate.mjs` returns `READY` from reviewed aggregate evidence.

- [x] Require five unique explicit paid-demand signals.
- [x] Require three completed discovery interviews using synthetic or generalized facts.
- [x] Require one committed CPA, Enrolled Agent, tax attorney, or tax software validation partner.
- [x] Require two FTE of committed engineering capacity.
- [x] Require a named owner for annual tax data, tests, security, and support readiness.
- [x] Collect evidence through opt-in GitHub feedback with no taxpayer PII or telemetry.

Current decision: `BLOCKED`. No qualifying evidence has been counted yet.

## Phase 1: Federal Return Domain Model

- [ ] Introduce a versioned federal return domain model with explicit Form 1040 line mappings.
- [ ] Separate source documents, tax elections, derived values, worksheets, and final form outputs.
- [ ] Add taxpayer, spouse, dependent, residency, age, and filing-status eligibility validation.
- [ ] Model refundable and nonrefundable credits independently, including ACTC ordering and limits.
- [x] Implement planning-grade short-term and long-term capital-loss netting, annual limits, and carryovers.
- [x] Implement Publication 915 Social Security benefit taxation with explicit MFS living-arrangement facts.
- [x] Model gross and taxable 1099-R distributions plus user-supplied early-distribution penalty bases.
- [x] Add Form 8863 AOTC and Lifetime Learning Credit calculations with MAGI phase-outs and refundable-credit ordering.
- [ ] Implement qualified-dividend and capital-gain tax worksheets as first-class deterministic calculators.
- [x] Implement planning-grade QBI thresholds, SSTB phase-outs, wage limits, and qualified-property limits.
- [x] Implement AMT preferential-rate treatment for qualified dividends and net capital gains, with explicit limits for unmodeled Form 6251 preference items.
- [ ] Reject every unsupported federal election or schedule with a typed error.

## TY2026 Season Readiness (planned)

Plan and evidence: [docs/TY2026_READINESS_PLAN.md](docs/TY2026_READINESS_PLAN.md). Audit on 2026-10-30 found TY2026 federal tables correct but the season not yet ready.

- [x] Fix AMT exemption phase-out rate: 50% from TY2026 under OBBB. Also added the Form 6251 standard deduction add-back.
- [x] Cap the EITC phase-in credit by the AGI-based phase-out (IRC 32(a)(2)).
- [x] Add TY2026 retirement and HSA contribution limits.
- [x] Model the TY2026 non-itemizer charitable deduction and the 0.5% of AGI itemized charitable floor.
- [x] Model the TY2026 IRC 68 2/37 itemized deduction limit.
- [x] Calculate the Child and Dependent Care Credit, including the TY2026 OBBB schedule.
- [🔄] Add TY2026 numeric profiles: CA, GA, IL, IN, KS, KY, MA, MI, MN, MS, NC, ND, NE, NJ, NY, OH, PA, RI, VA, and WA done (NY with all recapture worksheets); remaining states pending official TY2026 sources.
- [x] Add a TY2026 Premium Tax Credit estimate (Form 8962 annual method).
- [x] Separate TY2025 and TY2026 law changes with primary-source citations in `what_changed_between_tax_years`.
- [x] Use the 2026 Form W-4 Step 3 child amount ($2,200).
- [x] Validate 50 golden TY2026 scenarios and run a differential test against an independent engine. 53 synthetic scenarios match PSL Tax-Calculator 6.8.5 (exact mode, credit take-up disabled) within $1; 50 golden worksheet cases also match within $1 in CI.
- [x] Add Schedule 1-A (tips, overtime, vehicle loan interest, senior) to the federal calculation.
- [x] Add the TY2026 $400 minimum QBI deduction.
- [x] Fix AMT Form 6251 Part III capital-gain stacking and line 40 cap.
- [x] Year-key the student loan interest phase-out and Saver's Credit AGI limits.
- [x] Clear production dependency advisories (MCP SDK 1.32.2, zod 4.6.7).
- [x] Release 1.2.0 to npm and the MCP Registry.
- [x] 2026-11-19 review fixes: per-spouse Social Security wage base for SE tax and FICA, Schedule C QBI adjustments, Uniform Lifetime RMD table and SECURE 2.0 start age, Schedule SE $400 floor.
- [x] State Social Security and retirement-income treatment from state sources (12 states subtract Social Security; IL subtracts retirement distributions), fail closed elsewhere.
- [x] California TY2026 exemption credit with the AGI phase-out (2025 thresholds as a lower bound until the 2026 Form 540 instructions).
- [x] Apply the Form 1040 Tax Table below $100,000 taxable income, checked row by row against the official table (`scripts/sources/check_tax_table.py`; all 2,062 rows of the 2025 and 2026 tables match, 2026 checked on 2026-12-10).
- [x] Declare Social Security treatment for KS, MS, and NE and retirement-distribution treatment for IN, KS, KY, MS, NC, NE, OH, PA, and VA from state sources.
- [ ] Model the remaining state retirement rules: GA (age 62 and 65 exclusions), MI (birth-year tiers), NJ and MA (IRA basis and the NJ exclusion), MN, ND, and RI (Social Security and retirement), and a per-spouse split for the KY joint exclusion.

## Phase 2: Forms and Schedules

- [ ] Produce deterministic internal representations for Form 1040 and required schedules.
- [ ] Add Schedule 1, Schedule 2, Schedule 3, Schedule A, Schedule B, Schedule C, Schedule D, Schedule E, Schedule SE, and Form 8949 support.
- [ ] Add education, retirement, HSA, foreign-tax, energy, adoption, and dependent-care forms as separate modules.
- [ ] Add source-document reconciliation for W-2 and supported 1099 forms.
- [ ] Add carryforward persistence as an explicit opt-in local data model.
- [ ] Add line-level citations and calculation traces for every generated value.

## Phase 3: State Coverage

- [ ] Add official filing-status-specific brackets for every graduated-tax jurisdiction.
- [ ] Add separate HoH, MFS, and qualifying-surviving-spouse paths where applicable.
- [ ] Add part-year resident and nonresident allocation models.
- [ ] Add local income taxes only where official jurisdiction data and allocation rules are modeled.
- [x] Version numeric state calculation profiles by tax year and source publication.
- [ ] Keep unsupported paths fail closed throughout expansion.

## Phase 4: Filing-Grade Verification

- [ ] Build IRS publication and worksheet fixtures for every supported path.
- [ ] Add golden returns that reconcile every form line and worksheet intermediate.
- [🔄] Add differential checks against independent tax engines using non-sensitive synthetic cases. Federal check against PSL Tax-Calculator lives in `scripts/differential/`. TY2026 state results are checked against 2,186 independently worked cases in `scripts/golden/state_worksheet_ty2026.py`; no third-party state engine has been compared yet.
- [ ] Add invariant, boundary, and rounding tests for all thresholds and phase-outs.
- [ ] Publish a support matrix that identifies each implemented form, schedule, election, and known exclusion.
- [ ] Require source citations and reviewer approval for every annual tax-data update.
- [ ] Add reproducible release attestations for code, data, tests, and package contents.

## Phase 5: Optional Filing and MeF

This phase begins only after the filing-grade verification gates are met.

- [ ] Evaluate IRS MeF Assurance Testing System requirements and enrollment timelines.
- [ ] Choose between direct authorized-transmitter operation and integration with an authorized provider.
- [ ] Add IRS schema generation and validation without allowing an LLM to calculate or mutate tax values.
- [ ] Add encryption, authentication, consent, retention, audit logging, incident response, and privacy controls for PII.
- [ ] Complete legal, security, operational, and taxpayer-support readiness reviews before accepting filing data.

## Engineering Quality Gates

- [x] TypeScript strict mode.
- [x] Exact direct dependency versions.
- [x] Stdio MCP smoke coverage.
- [x] All 45 tools use `registerTool` with annotations, output schemas, and structured content.
- [x] Tool contract snapshot and stable agent evaluation suite.
- [x] Tag-driven release workflow with OIDC, exact-tarball smoke, and idempotent retry checks.
- [x] Monthly privacy-safe feedback and filing-gate dashboard with manual rerun support.
- [x] Strict local TaxpayerFacts intake/import and direct no-model planning path.
- [x] Server instructions that require collecting every fact before one complete calculation, with `generate_tax_plan` taking ISO, blindness, medical, and mortgage facts directly.
- [ ] `generate_tax_plan` facts for net investment income from rents, royalties, and passive activities, and state and local taxes before the SALT cap.
- [x] Configure the npm Trusted Publisher and verify OIDC publishing on a release tag.
- [x] Stateless Streamable HTTP with loopback and Origin protections.
- [x] IRS numeric regression tests for high-impact P0 defects.
- [x] Zero known production dependency vulnerabilities at release time.
- [ ] Published support matrix generated from code-owned capability metadata.
- [ ] Independent calculation review for each newly supported tax form.
- [x] ESLint with typescript-eslint, type-checked tests, and v8 coverage floors in CI.
- [x] Typed `structuredContent.data` for `calculate_federal_tax`, `calculate_total_tax`, and `estimate_state_tax`.

## Known Limitations

- TY2024 through TY2026 federal data are modeled from annual IRS and SSA sources.
- QBI and AMT are planning approximations for unsupported high-complexity paths.
- TY2026 state profiles model HoH and MFS rules; TY2024 and TY2025 state profiles still apply single amounts to those statuses.
- Local, part-year, nonresident, community-property, and multi-state allocation rules are incomplete.
- Credit screening data is broader than the set of credits calculated end to end.
- Retirement, relocation, audit-risk, and multi-year tools are planning aids, not return calculations.
- Refund estimates include only supplied payments and explicitly modeled refundable credits.

## Release History

| Version | Date | Summary |
| ------- | ---- | ------- |
| 0.1.0 | 2026-02-17 | Initial 17 tools and TY2024/TY2025 federal estimates. |
| 0.2.0 | 2026-02-17 | NIIT, Additional Medicare Tax, QBI, CI, and npm release. |
| 0.3.0 | 2026-02-20 | AMT, EITC, OBBB data, and legacy SSE. |
| 0.5.0 | 2026-02-21 | Reports, planning tools, OBBB tools, and expanded integration tests. |
| 0.5.2 | 2026-02-23 | W-2 and self-employment wage-base coordination fix. |
| 0.6.0 | 2026-09-04 | Planning-grade P0/P1 corrections, 43 modern MCP contracts, Streamable HTTP, and npm release. |
| 1.0.0 | 2026-09-04 | Privacy-first structured local planner, filing investment gate, and OIDC release automation. |
| 1.0.1 | 2026-09-04 | First public 1.x release with npm 12-compatible OIDC automation. |
| 1.0.2 | 2026-09-07 | Monthly feedback dashboard, AMT guidance correction, and independent TY2026/AMT regressions. |
| 1.1.0 | 2026-09-18 | Direct no-model TaxpayerFacts onboarding, strict local JSON import, shared deterministic planner service, and corrected privacy boundaries. |
| 1.2.0 | 2026-11-01 | TY2026 readiness: AMT and EITC fixes, TY2026 limits and charitable rules, dependent care credit, Schedule 1-A in the engine, Premium Tax Credit tool, CA/MA/IL/PA/NC TY2026 profiles, law change registry, zero dependency advisories. |
| 1.2.1 | 2026-11-01 | SALT add-back for AMT across report, health check, mortgage, and planner tools; TY2026 inputs and charitable floor in the full report; PTC Alaska and Hawaii; MI and IN TY2026 profiles. |
| 1.2.2 | 2026-11-01 | Paycheck projection counts CTC and Schedule 1-A; scenario simulator takes TY2026 facts and the SALT AMT add-back; Kentucky TY2026 profile; 53 differential scenarios. |
| 1.2.3 | 2026-11-03 | Capital-gains optimizer nets losses against taxed gains first and warns about wasted losses; MFS $1,500 loss limit; SHA-pinned Node 24 CI; README rewrite. |
| 1.2.4 | 2026-11-03 | Additional Medicare Tax on SE net earnings; 50 golden worksheet cases in CI; GA, OH, VA, NJ TY2026 profiles; PTC monthly allocation and exceptions. |
| 1.2.5 | 2026-11-06 | TY2026 state profiles for KS, MN, MS, ND, NE, RI; North Dakota runs on federal taxable income; landing page and localized READMEs. |
| 1.2.6 | 2026-11-08 | Head of household and married filing separately state rules for every TY2026 profile; tools pass the real filing status to the state calculator. |
| 1.2.7 | 2026-11-16 | 1,160 TY2026 state golden cases in CI; official-source checker for state constants; @hono/node-server 2.1.8. |
| 1.3.0 | 2026-11-23 | Per-spouse Social Security wage base, Schedule C QBI, Uniform Lifetime RMDs, Form 1040 Tax Table, state Social Security and retirement treatment, WA profile, CA exemption credit, typed structured output, lint and coverage in CI. |
| 1.3.1 | 2026-12-10 | cross-spawn 7.1.2 for Windows injection advisories; official 2026 Tax Table verified (2,062 of 2,062 rows). |
| 1.4.0 | 2026-12-23 | New York TY2026 profile (IT-2105-I 2026 rates, household credit, Social Security subtraction; AGI above $107,650 fails closed); 212 NY golden cases; source checker reports blocked fetches. |
| 1.5.0 | 2026-12-28 | NY tax benefit recapture (first worksheet per status, NYAGI above $25,000,000); server instructions to collect every fact before one calculation; planner takes ISO spread, blindness, medical, and mortgage facts; every NY schedule and credit row checked against DTF; 20-minute npm wait. |
| 1.6.0 | 2026-12-30 | Strict tool inputs (unknown arguments return an error); NY recapture worksheets 2 to 16, dependents, and earned income credit; state ISO treatment; age 65, blind, and dependent rules for 12 states; fixes from the 1.5.0 review. |
| 1.6.1 | 2026-12-31 | Fixes for Kansas head of household exemption, New Jersey no-tax threshold, and Minnesota 2026 thresholds; state EITCs (NJ, VA, IL, PA), senior and dependent rules for OH, IN, KS, MN, NE, MI, VA, MS, and IL. |
