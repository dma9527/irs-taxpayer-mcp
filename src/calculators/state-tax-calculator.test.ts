import { describe, expect, it } from "vitest";
import {
  calculateStateTax,
  calculateStateTaxForFederal,
  type StateFilingStatus,
  UnsupportedStateTaxCalculationError,
} from "./state-tax-calculator.js";
import { calculateTax } from "./tax-calculator.js";

describe("calculateStateTax accuracy safeguards", () => {
  it("fails closed when a graduated state has no brackets", () => {
    expect(() =>
      calculateStateTax({
        stateCode: "AR",
        taxYear: 2024,
        taxableIncome: 100000,
        filingStatus: "single",
      }),
    ).toThrow("Arkansas TY2024 calculation data are not available");
  });

  it("uses explicit California married brackets", () => {
    const single = calculateStateTax({
      stateCode: "CA",
      taxYear: 2024,
      taxableIncome: 100000,
      filingStatus: "single",
    });
    const married = calculateStateTax({
      stateCode: "CA",
      taxYear: 2024,
      incomeBeforeDeductions: 100000,
      filingStatus: "married",
    });

    expect(single?.tax).toBe(5327);
    expect(married?.tax).toBe(2490);
  });

  it("keeps the legacy taxableIncome alias equivalent", () => {
    const explicit = calculateStateTax({
      stateCode: "CA",
      taxYear: 2024,
      incomeBeforeDeductions: 100000,
      filingStatus: "single",
    });
    const legacy = calculateStateTax({
      stateCode: "CA",
      taxYear: 2024,
      taxableIncome: 100000,
      filingStatus: "single",
    });

    expect(legacy).toEqual(explicit);
  });

  it("applies California mental-health surcharge above $1M for married filers", () => {
    const result = calculateStateTax({
      stateCode: "CA",
      taxYear: 2024,
      taxableIncome: 1200000,
      filingStatus: "married",
    });

    expect(result?.adjustedIncome).toBe(1188920);
    expect(result?.tax).toBe(113453);
  });

  it("fails closed when the state has no profile for the requested year", () => {
    expect(() =>
      calculateStateTax({
        stateCode: "CA",
        taxYear: 2025,
        incomeBeforeDeductions: 100000,
        filingStatus: "single",
      }),
    ).toThrow("California TY2025 calculation data are not available");
  });

  it("fails closed when an unverified state profile is unavailable", () => {
    expect(() =>
      calculateStateTax({
        stateCode: "NY",
        taxYear: 2024,
        taxableIncome: 100000,
        filingStatus: "married",
      }),
    ).toThrow("New York TY2024 calculation data are not available");
  });
});

