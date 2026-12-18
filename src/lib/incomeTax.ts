/**
 * Income tax for one financial year, under the new and the old regime, for a
 * resident individual under 60. Pure and tested in scripts/test-income-tax.ts.
 *
 * Rules for FY 2026-27 (tax year 2026-27 under the Income-tax Act, 2025, same
 * rates as FY 2025-26): see TAX_RULES. Simplifications, also listed in the
 * Tax tab's "How this is worked out":
 * - the 87A rebate is tested on total income including capital gains (the
 *   cautious reading) and reduces only tax at slab rates, never tax on gains;
 * - surcharge has no marginal relief, so figures above ₹50 L are approximate;
 * - old-regime deductions are taken as typed, within their usual caps.
 */

import { normalizeSlips, type SalarySlip } from "./salarySlips";

/** One slab: income up to `upTo` is taxed at `rate` %. */
interface Slab {
  upTo: number;
  rate: number;
}

/** The rules that differ between the two regimes. */
interface RegimeRules {
  slabs: Slab[];
  standardDeduction: number;
  /** basic exemption limit: the first slab's top, used for the unused-exemption adjustment against gains */
  exemptionLimit: number;
  rebateIncomeLimit: number;
  rebateMax: number;
  /** marginal relief on the rebate just above its limit (new regime only) */
  rebateMarginalRelief: boolean;
  /** highest surcharge % */
  surchargeCap: number;
}

/** Every rate and limit the estimate uses, for FY 2026-27. */
export const TAX_RULES = {
  fy: "2026-27",
  newRegime: {
    slabs: [
      { upTo: 400_000, rate: 0 },
      { upTo: 800_000, rate: 5 },
      { upTo: 1_200_000, rate: 10 },
      { upTo: 1_600_000, rate: 15 },
      { upTo: 2_000_000, rate: 20 },
      { upTo: 2_400_000, rate: 25 },
      { upTo: Number.POSITIVE_INFINITY, rate: 30 },
    ],
    standardDeduction: 75_000,
    exemptionLimit: 400_000,
    rebateIncomeLimit: 1_200_000,
    rebateMax: 60_000,
    rebateMarginalRelief: true,
    surchargeCap: 25,
  } satisfies RegimeRules,
  oldRegime: {
    slabs: [
      { upTo: 250_000, rate: 0 },
      { upTo: 500_000, rate: 5 },
      { upTo: 1_000_000, rate: 20 },
      { upTo: Number.POSITIVE_INFINITY, rate: 30 },
    ],
    standardDeduction: 50_000,
    exemptionLimit: 250_000,
    rebateIncomeLimit: 500_000,
    rebateMax: 12_500,
    rebateMarginalRelief: false,
    surchargeCap: 37,
  } satisfies RegimeRules,
  /** surcharge % once total income is above each threshold */
  surchargeBands: [
    { above: 5_000_000, rate: 10 },
    { above: 10_000_000, rate: 15 },
    { above: 20_000_000, rate: 25 },
    { above: 50_000_000, rate: 37 },
  ],
  /** surcharge on tax on equity gains (and other capital gains taxed at special rates) never goes above this % */
  capitalGainsSurchargeCap: 15,
  cessRate: 4,
  /** listed equity and equity funds held 12 months or less */
  equityShortTermRate: 20,
  /** listed equity and equity funds held over 12 months, above the exemption */
  equityLongTermRate: 12.5,
  equityLongTermExemption: 125_000,
  /** other long-term capital gains (gold and international funds, older debt funds) */
  otherLongTermRate: 12.5,
  /** old-regime deduction caps */
  /** professionalTax: the most a state can charge a year, deductible from salary in the old regime (16(iii)) */
  caps: { section80C: 150_000, npsOwn: 50_000, homeLoanInterest: 200_000, professionalTax: 2_500 },
  /** advance tax: cumulative % of the year's tax (after TDS) due by each date */
  advanceTax: [
    { due: "2026-06-15", cumulative: 15 },
    { due: "2026-09-15", cumulative: 45 },
    { due: "2026-12-15", cumulative: 75 },
    { due: "2027-03-15", cumulative: 100 },
  ],
  /** advance tax applies only when tax after TDS is at least this much */
  advanceTaxThreshold: 10_000,
} as const;

