/**
 * State tax calculation engine.
 * Extracted for reuse across tools (estimate_state_tax, calculate_total_tax).
 */

import {
  getStateCalculationInfo,
  getStateInfo,
  type FilingStatusOverride,
  type StateBracket,
  type StateCalculationInfo,
} from "../data/state-taxes.js";
import type { TaxBreakdown } from "./tax-calculator.js";

export type StateFilingStatus =
  | "single"
  | "married"
  | "married_filing_jointly"
  | "married_filing_separately"
  | "head_of_household";

export class UnsupportedStateTaxCalculationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "UnsupportedStateTaxCalculationError";
  }
}

export interface StateTaxInput {
  stateCode: string;
  taxYear: number;
  incomeBeforeDeductions?: number;
  /** @deprecated Use incomeBeforeDeductions. */
  taxableIncome?: number;
  /** "married" is an alias of married_filing_jointly. */
  filingStatus?: StateFilingStatus;
  /** Federal taxable income (Form 1040 line 15), required by states whose base starts there. */
  federalTaxableIncome?: number;
  /** Components already included in incomeBeforeDeductions; missing amounts mean zero. */
  incomeComposition?: StateIncomeComposition;
  /** Dependents claimed on the return; used where the profile defines dependent rules, otherwise ignored. */
  dependents?: number;
  /** People on the return age 65 or older, and blind people (0 to 2); used where the profile models them. */
  age65Count?: number;
  blindCount?: number;
  /** State-specific additions to the federal starting point (for example NY 414(h) contributions). */
  stateAdditions?: number;
  /** Federal earned income credit, for states whose credit is a share of it. */
  federalEarnedIncomeCredit?: number;
}

export interface StateIncomeComposition {
  taxableSocialSecurityBenefits?: number;
  taxableRetirementDistributions?: number;
  /** Part of taxableRetirementDistributions subject to the federal 10% early-distribution tax. */
  earlyRetirementDistributionSubjectToPenalty?: number;
  netLongTermCapitalGain?: number;
  /** ISO exercise spread (a federal AMT preference); fails closed in states with their own AMT. */
  isoExerciseSpread?: number;
}

export interface StateTaxResult {
  stateCode: string;
  stateName: string;
  taxType: "none" | "flat" | "graduated";
  grossIncome: number;
  deduction: number;
  adjustedIncome: number;
  tax: number;
  effectiveRate: number;
  hasLocalTaxes: boolean;
  /** Refundable state credits (paid even when they exceed tax); not subtracted from `tax`. */
  refundableCredits: number;
  /** Federal AGI components the state excludes (Social Security, retirement distributions). */
  excludedIncome: number;
  notes?: string;
}

export function calculateStateTax(input: StateTaxInput): StateTaxResult | null {
  const withAgeDeduction = computeStateTax(input, true);
  const profile = getStateCalculationInfo(input.stateCode, input.taxYear);
  if (!withAgeDeduction || !profile?.ageDeduction?.excludesEarnedIncomeCredit
    || (input.age65Count ?? 0) === 0 || (input.federalEarnedIncomeCredit ?? 0) <= 0) {
    return withAgeDeduction;
  }
  // The age deduction and the earned income credit are exclusive; keep the lower net result.
  const withoutAgeDeduction = computeStateTax(input, false);
  if (!withoutAgeDeduction) return withAgeDeduction;
  const net = (result: StateTaxResult) => result.tax - result.refundableCredits;
  return net(withoutAgeDeduction) < net(withAgeDeduction) ? withoutAgeDeduction : withAgeDeduction;
}