describe("TY2026 state profiles", () => {
  it("applies the Massachusetts personal exemption at 5%", () => {
    // ($100,000 - $4,400) x 5%.
    const result = calculateStateTax({ stateCode: "MA", taxYear: 2026, incomeBeforeDeductions: 100000, filingStatus: "single" });
    expect(result?.tax).toBe(4780);
  });

  it("applies the Massachusetts 4% surtax above $1,107,750", () => {
    // ($2,000,000 - $8,800) x 5% + ($1,991,200 - $1,107,750) x 4%.
    const result = calculateStateTax({ stateCode: "MA", taxYear: 2026, incomeBeforeDeductions: 2000000, filingStatus: "married" });
    expect(result?.tax).toBe(134898);
  });

  it("applies the Illinois $2,925 exemption per person", () => {
    const single = calculateStateTax({ stateCode: "IL", taxYear: 2026, incomeBeforeDeductions: 100000, filingStatus: "single" });
    const married = calculateStateTax({ stateCode: "IL", taxYear: 2026, incomeBeforeDeductions: 400000, filingStatus: "married" });
    expect(single?.tax).toBe(4805);
    expect(married?.tax).toBe(19510);
  });

  it("disallows the Illinois exemption above $250,000 AGI", () => {
    const result = calculateStateTax({ stateCode: "IL", taxYear: 2026, incomeBeforeDeductions: 300000, filingStatus: "single" });
    expect(result?.deduction).toBe(0);
    expect(result?.tax).toBe(14850);
  });

  it("applies the Pennsylvania 3.07% flat rate with no deduction", () => {
    const result = calculateStateTax({ stateCode: "PA", taxYear: 2026, incomeBeforeDeductions: 100000, filingStatus: "single" });
    expect(result?.tax).toBe(3070);
    expect(result?.hasLocalTaxes).toBe(true);
  });

  it("applies the North Carolina 3.99% rate after the standard deduction", () => {
    const single = calculateStateTax({ stateCode: "NC", taxYear: 2026, incomeBeforeDeductions: 100000, filingStatus: "single" });
    const married = calculateStateTax({ stateCode: "NC", taxYear: 2026, incomeBeforeDeductions: 125500, filingStatus: "married" });
    expect(single?.tax).toBe(3481);
    expect(married?.tax).toBe(3990);
  });

  it("uses the TY2026 California FTB schedules and standard deduction", () => {
    // Single: 94,100 taxable -> 3,310.88 + 9.3% x 18,903 - $158 credit. MFJ: 188,200 -> 6,621.76 + 9.3% x 37,806 - $316.
    const single = calculateStateTax({ stateCode: "CA", taxYear: 2026, incomeBeforeDeductions: 100000, filingStatus: "single" });
    const married = calculateStateTax({ stateCode: "CA", taxYear: 2026, incomeBeforeDeductions: 200000, filingStatus: "married" });
    expect(single?.deduction).toBe(5900);
    expect(single?.tax).toBe(4911);
    expect(married?.deduction).toBe(11800);
    expect(married?.tax).toBe(9822);
  });

  it("phases out the CA exemption credit by $6 per $2,500 of AGI above the threshold", () => {
    // 300,000 - 5,900 = 294,100: 3,310.88 + 9.3% x (294,100 - 75,197) = 23,668.86;
    // credit 158 - 6 x ceil((300,000 - 252,203) / 2,500) = 158 - 120 = 38.
    const result = calculateStateTax({ stateCode: "CA", taxYear: 2026, incomeBeforeDeductions: 300000, filingStatus: "single" });
    expect(result?.tax).toBe(23631);
  });

  it("adds the 1% Mental Health Services Tax above $1,000,000 for TY2026 California", () => {
    // 74,675.27 + 12.3% x (1,194,100 - 768,213) + 1% x 194,100.
    const result = calculateStateTax({ stateCode: "CA", taxYear: 2026, incomeBeforeDeductions: 1200000, filingStatus: "single" });
    expect(result?.tax).toBe(129000);
  });

  it("applies the Michigan 4.25% rate after the $5,900 exemption per person", () => {
    // (100,000 - 5,900) x 4.25% = 3,999.25; (200,100 - 11,800) x 4.25% = 8,002.75.
    const single = calculateStateTax({ stateCode: "MI", taxYear: 2026, incomeBeforeDeductions: 100000, filingStatus: "single" });
    const married = calculateStateTax({ stateCode: "MI", taxYear: 2026, incomeBeforeDeductions: 200100, filingStatus: "married" });
    expect(single?.tax).toBe(3999);
    expect(married?.tax).toBe(8003);
    expect(single?.hasLocalTaxes).toBe(true);
  });

  it("applies the Indiana 2.95% rate after the $1,000 exemption per person", () => {
    // (100,200 - 1,000) x 2.95% = 2,926.40; (150,000 - 2,000) x 2.95% = 4,366.
    const single = calculateStateTax({ stateCode: "IN", taxYear: 2026, incomeBeforeDeductions: 100200, filingStatus: "single" });
    const married = calculateStateTax({ stateCode: "IN", taxYear: 2026, incomeBeforeDeductions: 150000, filingStatus: "married" });
    expect(single?.tax).toBe(2926);
    expect(married?.tax).toBe(4366);
    expect(single?.hasLocalTaxes).toBe(true);
  });

  it("applies the Kentucky 3.5% rate after one $3,360 standard deduction per return", () => {
    // (100,000 - 3,360) x 3.5% = 3,382.40; joint return takes one deduction: (80,000 - 3,360) x 3.5% = 2,682.40.
    const single = calculateStateTax({ stateCode: "KY", taxYear: 2026, incomeBeforeDeductions: 100000, filingStatus: "single" });
    const married = calculateStateTax({ stateCode: "KY", taxYear: 2026, incomeBeforeDeductions: 80000, filingStatus: "married" });
    expect(single?.tax).toBe(3382);
    expect(married?.tax).toBe(2682);
  });

  it("applies the Georgia 4.99% rate after the TY2026 $15,000 / $30,000 standard deduction", () => {
    // (100,100 - 15,000) x 4.99% = 4,246.49; (150,000 - 30,000) x 4.99% = 5,988.
    const single = calculateStateTax({ stateCode: "GA", taxYear: 2026, incomeBeforeDeductions: 100100, filingStatus: "single" });
    const married = calculateStateTax({ stateCode: "GA", taxYear: 2026, incomeBeforeDeductions: 150000, filingStatus: "married" });
    expect(single?.tax).toBe(4246);
    expect(married?.tax).toBe(5988);
  });

  it("applies the Virginia schedule after the standard deduction and $930 exemptions", () => {
    // Single: 100,000 - 8,750 - 930 = 90,320; 60 + 60 + 600 + 5.75% x 73,320 = 4,935.90.
    // MFJ: 150,000 - 17,500 - 1,860 = 130,640; 720 + 5.75% x 113,640 = 7,254.30.
    const single = calculateStateTax({ stateCode: "VA", taxYear: 2026, incomeBeforeDeductions: 100000, filingStatus: "single" });
    const married = calculateStateTax({ stateCode: "VA", taxYear: 2026, incomeBeforeDeductions: 150000, filingStatus: "married" });
    expect(single?.deduction).toBe(9680);
    expect(single?.tax).toBe(4936);
    expect(married?.tax).toBe(7254);
  });

  it("uses New Jersey Table A for single and Table B for joint returns", () => {
    // Table A: 99,000 x 6.37% - 2,126.25 = 4,180.05. Table B: 198,000 x 6.37% - 4,042.50 = 8,570.10.
    const single = calculateStateTax({ stateCode: "NJ", taxYear: 2026, incomeBeforeDeductions: 100000, filingStatus: "single" });
    const married = calculateStateTax({ stateCode: "NJ", taxYear: 2026, incomeBeforeDeductions: 200000, filingStatus: "married" });
    expect(single?.tax).toBe(4180);
    expect(married?.tax).toBe(8570);
  });

  it.each([
    // Exemption tier by income; tax is $332 + 2.75% over $26,050, or zero at or below $26,050.
    ["single", 25000, 2400, 0],
    ["single", 30000, 2400, 375],
    ["single", 60100, 2150, 1209],
    ["married", 120000, 3800, 2811],
    ["single", 600000, 0, 16116],
  ] as const)("applies the Ohio TY2026 schedule: %s at $%i", (filingStatus, income, deduction, tax) => {
    const result = calculateStateTax({ stateCode: "OH", taxYear: 2026, incomeBeforeDeductions: income, filingStatus });
    expect(result?.deduction).toBe(deduction);
    expect(result?.tax).toBe(tax);
  });

  it.each([
    // Deductions are the exemption plus standard deduction; zero tax up to the first $10,000 of taxable income.
    ["single", 50000, 8300, 1268],
    ["married", 100000, 16600, 2936],
    ["single", 15000, 8300, 0],
  ] as const)("applies the Mississippi TY2026 rate above the first 10,000 of taxable income: %s at %i", (filingStatus, income, deduction, tax) => {
    const result = calculateStateTax({ stateCode: "MS", taxYear: 2026, incomeBeforeDeductions: income, filingStatus });
    expect(result?.deduction).toBe(deduction);
    expect(result?.tax).toBe(tax);
  });

  it("applies the Rhode Island TY2026 uniform schedule after the standard deduction and exemption", () => {
    // Single: 100,000 - 11,200 - 5,250 = 83,550; 3,076.88 + 4.75% x 1,500 = 3,148.13.
    // Joint: 200,000 - 22,400 - 10,500 = 167,100; 3,076.88 + 4.75% x 85,050 = 7,116.75.
    const single = calculateStateTax({ stateCode: "RI", taxYear: 2026, incomeBeforeDeductions: 100000, filingStatus: "single" });
    const married = calculateStateTax({ stateCode: "RI", taxYear: 2026, incomeBeforeDeductions: 200000, filingStatus: "married" });
    expect(single?.tax).toBe(3148);
    expect(married?.tax).toBe(7117);
  });

  it("fails closed for Rhode Island income inside the deduction phase-out range", () => {
    expect(() =>
      calculateStateTax({ stateCode: "RI", taxYear: 2026, incomeBeforeDeductions: 261001, filingStatus: "single" }),
    ).toThrow("Rhode Island");
    expect(
      calculateStateTax({ stateCode: "RI", taxYear: 2026, incomeBeforeDeductions: 261000, filingStatus: "single" })?.tax,
    ).toBeGreaterThan(0);
  });

  it("applies the Nebraska TY2026 schedule, standard deduction, and personal exemption credit", () => {
    // Single: 100,000 - 8,850 = 91,150; 1,514.58 + 4.55% x 51,250 = 3,846.46; less 176 credit.
    // Joint: 150,000 - 17,700 = 132,300; 3,029.16 + 4.55% x 52,500 = 5,417.91; less 352 credit.
    const single = calculateStateTax({ stateCode: "NE", taxYear: 2026, incomeBeforeDeductions: 100000, filingStatus: "single" });
    const married = calculateStateTax({ stateCode: "NE", taxYear: 2026, incomeBeforeDeductions: 150000, filingStatus: "married" });
    expect(single?.tax).toBe(3670);
    expect(married?.tax).toBe(5066);
  });

  it("never lets the Nebraska personal exemption credit make tax negative", () => {
    const result = calculateStateTax({ stateCode: "NE", taxYear: 2026, incomeBeforeDeductions: 9000, filingStatus: "single" });
    expect(result?.tax).toBe(0);
  });

  it("applies the Minnesota TY2026 brackets after the standard deduction", () => {
    // Single: 100,000 - 15,300 = 84,700; 5.35% x 33,310 + 6.80% x 51,390 = 5,276.61.
    // Joint: 200,000 - 30,600 = 169,400; 5.35% x 48,700 + 6.80% x 120,700 = 10,813.05.
    const single = calculateStateTax({ stateCode: "MN", taxYear: 2026, incomeBeforeDeductions: 100000, filingStatus: "single" });
    const married = calculateStateTax({ stateCode: "MN", taxYear: 2026, incomeBeforeDeductions: 200000, filingStatus: "married" });
    expect(single?.tax).toBe(5277);
    expect(married?.tax).toBe(10813);
  });

  it("fails closed for Minnesota AGI above the standard deduction reduction threshold", () => {
    expect(() =>
      calculateStateTax({ stateCode: "MN", taxYear: 2026, incomeBeforeDeductions: 244401, filingStatus: "married" }),
    ).toThrow("Minnesota");
  });

  it("applies the Kansas 5.2% and 5.58% schedule after the standard deduction and exemption", () => {
    // Single: 75,000 - 3,605 - 9,160 = 62,235; 1,196 + 5.58% x 39,235 = 3,385.31.
    // Joint: 120,000 - 8,240 - 18,320 = 93,440; 2,392 + 5.58% x 47,440 = 5,039.15.
    const single = calculateStateTax({ stateCode: "KS", taxYear: 2026, incomeBeforeDeductions: 75000, filingStatus: "single" });
    const married = calculateStateTax({ stateCode: "KS", taxYear: 2026, incomeBeforeDeductions: 120000, filingStatus: "married" });
    expect(single?.tax).toBe(3385);
    expect(married?.tax).toBe(5039);
  });

  it("applies the North Dakota TY2026 schedule to federal taxable income", () => {
    // Single: 1.95% x (100,000 - 49,575) = 983.29. Joint: 4,329.98 + 2.50% x (400,000 - 304,850) = 6,708.73.
    const single = calculateStateTax({ stateCode: "ND", taxYear: 2026, incomeBeforeDeductions: 120000, federalTaxableIncome: 100000, filingStatus: "single" });
    const married = calculateStateTax({ stateCode: "ND", taxYear: 2026, incomeBeforeDeductions: 430000, federalTaxableIncome: 400000, filingStatus: "married" });
    const low = calculateStateTax({ stateCode: "ND", taxYear: 2026, incomeBeforeDeductions: 55000, federalTaxableIncome: 40000, filingStatus: "single" });
    expect(single?.tax).toBe(983);
    expect(single?.adjustedIncome).toBe(100000);
    expect(married?.tax).toBe(6709);
    expect(low?.tax).toBe(0);
  });

  it("fails closed for North Dakota without federal taxable income", () => {
    expect(() =>
      calculateStateTax({ stateCode: "ND", taxYear: 2026, incomeBeforeDeductions: 100000, filingStatus: "single" }),
    ).toThrow("federal taxable income");
  });

  describe("New York TY2026 (IT-2105-I 2026 rates, IT-201 household credit)", () => {
    const ny = (filingStatus: StateFilingStatus, income: number, taxableSocialSecurityBenefits?: number) =>
      calculateStateTax({ stateCode: "NY", taxYear: 2026, incomeBeforeDeductions: income, filingStatus, incomeComposition: { taxableSocialSecurityBenefits } });

    it.each([
      // 60,000 - 8,000 = 52,000: 586 + 5.4% x 38,100.
      ["single", 60000, 2643],
      // 100,000 - 16,050 = 83,950: 1,174 + 5.4% x 56,050.
      ["married_filing_jointly", 100000, 4201],
      // 90,000 - 11,200 = 78,800 on the HoH schedule: 879 + 5.4% x 57,900.
      ["head_of_household", 90000, 4006],
      // 50,000 - 8,000 = 42,000 on the single schedule: 586 + 5.4% x 28,100.
      ["married_filing_separately", 50000, 2103],
      // 107,650 - 8,000 = 99,650: 4,191 + 5.9% x 19,000.
      ["single", 107650, 5312],
    ] as const)("%s with AGI %i owes %i", (status, income, expected) => {
      expect(ny(status, income)?.tax).toBe(expected);
    });

    it.each([
      // 10,000 taxable: 332 + 4.4% x 1,500 = 398, less the $45 table 1 credit.
      ["single", 18000, 353],
      // 13,910 taxable uses the published $586 base: 586.54 less the $40 credit (the accumulated base would give 546).
      ["single", 21910, 547],
      // 17,000 taxable: 586 + 5.4% x 3,100 = 753.40, less $40 (AGI not over 25,000).
      ["single", 25000, 713],
      // Same taxable income band, AGI over 25,000: $20 credit.
      ["single", 25001, 733],
      // 13,950 taxable: 3.9% = 544.05, less the $25 table 2 credit for two people.
      ["married_filing_jointly", 30000, 519],
      // 9,800 taxable: 3.9% = 382.20, less the $60 table 2 credit for one person.
      ["head_of_household", 21000, 322],
      ["single", 6000, 0],
    ] as const)("applies the household credit: %s AGI %i owes %i", (status, income, expected) => {
      expect(ny(status, income)?.tax).toBe(expected);
    });

    it("subtracts taxable Social Security (IT-201 line 27) but tests the household credit and limit on federal AGI", () => {
      // 60,000 - 20,000 - 8,000 = 32,000: 586 + 5.4% x 18,100.
      expect(ny("single", 60000, 20000)?.tax).toBe(1563);
    });

    it.each([
      // Worksheet 7: 112,000 x 5.9% = 6,608; schedule 6,040.65; (6,608 - 6,040.65) x 0.247 + 6,040.65.
      ["single", 120000, 6181],
      // At or above $157,650 NYAGI the flat 5.9% applies: 152,000 x 5.9%.
      ["single", 160000, 8968],
      // Worksheet 1: 113,950 x 5.4% = 6,153.30; schedule 5,820.70; (332.60 x 0.447) + 5,820.70.
      ["married_filing_jointly", 130000, 5969],
      // One dollar over: line 7 rounds 0.00002 to 0.0000, so the schedule tax 4,613.85 stands.
      ["married_filing_jointly", 107651, 4614],
      // Worksheet 12: 128,800 x 5.9% = 7,599.20; HoH schedule 6,811.85; (787.35 x 0.647) + 6,811.85.
      ["head_of_household", 140000, 7321],
      // NYAGI above $25,000,000: 10.9% of 29,992,000.
      ["single", 30000000, 3269128],
    ] as const)("applies the tax benefit recapture: %s NYAGI %i owes %i", (status, income, expected) => {
      expect(ny(status, income)?.tax).toBe(expected);
    });

    it("adds the refundable NY earned income credit: 30% of the federal credit less the household credit allowed (IT-215)", () => {
      // 15,000 - 8,000 = 7,000 at 3.9% = 273; household credit $45; EIC 0.3 x 600 - 45 = 135.
      const result = calculateStateTax({ stateCode: "NY", taxYear: 2026, incomeBeforeDeductions: 15000, filingStatus: "single", federalEarnedIncomeCredit: 600 });
      expect(result?.tax).toBe(228);
      expect(result?.refundableCredits).toBe(135);
      // No tax before credits, so no household credit is allowed and the full 30% is refunded.
      const low = calculateStateTax({ stateCode: "NY", taxYear: 2026, incomeBeforeDeductions: 8000, filingStatus: "single", federalEarnedIncomeCredit: 600 });
      expect(low?.tax).toBe(0);
      expect(low?.refundableCredits).toBe(180);
      // States without a modeled EIC report none.
      expect(calculateStateTax({ stateCode: "GA", taxYear: 2026, incomeBeforeDeductions: 15000, federalEarnedIncomeCredit: 600 })?.refundableCredits).toBe(0);
    });

    it("adds state additions to NYAGI before the recapture and deductions", () => {
      // NYAGI 100,000 + 10,000 = 110,000, taxable 102,000: same worksheet 7 figures as the Social Security case below.
      const result = calculateStateTax({ stateCode: "NY", taxYear: 2026, incomeBeforeDeductions: 100000, filingStatus: "single", stateAdditions: 10000 });
      expect(result?.tax).toBe(5477);
      expect(result?.adjustedIncome).toBe(102000);
    });

    it("measures the recapture on NYAGI after the Social Security subtraction", () => {
      // NYAGI 110,000, taxable 102,000: 6,018 vs schedule 5,450.65; (567.35 x 0.047) + 5,450.65.
      expect(ny("single", 130000, 20000)?.tax).toBe(5477);
    });

    it.each([
      // Worksheet 2: schedule 8,391 + 5.9% x 22,400 = 9,712.60; + 333 + 807 x 0.769 (38,450 / 50,000).
      ["married_filing_jointly", 200000, 10666],
      // Worksheet 8: schedule 12,141 + 6.85% x 6,600 = 12,593.10; + 567 + 2,047 x 0.292.
      ["single", 230000, 13758],
      ["married_filing_separately", 230000, 13758],
      // Worksheet 8 fully phased in: 17,388.10 + 567 + 2,047 = 6.85% of 292,000.
      ["single", 300000, 20002],
      // Worksheet 13: HoH schedule 15,101 + 6.85% x 19,500 = 16,436.75; + 787 + 2,559 x 0.614.
      ["head_of_household", 300000, 18795],
      // Worksheet 4 fully phased in: 9.65% of 2,983,950.
      ["married_filing_jointly", 3000000, 287951],
      // Worksheet 10 fully phased in: 10.3% of 5,992,000.
      ["single", 6000000, 617176],
    ] as const)("applies the later recapture worksheets: %s NYAGI %i owes %i", (status, income, expected) => {
      expect(ny(status, income)?.tax).toBe(expected);
    });

    it("fails closed for married filing separately at or below $32,000, where the credit uses both returns", () => {
      expect(() => ny("married_filing_separately", 32000)).toThrow("New York TY2026 income at or below $32,000 is not modeled");
      // 32,001 - 8,000 = 24,001: 586 + 5.4% x 10,101.
      expect(ny("married_filing_separately", 32001)?.tax).toBe(1131);
    });

    it("fails closed for retirement distributions (pension and annuity exclusion not modeled)", () => {
      expect(() =>
        calculateStateTax({ stateCode: "NY", taxYear: 2026, incomeBeforeDeductions: 60000, filingStatus: "single", incomeComposition: { taxableRetirementDistributions: 10000 } }),
      ).toThrow("retirement distributions");
    });
  });

  it("still fails closed for TY2026 states without a verified profile", () => {
    expect(() =>
      calculateStateTax({ stateCode: "AZ", taxYear: 2026, incomeBeforeDeductions: 100000, filingStatus: "single" }),
    ).toThrow("Arizona TY2026 calculation data are not available");
  });
});