/** Old-regime deductions as typed (each is capped where the law caps it). */
export interface OldRegimeDeductions {
  /** 80C: EPF, PPF, ELSS, life insurance, principal on a home loan */
  section80C: number;
  /** 80D: health insurance */
  section80D: number;
  /** 80CCD(1B): own NPS contribution */
  npsOwn: number;
  /** interest on a home loan for a house you live in */
  homeLoanInterest: number;
  /** HRA exemption worked out from your salary slips */
  hraExemption: number;
}

/** What the estimate needs that Miradhana can't see: from Form 16, AIS or your own records. */
export interface TaxInputs {
  /** gross salary for the year before any deduction (Form 16 Part B, or AIS salary) */
  grossSalary: number;
  /** savings and deposit interest, and other income taxed at your slab rate */
  interest: number;
  dividends: number;
  /** employer's NPS contribution, deductible in both regimes (80CCD(2)) */
  employerNps: number;
  deductions: OldRegimeDeductions;
  /** TDS for the year (salary, interest, dividends): Form 16 and AIS */
  tdsPaid: number;
  /** advance tax paid so far this year */
  advanceTaxPaid: number;
  /** professional tax paid through salary this year: old regime only; filled from salary slips */
  professionalTax?: number;
}

/** Empty inputs: nothing typed yet. */
export const EMPTY_TAX_INPUTS: TaxInputs = {
  grossSalary: 0,
  interest: 0,
  dividends: 0,
  employerNps: 0,
  deductions: { section80C: 0, section80D: 0, npsOwn: 0, homeLoanInterest: 0, hraExemption: 0 },
  tdsPaid: 0,
  advanceTaxPaid: 0,
};

/** Capital gains for the year, by how each is taxed (net of losses within each group). */
export interface CapitalGains {
  /** listed equity and equity funds, held 12 months or less: 20% */
  equityShortTerm: number;
  /** listed equity and equity funds, held over 12 months: 12.5% above ₹1.25 L */
  equityLongTerm: number;
  /** other long-term gains at 12.5% (gold and international funds held over 24 months, older debt funds) */
  otherLongTerm: number;
  /** gains taxed at your slab rate (debt funds bought from April 2023, other short-term gains) */
  atSlabRate: number;
  /** same-day share trades: business income at your slab rate */
  intraday: number;
}

/** No gains. */
export const NO_GAINS: CapitalGains = { equityShortTerm: 0, equityLongTerm: 0, otherLongTerm: 0, atSlabRate: 0, intraday: 0 };

/** One line of the working, for the "How it adds up" list. */
interface WorkingLine {
  label: string;
  amount: number;
}

/** The tax under one regime, with its working. */
export interface RegimeTax {
  regime: "new" | "old";
  /** income taxed at slab rates, after deductions */
  slabIncome: number;
  /** total income including capital gains (after the exemption on equity long-term gains) */
  totalIncome: number;
  slabTax: number;
  rebate: number;
  /** tax on capital gains at special rates */
  gainsTax: number;
  surcharge: number;
  cess: number;
  /** the year's tax, rounded to the rupee */
  total: number;
  working: WorkingLine[];
}

/** Tax on `income` across the slabs. */
export function slabTaxOn(income: number, slabs: readonly Slab[]): number {
  let tax = 0;
  let lower = 0;
  for (const slab of slabs) {
    if (income <= lower) break;
    tax += ((Math.min(income, slab.upTo) - lower) * slab.rate) / 100;
    lower = slab.upTo;
  }
  return tax;
}

