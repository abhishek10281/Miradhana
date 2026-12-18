/**
 * Tests for src/lib/salarySlips.ts: months a slip covers inside the financial
 * year, adding up slips across employers, gaps, overlaps at one employer,
 * putting the slips into the tax inputs, and reading figures from slip text.
 */
import { EMPTY_TAX_INPUTS, taxUnderRegime, NO_GAINS } from "../src/lib/incomeTax";
import { EMPTY_SLIP_FIGURES, financialYearMonths, normalizeSlips, readSlipText, salaryYear, slipMonths, slipProblem, withSalarySlips, type SalarySlip } from "../src/lib/salarySlips";

let passed = 0;
let failed = 0;
function ok(condition: boolean, name: string) {
  if (condition) {
    passed += 1;
    console.log(`✓ ${name}`);
  } else {
    failed += 1;
    console.log(`✗ ${name}`);
  }
}

const slip = (changes: Partial<SalarySlip>): SalarySlip => ({ id: changes.id ?? Math.random().toString(36).slice(2), employer: "Acme Technologies", fromMonth: "2026-04", toMonth: "2027-03", ...EMPTY_SLIP_FIGURES, gross: 100_000, ...changes });

const months = financialYearMonths("2026-27");
ok(months.length === 12 && months[0] === "2026-04" && months[11] === "2027-03", "FY 2026-27 runs April 2026 to March 2027");
ok(slipMonths(slip({ fromMonth: "2026-01", toMonth: "2026-06" }), "2026-27").join(",") === "2026-04,2026-05,2026-06", "a slip's months are cut to the financial year");

// Job change: Acme Apr–Aug at ₹1 L a month, Globex Sep–Mar at ₹1.5 L.
const acme = slip({ id: "acme", toMonth: "2026-08", tds: 10_000, employeePf: 6_000, professionalTax: 200 });
const globex = slip({ id: "globex", employer: "Globex Pvt Ltd", fromMonth: "2026-09", gross: 150_000, tds: 20_000, employeePf: 9_000, professionalTax: 200, employerNps: 5_000, netPay: 115_800 });
const year = salaryYear([acme, globex], "2026-27");
ok(year.gross === 500_000 + 1_050_000, "gross adds each slip times its months across employers (₹15.5 L)");
ok(year.tds === 50_000 + 140_000, "TDS adds up across employers");
ok(year.employeePf === 30_000 + 63_000 && year.professionalTax === 2_400 && year.employerNps === 35_000, "PF, professional tax and employer NPS add up");
ok(year.monthsCovered === 12 && year.gaps.length === 0, "two slips cover all 12 months with no gap");
ok(year.employers.length === 2 && year.employers[1].months === 7, "each employer's months are counted");
ok(year.netPay === 115_800 * 7 && year.monthsWithoutNetPay === 5 && year.employers[1].netPay === 810_600, "take-home adds up, and months on slips without net pay are counted apart");

const withGap = salaryYear([acme, slip({ id: "later", employer: "Globex Pvt Ltd", fromMonth: "2026-11" })], "2026-27");
ok(withGap.gaps.join(",") === "2026-09,2026-10", "months between jobs with no slip are listed");
ok(salaryYear([slip({ toMonth: "2026-06" })], "2026-27").gaps.length === 0, "months after the last slip aren't gaps (the year isn't over)");

// A bonus month at the same employer as its own slip.
const regular = slip({ id: "regular", toMonth: "2026-08" });
ok(slipProblem(slip({ id: "bonus", fromMonth: "2026-06", toMonth: "2026-06" }), "2026-27", [regular])?.includes("already has a slip for Jun 2026") === true, "a month can't have two slips at the same employer");
ok(slipProblem(slip({ id: "overlap", employer: "Globex Pvt Ltd", fromMonth: "2026-08", toMonth: "2026-08" }), "2026-27", [regular]) === null, "a job-change month can have slips from two employers");
ok(slipProblem(slip({ employer: " " }), "2026-27", []) === "Add the employer.", "the employer is required");
ok(slipProblem(slip({ fromMonth: "2026-09", toMonth: "2026-08" }), "2026-27", [])?.startsWith("The first month") === true, "from must not be after to");
ok(slipProblem(slip({ fromMonth: "2027-04", toMonth: "2027-06" }), "2026-27", [])?.includes("inside FY 2026-27") === true, "months must be inside the financial year");
ok(slipProblem(slip({ gross: 0 }), "2026-27", []) === "Add the gross pay for the month.", "gross pay is required");