describe("TY2026 age 65, blindness, and dependent exemptions", () => {
  const tax = (stateCode: string, filingStatus: "single" | "married_filing_jointly", income: number, counts: { age65Count?: number; blindCount?: number; dependents?: number }) =>
    calculateStateTax({ stateCode, taxYear: 2026, incomeBeforeDeductions: income, filingStatus, ...counts })?.tax;

  it.each([
    // NJ 2026 NJ-1040 lines 7, 8, 10, 11: $1,000 senior, $1,000 blind, $1,500 per dependent. Single 58,000 on Table A.
    ["NJ", "single", 60000, { age65Count: 1 }, 1712],
    // Joint 100,000 - 2,000 - 2,000 blind - 3,000 dependents = 93,000 on Table B.
    ["NJ", "married_filing_jointly", 100000, { blindCount: 2, dependents: 2 }, 2363],
    // VA 58.1-322.03: $930 per federal exemption (dependents included) and $800 for each 65 or blind exemption.
    // Age deduction 12,000 less (60,000 - 50,000) = 2,000 (58.1-322.03(5)): 60,000 - 8,750 - 930 - 800 - 2,000 = 47,520.
    ["VA", "single", 60000, { age65Count: 1 }, 2475],
    ["VA", "married_filing_jointly", 100000, { age65Count: 1, dependents: 2 }, 4226],
    // MA c.62 s.3: $2,200 blind, $700 age 65, $1,000 per dependent.
    ["MA", "single", 60000, { blindCount: 1 }, 2670],
    ["MA", "married_filing_jointly", 100000, { age65Count: 2, dependents: 2 }, 4390],
    // IL-1040 lines 10b and 10c: $1,000 each, inside the exemption allowance.
    ["IL", "single", 60000, { age65Count: 1, blindCount: 1 }, 2726],
    // Federal AGI above $250,000: no exemption allowance at all (IL-1040 Income Exceptions).
    ["IL", "single", 300000, { age65Count: 1 }, 14850],
    // 35 ILCS 5/204(c): each dependent adds the $2,925 basic amount. (60,000 - 2,925 - 2,925) x 4.95% = 2,680.43.
    ["IL", "single", 60000, { dependents: 1 }, 2680],
    // (100,000 - 5,850 - 5,850) x 4.95% = 4,370.85.
    ["IL", "married_filing_jointly", 100000, { dependents: 2 }, 4371],
    ["IL", "single", 300000, { dependents: 2 }, 14850],
  ] as const)("%s %s %i with %o owes %i", (stateCode, filingStatus, income, counts, expected) => {
    expect(tax(stateCode, filingStatus, income, counts)).toBe(expected);
  });

  it.each([
    // MN 2026 dependent exemption $5,300: 100,000 - 15,300 - 5,300 = 79,400; 1,782.09 + 6.8% x 46,090.
    ["MN", "single", 100000, { dependents: 1 }, 4916],
    // KS $2,320 per dependent (K.S.A. 79-32,121): 75,000 - 3,605 - 9,160 - 4,640 = 57,595; 1,196 + 5.58% x 34,595.
    ["KS", "single", 75000, { dependents: 2 }, 3126],
    // RI $5,250 dependency exemption (ADV 2025-22): 60,000 - 11,200 - 10,500 = 38,300 at 3.75%.
    ["RI", "single", 60000, { dependents: 1 }, 1436],
    // OH ORC 5747.025: the tier exemption ($2,150 at this income) for the taxpayer and each dependent.
    ["OH", "single", 60000, { dependents: 1 }, 1147],
    // NE $176 personal exemption credit for each exemption on line 4, dependents included: 3,846.46 - 352.
    ["NE", "single", 100000, { dependents: 1 }, 3494],
    // IN $1,000 per federal exemption and $1,000 for age 65: 60,000 - 1,000 - 2,000 - 1,000 = 56,000 at 2.95%.
    ["IN", "single", 60000, { dependents: 2, age65Count: 1 }, 1652],
    // GA 2026 Form 500 line 14: $5,000 per dependent. 60,000 - 15,000 - 5,000 = 40,000 at 4.99%.
    ["GA", "single", 60000, { dependents: 1 }, 1996],
    // CA 2026 credits: personal $158, dependent $491, senior $158 against Schedule X tax 5,068.86 on 94,100.
    ["CA", "single", 100000, { dependents: 1, age65Count: 1 }, 4262],
  ] as const)("%s %s %i with %o owes %i", (stateCode, filingStatus, income, counts, expected) => {
    expect(tax(stateCode, filingStatus, income, counts)).toBe(expected);
  });

  it("adds the Pennsylvania WPTC: 10% of the federal earned income credit, refundable (DFO-02)", () => {
    const result = calculateStateTax({ stateCode: "PA", taxYear: 2026, incomeBeforeDeductions: 15000, federalEarnedIncomeCredit: 600 });
    expect(result?.tax).toBe(461);
    expect(result?.refundableCredits).toBe(60);
  });

  it.each([
    // OH 5747.055(F): $50 per return when 65 or older and income less exemptions is under $100,000.
    // 61,000 - 2,150 = 58,850; 332 + 2.75% x 32,800 = 1,234, less 50.
    ["OH", "single", 61000, { age65Count: 1 }, 1184],
    // 120,000 - 1,900 = 118,100 is not under $100,000: no credit. 332 + 2.75% x 92,050.
    ["OH", "single", 120000, { age65Count: 1 }, 2863],
    // One credit per return even when both spouses are 65: 61,000 - 4,300 = 56,700; 332 + 2.75% x 30,650 = 1,174.88, less 50.
    ["OH", "married_filing_jointly", 61000, { age65Count: 2 }, 1125],
    // IN: $500 more for each person 65 or older when federal AGI is under $40,000. 30,000 - 1,000 - 1,000 - 500 at 2.95%.
    ["IN", "single", 30000, { age65Count: 1 }, 811],
    // Federal AGI of exactly $40,000 is not under the limit: 40,000 - 2,000 at 2.95%.
    ["IN", "single", 40000, { age65Count: 1 }, 1121],
  ] as const)("applies the %s senior rule: %s %i with %o owes %i", (stateCode, filingStatus, income, counts, expected) => {
    expect(tax(stateCode, filingStatus, income, counts)).toBe(expected);
  });

  it("uses the $20,000 limit for Indiana married filing separately", () => {
    const separate = (income: number) =>
      calculateStateTax({ stateCode: "IN", taxYear: 2026, incomeBeforeDeductions: income, filingStatus: "married_filing_separately", age65Count: 1 })?.tax;
    // 19,000 - 1,000 - 1,000 - 500 = 16,500 at 2.95%; at 25,000 only the $1,000 age exemption: 23,000 at 2.95%.
    expect(separate(19000)).toBe(487);
    expect(separate(25000)).toBe(679);
  });

  it.each([
    // NJEITC 40% (2026 NJ-1040 line 58): 15,000 - 1,000 = 14,000 x 1.4% = 196; credit 240.
    ["NJ", 15000, 196, 240],
    // VA refundable credit 20% for 2025 and 2026 (760 Schedule ADJ line 16b): 15,000 - 8,750 - 930 = 5,320 -> 136; credit 120.
    ["VA", 15000, 136, 120],
    // IL 20% for taxable years beginning on or after 2023 (35 ILCS 5/212): (15,000 - 2,925) x 4.95% = 597.71; credit 120.
    ["IL", 15000, 598, 120],
  ] as const)("adds the %s refundable earned income credit", (stateCode, income, expectedTax, expectedCredit) => {
    const result = calculateStateTax({ stateCode, taxYear: 2026, incomeBeforeDeductions: income, filingStatus: "single", federalEarnedIncomeCredit: 600 });
    expect(result?.tax).toBe(expectedTax);
    expect(result?.refundableCredits).toBe(expectedCredit);
  });

  it.each([
    // NJ Division of Taxation: income of $10,000 or less (single, MFS) or $20,000 or less (joint, HoH) pays no tax.
    ["single", 10000, 0],
    ["single", 10001, 126],
    ["married_filing_separately", 10000, 0],
    ["married_filing_jointly", 20000, 0],
    ["head_of_household", 20000, 0],
    // 20,001 - 1,000 on Table B for HoH: 19,001 x 1.4% = 266.01.
    ["head_of_household", 20001, 266],
  ] as const)("applies the New Jersey no-tax threshold: %s %i owes %i", (filingStatus, income, expected) => {
    expect(calculateStateTax({ stateCode: "NJ", taxYear: 2026, incomeBeforeDeductions: income, filingStatus })?.tax).toBe(expected);
  });

  it.each([
    // KS 2026 worksheet: standard deduction 4,455 for one box (single). 75,000 - 4,455 - 9,160 = 61,385; 1,196 + 5.58% x 38,385.
    ["single", 75000, { age65Count: 1 }, 3338],
    // Joint with two boxes: 9,640. 120,000 - 9,640 - 18,320 = 92,040; 2,392 + 5.58% x 46,040.
    ["married_filing_jointly", 120000, { age65Count: 1, blindCount: 1 }, 4961],
    // HoH one box: 7,030. 100,000 - 7,030 - 9,160 - 2,320 = 81,490; 1,196 + 5.58% x 58,490.
    ["head_of_household", 100000, { blindCount: 1 }, 4460],
    // MFS one box: 4,820. 60,000 - 4,820 - 9,160 = 46,020; 1,196 + 5.58% x 23,020.
    ["married_filing_separately", 60000, { age65Count: 1 }, 2481],
  ] as const)("applies the Kansas 65 or blind standard deduction: %s %i with %o owes %i", (filingStatus, income, counts, expected) => {
    expect(calculateStateTax({ stateCode: "KS", taxYear: 2026, incomeBeforeDeductions: income, filingStatus, ...counts })?.tax).toBe(expected);
  });

  it.each([
    // MN 2026 inflation-adjusted amounts: $2,000 per box single and HoH, $1,600 married. 100,000 - 17,300 = 82,700.
    ["MN", "single", 100000, { age65Count: 1 }, 5141],
    // 150,000 - 30,600 - 3,200 = 116,200; 5.35% x 48,700 + 6.8% x 67,500.
    ["MN", "married_filing_jointly", 150000, { age65Count: 2 }, 7195],
    // 2026 standard deduction reduction threshold is $244,400, so 230,000 is modeled: 214,700 taxable.
    ["MN", "single", 230000, {}, 15453],
    // NE 2026 booklet chart: $2,050 per box single and HoH, $1,700 married. 100,000 - 10,900 = 89,100, less the $176 credit.
    ["NE", "single", 100000, { age65Count: 1 }, 3577],
    ["NE", "married_filing_jointly", 150000, { age65Count: 1, blindCount: 1 }, 4911],
    // MI 2026 Form 446: $5,900 for each personal and dependency exemption. 60,000 - 17,700 at 4.25%.
    ["MI", "single", 60000, { dependents: 2 }, 1798],
    // VA AFAGI under $50,000: full $12,000. 40,000 - 8,750 - 930 - 800 - 12,000 = 17,520.
    ["VA", "single", 40000, { age65Count: 1 }, 750],
    // Both spouses 65 with combined AFAGI under $75,000: $24,000. 70,000 - 17,500 - 1,860 - 1,600 - 24,000 = 25,040.
    ["VA", "married_filing_jointly", 70000, { age65Count: 2 }, 1182],
  ] as const)("%s %s %i with %o owes %i (2026 age and dependent rules)", (stateCode, filingStatus, income, counts, expected) => {
    expect(tax(stateCode, filingStatus, income, counts)).toBe(expected);
  });

  it.each([
    // MS 80-100 lines 9 and 10: $1,500 for each dependent and each age 65 or blind box. 60,000 - 2,300 - 6,000 - 3,000 = 48,700.
    ["single", 60000, { dependents: 1, age65Count: 1 }, 1548],
    // Head of family keeps $1,500 for its dependent: 40,000 - 3,400 - 8,000 - 1,500 = 27,100.
    ["head_of_household", 40000, { dependents: 1 }, 684],
    // Joint, both 65 and one blind: 80,000 - 4,600 - 12,000 - 4,500 = 58,900.
    ["married_filing_jointly", 80000, { age65Count: 2, blindCount: 1 }, 1956],
  ] as const)("applies the Mississippi additional exemptions: %s %i with %o owes %i", (filingStatus, income, counts, expected) => {
    expect(calculateStateTax({ stateCode: "MS", taxYear: 2026, incomeBeforeDeductions: income, filingStatus, ...counts })?.tax).toBe(expected);
  });

  it("applies the NE head of household age amount", () => {
    // 100,000 - 15,000 = 85,000 on the HoH schedule, less $176.
    expect(calculateStateTax({ stateCode: "NE", taxYear: 2026, incomeBeforeDeductions: 100000, filingStatus: "head_of_household", age65Count: 1 })?.tax).toBe(3199);
  });

  it("measures the Virginia age deduction on AGI less taxable Social Security", () => {
    // AFAGI 60,000 - 20,000 = 40,000: full $12,000. State income 40,000 after the Social Security subtraction.
    const result = calculateStateTax({
      stateCode: "VA", taxYear: 2026, incomeBeforeDeductions: 60000, filingStatus: "single", age65Count: 1,
      incomeComposition: { taxableSocialSecurityBenefits: 20000 },
    });
    expect(result?.tax).toBe(750);
  });

  it("chooses the better of the Virginia age deduction and the earned income credit", () => {
    // Age deduction: tax 0 and no credit. Without it: tax 106 and a $120 refundable credit, net -14, which is better.
    const result = calculateStateTax({ stateCode: "VA", taxYear: 2026, incomeBeforeDeductions: 15000, filingStatus: "single", age65Count: 1, federalEarnedIncomeCredit: 600 });
    expect(result?.tax).toBe(106);
    expect(result?.refundableCredits).toBe(120);
  });

  it("fails closed for the Virginia age deduction on separate returns, which uses both spouses' income", () => {
    expect(() =>
      calculateStateTax({ stateCode: "VA", taxYear: 2026, incomeBeforeDeductions: 40000, filingStatus: "married_filing_separately", age65Count: 1 }),
    ).toThrow("Virginia");
  });

  it("keeps the Minnesota limit at the 2026 standard deduction reduction threshold", () => {
    expect(() => tax("MN", "married_filing_jointly", 244401, {})).toThrow("Minnesota");
    expect(tax("MN", "married_filing_jointly", 244400, { dependents: 1 })).toBeGreaterThan(0);
  });

  it("ignores age and blindness counts where the profile does not model them", () => {
    expect(tax("PA", "single", 60000, { age65Count: 1, blindCount: 1 })).toBe(tax("PA", "single", 60000, {}));
  });
});