/** Surcharge % for a total income. */
function surchargeRate(totalIncome: number, cap: number): number {
  const band = [...TAX_RULES.surchargeBands].reverse().find((entry) => totalIncome > entry.above);
  return Math.min(band?.rate ?? 0, cap);
}

/**
 * Sets losses off against gains the way the law allows: short-term capital
 * losses against short-term and then long-term gains; long-term losses only
 * against long-term gains. Highest-taxed gains are reduced first. Losses left
 * over carry forward and are returned.
 */
export function setOffLosses(gains: CapitalGains): { gains: CapitalGains; carriedForward: number } {
  const result = { ...gains };
  let shortTermLoss = Math.max(0, -result.equityShortTerm) + Math.max(0, -result.atSlabRate);
  let longTermLoss = Math.max(0, -result.equityLongTerm) + Math.max(0, -result.otherLongTerm);
  result.equityShortTerm = Math.max(0, result.equityShortTerm);
  result.atSlabRate = Math.max(0, result.atSlabRate);
  result.equityLongTerm = Math.max(0, result.equityLongTerm);
  result.otherLongTerm = Math.max(0, result.otherLongTerm);
  const applyLoss = (key: keyof CapitalGains, loss: number) => {
    const used = Math.min(loss, result[key]);
    result[key] -= used;
    return loss - used;
  };
  for (const key of ["atSlabRate", "equityShortTerm", "otherLongTerm", "equityLongTerm"] as const) shortTermLoss = applyLoss(key, shortTermLoss);
  for (const key of ["otherLongTerm", "equityLongTerm"] as const) longTermLoss = applyLoss(key, longTermLoss);
  return { gains: result, carriedForward: shortTermLoss + longTermLoss };
}