function computeStateTax(input: StateTaxInput, applyAgeDeduction: boolean): StateTaxResult | null {
  const stateReference = getStateInfo(input.stateCode);
  if (!stateReference) return null;

  const state = getStateCalculationInfo(input.stateCode, input.taxYear);
  if (!state) {
    throw new UnsupportedStateTaxCalculationError(
      `${stateReference.name} TY${input.taxYear} calculation data are not available`,
    );
  }

  const hasExplicitIncome = input.incomeBeforeDeductions !== undefined;
  const hasLegacyIncome = input.taxableIncome !== undefined;
  if (hasExplicitIncome === hasLegacyIncome) {
    throw new Error(
      "Provide exactly one of incomeBeforeDeductions or taxableIncome",
    );
  }
  const incomeBeforeDeductions = input.incomeBeforeDeductions ?? input.taxableIncome;
  if (incomeBeforeDeductions === undefined) {
    throw new Error("State income before deductions is required");
  }

  const composition = input.incomeComposition ?? {};
  if (state.taxType === "none") {
    const longTermGain = composition.netLongTermCapitalGain ?? 0;
    if (state.capitalGainsExciseNoTaxAtOrBelow !== undefined && longTermGain > state.capitalGainsExciseNoTaxAtOrBelow) {
      throw new UnsupportedStateTaxCalculationError(
        `${state.name} TY${input.taxYear} capital gains excise on long-term gains above $${state.capitalGainsExciseNoTaxAtOrBelow.toLocaleString("en-US")} is not modeled`,
      );
    }
    return {
      stateCode: state.code,
      stateName: state.name,
      taxType: "none",
      grossIncome: incomeBeforeDeductions,
      deduction: 0,
      adjustedIncome: incomeBeforeDeductions,
      tax: 0,
      effectiveRate: 0,
      hasLocalTaxes: false,
      refundableCredits: 0,
      excludedIncome: 0,
      notes: state.notes,
    };
  }

  const requestedStatus = input.filingStatus ?? "single";
  const joint = requestedStatus === "married" || requestedStatus === "married_filing_jointly";
  const excludedIncome = excludedFederalIncome(state, input.taxYear, composition, joint);

  const requested = input.filingStatus ?? "single";
  const status: "single" | "married" =
    requested === "married" || requested === "married_filing_jointly" ? "married" : "single";
  let override: FilingStatusOverride | undefined;
  if ((requested === "head_of_household" || requested === "married_filing_separately") && input.taxYear >= 2026) {
    override = state.filingStatusOverrides?.[requested];
    if (!override) {
      throw new UnsupportedStateTaxCalculationError(
        `${state.name} TY${input.taxYear} ${requested.replace(/_/g, " ")} rules are not modeled`,
      );
    }
  }
  const isoSpread = input.incomeComposition?.isoExerciseSpread ?? 0;
  if (isoSpread > 0 && state.stateAlternativeMinimumTax) {
    throw new UnsupportedStateTaxCalculationError(
      `${state.name} TY${input.taxYear} alternative minimum tax on an ISO exercise spread (${state.stateAlternativeMinimumTax}) is not modeled`,
    );
  }
  if (isoSpread > 0 && !state.isoExerciseSpreadTreatment) {
    throw new UnsupportedStateTaxCalculationError(
      `${state.name} TY${input.taxYear} treatment of an ISO exercise spread is not modeled`,
    );
  }
  const isoCompensation = state.isoExerciseSpreadTreatment?.treatment === "compensation_at_exercise" ? isoSpread : 0;
  if (state.incomeBase === "federal_taxable_income") {
    if (input.federalTaxableIncome === undefined) {
      throw new UnsupportedStateTaxCalculationError(
        `${state.name} TY${input.taxYear} starts from federal taxable income, which was not provided`,
      );
    }
    const brackets = override?.brackets ?? (status === "married" ? state.marriedBrackets : state.brackets);
    if (!brackets || brackets.length === 0) {
      throw new UnsupportedStateTaxCalculationError(`${state.name} brackets are not available`);
    }
    const adjustedIncome = Math.max(0, input.federalTaxableIncome - excludedIncome + isoCompensation + (input.stateAdditions ?? 0));
    const tax = calculateGraduatedTax(adjustedIncome, brackets);
    return {
      stateCode: state.code,
      stateName: state.name,
      taxType: state.taxType,
      grossIncome: incomeBeforeDeductions,
      deduction: Math.max(0, incomeBeforeDeductions - adjustedIncome),
      adjustedIncome,
      tax: Math.round(tax),
      effectiveRate: incomeBeforeDeductions > 0 ? tax / incomeBeforeDeductions : 0,
      hasLocalTaxes: state.localTaxes ?? false,
      refundableCredits: 0,
      excludedIncome,
      notes: state.notes,
    };
  }
  const stateIncome = Math.max(0, incomeBeforeDeductions - excludedIncome + isoCompensation + (input.stateAdditions ?? 0));
  const pick = (pair: { single: number; married: number } | undefined): number | undefined =>
    pair === undefined ? undefined : (status === "married" ? pair.married : pair.single);
  const maxModeledIncome = override?.maxModeledIncome ?? state.maxModeledIncome;
  if (maxModeledIncome !== undefined && incomeBeforeDeductions > maxModeledIncome) {
    throw new UnsupportedStateTaxCalculationError(
      `${state.name} TY${input.taxYear} income above $${maxModeledIncome.toLocaleString("en-US")} is not modeled`,
    );
  }
  if (override?.minModeledIncome !== undefined && incomeBeforeDeductions <= override.minModeledIncome) {
    throw new UnsupportedStateTaxCalculationError(
      `${state.name} TY${input.taxYear} income at or below $${override.minModeledIncome.toLocaleString("en-US")} is not modeled for ${requested.replace(/_/g, " ")}`,
    );
  }
  let deduction = override?.standardDeduction ?? pick(state.standardDeduction) ?? 0;
  const dependents = input.dependents ?? 0;
  const exemptionIncomeLimit = override?.exemptionIncomeLimit ?? pick(state.exemptionIncomeLimit) ?? Infinity;
  const personalExemption = override?.personalExemption ?? pick(state.personalExemption);
  if (personalExemption !== undefined && incomeBeforeDeductions <= exemptionIncomeLimit) {
    deduction += personalExemption;
  }
  let ageDeductionClaimed = 0;
  const ageDeduction = state.ageDeduction;
  if (applyAgeDeduction && ageDeduction && (input.age65Count ?? 0) > 0) {
    if (requested === "married_filing_separately") {
      throw new UnsupportedStateTaxCalculationError(
        `${state.name} TY${input.taxYear} age deduction on a separate return uses both spouses' income and is not modeled`,
      );
    }
    const adjustedAgi = incomeBeforeDeductions - (input.incomeComposition?.taxableSocialSecurityBenefits ?? 0);
    const limit = status === "married" ? ageDeduction.incomeLimit.married : ageDeduction.incomeLimit.single;
    ageDeductionClaimed = Math.max(0, ageDeduction.amountPerPerson * (input.age65Count ?? 0) - Math.max(0, adjustedAgi - limit));
    deduction += ageDeductionClaimed;
  }
  const dependentLimit = override?.dependentExemptionIncomeLimit ?? pick(state.dependentExemptionIncomeLimit);
  if (dependents > 0 && dependentLimit !== undefined && incomeBeforeDeductions > dependentLimit) {
    throw new UnsupportedStateTaxCalculationError(
      `${state.name} TY${input.taxYear} dependent exemption reduction above $${dependentLimit.toLocaleString("en-US")} is not modeled`,
    );
  }
  const ageBlindRates = state.ageBlindExemption && (status === "married" && state.ageBlindExemption.married
    ? state.ageBlindExemption.married
    : state.ageBlindExemption);
  const ageBlindAmount = override?.ageBlindPerPerson !== undefined
    ? override.ageBlindPerPerson * ((input.age65Count ?? 0) + (input.blindCount ?? 0))
    : ageBlindRates
      ? ageBlindRates.age65 * (input.age65Count ?? 0) + ageBlindRates.blind * (input.blindCount ?? 0)
      : 0;
  if (incomeBeforeDeductions <= exemptionIncomeLimit) {
    deduction += (state.dependentExemption ?? 0) * dependents;
    if (state.ageBlindExemption?.kind !== "credit") deduction += ageBlindAmount;
    const lowIncome = state.ageBlindExemption?.age65LowIncomeExtra;
    const lowIncomeLimit = requested === "married_filing_separately" ? lowIncome?.agiBelowSeparate : lowIncome?.agiBelow;
    if (lowIncome && lowIncomeLimit !== undefined && incomeBeforeDeductions < lowIncomeLimit) {
      deduction += lowIncome.amount * (input.age65Count ?? 0);
    }
  }
  if (state.personalExemptionTiers) {
    const tier = state.personalExemptionTiers.find(({ maxIncome, inclusive }) =>
      inclusive ? stateIncome <= maxIncome : stateIncome < maxIncome);
    deduction += (tier?.amountPerPerson ?? 0) * ((status === "married" ? 2 : 1) + dependents);
  }

  const adjustedIncome = Math.max(0, stateIncome - deduction);
  let tax: number;

  if (state.taxType === "flat" && state.thresholdTax) {
    const { threshold, baseTax } = state.thresholdTax;
    tax = adjustedIncome <= threshold ? 0 : baseTax + (adjustedIncome - threshold) * state.topRate;
  } else if (state.taxType === "flat") {
    tax = adjustedIncome * state.topRate;
  } else {
    if (!state.brackets || state.brackets.length === 0) {
      throw new UnsupportedStateTaxCalculationError(
        `${state.name} graduated tax brackets are not available`,
      );
    }
    const brackets = override?.brackets ?? (status === "married" ? state.marriedBrackets : state.brackets);
    if (!brackets || brackets.length === 0) {
      throw new UnsupportedStateTaxCalculationError(
        `${state.name} married filing-status brackets are not available`,
      );
    }
    tax = calculateGraduatedTax(adjustedIncome, brackets);
    if (state.taxBenefitRecapture) {
      tax = applyTaxBenefitRecapture(tax, stateIncome, adjustedIncome, state, override, status === "married");
    }
  }

  const personalCredit = override?.personalCredit ?? pick(state.personalCredit);
  if (personalCredit !== undefined) {
    const phaseout = state.personalCreditPhaseout;
    const creditAgeBlind = state.ageBlindExemption?.kind === "credit";
    const ageBlindCredits = creditAgeBlind ? (input.age65Count ?? 0) * (state.ageBlindExemption?.age65 ? 1 : 0) : 0;
    let credit = personalCredit + (state.dependentCredit ?? 0) * dependents + (creditAgeBlind ? ageBlindAmount : 0);
    if (phaseout) {
      const threshold = override?.personalCreditPhaseout?.agiThreshold ?? pick(phaseout.agiThreshold) ?? Infinity;
      const step = override?.personalCreditPhaseout?.step ?? phaseout.step;
      const exemptions = (status === "married" ? 2 : 1) + (state.dependentCredit ? dependents : 0) + ageBlindCredits;
      const steps = Math.ceil(Math.max(0, incomeBeforeDeductions - threshold) / step);
      credit = Math.max(0, credit - steps * phaseout.reductionPerExemption * exemptions);
    }
    tax = Math.max(0, tax - credit);
  }

  const noTaxLimit = override?.noTaxAtOrBelowIncome ?? pick(state.noTaxAtOrBelowIncome);
  if (noTaxLimit !== undefined && stateIncome <= noTaxLimit) {
    tax = 0;
  }

  const seniorCredit = state.ageBlindExemption?.age65CreditPerReturn;
  if (seniorCredit && (input.age65Count ?? 0) > 0 && adjustedIncome < seniorCredit.adjustedIncomeBelow) {
    tax = Math.max(0, tax - seniorCredit.amount);
  }

  const creditTiers = override?.incomeTieredCredit
    ?? (state.incomeTieredCredit && (status === "married" ? state.incomeTieredCredit.married : state.incomeTieredCredit.single));
  let tieredCreditAllowed = 0;
  if (creditTiers) {
    const tier = creditTiers.find(({ maxIncome }) => incomeBeforeDeductions <= maxIncome);
    if (tier) {
      const people = 1 + (status === "married" ? 1 : 0) + dependents;
      const extra = Math.max(0, people - tier.amounts.length) * (tier.beyondLast ?? 0);
      tieredCreditAllowed = Math.min(tax, tier.amounts[Math.min(people, tier.amounts.length) - 1] + extra);
      tax -= tieredCreditAllowed;
    }
  }

  let refundableCredits = 0;
  if (state.earnedIncomeCredit && (input.federalEarnedIncomeCredit ?? 0) > 0
    && !(ageDeductionClaimed > 0 && state.ageDeduction?.excludesEarnedIncomeCredit)) {
    const { rate, lessIncomeTieredCredit } = state.earnedIncomeCredit;
    refundableCredits = Math.max(0, (input.federalEarnedIncomeCredit ?? 0) * rate - (lessIncomeTieredCredit ? tieredCreditAllowed : 0));
  }

  return {
    stateCode: state.code,
    stateName: state.name,
    taxType: state.taxType,
    grossIncome: incomeBeforeDeductions,
    deduction,
    adjustedIncome,
    tax: Math.round(tax),
    effectiveRate: incomeBeforeDeductions > 0 ? tax / incomeBeforeDeductions : 0,
    hasLocalTaxes: state.localTaxes ?? false,
    refundableCredits: Math.round(refundableCredits),
    excludedIncome,
    notes: state.notes,
  };
}

