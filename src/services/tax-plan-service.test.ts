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

describe("buildTaxPlan review fixes (1.5.0)", () => {
  const errorOf = (facts: TaxpayerFacts) => {
    try {
      buildTaxPlan(facts, OPTIONS);
    } catch (error) {
      if (error instanceof TaxPlanServiceError) return { code: error.code, message: error.message };
      throw error;
    }
    return undefined;
  };

  it.each(["CA", "MN"])("fails closed for an ISO exercise spread in %s, which has its own AMT", (stateCode) => {
    const facts: TaxpayerFacts = {
      taxYear: 2026,
      filingStatus: "single",
      income: { w2: 200000, isoExerciseSpread: 400000 },
      stateCode,
    };
    expect(errorOf(facts)).toMatchObject({ code: "NOT_AVAILABLE", message: expect.stringMatching(/alternative minimum tax/) });
    expect(errorOf({ ...facts, income: { w2: 200000 } })).toBeUndefined();
  });

  it("keeps the state estimate for an ISO spread in a state without its own AMT", () => {
    const facts: TaxpayerFacts = {
      taxYear: 2026,
      filingStatus: "single",
      income: { w2: 200000, isoExerciseSpread: 400000 },
      stateCode: "IL",
    };
    // IL: (200,000 - 2,925) x 4.95% = 9,755.21.
    expect(buildTaxPlan(facts, OPTIONS).plan.results.stateTax).toBe(9755);
  });

  it.each([
    // MFJ, three children: 90,000 - 16,050 - 3 x 1,000 = 70,950; 1,174 + 5.4% x 43,050 = 3,498.70.
    ["married_filing_jointly", 90000, { qualifyingChildrenForCtc: 3 }, 3499],
    // HoH, one child: 25,000 - 11,200 - 1,000 = 12,800 at 3.9% = 499.20, less the two-person credit of $60.
    ["head_of_household", 25000, { qualifyingChildrenForCtc: 1 }, 439],
    // A child and another dependent count as two dependents: 25,000 - 11,200 - 2,000 = 11,800 at 3.9% = 460.20, less $70.
    ["head_of_household", 25000, { qualifyingChildrenForCtc: 1, otherDependentsForOdc: 1 }, 390],
  ] as const)("applies New York dependent exemptions and household size: %s %i", (filingStatus, w2, family, expected) => {
    const facts: TaxpayerFacts = { taxYear: 2026, filingStatus, income: { w2 }, family, stateCode: "NY" };
    expect(buildTaxPlan(facts, OPTIONS).plan.results.stateTax).toBe(expected);
  });

  it("rejects itemized charitable and SALT portions larger than the itemized total", () => {
    const facts: TaxpayerFacts = {
      taxYear: 2026,
      filingStatus: "single",
      income: { w2: 200000 },
      deductions: { itemized: 500, itemizedCharitable: 9000, mortgageInterest: 20000 },
    };
    expect(errorOf(facts)).toMatchObject({ code: "INVALID_INPUT" });
    expect(errorOf({ ...facts, deductions: { itemized: 9000, itemizedCharitable: 5000, itemizedStateAndLocalTaxes: 5000 } }))
      .toMatchObject({ code: "INVALID_INPUT" });
    expect(errorOf({ ...facts, deductions: { itemized: 10000, itemizedCharitable: 5000, itemizedStateAndLocalTaxes: 5000 } }))
      .toBeUndefined();
  });

  it("never deducts more medical expense than was paid when AGI is negative", () => {
    const facts: TaxpayerFacts = {
      taxYear: 2026,
      filingStatus: "single",
      income: { w2: 10000 },
      deductions: { aboveTheLine: 20000, medicalExpenses: 1000 },
    };
    const { calculationTrace } = buildTaxPlan(facts, OPTIONS).plan;
    expect(calculationTrace.find(({ step }) => step === "medical_expense_deduction")?.amount).toBe(1000);
  });

  it.each(["single", "head_of_household", "married_filing_separately"] as const)(
    "rejects spouse age 65 for %s",
    (filingStatus) => {
      const facts: TaxpayerFacts = { taxYear: 2026, filingStatus, income: { w2: 60000 }, family: { spouseAge65OrOlder: true } };
      expect(errorOf(facts)).toMatchObject({ code: "INVALID_INPUT", message: expect.stringMatching(/married filing jointly/) });
    },
  );
});

describe("buildTaxPlan ISO spread in states that depart from federal treatment", () => {
  const facts = (stateCode: string): TaxpayerFacts => ({
    taxYear: 2026,
    filingStatus: "single",
    income: { w2: 100000, isoExerciseSpread: 50000 },
    stateCode,
  });

  it("taxes the spread as Pennsylvania compensation at exercise (DSM-12)", () => {
    // (100,000 + 50,000) x 3.07% = 4,605.
    expect(buildTaxPlan(facts("PA"), OPTIONS).plan.results.stateTax).toBe(4605);
  });

  it("keeps New Jersey on the federal treatment (N.J.A.C. 18:35-5.3)", () => {
    const withSpread = buildTaxPlan(facts("NJ"), OPTIONS).plan.results.stateTax;
    const without = buildTaxPlan({ ...facts("NJ"), income: { w2: 100000 } }, OPTIONS).plan.results.stateTax;
    expect(withSpread).toBe(without);
  });

  it.each(["MA", "MS"])("fails closed in %s, whose ISO treatment is not verified", (stateCode) => {
    expect(() => buildTaxPlan(facts(stateCode), OPTIONS)).toThrow(/ISO exercise spread/);
  });
});

