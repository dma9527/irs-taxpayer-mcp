# Local Tax Planner 1.0 Contract

`generate_tax_plan` is the flagship workflow for deterministic tax estimation and planning. It combines supported federal calculations, employee FICA, optional exact-year state estimates, payments, assumptions, source provenance, and a calculation trace in one read-only MCP call.

## Execution modes

| Mode | Data path | `privacy.modelInvoked` |
| --- | --- | --- |
| Direct local CLI | Local JSON or guided terminal intake calls the deterministic engine directly | `false` |
| MCP adapter | The MCP host supplies structured tool arguments; the host's model provider may process those facts | `true` |

The direct local commands are:

```bash
irs-taxpayer-mcp intake --output taxpayer-facts.json
irs-taxpayer-mcp validate --facts taxpayer-facts.json
irs-taxpayer-mcp plan --facts taxpayer-facts.json
```

## Trust contract

- The deterministic calculation engine makes no runtime network requests.
- Direct local commands do not connect to MCP or invoke a model.
- The MCP server sends and stores no taxpayer data, but the selected MCP host may send prompts and tool arguments to its model provider.
- The engine emits no telemetry or analytics.
- The LLM never performs or mutates tax calculations.
- Unsupported tax years, state profiles, and required worksheet facts return typed errors.

## Local TaxpayerFacts files

Local import files require `schemaVersion: "1.0"` and the same calculation fields used by `generate_tax_plan`. Objects are strict at every level. Unknown identity fields, including names, SSNs, addresses, employer IDs, and account numbers, are rejected instead of ignored.

Files are limited to 1 MiB and symbolic links are rejected. Newly generated files use mode `0600` on POSIX; Windows relies on the current user's filesystem permissions. Validation reports field paths and rules without printing supplied amounts or identity values.

## Input groups

| Group | Purpose |
| --- | --- |
| `income` | W-2, self-employment, investment, Social Security, retirement, and other annual income facts, plus the AMT-only ISO exercise spread. |
| `deductions` | Above-the-line adjustments, medical expenses before the 7.5% of AGI floor, deductible mortgage interest, and other itemized deductions after the SALT cap. |
| `family` | Separate CTC, ODC, and EITC dependent counts, required Schedule 8812 facts, and age and blindness for the additional standard deduction. |
| `education` | AOTC and Lifetime Learning Credit planning facts. |
| `business` | QBI, SSTB, W-2 wage, and qualified-property limitation facts. |
| `payments` | Federal withholding, state withholding, and estimated payments. |
| `stateCode` | Optional exact-year supported state estimate. |
| `stateAdditions` | Optional state-specific additions to federal AGI (for example New York 414(h) contributions). |

The planner reduces medical expenses by 7.5% of AGI and adds them and mortgage interest to `deductions.itemized`, so do not include either in that total. Spouse blindness is accepted only for married filing jointly.

Qualified dividends must be included in ordinary dividends. Gross and taxable retirement distributions must both be supplied. QBI planning requires SSTB status, W-2 wages, and qualified-property basis, including verified zero values.

## Structured output

The `plan` object includes:

- `contractVersion`: Stable planner contract version `1.0`.
- `privacy`: Machine-readable local engine guarantees plus `modelInvoked`, which is `false` for direct CLI and conservatively `true` for MCP calls.
- `facts`: Separate supplied cash income, normalized tax gross income, earned income, and EITC investment income.
- `results`: AGI, taxable income, federal components, refundable credits, FICA, state estimate, total tax, balances, and quarterly planning amount.
- `assumptions`: Facts the caller must have already verified.
- `warnings`: Calculation limitations that apply to this result.
- `unsupportedBoundaries`: Cases the planner intentionally does not handle.
- `sources`: Annual IRS and supported state provenance.
- `calculationTrace`: Ordered deterministic intermediate amounts.

Human-readable text is returned alongside the structured object for clients that do not consume structured content.

## Unsupported boundaries

The planner does not:

- Prepare, sign, or transmit a tax return.
- Determine facts that were not explicitly supplied by the caller.
- Model every Form 1040 line, election, worksheet, schedule, or carryforward.
- Model local, part-year, nonresident, community-property, or multi-state allocation rules.
- Reuse state profiles across tax years.
- Store taxpayer scenarios automatically. Direct intake writes only to an explicit user-selected local output file.

See `docs/FEEDBACK_AND_FILING_GATE.md` for the evidence required before investment in filing-grade behavior.