/** The year's tax under one regime. */
export function taxUnderRegime(regime: "new" | "old", inputs: TaxInputs, capitalGains: CapitalGains): RegimeTax {
  const rules = regime === "new" ? TAX_RULES.newRegime : TAX_RULES.oldRegime;
  const { gains } = setOffLosses(capitalGains);
  const working: WorkingLine[] = [];

  const salary = Math.max(0, inputs.grossSalary);
  const standardDeduction = salary > 0 ? Math.min(rules.standardDeduction, salary) : 0;
  const hra = regime === "old" ? Math.min(Math.max(0, inputs.deductions.hraExemption), salary - standardDeduction) : 0;
  const professionalTax = regime === "old" ? Math.min(Math.max(0, inputs.professionalTax ?? 0), TAX_RULES.caps.professionalTax, salary - standardDeduction - hra) : 0;
  const salaryIncome = salary - standardDeduction - hra - professionalTax;
  working.push({ label: "Gross salary", amount: salary });
  if (standardDeduction) working.push({ label: "Standard deduction", amount: -standardDeduction });
  if (hra) working.push({ label: "HRA exemption", amount: -hra });
  if (professionalTax) working.push({ label: "Professional tax", amount: -professionalTax });

  const houseProperty = regime === "old" ? -Math.min(Math.max(0, inputs.deductions.homeLoanInterest), TAX_RULES.caps.homeLoanInterest) : 0;
  const otherSlabIncome = Math.max(0, inputs.interest) + Math.max(0, inputs.dividends) + gains.atSlabRate + Math.max(0, gains.intraday);
  if (inputs.interest) working.push({ label: "Interest and other income", amount: inputs.interest });
  if (inputs.dividends) working.push({ label: "Dividends", amount: inputs.dividends });
  if (gains.atSlabRate) working.push({ label: "Gains taxed at your slab", amount: gains.atSlabRate });
  if (gains.intraday > 0) working.push({ label: "Intraday share trades", amount: gains.intraday });
  if (houseProperty) working.push({ label: "Home loan interest", amount: houseProperty });

  const grossSlabIncome = Math.max(0, salaryIncome + otherSlabIncome + houseProperty);
  let chapterDeductions = Math.min(Math.max(0, inputs.employerNps), grossSlabIncome);
  if (inputs.employerNps) working.push({ label: "Employer NPS (80CCD(2))", amount: -chapterDeductions });
  if (regime === "old") {
    const caps = TAX_RULES.caps;
    const oldDeductions = Math.min(Math.max(0, inputs.deductions.section80C), caps.section80C) + Math.max(0, inputs.deductions.section80D) + Math.min(Math.max(0, inputs.deductions.npsOwn), caps.npsOwn);
    const allowed = Math.min(oldDeductions, Math.max(0, grossSlabIncome - chapterDeductions));
    if (allowed) working.push({ label: "80C, 80D and own NPS", amount: -allowed });
    chapterDeductions += allowed;
  }
  const slabIncome = Math.max(0, grossSlabIncome - chapterDeductions);

  // A resident whose slab income is below the basic exemption limit uses the rest of the limit against gains taxed at special rates.
  let unusedExemption = Math.max(0, rules.exemptionLimit - slabIncome);
  const afterExemption = (amount: number) => {
    const used = Math.min(unusedExemption, amount);
    unusedExemption -= used;
    return amount - used;
  };
  const equityShortTerm = afterExemption(gains.equityShortTerm);
  const otherLongTerm = afterExemption(gains.otherLongTerm);
  const equityLongTermTaxable = afterExemption(Math.max(0, gains.equityLongTerm - TAX_RULES.equityLongTermExemption));

  const slabTax = slabTaxOn(slabIncome, rules.slabs);
  const gainsTax = (equityShortTerm * TAX_RULES.equityShortTermRate + equityLongTermTaxable * TAX_RULES.equityLongTermRate + otherLongTerm * TAX_RULES.otherLongTermRate) / 100;
  const totalIncome = slabIncome + gains.equityShortTerm + gains.otherLongTerm + Math.max(0, gains.equityLongTerm - TAX_RULES.equityLongTermExemption);

  let rebate = 0;
  if (totalIncome <= rules.rebateIncomeLimit) rebate = Math.min(slabTax, rules.rebateMax);
  else if (rules.rebateMarginalRelief) rebate = Math.max(0, slabTax - (totalIncome - rules.rebateIncomeLimit));
  rebate = Math.min(rebate, slabTax);

  const slabTaxAfterRebate = slabTax - rebate;
  const rate = surchargeRate(totalIncome, rules.surchargeCap);
  const surcharge = (slabTaxAfterRebate * rate + gainsTax * Math.min(rate, TAX_RULES.capitalGainsSurchargeCap)) / 100;
  const cess = ((slabTaxAfterRebate + gainsTax + surcharge) * TAX_RULES.cessRate) / 100;
  const total = Math.round(slabTaxAfterRebate + gainsTax + surcharge + cess);

  working.push({ label: "Taxed at slab rates", amount: slabIncome });
  if (gains.equityShortTerm) working.push({ label: "Equity short-term gains (20%)", amount: gains.equityShortTerm });
  if (gains.equityLongTerm) working.push({ label: `Equity long-term gains (12.5% above ₹1.25 L)`, amount: gains.equityLongTerm });
  if (gains.otherLongTerm) working.push({ label: "Other long-term gains (12.5%)", amount: gains.otherLongTerm });
  return { regime, slabIncome, totalIncome, slabTax, rebate, gainsTax, surcharge, cess, total, working };
}

/** One advance tax instalment: how much should be paid by its date, and how far behind or ahead you are. */
interface AdvanceInstalment {
  due: string;
  /** cumulative amount due by this date */
  dueByDate: number;
  /** how much of it is still unpaid (0 when paid up) */
  short: number;
  passed: boolean;
}

/** The year's tax under both regimes, what's paid, what's still due, and the advance tax schedule for the chosen regime. */
export interface TaxYearEstimate {
  newRegime: RegimeTax;
  oldRegime: RegimeTax;
  /** the regime with the lower tax (new when equal) */
  lower: "new" | "old";
  /** tax for the regime being looked at */
  chosen: RegimeTax;
  paid: number;
  /** still to pay (below zero: a refund) */
  balance: number;
  /** tax after TDS, which decides whether advance tax applies */
  afterTds: number;
  advanceTaxApplies: boolean;
  instalments: AdvanceInstalment[];
  /** losses that carry forward to next year */
  lossCarriedForward: number;
}

