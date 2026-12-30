/**
 * MCP tools for state income tax lookup and estimation.
 */

import { z } from "zod";
import { type McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { registerTaxTool, StateTaxDataSchema, toStateTaxData } from "./shared.js";
import {
  STATE_TAX_CALCULATION_DATA,
  STATE_TAX_DATA,
  getStateInfo,
  getNoIncomeTaxStates,
  type StateTaxType,
} from "../data/state-taxes.js";
import {
  calculateStateTax,
  UnsupportedStateTaxCalculationError,
} from "../calculators/state-tax-calculator.js";
import { ERRORS } from "./error-handler.js";

export function registerStateTaxTools(server: McpServer): void {
  registerTaxTool(server,
    "get_state_tax_info",
    "Get state income tax information — rates, brackets, and key details for any US state.",
    {
      stateCode: z.string().length(2).describe("Two-letter state code (e.g., 'CA', 'TX', 'NY')"),
    },
    async ({ stateCode }) => {
      const state = getStateInfo(stateCode);
      if (!state) {
        const codes = Object.keys(STATE_TAX_DATA).sort().join(", ");
        return ERRORS.invalidState(stateCode, codes);
      }

      const calculationYears = Object.entries(STATE_TAX_CALCULATION_DATA)
        .filter(([, profiles]) => profiles[state.code] !== undefined)
        .map(([year]) => year)
        .join(", ");

      const lines = [
        `## ${state.name} (${state.code}) — State Income Tax`,
        "",
        `**Numeric Calculation Years**: ${calculationYears || "None"}`,
        `**Tax Type**: ${state.taxType === "none" ? "No Income Tax 🎉" : state.taxType === "flat" ? "Flat Rate" : "Graduated Brackets"}`,
        state.taxType !== "none" ? `**Top Marginal Rate**: ${(state.topRate * 100).toFixed(2)}%` : "",
      ];

      if (state.brackets && state.brackets.length > 0) {
        lines.push(
          "",
          `| Rate | Income Range (Single) |`,
          `|------|----------------------|`,
          ...state.brackets.map((b) => {
            const max = b.max !== null ? `$${b.max.toLocaleString()}` : "and above";
            return `| ${(b.rate * 100).toFixed(2)}% | $${b.min.toLocaleString()} — ${max} |`;
          })
        );
      }

      if (state.standardDeduction) {
        lines.push(
          "",
          `**Standard Deduction**: $${state.standardDeduction.single.toLocaleString()} (single) / $${state.standardDeduction.married.toLocaleString()} (married)`
        );
      }

      if (state.personalExemption) {
        lines.push(
          `**Personal Exemption**: $${state.personalExemption.single.toLocaleString()} (single) / $${state.personalExemption.married.toLocaleString()} (married)`
        );
      }

      if (state.localTaxes) {
        lines.push("", "⚠️ **Local taxes**: This state has additional city/county income taxes");
        if (state.localTaxData && state.localTaxData.length > 0) {
          lines.push(
            "",
            "| Locality | Resident Rate | Non-Resident Rate | Notes |",
            "|----------|-------------|-------------------|-------|",
            ...state.localTaxData.map((lt) => {
              const resRate = `${(lt.rate * 100).toFixed(2)}%`;
              const nonResRate = lt.nonResidentRate ? `${(lt.nonResidentRate * 100).toFixed(2)}%` : "—";
              return `| ${lt.name} | ${resRate} | ${nonResRate} | ${lt.notes ?? ""} |`;
            })
          );
        }
      }

      if (state.notes) {
        lines.push("", `📝 **Note**: ${state.notes}`);
      }

      if (state.saltDeductionOnFederal) {
        lines.push("", "💡 State income taxes paid may be federally deductible, subject to the applicable annual SALT cap.");
      }

      lines.push(
        "",
        "> Reference metadata may span source years. Numeric estimates use only the exact tax-year profiles listed above.",
      );

      return { content: [{ type: "text", text: lines.filter(Boolean).join("\n") }] };
    }
  );

  registerTaxTool(server,
    "estimate_state_tax",
    "Estimate state income tax using an explicit tax-year calculation profile. Unsupported state-year paths fail closed.",
    {
      stateCode: z.string().length(2).describe("Two-letter state code"),
      taxYear: z.number().int().describe("Tax year for the versioned state calculation profile"),
      incomeBeforeStateDeductions: z.number().min(0).optional().describe("State income before the modeled state standard deduction and personal exemption"),
      taxableIncome: z.number().min(0).optional().describe("Deprecated alias for incomeBeforeStateDeductions"),
      filingStatus: z.enum(["single", "married", "married_filing_jointly", "married_filing_separately", "head_of_household"]).optional().describe("Filing status (default: single; married means married filing jointly)"),
      federalTaxableIncome: z.number().min(0).optional().describe("Federal taxable income (Form 1040 line 15); required for states that start from it, such as North Dakota"),
      taxableSocialSecurityBenefits: z.number().min(0).optional().describe("Federally taxable Social Security included in the income above; states that do not exclude it fail closed"),
      taxableRetirementDistributions: z.number().min(0).optional().describe("Taxable retirement distributions included in the income above"),
      earlyRetirementDistributionSubjectToPenalty: z.number().min(0).optional().describe("Part of the taxable retirement distributions subject to the federal 10% early-distribution tax"),
      netLongTermCapitalGain: z.number().min(0).optional().describe("Net long-term capital gain included in the income above (Washington capital gains excise)"),
      dependents: z.number().int().min(0).optional().describe("Dependents claimed on the return; used where the state profile models dependent exemptions (MA, NJ, NY, VA)"),
      age65Count: z.number().int().min(0).max(2).optional().describe("People on the return age 65 or older; used where the state profile models age exemptions (IL, MA, NJ, VA)"),
      blindCount: z.number().int().min(0).max(2).optional().describe("Blind people on the return; used where the state profile models blind exemptions (IL, MA, NJ, VA)"),
      stateAdditions: z.number().min(0).optional().describe("State-specific additions to federal AGI, such as New York 414(h) contributions or other states' municipal bond interest"),
      federalEarnedIncomeCredit: z.number().min(0).optional().describe("Federal earned income credit, for states whose refundable credit is a share of it (New York)"),
    },
    async ({
      stateCode,
      taxYear,
      incomeBeforeStateDeductions,
      taxableIncome,
      filingStatus,
      federalTaxableIncome,
      taxableSocialSecurityBenefits,
      taxableRetirementDistributions,
      earlyRetirementDistributionSubjectToPenalty,
      netLongTermCapitalGain,
      dependents,
      age65Count,
      blindCount,
      stateAdditions,
      federalEarnedIncomeCredit,
    }) => {
      const state = getStateInfo(stateCode);
      if (!state) {
        return ERRORS.invalidState(stateCode);
      }

      const hasExplicitIncome = incomeBeforeStateDeductions !== undefined;
      const hasLegacyIncome = taxableIncome !== undefined;
      if (hasExplicitIncome === hasLegacyIncome) {
        return {
          content: [{
            type: "text",
            text: "Provide exactly one of incomeBeforeStateDeductions or taxableIncome.",
          }],
          isError: true,
        };
      }
      const stateIncome = incomeBeforeStateDeductions ?? taxableIncome;
      if (stateIncome === undefined) {
        return {
          content: [{ type: "text", text: "State income before deductions is required." }],
          isError: true,
        };
      }
      const usedLegacyIncome = !hasExplicitIncome;

      const status = filingStatus ?? "single";
      let result: ReturnType<typeof calculateStateTax>;
      try {
        result = calculateStateTax({
          stateCode,
          taxYear,
          incomeBeforeDeductions: stateIncome,
          filingStatus: status,
          federalTaxableIncome,
          dependents,
          age65Count,
          blindCount,
          stateAdditions,
          federalEarnedIncomeCredit,
          incomeComposition: {
            taxableSocialSecurityBenefits,
            taxableRetirementDistributions,
            earlyRetirementDistributionSubjectToPenalty,
            netLongTermCapitalGain,
          },
        });
      } catch (error: unknown) {
        if (error instanceof UnsupportedStateTaxCalculationError) {
          return {
            content: [{ type: "text", text: error.message }],
            isError: true,
          };
        }
        throw error;
      }

      if (!result) {
        return ERRORS.invalidState(stateCode);
      }

      if (result.taxType === "none") {
        return {
          content: [{
            type: "text",
            text: `## ${state.name} — No State Income Tax 🎉\n\nEstimated state tax: $0\n\n${state.notes ?? ""}${usedLegacyIncome ? "\n\n> ⚠️ taxableIncome is deprecated; use incomeBeforeStateDeductions." : ""}`,
          }],
        };
      }

      const { adjustedIncome, deduction, tax, effectiveRate, refundableCredits } = result;

      const lines = [
        `## ${state.name} — Estimated State Tax`,
        "",
        `| Item | Amount |`,
        `|------|--------|`,
        `| Income Before State Deductions | $${stateIncome.toLocaleString()} |`,
        deduction > 0 ? `| State Deductions | -$${deduction.toLocaleString()} |` : "",
        `| Taxable Income | $${adjustedIncome.toLocaleString()} |`,
        `| **Estimated State Tax** | **$${Math.round(tax).toLocaleString()}** |`,
        `| Effective State Rate | ${(effectiveRate * 100).toFixed(2)}% |`,
        refundableCredits > 0 ? `| Refundable State Credits | -$${refundableCredits.toLocaleString()} |` : "",
        "",
        state.localTaxes ? "⚠️ Does not include local/city income taxes" : "",
        state.notes ? `📝 ${state.notes}` : "",
        usedLegacyIncome ? "> ⚠️ taxableIncome is deprecated; use incomeBeforeStateDeductions." : "",
        "",
        "> This is a simplified estimate. State tax rules vary significantly. Consult a tax professional for accuracy.",
      ].filter(Boolean);

      return { content: [{ type: "text", text: lines.join("\n") }], structuredContent: { data: toStateTaxData(result, taxYear) } };
    },
    { dataSchema: StateTaxDataSchema },
  );

  registerTaxTool(server,
    "compare_state_taxes",
    "Compare state income tax for one tax year only when every requested state has an explicit calculation profile.",
    {
      states: z.array(z.string().length(2)).min(2).max(10).describe("Array of state codes to compare (e.g., ['CA', 'TX', 'WA', 'NY'])"),
      taxYear: z.number().int().describe("Tax year for all versioned state calculation profiles"),
      incomeBeforeStateDeductions: z.number().min(0).optional().describe("Annual income before modeled state deductions"),
      taxableIncome: z.number().min(0).optional().describe("Deprecated alias for incomeBeforeStateDeductions"),
      filingStatus: z.enum(["single", "married", "married_filing_jointly", "married_filing_separately", "head_of_household"]).optional().describe("Filing status (default: single; married means married filing jointly)"),
      federalTaxableIncome: z.number().min(0).optional().describe("Federal taxable income (Form 1040 line 15); required for states that start from it, such as North Dakota"),
      taxableSocialSecurityBenefits: z.number().min(0).optional().describe("Federally taxable Social Security included in the income above; states that do not exclude it fail closed"),
      taxableRetirementDistributions: z.number().min(0).optional().describe("Taxable retirement distributions included in the income above"),
      earlyRetirementDistributionSubjectToPenalty: z.number().min(0).optional().describe("Part of the taxable retirement distributions subject to the federal 10% early-distribution tax"),
      netLongTermCapitalGain: z.number().min(0).optional().describe("Net long-term capital gain included in the income above (Washington capital gains excise)"),
      dependents: z.number().int().min(0).optional().describe("Dependents claimed on the return; used where the state profile models dependent exemptions (MA, NJ, NY, VA)"),
      age65Count: z.number().int().min(0).max(2).optional().describe("People on the return age 65 or older; used where the state profile models age exemptions (IL, MA, NJ, VA)"),
      blindCount: z.number().int().min(0).max(2).optional().describe("Blind people on the return; used where the state profile models blind exemptions (IL, MA, NJ, VA)"),
      stateAdditions: z.number().min(0).optional().describe("State-specific additions to federal AGI, such as New York 414(h) contributions or other states' municipal bond interest"),
      federalEarnedIncomeCredit: z.number().min(0).optional().describe("Federal earned income credit, for states whose refundable credit is a share of it (New York)"),
    },
    async ({
      states,
      taxYear,
      incomeBeforeStateDeductions,
      taxableIncome,
      filingStatus,
      federalTaxableIncome,
      taxableSocialSecurityBenefits,
      taxableRetirementDistributions,
      earlyRetirementDistributionSubjectToPenalty,
      netLongTermCapitalGain,
      dependents,
      age65Count,
      blindCount,
      stateAdditions,
      federalEarnedIncomeCredit,
    }) => {
      const hasExplicitIncome = incomeBeforeStateDeductions !== undefined;
      const hasLegacyIncome = taxableIncome !== undefined;
      if (hasExplicitIncome === hasLegacyIncome) {
        return {
          content: [{
            type: "text",
            text: "Provide exactly one of incomeBeforeStateDeductions or taxableIncome.",
          }],
          isError: true,
        };
      }
      const stateIncome = incomeBeforeStateDeductions ?? taxableIncome;
      if (stateIncome === undefined) {
        return {
          content: [{ type: "text", text: "State income before deductions is required." }],
          isError: true,
        };
      }
      const status = filingStatus ?? "single";
      const results: Array<{
        code: string;
        name: string;
        tax: number;
        rate: number;
        type: StateTaxType;
      }> = [];

      for (const code of states) {
        const state = getStateInfo(code);
        if (!state) {
          return ERRORS.invalidState(code);
        }

        let result: ReturnType<typeof calculateStateTax>;
        try {
          result = calculateStateTax({
            stateCode: code,
            taxYear,
            incomeBeforeDeductions: stateIncome,
            filingStatus: status,
            federalTaxableIncome,
            dependents,
            age65Count,
            blindCount,
            stateAdditions,
            federalEarnedIncomeCredit,
            incomeComposition: {
            taxableSocialSecurityBenefits,
            taxableRetirementDistributions,
            earlyRetirementDistributionSubjectToPenalty,
            netLongTermCapitalGain,
          },
          });
        } catch (error: unknown) {
          if (error instanceof UnsupportedStateTaxCalculationError) {
            return {
              content: [{ type: "text", text: error.message }],
              isError: true,
            };
          }
          throw error;
        }

        if (!result) {
          return ERRORS.invalidState(code);
        }

        results.push({
          code: result.stateCode,
          name: result.stateName,
          tax: result.tax,
          rate: result.effectiveRate,
          type: result.taxType,
        });
      }

      results.sort((a, b) => a.tax - b.tax);

      const lines = [
        `## State Tax Comparison — $${stateIncome.toLocaleString()} Income Before State Deductions`,
        "",
        `| Rank | State | Tax Type | Est. Tax | Effective Rate |`,
        `|------|-------|----------|----------|---------------|`,
        ...results.map((r, i) => {
          const typeLabel = r.type === "none" ? "No tax" : r.type === "flat" ? "Flat" : "Graduated";
          return `| ${i + 1} | ${r.name} (${r.code}) | ${typeLabel} | $${r.tax.toLocaleString()} | ${(r.rate * 100).toFixed(2)}% |`;
        }),
        "",
        `💡 **Lowest tax**: ${results[0].name} at $${results[0].tax.toLocaleString()}`,
        results.length > 1 ? `💸 **Highest tax**: ${results[results.length - 1].name} at $${results[results.length - 1].tax.toLocaleString()}` : "",
        results.length > 1 ? `📊 **Difference**: $${(results[results.length - 1].tax - results[0].tax).toLocaleString()}/year` : "",
        "",
        "> Simplified estimates. Does not include local taxes, property taxes, or sales tax differences.",
      ].filter(Boolean);

      return { content: [{ type: "text", text: lines.join("\n") }] };
    }
  );

  registerTaxTool(server,
    "list_no_income_tax_states",
    "List all US states with no state income tax.",
    {},
    async () => {
      const states = getNoIncomeTaxStates();
      const lines = [
        `## States With No Income Tax`,
        "",
        `| State | Notes |`,
        `|-------|-------|`,
        ...states.map((s) => `| ${s.name} (${s.code}) | ${s.notes ?? "No income tax"} |`),
        "",
        `> Note: Some of these states have higher property taxes or sales taxes to compensate. Consider total tax burden, not just income tax.`,
      ];

      return { content: [{ type: "text", text: lines.join("\n") }] };
    }
  );
}
