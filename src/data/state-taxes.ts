/**
 * State income tax reference metadata for all 50 states and DC.
 *
 * STATE_TAX_DATA is reference-only and may span source years. Numeric calculations
 * use STATE_TAX_CALCULATION_DATA and require an exact tax-year profile.
 *
 * Sources:
 *   Tax Foundation: "State Individual Income Tax Rates and Brackets" (2024)
 *   Federation of Tax Administrators: state tax rate tables
 *   Individual state department of revenue websites
 */

export type StateTaxType = "none" | "flat" | "graduated";

export interface StateBracket {
  min: number;
  max: number | null;
  rate: number;
  /** Published tax at min; replaces the accumulated amount when set (New York rounds it to whole dollars). */
  base?: number;
}

/** Recapture worksheet that applies when taxable income is more than `over`. */
export interface RecaptureWorksheet {
  over: number;
  recaptureBase: number;
  incrementalBenefit: number;
}

/**
 * Credit for federal AGI up to and including maxIncome; the first matching tier wins, no match means zero.
 * amounts[i] is the credit for i + 1 people in the household; larger households add beyondLast per person.
 */
export interface IncomeTier {
  maxIncome: number;
  amounts: number[];
  beyondLast?: number;
}

export interface LocalTaxInfo {
  name: string;
  rate: number;
  nonResidentRate?: number;
  notes?: string;
}

export interface StateInfo {
  code: string;
  name: string;
  taxType: StateTaxType;
  topRate: number;
  brackets?: StateBracket[];
  marriedBrackets?: StateBracket[];
  standardDeduction?: { single: number; married: number };
  personalExemption?: { single: number; married: number };
  /** Personal exemption is disallowed when income exceeds this amount. */
  exemptionIncomeLimit?: { single: number; married: number };
  /** Per-person exemption chosen by income tier; first matching tier wins, no match means zero. */
  personalExemptionTiers?: { maxIncome: number; inclusive: boolean; amountPerPerson: number }[];
  /** Flat tax with a zero-tax threshold: none at or below threshold, else baseTax plus topRate on the excess. */
  thresholdTax?: { threshold: number; baseTax: number };
  /** Nonrefundable credit subtracted from computed tax, never below zero. */
  personalCredit?: { single: number; married: number };
  /** Credit reduced by reductionPerExemption per exemption for each step (or part) of federal AGI above agiThreshold. */
  personalCreditPhaseout?: { agiThreshold: { single: number; married: number }; step: number; reductionPerExemption: number };
  /** Refundable state earned income credit: rate x federal EIC, less the income-tiered credit allowed when set. */
  earnedIncomeCredit?: { rate: number; lessIncomeTieredCredit: boolean; source: string };
  /**
   * Amount for each person age 65 or older and for each blind person: an exemption (default, inside any exemption
   * income limit) or a credit (kind "credit", inside the personal credit phase-out). unmodeled* name rules the
   * planner warns about.
   */
  ageBlindExemption?: {
    age65: number;
    blind: number;
    source: string;
    kind?: "credit";
    /** Joint-return amounts when they differ from the single amounts. */
    married?: { age65: number; blind: number };
    /** Extra exemption per person 65 or older when federal AGI is under the limit (Indiana). */
    age65LowIncomeExtra?: { amount: number; agiBelow: number; agiBelowSeparate: number };
    /** Nonrefundable credit per return when anyone is 65 or older and income less exemptions is under the limit (Ohio). */
    age65CreditPerReturn?: { amount: number; adjustedIncomeBelow: number };
    unmodeledAgeRule?: string;
    unmodeledBlindRule?: string;
  };
  /** Exemption per dependent, applied when the caller passes a dependent count. */
  dependentExemption?: number;
  /** Nonrefundable credit per dependent, inside the personal credit phase-out. */
  dependentCredit?: number;
  /** Dependents above this AGI are not modeled (an exemption reduction), so the calculation fails closed. */
  dependentExemptionIncomeLimit?: { single: number; married: number };
  /**
   * Deduction for each person 65 or older, reduced $1 for each $1 of AGI less taxable Social Security above the
   * limit (Virginia). Separate returns fail closed because the limit uses both spouses' income.
   */
  ageDeduction?: { amountPerPerson: number; incomeLimit: { single: number; married: number }; excludesEarnedIncomeCredit: boolean; source: string };
  /** No tax when state income is at or below this amount (New Jersey filing threshold). */
  noTaxAtOrBelowIncome?: { single: number; married: number };
  /** A dependent rule the profile leaves out; the planner warns about it. */
  unmodeledDependentRule?: string;
  /** The state has its own alternative minimum tax; an ISO exercise spread fails closed. Value names the form. */
  stateAlternativeMinimumTax?: string;
  /**
   * How a positive ISO exercise spread is taxed: "federal" adds nothing (no regular income at exercise),
   * "compensation_at_exercise" adds it to state income. Undeclared fails closed. Sources cite each declaration.
   */
  isoExerciseSpreadTreatment?: { treatment: "federal" | "compensation_at_exercise"; source: string };
  /** Nonrefundable credit chosen by federal AGI tier and household size (New York household credit). */
  incomeTieredCredit?: { single: IncomeTier[]; married: IncomeTier[] };
  /**
   * New York tax benefit recapture. Up to the first worksheet's `over`, the tax moves from the schedule toward
   * flatRate x taxable income as state AGI rises through phaseInRange above agiThreshold. Above it, the worksheet
   * with the highest `over` below taxable income adds recaptureBase plus incrementalBenefit x the phase-in fraction.
   * Above allIncomeAgi topRate applies to all taxable income.
   */
  taxBenefitRecapture?: {
    agiThreshold: number;
    phaseInRange: number;
    flatRate: { single: number; married: number };
    worksheets: { single: RecaptureWorksheet[]; married: RecaptureWorksheet[] };
    allIncomeAgi: number;
  };
  /** TY2026+: verified HoH and MFS rules. A missing key makes those statuses fail closed; {} means single amounts apply. */
  filingStatusOverrides?: Partial<Record<"head_of_household" | "married_filing_separately", FilingStatusOverride>>;
  /** Tax base: federal taxable income replaces the state deduction model when set. */
  incomeBase?: "federal_taxable_income";
  /** Income above this is not modeled (for example a deduction phase-out), so the calculation fails closed. */
  maxModeledIncome?: number;
  /**
   * Treatment of federally taxable Social Security and retirement distributions included in federal AGI.
   * "excluded" subtracts them; "taxed" keeps them; an undeclared type fails closed when the amount is positive.
   */
  federalIncomeTreatment?: {
    socialSecurity?: "excluded" | "taxed";
    /**
     * "excluded_unless_early": normal distributions excluded, early (federal penalty) distributions fail closed.
     * "capped_per_person": excluded up to retirementExclusionCapPerPerson for each spouse.
     */
    retirementDistributions?: "excluded" | "taxed" | "excluded_unless_early" | "capped_per_person";
    retirementExclusionCapPerPerson?: number;
    sources: string[];
  };
  /** Capital gains excise (Washington): no tax when net long-term gains are at or below this amount, else fails closed. */
  capitalGainsExciseNoTaxAtOrBelow?: number;
  notes?: string;
  saltDeductionOnFederal: boolean;
  localTaxes?: boolean;
  localTaxData?: LocalTaxInfo[];
}

/** Head of household or married filing separately rules; unset fields use the single amounts. */
export interface FilingStatusOverride {
  brackets?: StateBracket[];
  standardDeduction?: number;
  personalExemption?: number;
  exemptionIncomeLimit?: number;
  personalCredit?: number;
  personalCreditPhaseout?: { agiThreshold: number; step: number };
  incomeTieredCredit?: IncomeTier[];
  taxBenefitRecapture?: { flatRate: number; worksheets: RecaptureWorksheet[] };
  maxModeledIncome?: number;
  dependentExemptionIncomeLimit?: number;
  ageBlindPerPerson?: number;
  noTaxAtOrBelowIncome?: number;
  /** Income at or below this is not modeled for the status, so the calculation fails closed. */
  minModeledIncome?: number;
}

export interface StateCalculationInfo extends StateInfo {
  taxYear: number;
  source: string;
}