/**
 * The full estimate for the year. `regime` picks whose tax the paid and due
 * figures and the advance tax schedule use (default: the lower one).
 * `today` is "YYYY-MM-DD".
 */
export function estimateTaxYear(inputs: TaxInputs, capitalGains: CapitalGains, today: string, regime?: "new" | "old"): TaxYearEstimate {
  const newRegime = taxUnderRegime("new", inputs, capitalGains);
  const oldRegime = taxUnderRegime("old", inputs, capitalGains);
  const lower = oldRegime.total < newRegime.total ? "old" : "new";
  const chosen = (regime ?? lower) === "old" ? oldRegime : newRegime;
  const paid = Math.max(0, inputs.tdsPaid) + Math.max(0, inputs.advanceTaxPaid);
  const afterTds = Math.max(0, chosen.total - Math.max(0, inputs.tdsPaid));
  const advanceTaxApplies = afterTds >= TAX_RULES.advanceTaxThreshold;
  const instalments = TAX_RULES.advanceTax.map((instalment) => {
    const dueByDate = advanceTaxApplies ? Math.round((afterTds * instalment.cumulative) / 100) : 0;
    return { due: instalment.due, dueByDate, short: Math.max(0, dueByDate - Math.max(0, inputs.advanceTaxPaid)), passed: today > instalment.due };
  });
  return { newRegime, oldRegime, lower, chosen, paid, balance: chosen.total - paid, afterTds, advanceTaxApplies, instalments, lossCarriedForward: setOffLosses(capitalGains).carriedForward };
}

/** One year's saved tax settings: the typed figures and the regime being looked at (null: the lower one). */
export interface TaxYearSettings {
  inputs: TaxInputs;
  regime: "new" | "old" | null;
  /** salary slips for the year, each with its employer and months */
  slips: SalarySlip[];
}

/** A non-negative number from saved data, or 0. */
const amountFrom = (value: unknown) => (typeof value === "number" && Number.isFinite(value) && value > 0 ? value : 0);

/** Saved tax settings cleaned up: unknown or malformed fields fall back to empty, per financial year. */
export function normalizeTaxYears(saved: unknown): Record<string, TaxYearSettings> {
  if (!saved || typeof saved !== "object") return {};
  const years: Record<string, TaxYearSettings> = {};
  for (const [fy, entry] of Object.entries(saved as Record<string, unknown>)) {
    if (!/^\d{4}-\d{2}$/.test(fy) || !entry || typeof entry !== "object") continue;
    const record = entry as { inputs?: Record<string, unknown>; regime?: unknown; slips?: unknown };
    const inputs = record.inputs ?? {};
    const deductions = (inputs.deductions && typeof inputs.deductions === "object" ? inputs.deductions : {}) as Record<string, unknown>;
    years[fy] = {
      inputs: {
        grossSalary: amountFrom(inputs.grossSalary),
        interest: amountFrom(inputs.interest),
        dividends: amountFrom(inputs.dividends),
        employerNps: amountFrom(inputs.employerNps),
        deductions: {
          section80C: amountFrom(deductions.section80C),
          section80D: amountFrom(deductions.section80D),
          npsOwn: amountFrom(deductions.npsOwn),
          homeLoanInterest: amountFrom(deductions.homeLoanInterest),
          hraExemption: amountFrom(deductions.hraExemption),
        },
        tdsPaid: amountFrom(inputs.tdsPaid),
        advanceTaxPaid: amountFrom(inputs.advanceTaxPaid),
      },
      regime: record.regime === "new" || record.regime === "old" ? record.regime : null,
      slips: normalizeSlips(record.slips),
    };
  }
  return years;
}