/** Taxable Social Security and retirement income the state excludes; undeclared treatments fail closed. */
function excludedFederalIncome(
  state: StateCalculationInfo,
  taxYear: number,
  composition: StateIncomeComposition,
  joint: boolean,
): number {
  const treatment = state.federalIncomeTreatment;
  const unsupported = (detail: string) =>
    new UnsupportedStateTaxCalculationError(`${state.name} TY${taxYear} ${detail} is not modeled`);
  let excluded = 0;

  const socialSecurity = composition.taxableSocialSecurityBenefits ?? 0;
  if (socialSecurity > 0) {
    if (treatment?.socialSecurity === undefined) throw unsupported("treatment of taxable Social Security benefits");
    if (treatment.socialSecurity === "excluded") excluded += socialSecurity;
  }

  const retirement = composition.taxableRetirementDistributions ?? 0;
  if (retirement > 0) {
    switch (treatment?.retirementDistributions) {
      case undefined:
        throw unsupported("treatment of taxable retirement distributions");
      case "taxed":
        break;
      case "excluded":
        excluded += retirement;
        break;
      case "excluded_unless_early":
        if ((composition.earlyRetirementDistributionSubjectToPenalty ?? 0) > 0) {
          throw unsupported("treatment of early retirement distributions");
        }
        excluded += retirement;
        break;
      case "capped_per_person": {
        const cap = treatment.retirementExclusionCapPerPerson ?? 0;
        if (joint && retirement > cap) {
          throw unsupported(`retirement exclusion per spouse above $${cap.toLocaleString("en-US")} without a spouse split`);
        }
        excluded += Math.min(retirement, cap);
        break;
      }
    }
  }
  return excluded;
}

