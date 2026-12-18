/**
 * Salary slips for the Tax tab: each slip names an employer and the months it
 * covers, with that slip's monthly figures. Pure; tested in
 * scripts/test-salary-slips.ts. The slip's PDF is read in the browser
 * (src/lib/readPdfText.ts) and never stored: only the confirmed figures are
 * saved, with the rest of the year's tax settings.
 */

import type { TaxInputs } from "./incomeTax";

/** One month's pay as a salary slip shows it, in rupees. */
export interface SlipFigures {
  /** gross pay for the month, before any deduction */
  gross: number;
  basic: number;
  /** house rent allowance (kept for the HRA exemption, typed separately for now) */
  hra: number;
  /** employee's own provident fund contribution: 80C in the old regime */
  employeePf: number;
  /** professional tax: deductible from salary in the old regime */
  professionalTax: number;
  /** income tax deducted at source this month */
  tds: number;
  /** employer's NPS contribution: 80CCD(2) in both regimes */
  employerNps: number;
  /** take-home pay credited for the month (net pay): shown, not used for tax */
  netPay: number;
}

/** A salary slip used for every month from `fromMonth` to `toMonth` (YYYY-MM) at one employer. */
export interface SalarySlip extends SlipFigures {
  id: string;
  employer: string;
  fromMonth: string;
  toMonth: string;
}

/** A slip with nothing filled in yet. */
export const EMPTY_SLIP_FIGURES: SlipFigures = { gross: 0, basic: 0, hra: 0, employeePf: 0, professionalTax: 0, tds: 0, employerNps: 0, netPay: 0 };

/** The figures a slip carries, in the order the form shows them, with their labels. */
export const SLIP_FIELDS: { key: keyof SlipFigures; label: string }[] = [
  { key: "gross", label: "Gross pay" },
  { key: "basic", label: "Basic" },
  { key: "hra", label: "HRA" },
  { key: "employeePf", label: "Employee PF" },
  { key: "professionalTax", label: "Professional tax" },
  { key: "tds", label: "Income tax (TDS)" },
  { key: "employerNps", label: "Employer NPS" },
  { key: "netPay", label: "In hand (net pay)" },
];

const MONTH_PATTERN = /^\d{4}-(0[1-9]|1[0-2])$/;

/** The month after `month` (YYYY-MM). */
function nextMonth(month: string): string {
  const [year, monthNumber] = month.split("-").map(Number);
  return monthNumber === 12 ? `${year + 1}-01` : `${year}-${String(monthNumber + 1).padStart(2, "0")}`;
}

/** The twelve months (YYYY-MM) of a financial year such as "2026-27": April 2026 to March 2027. */
export function financialYearMonths(financialYear: string): string[] {
  const startYear = Number(financialYear.slice(0, 4));
  const months: string[] = [];
  let month = `${startYear}-04`;
  for (let index = 0; index < 12; index += 1) {
    months.push(month);
    month = nextMonth(month);
  }
  return months;
}

/** The months of the financial year that a slip covers. */
export function slipMonths(slip: Pick<SalarySlip, "fromMonth" | "toMonth">, financialYear: string): string[] {
  return financialYearMonths(financialYear).filter((month) => month >= slip.fromMonth && month <= slip.toMonth);
}

/** A month as people read it: "Apr 2026". */
export function monthLabel(month: string): string {
  const [year, monthNumber] = month.split("-").map(Number);
  return `${["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][monthNumber - 1]} ${year}`;
}

/** Why a slip can't be saved as it is, or null when it can. Another slip at the same employer may not cover the same month. */
export function slipProblem(slip: SalarySlip, financialYear: string, otherSlips: SalarySlip[]): string | null {
  if (!slip.employer.trim()) return "Add the employer.";
  if (!MONTH_PATTERN.test(slip.fromMonth) || !MONTH_PATTERN.test(slip.toMonth)) return "Pick the months this slip covers.";
  if (slip.fromMonth > slip.toMonth) return "The first month comes after the last.";
  const months = slipMonths(slip, financialYear);
  if (!months.length) return `Pick months inside FY ${financialYear} (Apr–Mar).`;
  if (slip.gross <= 0) return "Add the gross pay for the month.";
  const employer = slip.employer.trim().toLowerCase();
  for (const other of otherSlips) {
    if (other.id === slip.id || other.employer.trim().toLowerCase() !== employer) continue;
    const shared = slipMonths(other, financialYear).filter((month) => months.includes(month));
    if (shared.length) return `${other.employer} already has a slip for ${monthLabel(shared[0])}${shared.length > 1 ? ` and ${shared.length - 1} more` : ""}.`;
  }
  return null;
}