export const STATE_TAX_DATA: Record<string, StateInfo> = {
  // === NO INCOME TAX ===
  AK: { code: "AK", name: "Alaska", taxType: "none", topRate: 0, saltDeductionOnFederal: false },
  FL: { code: "FL", name: "Florida", taxType: "none", topRate: 0, saltDeductionOnFederal: false },
  NV: { code: "NV", name: "Nevada", taxType: "none", topRate: 0, saltDeductionOnFederal: false },
  NH: { code: "NH", name: "New Hampshire", taxType: "none", topRate: 0, saltDeductionOnFederal: false, notes: "No tax on wages. Interest/dividends tax repealed as of 2025" },
  SD: { code: "SD", name: "South Dakota", taxType: "none", topRate: 0, saltDeductionOnFederal: false },
  TN: { code: "TN", name: "Tennessee", taxType: "none", topRate: 0, saltDeductionOnFederal: false },
  TX: { code: "TX", name: "Texas", taxType: "none", topRate: 0, saltDeductionOnFederal: false },
  WA: { code: "WA", name: "Washington", taxType: "none", topRate: 0, saltDeductionOnFederal: false, notes: "No income tax but has 7% capital gains tax on gains over $270,000 (TY2024)" },
  WY: { code: "WY", name: "Wyoming", taxType: "none", topRate: 0, saltDeductionOnFederal: false },

  // === FLAT TAX STATES ===
  AZ: { code: "AZ", name: "Arizona", taxType: "flat", topRate: 0.025, saltDeductionOnFederal: true, standardDeduction: { single: 14600, married: 29200 } },
  CO: { code: "CO", name: "Colorado", taxType: "flat", topRate: 0.044, saltDeductionOnFederal: true },
  GA: { code: "GA", name: "Georgia", taxType: "flat", topRate: 0.0539, saltDeductionOnFederal: true, standardDeduction: { single: 12000, married: 24000 }, notes: "Transitioning to flat tax, rate decreasing annually" },
  ID: { code: "ID", name: "Idaho", taxType: "flat", topRate: 0.058, saltDeductionOnFederal: true },
  IL: { code: "IL", name: "Illinois", taxType: "flat", topRate: 0.0495, saltDeductionOnFederal: true, personalExemption: { single: 2625, married: 5250 } },
  IN: {
    code: "IN", name: "Indiana", taxType: "flat", topRate: 0.03, saltDeductionOnFederal: true, localTaxes: true, notes: "Counties impose additional income tax (0.25%-3.38%). State rate 3.0% for TY2025", localTaxData: [
      { name: "Marion County (Indianapolis)", rate: 0.0202 },
      { name: "Allen County (Fort Wayne)", rate: 0.0159 },
      { name: "Lake County", rate: 0.015 },
    ]
  },
  IA: { code: "IA", name: "Iowa", taxType: "flat", topRate: 0.038, saltDeductionOnFederal: true, notes: "Transitioned to flat tax in 2025" },
  KS: { code: "KS", name: "Kansas", taxType: "flat", topRate: 0.057, saltDeductionOnFederal: true, standardDeduction: { single: 3500, married: 8000 } },
  KY: { code: "KY", name: "Kentucky", taxType: "flat", topRate: 0.04, saltDeductionOnFederal: true, standardDeduction: { single: 3160, married: 6320 } },
  MA: { code: "MA", name: "Massachusetts", taxType: "flat", topRate: 0.05, saltDeductionOnFederal: true, notes: "Additional 4% surtax on income over $1M (total 9%)" },
  MI: {
    code: "MI", name: "Michigan", taxType: "flat", topRate: 0.0425, saltDeductionOnFederal: true, personalExemption: { single: 5600, married: 11200 }, localTaxes: true, localTaxData: [
      { name: "Detroit", rate: 0.024, nonResidentRate: 0.012 },
      { name: "Grand Rapids", rate: 0.015, nonResidentRate: 0.0075 },
      { name: "Other MI cities (24 total)", rate: 0.01, nonResidentRate: 0.005, notes: "Standard rate for most MI cities" },
    ]
  },
  MS: { code: "MS", name: "Mississippi", taxType: "flat", topRate: 0.04, saltDeductionOnFederal: true, notes: "TY2026 rate is 4% on taxable income above $10,000 after exemptions and the standard deduction." },
  NC: { code: "NC", name: "North Carolina", taxType: "flat", topRate: 0.045, saltDeductionOnFederal: true, standardDeduction: { single: 12750, married: 25500 } },
  ND: { code: "ND", name: "North Dakota", taxType: "flat", topRate: 0.0195, saltDeductionOnFederal: true },
  PA: {
    code: "PA", name: "Pennsylvania", taxType: "flat", topRate: 0.0307, saltDeductionOnFederal: true, localTaxes: true, notes: "Philadelphia and other cities impose local income tax", localTaxData: [
      { name: "Philadelphia", rate: 0.0374, nonResidentRate: 0.0343, notes: "Rates effective Jul 1, 2025. Wage tax on all earned income" },
      { name: "Pittsburgh", rate: 0.03, notes: "Residents: 3.0%" },
    ]
  },
  UT: { code: "UT", name: "Utah", taxType: "flat", topRate: 0.0465, saltDeductionOnFederal: true },

  // === GRADUATED TAX STATES (selected major ones with brackets) ===
  AL: {
    code: "AL", name: "Alabama", taxType: "graduated", topRate: 0.05, saltDeductionOnFederal: true, brackets: [
      { min: 0, max: 500, rate: 0.02 }, { min: 500, max: 3000, rate: 0.04 }, { min: 3000, max: null, rate: 0.05 },
    ]
  },
  AR: { code: "AR", name: "Arkansas", taxType: "graduated", topRate: 0.039, saltDeductionOnFederal: true },
  CA: {
    code: "CA", name: "California", taxType: "graduated", topRate: 0.133, saltDeductionOnFederal: true, brackets: [
      { min: 0, max: 10756, rate: 0.01 }, { min: 10756, max: 25499, rate: 0.02 }, { min: 25499, max: 40245, rate: 0.04 },
      { min: 40245, max: 55866, rate: 0.06 }, { min: 55866, max: 70606, rate: 0.08 }, { min: 70606, max: 360659, rate: 0.093 },
      { min: 360659, max: 432787, rate: 0.103 }, { min: 432787, max: 721314, rate: 0.113 }, { min: 721314, max: 1000000, rate: 0.123 },
      { min: 1000000, max: null, rate: 0.133 },
    ], marriedBrackets: [
      { min: 0, max: 21512, rate: 0.01 }, { min: 21512, max: 50998, rate: 0.02 }, { min: 50998, max: 80490, rate: 0.04 },
      { min: 80490, max: 111732, rate: 0.06 }, { min: 111732, max: 141212, rate: 0.08 }, { min: 141212, max: 721318, rate: 0.093 },
      { min: 721318, max: 865574, rate: 0.103 }, { min: 865574, max: 1000000, rate: 0.113 }, { min: 1000000, max: 1442628, rate: 0.123 },
      { min: 1442628, max: null, rate: 0.133 },
    ], standardDeduction: { single: 5540, married: 11080 }, stateAlternativeMinimumTax: "FTB Schedule P (540)", notes: "TY2024 FTB rate schedules. The 1% mental-health tax starts at $1M for every filing status."
  },
  CT: {
    code: "CT", name: "Connecticut", taxType: "graduated", topRate: 0.0699, saltDeductionOnFederal: true, brackets: [
      { min: 0, max: 10000, rate: 0.03 }, { min: 10000, max: 50000, rate: 0.05 }, { min: 50000, max: 100000, rate: 0.055 },
      { min: 100000, max: 200000, rate: 0.06 }, { min: 200000, max: 250000, rate: 0.065 }, { min: 250000, max: 500000, rate: 0.069 },
      { min: 500000, max: null, rate: 0.0699 },
    ]
  },
  DE: {
    code: "DE", name: "Delaware", taxType: "graduated", topRate: 0.066, saltDeductionOnFederal: true, brackets: [
      { min: 0, max: 2000, rate: 0.0 }, { min: 2000, max: 5000, rate: 0.022 }, { min: 5000, max: 10000, rate: 0.039 },
      { min: 10000, max: 20000, rate: 0.048 }, { min: 20000, max: 25000, rate: 0.052 }, { min: 25000, max: 60000, rate: 0.0555 },
      { min: 60000, max: null, rate: 0.066 },
    ], standardDeduction: { single: 3250, married: 6500 }
  },
  HI: {
    code: "HI", name: "Hawaii", taxType: "graduated", topRate: 0.11, saltDeductionOnFederal: true, brackets: [
      { min: 0, max: 2400, rate: 0.014 }, { min: 2400, max: 4800, rate: 0.032 }, { min: 4800, max: 9600, rate: 0.055 },
      { min: 9600, max: 14400, rate: 0.064 }, { min: 14400, max: 19200, rate: 0.068 }, { min: 19200, max: 24000, rate: 0.072 },
      { min: 24000, max: 36000, rate: 0.076 }, { min: 36000, max: 48000, rate: 0.079 }, { min: 48000, max: 150000, rate: 0.0825 },
      { min: 150000, max: 175000, rate: 0.09 }, { min: 175000, max: 200000, rate: 0.10 }, { min: 200000, max: null, rate: 0.11 },
    ], standardDeduction: { single: 2200, married: 4400 }
  },
  LA: { code: "LA", name: "Louisiana", taxType: "graduated", topRate: 0.045, saltDeductionOnFederal: true },
  ME: { code: "ME", name: "Maine", taxType: "graduated", topRate: 0.0715, saltDeductionOnFederal: true },
  MD: {
    code: "MD", name: "Maryland", taxType: "graduated", topRate: 0.0575, saltDeductionOnFederal: true, localTaxes: true, notes: "All counties impose additional 2.25%-3.2% income tax", localTaxData: [
      { name: "Montgomery County", rate: 0.032 },
      { name: "Howard County", rate: 0.032 },
      { name: "Baltimore City", rate: 0.032 },
      { name: "Prince George's County", rate: 0.032 },
      { name: "Anne Arundel County", rate: 0.0281 },
      { name: "Other MD counties", rate: 0.0275, notes: "Range: 2.25%-3.2%" },
    ]
  },
  MN: {
    code: "MN", name: "Minnesota", taxType: "graduated", topRate: 0.0985, saltDeductionOnFederal: true, brackets: [
      { min: 0, max: 30070, rate: 0.0535 }, { min: 30070, max: 98760, rate: 0.068 },
      { min: 98760, max: 183340, rate: 0.0785 }, { min: 183340, max: null, rate: 0.0985 },
    ], standardDeduction: { single: 14575, married: 29150 }, stateAlternativeMinimumTax: "Minnesota Schedule M1MT"
  },
  MO: {
    code: "MO", name: "Missouri", taxType: "graduated", topRate: 0.048, saltDeductionOnFederal: true, brackets: [
      { min: 0, max: 1207, rate: 0.02 }, { min: 1207, max: 2414, rate: 0.025 }, { min: 2414, max: 3621, rate: 0.03 },
      { min: 3621, max: 4828, rate: 0.035 }, { min: 4828, max: 6035, rate: 0.04 }, { min: 6035, max: 7242, rate: 0.045 },
      { min: 7242, max: null, rate: 0.048 },
    ], standardDeduction: { single: 14600, married: 29200 }
  },
  MT: { code: "MT", name: "Montana", taxType: "graduated", topRate: 0.059, saltDeductionOnFederal: true },
  NE: { code: "NE", name: "Nebraska", taxType: "graduated", topRate: 0.0564, saltDeductionOnFederal: true },
  NJ: {
    code: "NJ", name: "New Jersey", taxType: "graduated", topRate: 0.1075, saltDeductionOnFederal: true, brackets: [
      { min: 0, max: 20000, rate: 0.014 }, { min: 20000, max: 35000, rate: 0.0175 }, { min: 35000, max: 40000, rate: 0.035 },
      { min: 40000, max: 75000, rate: 0.05525 }, { min: 75000, max: 500000, rate: 0.0637 }, { min: 500000, max: 1000000, rate: 0.0897 },
      { min: 1000000, max: null, rate: 0.1075 },
    ], notes: "10.75% on income over $1M"
  },
  NM: { code: "NM", name: "New Mexico", taxType: "graduated", topRate: 0.059, saltDeductionOnFederal: true },
  NY: {
    code: "NY", name: "New York", taxType: "graduated", topRate: 0.109, saltDeductionOnFederal: true, brackets: [
      { min: 0, max: 8500, rate: 0.04 }, { min: 8500, max: 11700, rate: 0.045 }, { min: 11700, max: 13900, rate: 0.0525 },
      { min: 13900, max: 80650, rate: 0.055 }, { min: 80650, max: 215400, rate: 0.06 }, { min: 215400, max: 1077550, rate: 0.0685 },
      { min: 1077550, max: 5000000, rate: 0.0965 }, { min: 5000000, max: 25000000, rate: 0.103 }, { min: 25000000, max: null, rate: 0.109 },
    ], standardDeduction: { single: 8000, married: 16050 }, localTaxes: true, notes: "NYC imposes additional 3.078%-3.876% income tax", localTaxData: [
      { name: "New York City", rate: 0.03876, notes: "Progressive: 3.078% (<$12K), 3.762% ($12K-$25K), 3.819% ($25K-$50K), 3.876% (>$50K). Residents only" },
      { name: "Yonkers", rate: 0.01959, notes: "16.75% surcharge on NY state tax. Non-residents: 0.5% of wages" },
    ]
  },
  OH: {
    code: "OH", name: "Ohio", taxType: "graduated", topRate: 0.035, saltDeductionOnFederal: true, localTaxes: true, localTaxData: [
      { name: "Columbus", rate: 0.025 },
      { name: "Cleveland", rate: 0.025 },
      { name: "Cincinnati", rate: 0.018 },
      { name: "Other OH cities (600+)", rate: 0.02, notes: "Range: 0.5%-3.0%. Most cities 1.5%-2.5%" },
    ]
  },
  OK: { code: "OK", name: "Oklahoma", taxType: "graduated", topRate: 0.0475, saltDeductionOnFederal: true },
  OR: {
    code: "OR", name: "Oregon", taxType: "graduated", topRate: 0.099, saltDeductionOnFederal: true, brackets: [
      { min: 0, max: 4050, rate: 0.0475 }, { min: 4050, max: 10200, rate: 0.0675 },
      { min: 10200, max: 125000, rate: 0.0875 }, { min: 125000, max: null, rate: 0.099 },
    ], standardDeduction: { single: 2745, married: 5495 }, notes: "No sales tax but high income tax"
  },
  RI: { code: "RI", name: "Rhode Island", taxType: "graduated", topRate: 0.0599, saltDeductionOnFederal: true },
  SC: { code: "SC", name: "South Carolina", taxType: "graduated", topRate: 0.064, saltDeductionOnFederal: true },
  VT: { code: "VT", name: "Vermont", taxType: "graduated", topRate: 0.0875, saltDeductionOnFederal: true },
  VA: { code: "VA", name: "Virginia", taxType: "graduated", topRate: 0.0575, saltDeductionOnFederal: true, standardDeduction: { single: 8000, married: 16000 } },
  WV: { code: "WV", name: "West Virginia", taxType: "graduated", topRate: 0.0512, saltDeductionOnFederal: true },
  WI: { code: "WI", name: "Wisconsin", taxType: "graduated", topRate: 0.0765, saltDeductionOnFederal: true },
  DC: { code: "DC", name: "District of Columbia", taxType: "graduated", topRate: 0.1075, saltDeductionOnFederal: true },
};