/** New York tax benefit recapture (IT-2105-I 2026 tax computation worksheets 1 to 16). */
function applyTaxBenefitRecapture(
  scheduleTax: number,
  stateAgi: number,
  taxableIncome: number,
  state: StateCalculationInfo,
  override: FilingStatusOverride | undefined,
  joint: boolean,
): number {
  const recapture = state.taxBenefitRecapture;
  if (!recapture || stateAgi <= recapture.agiThreshold) return scheduleTax;
  if (stateAgi > recapture.allIncomeAgi) return taxableIncome * state.topRate;
  const phaseIn = (excess: number) =>
    Math.round((Math.min(excess, recapture.phaseInRange) / recapture.phaseInRange) * 10000) / 10000;
  const worksheets = override?.taxBenefitRecapture?.worksheets
    ?? (joint ? recapture.worksheets.married : recapture.worksheets.single);
  const later = [...worksheets].reverse().find(({ over }) => taxableIncome > over);
  if (later) {
    return scheduleTax + later.recaptureBase + later.incrementalBenefit * phaseIn(stateAgi - later.over);
  }
  const flatRate = override?.taxBenefitRecapture?.flatRate ?? (joint ? recapture.flatRate.married : recapture.flatRate.single);
  const flatTax = taxableIncome * flatRate;
  if (stateAgi >= recapture.agiThreshold + recapture.phaseInRange) return flatTax;
  return scheduleTax + (flatTax - scheduleTax) * phaseIn(stateAgi - recapture.agiThreshold);
}