describe("buildTaxPlan state refundable credits", () => {
  it("subtracts the NY earned income credit from the state balance and total tax", () => {
    const facts: TaxpayerFacts = { taxYear: 2026, filingStatus: "single", income: { w2: 15000 }, stateCode: "NY" };
    const { results } = buildTaxPlan(facts, OPTIONS).plan;
    // No children and no other refundable credit, so refundableCredits is the federal EITC.
    const federalEitc = results.refundableCredits;
    expect(federalEitc).toBeGreaterThan(0);
    // NY tax before credits: (15,000 - 8,000) x 3.9% = 273; household credit $45.
    expect(results.stateTax).toBe(228);
    expect(results.stateRefundableCredits).toBe(Math.round(0.3 * federalEitc - 45));
    expect(results.stateBalance).toBe(results.stateTax - results.stateRefundableCredits);
    expect(results.totalTax).toBeCloseTo(results.federalTaxAfterRefundableCredits + results.employeeFica + results.stateTax - results.stateRefundableCredits, 6);
  });
});

describe("buildTaxPlan state warnings for unmodeled personal facts", () => {
  it("warns that state age and blindness exemptions are not included", () => {
    const facts: TaxpayerFacts = { taxYear: 2026, filingStatus: "single", income: { w2: 60000 }, family: { age65OrOlder: true }, stateCode: "PA" };
    expect(buildTaxPlan(facts, OPTIONS).plan.warnings.join(" ")).toMatch(/Pennsylvania age 65 and blindness exemptions or credits are not included/);
    const young: TaxpayerFacts = { ...facts, family: {} };
    expect(buildTaxPlan(young, OPTIONS).plan.warnings.join(" ")).not.toMatch(/age 65 and blindness/);
  });

  it("warns about a state earned income credit only where the profile does not model one", () => {
    const facts: TaxpayerFacts = { taxYear: 2026, filingStatus: "single", income: { w2: 15000 }, stateCode: "IL" };
    expect(buildTaxPlan(facts, OPTIONS).plan.warnings.join(" ")).toMatch(/Illinois earned income credit, if any, is not included/);
    expect(buildTaxPlan({ ...facts, stateCode: "NY" }, OPTIONS).plan.warnings.join(" ")).not.toMatch(/earned income credit, if any/);
  });
});

describe("buildTaxPlan state age and blindness exemptions", () => {
  it("passes age 65 and blindness to states that model them, without the warning", () => {
    const facts: TaxpayerFacts = { taxYear: 2026, filingStatus: "single", income: { w2: 60000 }, family: { age65OrOlder: true }, stateCode: "NJ" };
    const { results, warnings } = buildTaxPlan(facts, OPTIONS).plan;
    expect(results.stateTax).toBe(1712);
    expect(warnings.join(" ")).not.toMatch(/age 65 and blindness/);
  });

  it("counts both spouses and the dependents on a joint return", () => {
    const facts: TaxpayerFacts = {
      taxYear: 2026,
      filingStatus: "married_filing_jointly",
      income: { w2: 100000 },
      family: { blind: true, spouseBlind: true, qualifyingChildrenForCtc: 2 },
      stateCode: "NJ",
    };
    expect(buildTaxPlan(facts, OPTIONS).plan.results.stateTax).toBe(2363);
  });
});

describe("buildTaxPlan partial state age and dependent rules", () => {
  it.each([
    ["GA", { age65OrOlder: true }, /retirement income exclusion/],
    ["CA", { blind: true }, /blind exemption credit/],
    ["IN", { qualifyingChildrenForCtc: 1 }, /\$1,500 exemption for certain dependent children/],
  ] as const)("warns about the unmodeled %s rule for %o", (stateCode, family, pattern) => {
    const facts: TaxpayerFacts = { taxYear: 2026, filingStatus: "single", income: { w2: 60000 }, family, stateCode };
    expect(buildTaxPlan(facts, OPTIONS).plan.warnings.join(" ")).toMatch(pattern);
  });
});

describe("buildTaxPlan senior rules now modeled", () => {
  it.each(["IN", "OH"])("does not warn about %s age 65 rules", (stateCode) => {
    const facts: TaxpayerFacts = { taxYear: 2026, filingStatus: "single", income: { w2: 30000 }, family: { age65OrOlder: true }, stateCode };
    expect(buildTaxPlan(facts, OPTIONS).plan.warnings.join(" ")).not.toMatch(/age 65|senior/i);
  });
});