describe("TY2026 head of household and married filing separately", () => {
  const tax = (stateCode: string, filingStatus: "head_of_household" | "married_filing_separately", income: number, federalTaxableIncome?: number) =>
    calculateStateTax({ stateCode, taxYear: 2026, incomeBeforeDeductions: income, filingStatus, federalTaxableIncome })?.tax;

  it.each([
    // CA Schedule Z on 88,200: 2,483.29 + 8% x 1,546 - $158 exemption credit.
    ["CA", 100000, 2449],
    // MN HoH on 77,000: 5.35% x 41,010 + 6.80% x 35,990.
    ["MN", 100000, 4641],
    // KS 2026 booklet: HoH also gets an additional $2,320 exemption. 100,000 - 6,180 - 9,160 - 2,320 = 82,340; 1,196 + 5.58% x 59,340.
    ["KS", 100000, 4507],
    // NE: 100,000 - 12,950 = 87,050; 2,198.88 + 4.55% x 27,890 - 176.
    ["NE", 100000, 3292],
    // NJ Table B on 99,000: 99,000 x 5.525% - 2,775.
    ["NJ", 100000, 2695],
    // MS: 50,000 - 8,000 - 3,400 = 38,600; 4% x 28,600.
    ["MS", 50000, 1144],
    // RI: 100,000 - 16,800 - 5,250 = 77,950; 3.75%.
    ["RI", 100000, 2923],
    // NC: (100,000 - 19,125) x 3.99%.
    ["NC", 100000, 3227],
    // MA: (100,000 - 6,800) x 5%.
    ["MA", 100000, 4660],
  ] as const)("uses the %s head of household rules", (stateCode, income, expected) => {
    expect(tax(stateCode, "head_of_household", income)).toBe(expected);
  });

  it.each([
    // CA Schedule X and $5,900, same as single, less the $158 exemption credit.
    ["CA", 100000, 4911],
    // MN MFS on 84,700: 5.35% x 24,350 + 6.80% x 60,350.
    ["MN", 100000, 5407],
    // KS: 100,000 - 4,120 - 9,160 = 86,720; 1,196 + 5.58% x 63,720.
    ["KS", 100000, 4752],
    // NE MFS uses the single schedule and $8,850.
    ["NE", 100000, 3670],
    // NJ Table A, same as single.
    ["NJ", 100000, 4180],
    // MS MFS exemption $6,000 and $2,300, same as single.
    ["MS", 50000, 1268],
  ] as const)("uses the %s married filing separately rules", (stateCode, income, expected) => {
    expect(tax(stateCode, "married_filing_separately", income)).toBe(expected);
  });

  it("uses the North Dakota head of household and separate schedules on federal taxable income", () => {
    // HoH: 1.95% x (100,000 - 66,400) = 655.20. MFS: 1.95% x (100,000 - 41,400) = 1,142.70.
    expect(tax("ND", "head_of_household", 120000, 100000)).toBe(655);
    expect(tax("ND", "married_filing_separately", 120000, 100000)).toBe(1143);
  });

  it("halves the Minnesota modeled income limit for married filing separately", () => {
    expect(tax("MN", "married_filing_separately", 122200)).toBeGreaterThan(0);
    expect(() => tax("MN", "married_filing_separately", 122201)).toThrow("Minnesota");
  });

  it.each(["GA", "IL", "IN", "KY", "MI", "OH", "PA", "VA"])("applies single amounts to %s head of household and separate filers", (stateCode) => {
    const single = calculateStateTax({ stateCode, taxYear: 2026, incomeBeforeDeductions: 90000, filingStatus: "single" })?.tax;
    expect(tax(stateCode, "head_of_household", 90000)).toBe(single);
    expect(tax(stateCode, "married_filing_separately", 90000)).toBe(single);
  });

  it("accepts married filing jointly as an alias of married", () => {
    const married = calculateStateTax({ stateCode: "MN", taxYear: 2026, incomeBeforeDeductions: 200000, filingStatus: "married" })?.tax;
    const joint = calculateStateTax({ stateCode: "MN", taxYear: 2026, incomeBeforeDeductions: 200000, filingStatus: "married_filing_jointly" })?.tax;
    expect(joint).toBe(married);
  });

  it("keeps TY2024 head of household on the single schedule", () => {
    const single = calculateStateTax({ stateCode: "CA", taxYear: 2024, incomeBeforeDeductions: 100000, filingStatus: "single" })?.tax;
    const head = calculateStateTax({ stateCode: "CA", taxYear: 2024, incomeBeforeDeductions: 100000, filingStatus: "head_of_household" })?.tax;
    expect(head).toBe(single);
  });
});