const NO_BROAD_INCOME_TAX_CODES = ["AK", "FL", "NV", "SD", "TN", "TX", "WY"] as const;

function createCalculationProfile(
  stateCode: string,
  taxYear: number,
  source: string,
  overrides: Partial<StateInfo> = {},
): StateCalculationInfo {
  const state = STATE_TAX_DATA[stateCode];
  if (!state) {
    throw new Error(`Unknown state calculation profile: ${stateCode}`);
  }
  return { ...state, ...overrides, taxYear, source };
}

// FTB TY2026 Schedules X and Y with the 1% Mental Health Services Tax spliced in above $1,000,000.
const CA_2026_SINGLE: StateBracket[] = [
  { min: 0, max: 11456, rate: 0.01 }, { min: 11456, max: 27157, rate: 0.02 }, { min: 27157, max: 42861, rate: 0.04 },
  { min: 42861, max: 59498, rate: 0.06 }, { min: 59498, max: 75197, rate: 0.08 }, { min: 75197, max: 384109, rate: 0.093 },
  { min: 384109, max: 460927, rate: 0.103 }, { min: 460927, max: 768213, rate: 0.113 }, { min: 768213, max: 1000000, rate: 0.123 },
  { min: 1000000, max: null, rate: 0.133 },
];
const CA_2026_JOINT: StateBracket[] = [
  { min: 0, max: 22912, rate: 0.01 }, { min: 22912, max: 54314, rate: 0.02 }, { min: 54314, max: 85722, rate: 0.04 },
  { min: 85722, max: 118996, rate: 0.06 }, { min: 118996, max: 150394, rate: 0.08 }, { min: 150394, max: 768218, rate: 0.093 },
  { min: 768218, max: 921854, rate: 0.103 }, { min: 921854, max: 1000000, rate: 0.113 }, { min: 1000000, max: 1536426, rate: 0.123 },
  { min: 1536426, max: null, rate: 0.133 },
];