/** One employer's year from its slips. */
interface EmployerYear {
  employer: string;
  months: number;
  gross: number;
  tds: number;
  netPay: number;
}

/** The year's salary added up from the slips. */
export interface SalaryYear {
  gross: number;
  tds: number;
  employeePf: number;
  professionalTax: number;
  employerNps: number;
  /** take-home pay for the months with slips; months on a slip with no net pay count as 0 */
  netPay: number;
  /** months on slips that have no net pay filled in */
  monthsWithoutNetPay: number;
  /** months of the year with at least one slip */
  monthsCovered: number;
  employers: EmployerYear[];
  /** months between the first and last slip with no slip at all (between jobs, or a slip not added yet) */
  gaps: string[];
}

/** Adds up the slips over the months each covers inside the financial year. */
export function salaryYear(slips: SalarySlip[], financialYear: string): SalaryYear {
  const totals: SalaryYear = { gross: 0, tds: 0, employeePf: 0, professionalTax: 0, employerNps: 0, netPay: 0, monthsWithoutNetPay: 0, monthsCovered: 0, employers: [], gaps: [] };
  const byEmployer = new Map<string, EmployerYear>();
  const covered = new Set<string>();
  for (const slip of slips) {
    const months = slipMonths(slip, financialYear);
    if (!months.length) continue;
    const count = months.length;
    totals.gross += slip.gross * count;
    totals.tds += slip.tds * count;
    totals.employeePf += slip.employeePf * count;
    totals.professionalTax += slip.professionalTax * count;
    totals.employerNps += slip.employerNps * count;
    totals.netPay += slip.netPay * count;
    if (slip.netPay <= 0) totals.monthsWithoutNetPay += count;
    for (const month of months) covered.add(month);
    const key = slip.employer.trim().toLowerCase();
    const employerYear = byEmployer.get(key) ?? { employer: slip.employer.trim(), months: 0, gross: 0, tds: 0, netPay: 0 };
    employerYear.months += count;
    employerYear.gross += slip.gross * count;
    employerYear.tds += slip.tds * count;
    employerYear.netPay += slip.netPay * count;
    byEmployer.set(key, employerYear);
  }
  totals.monthsCovered = covered.size;
  totals.employers = [...byEmployer.values()];
  const coveredMonths = [...covered].sort();
  if (coveredMonths.length) {
    const first = coveredMonths[0];
    const last = coveredMonths[coveredMonths.length - 1];
    totals.gaps = financialYearMonths(financialYear).filter((month) => month > first && month < last && !covered.has(month));
  }
  return totals;
}

/**
 * The year's tax inputs with the slips' figures in place: gross salary and
 * salary TDS from the slips (TDS typed in the form is then the other TDS, on
 * interest and dividends), employer NPS added, employee PF added to 80C and
 * professional tax as a salary deduction. Without slips, the inputs as typed.
 */
export function withSalarySlips(inputs: TaxInputs, year: SalaryYear): TaxInputs {
  if (year.gross <= 0) return inputs;
  return {
    ...inputs,
    grossSalary: year.gross,
    tdsPaid: inputs.tdsPaid + year.tds,
    employerNps: inputs.employerNps + year.employerNps,
    professionalTax: year.professionalTax,
    deductions: { ...inputs.deductions, section80C: inputs.deductions.section80C + year.employeePf },
  };
}

/** A non-negative number from saved data, or 0. */
const amountFrom = (value: unknown) => (typeof value === "number" && Number.isFinite(value) && value > 0 ? value : 0);

/** Saved slips cleaned up: malformed ones are dropped. */
export function normalizeSlips(saved: unknown): SalarySlip[] {
  if (!Array.isArray(saved)) return [];
  const slips: SalarySlip[] = [];
  for (const entry of saved) {
    if (!entry || typeof entry !== "object") continue;
    const record = entry as Record<string, unknown>;
    if (typeof record.id !== "string" || typeof record.employer !== "string") continue;
    if (typeof record.fromMonth !== "string" || typeof record.toMonth !== "string" || !MONTH_PATTERN.test(record.fromMonth) || !MONTH_PATTERN.test(record.toMonth)) continue;
    const figures = Object.fromEntries(SLIP_FIELDS.map(({ key }) => [key, amountFrom(record[key])])) as unknown as SlipFigures;
    slips.push({ id: record.id, employer: record.employer, fromMonth: record.fromMonth, toMonth: record.toMonth, ...figures });
  }
  return slips;
}