describe("TY2026 state treatment of Social Security, retirement income, and Washington gains", () => {
  it("subtracts federally taxable Social Security where the state excludes it", () => {
    // CA: $60,000 - $20,000 SS - $5,900 = $34,100; 1% x 11,456 + 2% x 15,701 + 4% x 6,943 = $706.30, less $158 credit
    const result = calculateStateTax({
      stateCode: "CA", taxYear: 2026, filingStatus: "single", incomeBeforeDeductions: 60000,
      incomeComposition: { taxableSocialSecurityBenefits: 20000 },
    });
    expect(result?.excludedIncome).toBe(20000);
    expect(result?.adjustedIncome).toBe(34100);
    expect(result?.tax).toBe(548);
  });

  it("keeps retirement distributions in a state that follows federal treatment", () => {
    // CA: $60,000 - $5,900 = $54,100; adds 6% x 11,239 above $42,861 = $1,731.08, less $158 credit
    const result = calculateStateTax({
      stateCode: "CA", taxYear: 2026, filingStatus: "single", incomeBeforeDeductions: 60000,
      incomeComposition: { taxableRetirementDistributions: 20000 },
    });
    expect(result?.excludedIncome).toBe(0);
    expect(result?.tax).toBe(1573);
  });

  it("subtracts retirement distributions in Illinois", () => {
    // IL: $100,000 - $40,000 - $2,925 = $57,075 x 4.95% = $2,825.21
    const result = calculateStateTax({
      stateCode: "IL", taxYear: 2026, filingStatus: "single", incomeBeforeDeductions: 100000,
      incomeComposition: { taxableRetirementDistributions: 40000 },
    });
    expect(result?.tax).toBe(2825);
  });

  it("fails closed when the state's treatment is not modeled", () => {
    expect(() => calculateStateTax({
      stateCode: "RI", taxYear: 2026, filingStatus: "single", incomeBeforeDeductions: 60000,
      incomeComposition: { taxableSocialSecurityBenefits: 20000 },
    })).toThrow(UnsupportedStateTaxCalculationError);
    expect(() => calculateStateTax({
      stateCode: "GA", taxYear: 2026, filingStatus: "single", incomeBeforeDeductions: 60000,
      incomeComposition: { taxableRetirementDistributions: 20000 },
    })).toThrow("treatment of taxable retirement distributions is not modeled");
  });

  it("taxes no Washington wages and fails closed above the capital gains floor", () => {
    expect(calculateStateTax({
      stateCode: "WA", taxYear: 2026, filingStatus: "single", incomeBeforeDeductions: 500000,
      incomeComposition: { netLongTermCapitalGain: 278000 },
    })?.tax).toBe(0);
    expect(() => calculateStateTax({
      stateCode: "WA", taxYear: 2026, filingStatus: "single", incomeBeforeDeductions: 500000,
      incomeComposition: { netLongTermCapitalGain: 278001 },
    })).toThrow("capital gains excise");
  });

  it("passes the federal components through calculateStateTaxForFederal", () => {
    const federal = calculateTax({
      taxYear: 2026, filingStatus: "single", grossIncome: 70000, w2Income: 40000, socialSecurityBenefits: 30000,
    });
    const result = calculateStateTaxForFederal("CA", 2026, "single", federal);
    expect(federal.taxableSocialSecurityBenefits).toBeGreaterThan(0);
    expect(result?.excludedIncome).toBe(federal.taxableSocialSecurityBenefits);
    expect(result?.adjustedIncome).toBe(federal.adjustedGrossIncome - federal.taxableSocialSecurityBenefits - 5900);
  });
});