// Into the tax inputs.
const typed = { ...EMPTY_TAX_INPUTS, grossSalary: 999, tdsPaid: 5_000, deductions: { ...EMPTY_TAX_INPUTS.deductions, section80C: 20_000 } };
const applied = withSalarySlips(typed, year);
ok(applied.grossSalary === 1_550_000, "slips replace the typed gross salary");
ok(applied.tdsPaid === 195_000, "salary TDS from slips is added to the other TDS typed");
ok(applied.deductions.section80C === 113_000 && applied.employerNps === 35_000 && applied.professionalTax === 2_400, "PF goes into 80C, employer NPS and professional tax carry over");
ok(withSalarySlips(typed, salaryYear([], "2026-27")) === typed, "without slips the typed figures are used as they are");

// Professional tax: old regime only, up to ₹2,500.
const salaryOnly = { ...EMPTY_TAX_INPUTS, grossSalary: 1_000_000, professionalTax: 3_000 };
ok(taxUnderRegime("old", salaryOnly, NO_GAINS).slabIncome === 1_000_000 - 50_000 - 2_500, "old regime deducts professional tax up to ₹2,500");
ok(taxUnderRegime("new", salaryOnly, NO_GAINS).slabIncome === 1_000_000 - 75_000, "new regime doesn't deduct professional tax");

// Saved slips are cleaned up.
const cleaned = normalizeSlips([acme, { id: "bad", employer: "X", fromMonth: "April", toMonth: "2026-05" }, null, { ...globex, tds: -5 }]);
ok(cleaned.length === 2 && cleaned[1].tds === 0, "malformed slips are dropped and negative amounts become 0");

// Reading a slip's text: earnings and deductions side by side, Indian number format.
const read = readSlipText([
  "Acme Technologies Private Limited",
  "Payslip for the month of August 2026",
  "Employee: A. Person   PAN: ABCDE1234F",
  "Earnings   Amount   Deductions   Amount",
  "Basic Salary   50,000.00   Provident Fund   6,000.00",
  "House Rent Allowance   20,000.00   Professional Tax   200.00",
  "Special Allowance   30,000.00   Income Tax   10,512.00",
  "Employer's PF contribution   6,000.00",
  "Gross Earnings   1,00,000.00   Total Deductions   16,712.00",
  "Net Pay   83,288.00",
]);
ok(read.figures.gross === 100_000, "reads gross earnings in lakh format");
ok(read.figures.basic === 50_000 && read.figures.hra === 20_000, "reads basic and HRA");
ok(read.figures.employeePf === 6_000, "reads the employee's PF, not the employer's line");
ok(read.figures.professionalTax === 200 && read.figures.tds === 10_512, "reads professional tax and income tax from the deductions column");
ok(read.month === "2026-08", "reads the pay month");
ok(read.employer === "Acme Technologies Private Limited", "guesses the employer from the company name line");
ok(read.figures.netPay === 83_288, "reads net pay (in hand)");
ok(readSlipText(["Take Home Pay   1,26,800.00"]).figures.netPay === 126_800 && readSlipText(["Amount credited to bank  ₹ 98,450"]).figures.netPay === 98_450, "reads take-home and amount credited as net pay");
ok(readSlipText(["Net Pay 83,288"]).figures.gross === undefined, "leaves figures it can't find for the person to type");
const abbreviated = readSlipText(["Basic   75,000.00   EPF   9,000.00", "HRA   30,000.00   Prof. Tax   200.00", "Flexi Pay   45,000.00   TDS   14,000.00", "Gross Earnings   1,50,000.00"]);
ok(abbreviated.figures.professionalTax === 200 && abbreviated.figures.employeePf === 9_000 && abbreviated.figures.tds === 14_000 && abbreviated.figures.hra === 30_000, "reads abbreviated labels: Prof. Tax, EPF, TDS, HRA");

console.log(`${passed} passed, ${failed} failed`);
if (failed) process.exit(1);