// Virginia uses one schedule for every filing status (Code of Virginia 58.1-320).
// Rhode Island uniform schedule for every filing status (ADV 2025-22).
const RI_2026_BRACKETS: StateBracket[] = [
  { min: 0, max: 82050, rate: 0.0375 }, { min: 82050, max: 186450, rate: 0.0475 }, { min: 186450, max: null, rate: 0.0599 },
];

// Nebraska 2026 brackets (Rate Chronologies Rev. 2-2026); the rate is 4.55% above the third bracket start.
const NE_2026_SINGLE: StateBracket[] = [
  { min: 0, max: 4130, rate: 0.0246 }, { min: 4130, max: 24760, rate: 0.0351 },
  { min: 24760, max: 39900, rate: 0.0455 }, { min: 39900, max: null, rate: 0.0455 },
];
const NE_2026_JOINT: StateBracket[] = [
  { min: 0, max: 8250, rate: 0.0246 }, { min: 8250, max: 49530, rate: 0.0351 },
  { min: 49530, max: 79800, rate: 0.0455 }, { min: 79800, max: null, rate: 0.0455 },
];

// Minnesota 2026 brackets (DOR press release, December 16, 2025).
const MN_2026_SINGLE: StateBracket[] = [
  { min: 0, max: 33310, rate: 0.0535 }, { min: 33310, max: 109430, rate: 0.068 },
  { min: 109430, max: 203150, rate: 0.0785 }, { min: 203150, max: null, rate: 0.0985 },
];
const MN_2026_JOINT: StateBracket[] = [
  { min: 0, max: 48700, rate: 0.0535 }, { min: 48700, max: 193480, rate: 0.068 },
  { min: 193480, max: 337930, rate: 0.0785 }, { min: 337930, max: null, rate: 0.0985 },
];

// North Dakota 2026 Forms ND-1 and ND-EZ tax rate schedules (2026 Form ND-1ES).
const ND_2026_SINGLE: StateBracket[] = [
  { min: 0, max: 49575, rate: 0 }, { min: 49575, max: 250400, rate: 0.0195 }, { min: 250400, max: null, rate: 0.025 },
];
const ND_2026_JOINT: StateBracket[] = [
  { min: 0, max: 82800, rate: 0 }, { min: 82800, max: 304850, rate: 0.0195 }, { min: 304850, max: null, rate: 0.025 },
];

const ND_2026_HEAD: StateBracket[] = [
  { min: 0, max: 66400, rate: 0 }, { min: 66400, max: 277600, rate: 0.0195 }, { min: 277600, max: null, rate: 0.025 },
];
const ND_2026_SEPARATE: StateBracket[] = [
  { min: 0, max: 41400, rate: 0 }, { min: 41400, max: 152425, rate: 0.0195 }, { min: 152425, max: null, rate: 0.025 },
];

// Kansas K.S.A. 79-32,110 for tax year 2024 and after.
const MN_2026_HEAD: StateBracket[] = [
  { min: 0, max: 41010, rate: 0.0535 }, { min: 41010, max: 164800, rate: 0.068 },
  { min: 164800, max: 270060, rate: 0.0785 }, { min: 270060, max: null, rate: 0.0985 },
];
const MN_2026_SEPARATE: StateBracket[] = [
  { min: 0, max: 24350, rate: 0.0535 }, { min: 24350, max: 96740, rate: 0.068 },
  { min: 96740, max: 168965, rate: 0.0785 }, { min: 168965, max: null, rate: 0.0985 },
];

const KS_SINGLE: StateBracket[] = [{ min: 0, max: 23000, rate: 0.052 }, { min: 23000, max: null, rate: 0.0558 }];
const KS_JOINT: StateBracket[] = [{ min: 0, max: 46000, rate: 0.052 }, { min: 46000, max: null, rate: 0.0558 }];

const NE_2026_HEAD: StateBracket[] = [
  { min: 0, max: 7700, rate: 0.0246 }, { min: 7700, max: 39620, rate: 0.0351 },
  { min: 39620, max: 59160, rate: 0.0455 }, { min: 59160, max: null, rate: 0.0455 },
];

const VA_BRACKETS: StateBracket[] = [
  { min: 0, max: 3000, rate: 0.02 }, { min: 3000, max: 5000, rate: 0.03 },
  { min: 5000, max: 17000, rate: 0.05 }, { min: 17000, max: null, rate: 0.0575 },
];

// New Jersey 2026 Tax Rate Schedules: Table A (single, MFS) and Table B (MFJ, HoH, surviving spouse).
const NJ_TABLE_A: StateBracket[] = [
  { min: 0, max: 20000, rate: 0.014 }, { min: 20000, max: 35000, rate: 0.0175 }, { min: 35000, max: 40000, rate: 0.035 },
  { min: 40000, max: 75000, rate: 0.05525 }, { min: 75000, max: 500000, rate: 0.0637 }, { min: 500000, max: 1000000, rate: 0.0897 },
  { min: 1000000, max: null, rate: 0.1075 },
];
const NJ_TABLE_B: StateBracket[] = [
  { min: 0, max: 20000, rate: 0.014 }, { min: 20000, max: 50000, rate: 0.0175 }, { min: 50000, max: 70000, rate: 0.0245 },
  { min: 70000, max: 80000, rate: 0.035 }, { min: 80000, max: 150000, rate: 0.05525 }, { min: 150000, max: 500000, rate: 0.0637 },
  { min: 500000, max: 1000000, rate: 0.0897 }, { min: 1000000, max: null, rate: 0.1075 },
];

// New York 2026 tax rates (IT-2105-I 2026, page 10), with the published whole-dollar bases.
const ny = (rows: [number, number, number][]): StateBracket[] =>
  rows.map(([min, base, rate], index) => ({ min, max: rows[index + 1]?.[0] ?? null, rate, base }));
const NY_2026_SINGLE = ny([
  [0, 0, 0.039], [8500, 332, 0.044], [11700, 473, 0.0515], [13900, 586, 0.054], [80650, 4191, 0.059],
  [215400, 12141, 0.0685], [1077550, 71198, 0.0965], [5000000, 449714, 0.103], [25000000, 2509714, 0.109],
]);
const NY_2026_JOINT = ny([
  [0, 0, 0.039], [17150, 669, 0.044], [23600, 953, 0.0515], [27900, 1174, 0.054], [161550, 8391, 0.059],
  [323200, 17928, 0.0685], [2155350, 143430, 0.0965], [5000000, 417939, 0.103], [25000000, 2477939, 0.109],
]);
const NY_2026_HEAD = ny([
  [0, 0, 0.039], [12800, 499, 0.044], [17650, 712, 0.0515], [20900, 879, 0.054], [107650, 5564, 0.059],
  [269300, 15101, 0.0685], [1616450, 107381, 0.0965], [5000000, 433894, 0.103], [25000000, 2493894, 0.109],
]);
// IT-2105-I (2026) worksheets 2 to 5 (joint), 8 to 10 (single, MFS), and 13 to 15 (HoH): taxable income over, base, increment.
const recapture = (rows: [number, number, number][]): RecaptureWorksheet[] =>
  rows.map(([over, recaptureBase, incrementalBenefit]) => ({ over, recaptureBase, incrementalBenefit }));
const NY_RECAPTURE_JOINT = recapture([[161550, 333, 807], [323200, 1140, 3071], [2155350, 4211, 60350], [5000000, 64561, 32500]]);
const NY_RECAPTURE_SINGLE = recapture([[215400, 567, 2047], [1077550, 2614, 30172], [5000000, 32786, 32500]]);
const NY_RECAPTURE_HEAD = recapture([[269300, 787, 2559], [1616450, 3346, 45260], [5000000, 48606, 32500]]);
// IT-201 household credit tables 1 (single) and 2 (joint and HoH, by household size 1 to 7 plus each additional person), Tax Law 606(b).
const NY_HOUSEHOLD_CREDIT_SINGLE: IncomeTier[] = [[5000, 75], [6000, 60], [7000, 50], [20000, 45], [25000, 40], [28000, 20]]
  .map(([maxIncome, amount]) => ({ maxIncome, amounts: [amount] }));
