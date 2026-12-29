import { describe, expect, it } from "vitest";
import { buildTaxPlan, TaxPlanServiceError } from "./tax-plan-service.js";
import type { TaxpayerFacts } from "../facts/taxpayer-facts.js";

const OPTIONS = { modelInvoked: false };

describe("buildTaxPlan employee FICA", () => {
  it("applies the Social Security wage base to each spouse", () => {
    const facts: TaxpayerFacts = {
      taxYear: 2026,
      filingStatus: "married_filing_jointly",
      income: { w2: 360000, spouseW2: 180000 },
    };
    // 2 x ($180,000 x 6.2% + $180,000 x 1.45%) = $27,540
    expect(buildTaxPlan(facts, OPTIONS).plan.results.employeeFica).toBe(27540);
  });

  it("caps a single earner at one wage base", () => {
    const facts: TaxpayerFacts = {
      taxYear: 2026,
      filingStatus: "married_filing_jointly",
      income: { w2: 360000 },
    };
    // $184,500 x 6.2% + $360,000 x 1.45% = $16,659
    expect(buildTaxPlan(facts, OPTIONS).plan.results.employeeFica).toBe(16659);
  });

  it("taxes the spouse's self-employment income on the spouse's own wage base", () => {
    const facts: TaxpayerFacts = {
      taxYear: 2026,
      filingStatus: "married_filing_jointly",
      income: { w2: 150000, selfEmployment: 100000, spouseSelfEmployment: 100000 },
    };
    // $92,350 x 15.3% = $14,129.55
    expect(buildTaxPlan(facts, OPTIONS).plan.results.selfEmploymentTax).toBeCloseTo(14129.55, 2);
  });
});

describe("buildTaxPlan state warnings", () => {
  it("does not claim TY2026 HoH state estimates use the single profile", () => {
    const facts: TaxpayerFacts = {
      taxYear: 2026,
      filingStatus: "head_of_household",
      income: { w2: 90000 },
      stateCode: "CA",
    };
    const { warnings } = buildTaxPlan(facts, OPTIONS).plan;
    expect(warnings.some((warning) => warning.includes("single state profile"))).toBe(false);
  });
});

describe("buildTaxPlan complete facts", () => {
  it("adds the ISO exercise spread to AMT income only", () => {
    const facts: TaxpayerFacts = {
      taxYear: 2026,
      filingStatus: "single",
      income: { w2: 300000, isoExerciseSpread: 400000 },
    };
    const { results } = buildTaxPlan(facts, OPTIONS).plan;
    // AMTI = taxable $283,900 + standard deduction $16,100 + ISO $400,000 = $700,000; exemption fully phased out.
    // Tentative AMT = 244,500 x 26% + 455,500 x 28% = 191,110; regular tax 68,134.25.
    expect(results.adjustedGrossIncome).toBe(300000);
    expect(results.taxableIncome).toBe(283900);
    expect(results.amt).toBeCloseTo(122975.75, 2);
  });

  it.each([
    ["single, blind", "single", { blind: true }, 18150],
    ["single, blind and 65", "single", { blind: true, age65OrOlder: true }, 20200],
    ["MFJ, spouse blind", "married_filing_jointly", { spouseBlind: true }, 33850],
  ] as const)("adds the TY2026 additional standard deduction: %s", (_label, filingStatus, family, deduction) => {
    // Rev. Proc. 2025-32: standard $16,100 single / $32,200 MFJ; additional $2,050 single / $1,650 married.
    const facts: TaxpayerFacts = { taxYear: 2026, filingStatus, income: { w2: 60000 }, family };
    expect(buildTaxPlan(facts, OPTIONS).plan.results.deductionAmount).toBe(deduction);
  });

  it("rejects spouse blindness outside married filing jointly", () => {
    const facts: TaxpayerFacts = {
      taxYear: 2026,
      filingStatus: "single",
      income: { w2: 60000 },
      family: { spouseBlind: true },
    };
    expect(() => buildTaxPlan(facts, OPTIONS)).toThrow(TaxPlanServiceError);
    expect(() => buildTaxPlan(facts, OPTIONS)).toThrow(/married filing jointly/);
  });

  it("reduces medical expenses by 7.5% of AGI and adds mortgage interest", () => {
    const facts: TaxpayerFacts = {
      taxYear: 2026,
      filingStatus: "single",
      income: { w2: 120000 },
      deductions: {
        aboveTheLine: 10000,
        itemized: 8000,
        itemizedStateAndLocalTaxes: 8000,
        medicalExpenses: 15000,
        mortgageInterest: 12000,
      },
    };
    const { results, calculationTrace } = buildTaxPlan(facts, OPTIONS).plan;
    // AGI $110,000; medical 15,000 - 8,250 = 6,750; itemized 8,000 + 12,000 + 6,750 = 26,750.
    expect(results.adjustedGrossIncome).toBe(110000);
    expect(results.deductionType).toBe("itemized");
    expect(results.deductionAmount).toBe(26750);
    expect(results.taxableIncome).toBe(83250);
    expect(calculationTrace.find(({ step }) => step === "medical_expense_deduction")?.amount).toBe(6750);
  });

  it("allows no medical deduction below the 7.5% floor", () => {
    const facts: TaxpayerFacts = {
      taxYear: 2026,
      filingStatus: "single",
      income: { w2: 110000 },
      deductions: { itemized: 8000, itemizedStateAndLocalTaxes: 8000, medicalExpenses: 5000, mortgageInterest: 12000 },
    };
    // Floor $8,250 exceeds $5,000, so itemized is 8,000 + 12,000 = 20,000.
    const { results, calculationTrace } = buildTaxPlan(facts, OPTIONS).plan;
    expect(results.deductionAmount).toBe(20000);
    expect(calculationTrace.find(({ step }) => step === "medical_expense_deduction")?.amount).toBe(0);
  });

  it("gives the same plan as a precomputed itemized total", () => {
    const base: TaxpayerFacts = { taxYear: 2026, filingStatus: "single", income: { w2: 120000 } };
    const components = buildTaxPlan({
      ...base,
      deductions: {
        aboveTheLine: 10000,
        itemized: 8000,
        itemizedStateAndLocalTaxes: 8000,
        medicalExpenses: 15000,
        mortgageInterest: 12000,
      },
    }, OPTIONS).plan.results;
    const total = buildTaxPlan({
      ...base,
      deductions: { aboveTheLine: 10000, itemized: 26750, itemizedStateAndLocalTaxes: 8000 },
    }, OPTIONS).plan.results;
    expect(components).toEqual(total);
  });
});