function calculateGraduatedTax(income: number, brackets: StateBracket[]): number {
  const containing = [...brackets].reverse().find((bracket) => income > bracket.min);
  if (containing?.base !== undefined) {
    return containing.base + (income - containing.min) * containing.rate;
  }
  let tax = 0;
  let remaining = income;

  for (const bracket of brackets) {
    if (remaining <= 0) break;
    const bracketSize = bracket.max !== null ? bracket.max - bracket.min : Infinity;
    const taxable = Math.min(remaining, bracketSize);
    tax += taxable * bracket.rate;
    remaining -= taxable;
  }

  return tax;
}

/** Federal results a state calculation needs. */
export type FederalResultForState = Pick<
  TaxBreakdown,
  | "adjustedGrossIncome"
  | "taxableIncome"
  | "taxableSocialSecurityBenefits"
  | "taxableRetirementDistributions"
  | "earlyRetirementDistributionSubjectToPenalty"
  | "netLongTermCapitalGain"
>;

/** State tax on the federal AGI starting point, passing the income components states treat differently. */
export function calculateStateTaxForFederal(
  stateCode: string,
  taxYear: number,
  filingStatus: StateFilingStatus,
  federal: FederalResultForState,
  context: {
    dependents?: number;
    age65Count?: number;
    blindCount?: number;
    isoExerciseSpread?: number;
    stateAdditions?: number;
    federalEarnedIncomeCredit?: number;
  } = {},
): StateTaxResult | null {
  return calculateStateTax({
    stateCode,
    taxYear,
    filingStatus,
    dependents: context.dependents,
    age65Count: context.age65Count,
    blindCount: context.blindCount,
    stateAdditions: context.stateAdditions,
    federalEarnedIncomeCredit: context.federalEarnedIncomeCredit,
    incomeBeforeDeductions: federal.adjustedGrossIncome,
    federalTaxableIncome: federal.taxableIncome,
    incomeComposition: {
      taxableSocialSecurityBenefits: federal.taxableSocialSecurityBenefits,
      taxableRetirementDistributions: federal.taxableRetirementDistributions,
      earlyRetirementDistributionSubjectToPenalty: federal.earlyRetirementDistributionSubjectToPenalty,
      netLongTermCapitalGain: federal.netLongTermCapitalGain,
      isoExerciseSpread: context.isoExerciseSpread,
    },
  });
}