// ---------------------------------------------------------------------------
// Reading a slip's text
// ---------------------------------------------------------------------------

/** What could be read from a slip's text; anything not found is left for the person to type. */
export interface ReadSlip {
  figures: Partial<SlipFigures>;
  /** the pay month (YYYY-MM) when the slip names one */
  month: string | null;
  /** a guess at the employer: the first line that looks like a company name */
  employer: string | null;
}

/** Labels for each figure, most specific first. Professional tax is read before income tax so "tax" isn't taken twice. */
const LABELS: { key: keyof SlipFigures; pattern: RegExp }[] = [
  { key: "gross", pattern: /\b(gross\s+(earnings|salary|pay|total)|total\s+(earnings|gross)|gross)\b/i },
  { key: "basic", pattern: /\bbasic(\s+(salary|pay))?\b/i },
  { key: "hra", pattern: /\b(house\s+rent\s+allowance|h\.?r\.?a\.?)\b/i },
  { key: "professionalTax", pattern: /\b(profession(al)?\s+tax|prof\.?\s*tax|p\.?\s?tax|pt)\b/i },
  { key: "employerNps", pattern: /\b(employer'?s?\s+(nps|national\s+pension)|nps\s*\(?\s*employer|80\s*ccd\s*\(?2\)?)/i },
  { key: "employeePf", pattern: /\b((employee'?s?\s+)?(provident\s+fund|e?pf)(\s+contribution)?)\b/i },
  { key: "tds", pattern: /\b(income\s+tax|tds|tax\s+deducted(\s+at\s+source)?)\b/i },
  { key: "netPay", pattern: /\b(net\s+(pay|salary|amount|payable)|take[\s-]?home(\s+pay)?|amount\s+credited)\b/i },
];

const AMOUNT = /(?:₹|rs\.?|inr)?\s*((?:\d{1,3}(?:,\d{2,3})+|\d+)(?:\.\d{1,2})?)/i;
const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const MONTH_YEAR = /\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*[\s,.'’-]*(20\d{2}|\d{2})\b/i;
const COMPANY = /\b(pvt|private|ltd|limited|llp|inc|corp|corporation|technologies|solutions|services|systems|labs|software)\b/i;
/** Lines that name an employer's own contribution, which isn't the employee's PF. */
const EMPLOYER_SHARE = /\bemployer'?s?\b/i;

/**
 * Reads the monthly figures from a slip's text, one string per line as it
 * appears on the page. For each label, the first amount after it on the same
 * line is taken, so a slip with earnings and deductions side by side works.
 */
export function readSlipText(lines: string[]): ReadSlip {
  const figures: Partial<SlipFigures> = {};
  for (const rawLine of lines) {
    let line = rawLine;
    for (const { key, pattern } of LABELS) {
      if (figures[key] !== undefined) continue;
      const match = pattern.exec(line);
      if (!match) continue;
      if (key === "employeePf" && EMPLOYER_SHARE.test(line.slice(Math.max(0, match.index - 12), match.index + match[0].length))) continue;
      const after = line.slice(match.index + match[0].length);
      const amount = AMOUNT.exec(after);
      if (!amount) continue;
      const value = Number(amount[1].replace(/,/g, ""));
      if (!Number.isFinite(value)) continue;
      figures[key] = Math.round(value);
      // Blank out what was read so a later label on the same line can't take this label or amount.
      const end = match.index + match[0].length + amount.index + amount[0].length;
      line = `${line.slice(0, match.index)}${" ".repeat(end - match.index)}${line.slice(end)}`;
    }
  }
  let month: string | null = null;
  for (const line of lines.slice(0, 20)) {
    const match = MONTH_YEAR.exec(line);
    if (!match) continue;
    const monthNumber = MONTHS.indexOf(match[1].toLowerCase()) + 1;
    const year = match[2].length === 2 ? 2000 + Number(match[2]) : Number(match[2]);
    month = `${year}-${String(monthNumber).padStart(2, "0")}`;
    break;
  }
  const employer = lines.map((line) => line.trim()).find((line) => COMPANY.test(line) && line.length <= 80 && !/\d{3,}/.test(line)) ?? null;
  return { figures, month, employer };
}