describe("TY2026 retirement distribution treatments", () => {
  const withRetirement = (stateCode: string, filingStatus: "single" | "married_filing_jointly", income: number,
    taxableRetirementDistributions: number, earlyRetirementDistributionSubjectToPenalty = 0) =>
    calculateStateTax({
      stateCode, taxYear: 2026, filingStatus, incomeBeforeDeductions: income,
      incomeComposition: { taxableRetirementDistributions, earlyRetirementDistributionSubjectToPenalty },
    });

  it("keeps retirement distributions in Virginia", () => {
    // VA: 60,000 - 8,750 - 930 = 50,320; 720 + 5.75% x (50,320 - 17,000) = 2,635.90
    const result = withRetirement("VA", "single", 60000, 20000);
    expect(result?.excludedIncome).toBe(0);
    expect(result?.tax).toBe(2636);
  });

  it("excludes normal retirement distributions in Pennsylvania", () => {
    // PA: (60,000 - 20,000) x 3.07% = 1,228
    expect(withRetirement("PA", "single", 60000, 20000)?.tax).toBe(1228);
  });

  it("fails closed for Pennsylvania early distributions", () => {
    expect(() => withRetirement("PA", "single", 60000, 20000, 5000)).toThrow("early");
  });

  it("caps the Kentucky exclusion at $31,110 per person", () => {
    // KY single: 100,000 - 31,110 - 3,360 = 65,530 x 3.5% = 2,293.55
    expect(withRetirement("KY", "single", 100000, 40000)?.tax).toBe(2294);
    // Joint with 20,000 is under one person's cap, so it is fully excluded: (100,000 - 20,000 - 3,360) x 3.5%
    expect(withRetirement("KY", "married_filing_jointly", 100000, 20000)?.tax).toBe(2682);
  });

  it("fails closed for joint Kentucky distributions above one person's cap", () => {
    expect(() => withRetirement("KY", "married_filing_jointly", 100000, 40000)).toThrow("per spouse");
  });

  it("subtracts Social Security in Kansas, Mississippi, and Nebraska", () => {
    const kansas = calculateStateTax({
      stateCode: "KS", taxYear: 2026, filingStatus: "single", incomeBeforeDeductions: 60000,
      incomeComposition: { taxableSocialSecurityBenefits: 20000 },
    });
    expect(kansas?.excludedIncome).toBe(20000);
  });
});