const NY_HOUSEHOLD_CREDIT_TABLE_2: IncomeTier[] = ([
  [5000, [90, 105, 120, 135, 150, 165, 180], 15], [6000, [75, 90, 105, 120, 135, 150, 165], 15],
  [7000, [65, 80, 95, 110, 125, 140, 155], 15], [20000, [60, 75, 90, 105, 120, 135, 150], 15],
  [22000, [60, 70, 80, 90, 100, 110, 120], 10], [25000, [50, 60, 70, 80, 90, 100, 110], 10],
  [28000, [40, 45, 50, 55, 60, 65, 70], 5], [32000, [20, 25, 30, 35, 40, 45, 50], 5],
] as [number, number[], number][]).map(([maxIncome, amounts, beyondLast]) => ({ maxIncome, amounts, beyondLast }));

// FTB 2026 Schedule Z (head of household) with the 1% Mental Health Services Tax above $1,000,000.
const CA_2026_HEAD: StateBracket[] = [
  { min: 0, max: 22927, rate: 0.01 }, { min: 22927, max: 54316, rate: 0.02 }, { min: 54316, max: 70018, rate: 0.04 },
  { min: 70018, max: 86654, rate: 0.06 }, { min: 86654, max: 102356, rate: 0.08 }, { min: 102356, max: 522385, rate: 0.093 },
  { min: 522385, max: 626864, rate: 0.103 }, { min: 626864, max: 1000000, rate: 0.113 }, { min: 1000000, max: 1044771, rate: 0.123 },
  { min: 1044771, max: null, rate: 0.133 },
];

// Massachusetts applies the 4% surtax to taxable income above one threshold for every filing status.
const MA_2026_BRACKETS: StateBracket[] = [
  { min: 0, max: 1107750, rate: 0.05 },
  { min: 1107750, max: null, rate: 0.09 },
];

function createNoTaxProfiles(taxYear: number): Partial<Record<string, StateCalculationInfo>> {
  return Object.fromEntries(
    NO_BROAD_INCOME_TAX_CODES.map((stateCode) => [
      stateCode,
      createCalculationProfile(
        stateCode,
        taxYear,
        `${STATE_TAX_DATA[stateCode].name} revenue authority, TY${taxYear}`,
      ),
    ]),
  );
}

export const STATE_TAX_CALCULATION_DATA: Record<
  number,
  Partial<Record<string, StateCalculationInfo>>
> = {
  2024: {
    ...createNoTaxProfiles(2024),
    CA: createCalculationProfile(
      "CA",
      2024,
      "California Franchise Tax Board 2024 tax rate schedules",
    ),
  },
  2025: {
    ...createNoTaxProfiles(2025),
    NH: createCalculationProfile(
      "NH",
      2025,
      "New Hampshire Department of Revenue Administration, interest and dividends tax repeal effective TY2025",
    ),
  },
  2026: {
    ...createNoTaxProfiles(2026),
    WA: createCalculationProfile(
      "WA",
      2026,
      "Washington DOR capital gains tax page (2025 standard deduction $278,000) and RCW 82.87.150 (the deduction is never reduced)",
      {
        capitalGainsExciseNoTaxAtOrBelow: 278000,
        notes: "No tax on wages. The capital gains excise applies to Washington long-term gains above the annual standard deduction; gains above $278,000 are not modeled",
      },
    ),
    NH: createCalculationProfile(
      "NH",
      2026,
      "New Hampshire Department of Revenue Administration, no broad individual income tax",
    ),
    CA: createCalculationProfile(
      "CA",
      2026,
      "California FTB Tax News, October 2026: 2026 indexing and tax rate schedules",
      {
        brackets: CA_2026_SINGLE,
        marriedBrackets: CA_2026_JOINT,
        standardDeduction: { single: 5900, married: 11800 },
        personalCredit: { single: 158, married: 316 },
        // 2025 Form 540 AGI limitation amounts; indexing only raises them, so the 2026 credit is at least this.
        personalCreditPhaseout: { agiThreshold: { single: 252203, married: 504411 }, step: 2500, reductionPerExemption: 6 },
        notes: "TY2026 FTB Schedules X, Y, and Z; 1% Mental Health Services Tax above $1,000,000; MFS uses Schedule X and $5,900; personal exemption credit $158 ($316 joint). The credit phase-out uses the 2025 AGI limitation amounts until the 2026 Form 540 instructions publish, which can overstate tax by about $6 per $2,500 of the threshold increase; dependent ($491) and senior ($158) exemption credits apply when the caller passes the counts and share the same phase-out; the blind exemption credit is not modeled",
        dependentCredit: 491,
        ageBlindExemption: {
          kind: "credit",
          age65: 158,
          blind: 0,
          source: "https://www.ftb.ca.gov/about-ftb/newsroom/tax-news/2026/10.html (personal and senior exemption credit, dependent exemption credit)",
          unmodeledBlindRule: "the California blind exemption credit",
        },
        federalIncomeTreatment: { socialSecurity: "excluded", retirementDistributions: "taxed", sources: ["https://www.ftb.ca.gov/file/personal/income-types/social-security.html", "https://www.ftb.ca.gov/forms/2025/2025-1005-publication.pdf"] },
        filingStatusOverrides: {
          head_of_household: { brackets: CA_2026_HEAD, standardDeduction: 11800, personalCreditPhaseout: { agiThreshold: 378310, step: 2500 } },
          married_filing_separately: { personalCreditPhaseout: { agiThreshold: 252203, step: 1250 } },
        },
      },
    ),
    MA: createCalculationProfile(
      "MA",
      2026,
      "Massachusetts DOR tax rates (TY2026 surtax threshold $1,107,750) and personal exemption amounts",
      {
        taxType: "graduated",
        topRate: 0.09,
        brackets: MA_2026_BRACKETS,
        marriedBrackets: MA_2026_BRACKETS,
        personalExemption: { single: 4400, married: 8800 },
        ageBlindExemption: { age65: 700, blind: 2200, source: "https://malegislature.gov/Laws/GeneralLaws/PartI/TitleIX/Chapter62/Section3 (B)(b)(1) to (3)" },
        dependentExemption: 1000,
        notes: "Part A short-term gains (8.5%) and MA-specific deductions are not modeled. Age 65 ($700), blindness ($2,200), and dependent ($1,000) exemptions apply when the caller passes the counts",
        federalIncomeTreatment: { socialSecurity: "excluded", sources: ["https://budget.digital.mass.gov/govbudget/fy27/tax-expenditure-budget/personal-income-tax/exclusions-from-gross-income/1-009/"] },
        filingStatusOverrides: { head_of_household: { personalExemption: 6800 }, married_filing_separately: {} },
      },
    ),
    IL: createCalculationProfile(
      "IL",
      2026,
      "Illinois Department of Revenue, TY2026 rate 4.95% and $2,925 exemption allowance",
      {
        personalExemption: { single: 2925, married: 5850 },
        exemptionIncomeLimit: { single: 250000, married: 500000 },
        dependentExemption: 2925,
        unmodeledDependentRule: "Illinois Child Tax Credit (40% of the Illinois EITC when a dependent child is under 12 at year end, Publication 132 for tax year 2025)",
        notes: "Age 65 and blind exemptions ($1,000 each) and the dependent exemption (equal to the $2,925 basic amount, 35 ILCS 5/204(c)) apply when the caller passes the counts, inside the same $250,000 / $500,000 income limit. The Illinois Child Tax Credit needs child ages and is not modeled. Illinois subtractions such as retirement income are not modeled",
        federalIncomeTreatment: { socialSecurity: "excluded", retirementDistributions: "excluded", sources: ["https://tax.illinois.gov/individuals/pension.html"] },
        ageBlindExemption: { age65: 1000, blind: 1000, source: "https://www.ilga.gov/legislation/ilcs/fulltext.asp?DocName=003500050K204 (35 ILCS 5/204(d)); IL-1040 lines 10b and 10c" },
        earnedIncomeCredit: { rate: 0.2, lessIncomeTieredCredit: false, source: "https://www.ilga.gov/legislation/ilcs/fulltext.asp?DocName=003500050K212 (20% for taxable years beginning on or after January 1, 2023)" },
        isoExerciseSpreadTreatment: { treatment: "federal", source: "https://tax.illinois.gov/content/dam/soi/en/web/tax/forms/incometax/documents/currentyear/individual/il-1040-schedule-m-instr.pdf (base income starts from federal AGI; no stock option addition)" },
        filingStatusOverrides: { head_of_household: {}, married_filing_separately: {} },
      },
    ),
    PA: createCalculationProfile(
      "PA",
      2026,
      "Pennsylvania Department of Revenue, 3.07% flat rate (REV-414(I) 2026)",
      {
        notes: "PA taxes eight income classes without federal adjustments; local earned income taxes and Tax Forgiveness are not modeled. The Working Pennsylvanians Tax Credit (10% of the federal EITC) is reported in refundableCredits when the federal credit is passed. Retirement distributions are treated as paid after retiring under the plan; early distributions return an error",
        federalIncomeTreatment: { socialSecurity: "excluded", retirementDistributions: "excluded_unless_early", sources: ["https://pa.gov/content/dam/copapwp-pagov/en/revenue/documents/formsandpublications/formsforindividuals/pit/documents/2025/2025_pa-40in.pdf"] },
        isoExerciseSpreadTreatment: { treatment: "compensation_at_exercise", source: "https://pa.gov/content/dam/copapwp-pagov/en/revenue/documents/formsandpublications/papersonalincometaxguide/documents/pitguide_grosscompensation.pdf" },
        earnedIncomeCredit: { rate: 0.1, lessIncomeTieredCredit: false, source: "https://www.pa.gov/content/dam/copapwp-pagov/en/revenue/documents/taxlawpoliciesbulletinsnotices/taxsummaries/documents/2025_tax_summary_nov.pdf (10% of the federal credit, effective beginning in tax year 2025, no end year); DFO-02" },
        filingStatusOverrides: { head_of_household: {}, married_filing_separately: {} },
      },
    ),
    NC: createCalculationProfile(
      "NC",
      2026,
      "NCDOR tax rate schedules (3.99% for tax years after 2025) and statutory standard deduction",
      {
        topRate: 0.0399,
        standardDeduction: { single: 12750, married: 25500 },
        notes: "Confirm the standard deduction against the 2026 D-400 instructions (January 2027); child deduction not modeled. Bailey settlement and uniformed services retirement deductions are not modeled",
        federalIncomeTreatment: { socialSecurity: "excluded", retirementDistributions: "taxed", sources: ["https://www.ncdor.gov/taxes-forms/individual-income-tax/filing-topics/social-security-and-railroad-retirement-benefits", "https://www.ncdor.gov/2025-d-401-individual-income-tax-instructions/open"] },
        filingStatusOverrides: { head_of_household: { standardDeduction: 19125 }, married_filing_separately: {} },
      },
    ),
    MI: createCalculationProfile(
      "MI",
      2026,
      "Michigan Treasury notice of April 15, 2026 (4.25% under MCL 206.51) and 2026 Form 446 personal exemption ($5,900)",
      {
        personalExemption: { single: 5900, married: 11800 },
        dependentExemption: 5900,
        ageBlindExemption: {
          age65: 0,
          blind: 0,
          source: "https://michigan.gov/taxes/-/media/Project/Websites/taxes/Forms/SUW/TY2026/446_Withholding-Guide_2026.pdf (personal and dependency exemptions)",
          unmodeledAgeRule: "the Michigan senior subtractions and deductions",
          unmodeledBlindRule: "the Michigan special exemption for blind and disabled filers (2026 amount not yet published by Treasury)",
        },
        notes: "The $5,900 exemption applies to each dependent when the caller passes the count. Special exemptions, senior subtractions, retirement subtractions, and city income taxes are not modeled. Confirm the exemption against the 2026 MI-1040 instructions",
        federalIncomeTreatment: { socialSecurity: "excluded", sources: ["https://www.michigan.gov/treasury/reference/taxpayer-notices/2025/11/17/social-security-taxation-changes-in-public-act-24-of-2025"] },
        filingStatusOverrides: { head_of_household: {}, married_filing_separately: {} },
      },
    ),
    IN: createCalculationProfile(
      "IN",
      2026,
      "Indiana DOR 2026 rate 2.95% (IC 6-3-2-1); 2026 IT-40PNR booklet Schedule D: $1,000 per person and per dependent, $1,000 for age 65 and for blindness, $500 more for age 65 below $40,000 AGI",
      {
        topRate: 0.0295,
        personalExemption: { single: 1000, married: 2000 },
        dependentExemption: 1000,
        ageBlindExemption: {
          age65: 1000,
          blind: 1000,
          source: "https://forms.in.gov/Download.aspx?id=17337 (2026 IT-40PNR booklet, Schedule D lines 1 to 5)",
          age65LowIncomeExtra: { amount: 500, agiBelow: 40000, agiBelowSeparate: 20000 },
        },
        unmodeledDependentRule: "the Indiana $1,500 exemption for certain dependent children",
        notes: "County income taxes and Indiana deductions are not modeled. The $1,000 exemption for each dependent and for age 65 and blindness apply when the caller passes the counts; the $500 additional age 65 exemption applies below $40,000 federal AGI ($20,000 MFS); the $1,500 dependent child exemption is not modeled. Civil service annuity and military retirement deductions are not modeled",
        federalIncomeTreatment: { socialSecurity: "excluded", retirementDistributions: "taxed", sources: ["https://forms.in.gov/Download.aspx?id=16353", "https://www.in.gov/dor/files/ib26.pdf"] },
        filingStatusOverrides: { head_of_household: {}, married_filing_separately: {} },
      },
    ),
    KY: createCalculationProfile(
      "KY",
      2026,
      "Kentucky DOR: 3.5% for tax years beginning on or after January 1, 2026 (KRS 141.020) and 2026 standard deduction $3,360 (KRS 141.081)",
      {
        topRate: 0.035,
        standardDeduction: { single: 3360, married: 3360 },
        notes: "Married uses a joint return with one deduction; two-earner couples filing separately on a combined return get a deduction each. Local occupational taxes and the Family Size Tax Credit are not modeled. Retirement income is excluded up to $31,110 per person (Schedule P); joint amounts above one cap and pre-1998 service credit are not modeled",
        federalIncomeTreatment: { socialSecurity: "excluded", retirementDistributions: "capped_per_person", retirementExclusionCapPerPerson: 31110, sources: ["https://revenue.ky.gov/Forms/Schedule%20M%20(2025).pdf", "https://revenue.ky.gov/Forms/Schedule%20P%20(2025).pdf"] },
        filingStatusOverrides: { head_of_household: {}, married_filing_separately: {} },
      },
    ),
    GA: createCalculationProfile(
      "GA",
      2026,
      "Georgia DOR Important Tax Updates: 2026 flat rate 4.99% and standard deduction $15,000 ($30,000 MFJ), laws signed May 11, 2026",
      {
        topRate: 0.0499,
        standardDeduction: { single: 15000, married: 30000 },
        dependentExemption: 5000,
        ageBlindExemption: {
          age65: 0,
          blind: 0,
          source: "https://dor.georgia.gov/document/document/2026-it-511-individual-income-tax-booklet/download (line 14; no age or blind addition to the standard deduction)",
          unmodeledAgeRule: "the Georgia retirement income exclusion for age 62 or older, which can include earned income",
        },
        notes: "The $5,000 dependent exemption (2026 Form 500 line 14) applies when the caller passes the count. The retirement income exclusion and Georgia adjustments are not modeled",
        federalIncomeTreatment: { socialSecurity: "excluded", sources: ["https://www.audits2.ga.gov/wp-content/uploads/2023/11/Social-Security-Exclusion-Summary.pdf"] },
        filingStatusOverrides: { head_of_household: {}, married_filing_separately: {} },
      },
    ),
    OH: createCalculationProfile(
      "OH",
      2026,
      "Ohio Rev. Code 5747.02(A)(3)(c) ($332 plus 2.75% above $26,050 for 2026) and 5747.025 exemptions, with indexing suspended for 2025 and 2026 by H.B. 96",
      {
        taxType: "flat",
        topRate: 0.0275,
        thresholdTax: { threshold: 26050, baseTax: 332 },
        personalExemptionTiers: [
          { maxIncome: 40000, inclusive: true, amountPerPerson: 2400 },
          { maxIncome: 80000, inclusive: true, amountPerPerson: 2150 },
          { maxIncome: 500000, inclusive: false, amountPerPerson: 1900 },
        ],
        ageBlindExemption: {
          age65: 0,
          blind: 0,
          source: "https://codes.ohio.gov/ohio-revised-code/section-5747.025 (taxpayer, spouse, and each dependent); no age or blind exemption",
          age65CreditPerReturn: { amount: 50, adjustedIncomeBelow: 100000 },
        },
        notes: "Nonbusiness income only; the 3% business income rate and its deduction, the $20 exemption credit, the joint filing credit, and municipal and school district taxes are not modeled. The tier exemption applies to each dependent, and the $50 senior citizen credit (ORC 5747.055(F)) to a return with anyone 65 or older and income less exemptions under $100,000, when the caller passes the counts. The retirement income credit and deductible retirement income types are not modeled",
        federalIncomeTreatment: { socialSecurity: "excluded", retirementDistributions: "taxed", sources: ["https://dam.assets.ohio.gov/image/upload/v1767098956/tax.ohio.gov/forms/ohio_individual/individual/2025/scheduleofadjustments.pdf", "https://tax.ohio.gov/help-center/faqs/income-retirement-income"] },
        filingStatusOverrides: { head_of_household: {}, married_filing_separately: {} },
      },
    ),
    VA: createCalculationProfile(
      "VA",
      2026,
      "Code of Virginia 58.1-320 rate schedule, 58.1-322.03 standard deduction ($8,750 / $17,500 through 2026) and $930 personal exemption",
      {
        brackets: VA_BRACKETS,
        marriedBrackets: VA_BRACKETS,
        standardDeduction: { single: 8750, married: 17500 },
        personalExemption: { single: 930, married: 1860 },
        ageBlindExemption: {
          age65: 800,
          blind: 800,
          source: "https://law.lis.virginia.gov/vacode/title58.1/chapter3/section58.1-322.03/ (subdivision 2)",
        },
        ageDeduction: {
          amountPerPerson: 12000,
          incomeLimit: { single: 50000, married: 75000 },
          excludesEarnedIncomeCredit: true,
          source: "https://law.lis.virginia.gov/vacode/title58.1/chapter3/section58.1-322.03/ (subdivision 5); 760 instructions: an age deduction excludes the earned income credits",
        },
        dependentExemption: 930,
        earnedIncomeCredit: { rate: 0.2, lessIncomeTieredCredit: false, source: "https://www.tax.virginia.gov/sites/default/files/vatax-pdf/2025-760-instructions.pdf (refundable 20% for taxable years 2025 and 2026, Schedule ADJ line 16b)" },
        notes: "Virginia subtractions and the nonrefundable low-income credit option are not modeled; the refundable 20% earned income credit is used. The $12,000 age deduction is reduced by AGI less taxable Social Security above $50,000 ($75,000 married, combined) and is compared with the earned income credit, which it excludes; people born on or before January 1, 1939 get it without the income test, which is not modeled (their tax is overstated). Married filing separately with age 65 returns an error. The $930 dependent exemption and the $800 age 65 and blind exemptions apply when the caller passes the counts",
        federalIncomeTreatment: { socialSecurity: "excluded", retirementDistributions: "taxed", sources: ["https://law.lis.virginia.gov/vacode/title58.1/chapter3/section58.1-322.02/", "https://tax.virginia.gov/news/virginia-taxes-and-your-retirement"] },
        filingStatusOverrides: { head_of_household: {}, married_filing_separately: {} },
      },
    ),
    MN: createCalculationProfile(
      "MN",
      2026,
      "Minnesota DOR press release of December 16, 2025: 2026 brackets and standard deduction ($15,300 / $30,600); Minn. Stat. 290.0123 subd. 5 reduction; MN DOR Tax Year 2026 Inflation-Adjusted Amounts",
      {
        taxType: "graduated",
        topRate: 0.0985,
        brackets: MN_2026_SINGLE,
        marriedBrackets: MN_2026_JOINT,
        standardDeduction: { single: 15300, married: 30600 },
        // MN DOR Tax Year 2026 Inflation-Adjusted Amounts: 290.0123 subd. 5 threshold, 290.0121 subd. 2, 290.0123 subd. 1.
        maxModeledIncome: 244400,
        dependentExemption: 5300,
        dependentExemptionIncomeLimit: { single: 244500, married: 366700 },
        ageBlindExemption: { age65: 2000, blind: 2000, married: { age65: 1600, blind: 1600 }, source: "https://revenue.mn.gov/sites/default/files/2025-12/inflation-adjusted-amounts-2026.pdf (additional standard deduction for aged or blind)" },
        notes: "Head of household and married filing separately use their own brackets; the $5,300 dependent exemption and the aged or blind standard deduction ($2,000 per box single and HoH, $1,600 married) apply when the caller passes the counts. The Social Security subtraction and Minnesota credits are not modeled. AGI above the 2026 standard deduction reduction threshold ($244,400; $122,200 MFS) and dependents above the 2026 exemption reduction threshold ($244,500 single, $366,700 joint, $305,600 HoH, $183,350 MFS) return an error",
        filingStatusOverrides: {
          head_of_household: { brackets: MN_2026_HEAD, standardDeduction: 23000, dependentExemptionIncomeLimit: 305600 },
          married_filing_separately: { brackets: MN_2026_SEPARATE, maxModeledIncome: 122200, dependentExemptionIncomeLimit: 183350, ageBlindPerPerson: 1600 },
        },
      },
    ),
    KS: createCalculationProfile(
      "KS",
      2026,
      "Kansas DOR 2026 Form K-40ES rate schedules; 2026 Individual Income Tax Instruction Booklet (ip26, Rev. 9-2-26): standard deduction ($3,605 / $8,240), exemptions ($9,160 / $18,320, HoH additional $2,320), $2,320 per dependent",
      {
        taxType: "graduated",
        topRate: 0.0558,
        brackets: KS_SINGLE,
        marriedBrackets: KS_JOINT,
        standardDeduction: { single: 3605, married: 8240 },
        personalExemption: { single: 9160, married: 18320 },
        dependentExemption: 2320,
        ageBlindExemption: {
          age65: 850,
          blind: 850,
          married: { age65: 700, blind: 700 },
          source: "https://www.ksrevenue.gov/pdf/ip26.pdf (2026 worksheet: standard deduction for people 65 or older and/or blind)",
        },
        notes: "Head of household ($6,180 and an additional $2,320 exemption) and married filing separately ($4,120) use their own standard deductions; the $2,320 dependent exemption and the 65 or blind standard deduction increase ($850 single and HoH, $700 married, per box) apply when the caller passes the counts. Kansas credits are not modeled. Retirement benefits specifically exempt from Kansas tax (KPERS, federal civil service, military) are not modeled",
        federalIncomeTreatment: { socialSecurity: "excluded", retirementDistributions: "taxed", sources: ["https://www.ksrevenue.gov/taxnotices/notice24-08.pdf", "https://ksrevenue.gov/pdf/schs25.pdf"] },
        filingStatusOverrides: {
          head_of_household: { standardDeduction: 6180, personalExemption: 11480 },
          married_filing_separately: { standardDeduction: 4120, ageBlindPerPerson: 700 },
        },
      },
    ),
    ND: createCalculationProfile(
      "ND",
      2026,
      "North Dakota Office of State Tax Commissioner 2026 Form ND-1ES: 2026 tax rate schedules applied to federal taxable income",
      {
        taxType: "graduated",
        topRate: 0.025,
        brackets: ND_2026_SINGLE,
        marriedBrackets: ND_2026_JOINT,
        incomeBase: "federal_taxable_income",
        notes: "Starts from federal taxable income; head of household and married filing separately use their own schedules; North Dakota additions, subtractions, and credits are not modeled",
        filingStatusOverrides: { head_of_household: { brackets: ND_2026_HEAD }, married_filing_separately: { brackets: ND_2026_SEPARATE } },
      },
    ),
    MS: createCalculationProfile(
      "MS",
      2026,
      "Mississippi DOR tax rates page: 4% of taxable income above $10,000 for tax year 2026; exemptions $6,000 single and $12,000 married; standard deduction $2,300 and $4,600",
      {
        taxType: "flat",
        topRate: 0.04,
        thresholdTax: { threshold: 10000, baseTax: 0 },
        standardDeduction: { single: 2300, married: 4600 },
        personalExemption: { single: 6000, married: 12000 },
        // MS DOR Form 80-100 instructions (Rev. 12/25), lines 9 and 10; Miss. Code 27-7-21 amounts are not indexed.
        dependentExemption: 1500,
        ageBlindExemption: { age65: 1500, blind: 1500, source: "MS DOR 2025 Form 80-100 instructions (Rev. 12/25), Additional Exemptions chart and lines 9 to 10; unindexed statutory amounts, confirm against the 2026 instructions" },
        notes: "Head of family uses the $8,000 exemption and $3,400 standard deduction; the $1,500 exemption for each dependent and each age 65 or blind box applies when the caller passes the counts (2025 instructions, unindexed statutory amounts; confirm against the 2026 instructions); a combined return with two working spouses calculates each spouse separately and can owe less; itemized deductions are not modeled. Normal retirement distributions are excluded; early distributions return an error",
        federalIncomeTreatment: { socialSecurity: "excluded", retirementDistributions: "excluded_unless_early", sources: ["https://dor.ms.gov/sites/default/files/individual/Individual%20Income%20Checklist.pdf"] },
        filingStatusOverrides: { head_of_household: { standardDeduction: 3400, personalExemption: 8000 }, married_filing_separately: {} },
      },
    ),
    RI: createCalculationProfile(
      "RI",
      2026,
      "Rhode Island Division of Taxation ADV 2025-22: TY2026 uniform schedule, standard deduction $11,200 / $22,400, and $5,250 exemption",
      {
        taxType: "graduated",
        topRate: 0.0599,
        brackets: RI_2026_BRACKETS,
        marriedBrackets: RI_2026_BRACKETS,
        standardDeduction: { single: 11200, married: 22400 },
        personalExemption: { single: 5250, married: 10500 },
        maxModeledIncome: 261000,
        dependentExemption: 5250,
        notes: "Head of household uses the $16,800 standard deduction; the $5,250 dependency exemption applies when the caller passes the count; income above $261,000 starts the standard deduction and exemption phase-out and is not modeled",
        filingStatusOverrides: { head_of_household: { standardDeduction: 16800 }, married_filing_separately: {} },
      },
    ),
    NE: createCalculationProfile(
      "NE",
      2026,
      "Nebraska DOR Tax Rate Chronologies (Rev. 2-2026): 2026 brackets, 4.55% top rate, $8,850 / $17,700 standard deduction, and $176 personal exemption credit",
      {
        taxType: "graduated",
        topRate: 0.0455,
        brackets: NE_2026_SINGLE,
        marriedBrackets: NE_2026_JOINT,
        standardDeduction: { single: 8850, married: 17700 },
        personalCredit: { single: 176, married: 352 },
        dependentCredit: 176,
        ageBlindExemption: { age65: 2050, blind: 2050, married: { age65: 1700, blind: 1700 }, source: "https://revenue.nebraska.gov/sites/default/files/doc/tax-forms/2026/f_individual_income_tax_booklet.pdf (2026 standard deduction chart, line 6)" },
        notes: "Head of household uses its own brackets and the $12,950 standard deduction (2026 Form 1040N and booklet); the 65 or blind chart adds $2,050 per box for single and HoH and $1,700 married; the $176 credit applies to each dependent on line 4c when the caller passes the count; Nebraska adjustments such as the Social Security exemption are not modeled. The military retirement subtraction is not modeled",
        federalIncomeTreatment: { socialSecurity: "excluded", retirementDistributions: "taxed", sources: ["https://revenue.nebraska.gov/sites/default/files/doc/tax-forms/2025/f_1040N_Schs.pdf"] },
        filingStatusOverrides: { head_of_household: { brackets: NE_2026_HEAD, standardDeduction: 12950 }, married_filing_separately: { ageBlindPerPerson: 1700 } },
      },
    ),
    NJ: createCalculationProfile(
      "NJ",
      2026,
      "NJ Division of Taxation 2026 Form NJ-1040-ES Tax Rate Schedules (Table A, Table B) and $1,000 personal exemption",
      {
        brackets: NJ_TABLE_A,
        marriedBrackets: NJ_TABLE_B,
        personalExemption: { single: 1000, married: 2000 },
        notes: "Table B applies to HoH and Table A to MFS. Age 65 and blind ($1,000 each) and dependent ($1,500) exemptions apply when the caller passes the counts; the veteran and college student exemptions, NJ exclusions, and the property tax deduction are not modeled",
        federalIncomeTreatment: { socialSecurity: "excluded", sources: ["https://nj.gov/treasury/taxation/pdf/anchor/anchor-home-income.pdf"] },
        isoExerciseSpreadTreatment: { treatment: "federal", source: "N.J.A.C. 18:35-5.3: stock options are reported in the same year and manner as in federal AGI" },
        ageBlindExemption: { age65: 1000, blind: 1000, source: "https://www.nj.gov/treasury/taxation/pdf/current/1040i.pdf (2026 NJ-1040 lines 7 and 8)" },
        dependentExemption: 1500,
        earnedIncomeCredit: { rate: 0.4, lessIncomeTieredCredit: false, source: "https://www.nj.gov/treasury/taxation/pdf/current/1040i.pdf (2026 NJ-1040 line 58)" },
        noTaxAtOrBelowIncome: { single: 10000, married: 20000 },
        filingStatusOverrides: { head_of_household: { brackets: NJ_TABLE_B, noTaxAtOrBelowIncome: 20000 }, married_filing_separately: {} },
      },
    ),
    NY: createCalculationProfile(
      "NY",
      2026,
      "NY DTF IT-2105-I (2026): 2026 New York State tax rates and standard deductions; IT-201-I household credit tables (Tax Law 606(b))",
      {
        brackets: NY_2026_SINGLE,
        marriedBrackets: NY_2026_JOINT,
        standardDeduction: { single: 8000, married: 16050 },
        dependentExemption: 1000,
        earnedIncomeCredit: { rate: 0.3, lessIncomeTieredCredit: true, source: "https://www.tax.ny.gov/pit/credits/earned_income_credit.htm (updated September 24, 2026: 30% of the federal credit, reduced by the household credit, refundable)" },
        incomeTieredCredit: { single: NY_HOUSEHOLD_CREDIT_SINGLE, married: NY_HOUSEHOLD_CREDIT_TABLE_2 },
        // IT-2105-I (2026) tax computation worksheets 1 to 16.
        taxBenefitRecapture: {
          agiThreshold: 107650,
          phaseInRange: 50000,
          flatRate: { single: 0.059, married: 0.054 },
          worksheets: { single: NY_RECAPTURE_SINGLE, married: NY_RECAPTURE_JOINT },
          allIncomeAgi: 25000000,
        },
        notes: "New York State tax only; New York City and Yonkers taxes are not modeled. Above $107,650 NYAGI the tax benefit recapture worksheets apply. The rate schedule is used below $65,000, where IT-201 uses the Tax Table, so results can differ by a few dollars. Dependent exemptions ($1,000 each) and the household credit column for household size apply when the caller passes a dependent count (the planner does; estimate_state_tax assumes none, which understates the credit and overstates tax). Filers who can be claimed as a dependent get a credit they cannot take. The household credit amounts come from the 2025 IT-201-I tables (Tax Law 606(b) amounts are not indexed); confirm against the 2026 IT-201-I. NYAGI is federal AGI less taxable Social Security; NY additions such as 414(h) contributions and other states' municipal bond interest are not added. The dependent filer standard deduction, itemized deductions, the pension and annuity exclusion, and the New York City earned income credit are not modeled. The NYS earned income credit (30% of the federal credit, IT-215) is reported in refundableCredits when the federal credit is passed",
        federalIncomeTreatment: { socialSecurity: "excluded", sources: ["https://www.tax.ny.gov/pdf/2025/inc/it201_2025_fill_in.pdf"] },
        filingStatusOverrides: {
          head_of_household: {
            brackets: NY_2026_HEAD,
            standardDeduction: 11200,
            incomeTieredCredit: NY_HOUSEHOLD_CREDIT_TABLE_2,
            taxBenefitRecapture: { flatRate: 0.059, worksheets: NY_RECAPTURE_HEAD },
          },
          married_filing_separately: { minModeledIncome: 32000 },
        },
      },
    ),
  },
};

export function getStateInfo(stateCode: string): StateInfo | undefined {
  return STATE_TAX_DATA[stateCode.toUpperCase()];
}

export function getStateCalculationInfo(
  stateCode: string,
  taxYear: number,
): StateCalculationInfo | undefined {
  return STATE_TAX_CALCULATION_DATA[taxYear]?.[stateCode.toUpperCase()];
}

export function getNoIncomeTaxStates(): StateInfo[] {
  return Object.values(STATE_TAX_DATA).filter((s) => s.taxType === "none");
}
