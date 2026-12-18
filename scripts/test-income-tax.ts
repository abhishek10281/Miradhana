/**
 * Tests for the Tax tab: income tax under both regimes (src/lib/incomeTax.ts)
 * and this year's realised fund gains (src/lib/taxYear.ts).
 * Worked examples are checked by hand; rules are FY 2026-27.
 */
import { EMPTY_TAX_INPUTS, NO_GAINS, estimateTaxYear, setOffLosses, slabTaxOn, taxUnderRegime, TAX_RULES, type TaxInputs } from "../src/lib/incomeTax";
import { combineGains, fundGainBucket, heldMoreThan, realisedFundGains } from "../src/lib/taxYear";
import type { PlanningOrder } from "../src/lib/planning";

let pass = 0;
let fail = 0;
/** Records one check. */
function ok(condition: boolean, label: string) {
  if (condition) pass += 1;
  else fail += 1;
  console.log(`${condition ? "✓" : "✗"} ${label}`);
}
/** Inputs with only the fields given. */
const withInputs = (changes: Partial<TaxInputs>): TaxInputs => ({ ...EMPTY_TAX_INPUTS, ...changes, deductions: { ...EMPTY_TAX_INPUTS.deductions, ...(changes.deductions ?? {}) } });

// ---------------------------------------------------------------- slabs and the rebate (new regime)
ok(slabTaxOn(1_200_000, TAX_RULES.newRegime.slabs) === 60_000, "slab tax on ₹12 L is ₹60,000 (5% of 4 L + 10% of 4 L)");
const salary1275 = taxUnderRegime("new", withInputs({ grossSalary: 1_275_000 }), NO_GAINS);
ok(salary1275.slabIncome === 1_200_000 && salary1275.rebate === 60_000 && salary1275.total === 0, "₹12.75 L salary: ₹75,000 standard deduction, ₹60,000 rebate, no tax");
const salary13 = taxUnderRegime("new", withInputs({ grossSalary: 1_300_000 }), NO_GAINS);
ok(salary13.slabTax === 63_750 && salary13.total === 26_000, `₹13 L salary: marginal relief caps tax at the ₹25,000 above ₹12 L, plus 4% cess = ₹26,000 (${salary13.total})`);
const withShortTerm = taxUnderRegime("new", withInputs({ interest: 1_000_000 }), { ...NO_GAINS, equityShortTerm: 100_000 });
ok(withShortTerm.rebate === 40_000 && withShortTerm.gainsTax === 20_000 && withShortTerm.total === 20_800, `₹10 L income + ₹1 L short-term equity gains: the rebate clears slab tax but not the 20% on gains (${withShortTerm.total})`);

// ---------------------------------------------------------------- unused basic exemption against gains
const onlyShortTerm = taxUnderRegime("new", EMPTY_TAX_INPUTS, { ...NO_GAINS, equityShortTerm: 500_000 });
ok(onlyShortTerm.gainsTax === 20_000 && onlyShortTerm.total === 20_800, "only ₹5 L short-term gains: the unused ₹4 L exemption leaves ₹1 L taxed at 20%");
ok(taxUnderRegime("new", EMPTY_TAX_INPUTS, { ...NO_GAINS, equityLongTerm: 200_000 }).total === 0, "only ₹2 L long-term gains: ₹1.25 L exempt, the rest within the unused exemption");
const longTermWithSalary = taxUnderRegime("new", withInputs({ grossSalary: 2_000_000 }), { ...NO_GAINS, equityLongTerm: 300_000 });
ok(longTermWithSalary.gainsTax === 21_875, "₹3 L long-term gains with a salary: 12.5% of ₹1.75 L above the exemption");

// ---------------------------------------------------------------- old regime
const oldRegime = taxUnderRegime("old", withInputs({ grossSalary: 1_000_000, deductions: { section80C: 200_000, section80D: 0, npsOwn: 0, homeLoanInterest: 0, hraExemption: 0 } }), NO_GAINS);
ok(oldRegime.slabIncome === 800_000 && oldRegime.total === 75_400, `old regime, ₹10 L salary, 80C capped at ₹1.5 L: ₹8 L taxable, ₹75,400 with cess (${oldRegime.total})`);
const homeLoan = taxUnderRegime("old", withInputs({ grossSalary: 1_000_000, deductions: { section80C: 0, section80D: 0, npsOwn: 0, homeLoanInterest: 300_000, hraExemption: 0 } }), NO_GAINS);
ok(homeLoan.slabIncome === 750_000, "old regime: home loan interest capped at ₹2 L");
ok(taxUnderRegime("new", withInputs({ grossSalary: 1_000_000, deductions: { section80C: 150_000, section80D: 25_000, npsOwn: 50_000, homeLoanInterest: 200_000, hraExemption: 100_000 } }), NO_GAINS).slabIncome === 925_000, "new regime ignores old-regime deductions");
ok(taxUnderRegime("new", withInputs({ grossSalary: 1_000_000, employerNps: 50_000 }), NO_GAINS).slabIncome === 875_000, "employer NPS is deductible in the new regime too");

// ---------------------------------------------------------------- surcharge and set-off
const high = taxUnderRegime("new", withInputs({ grossSalary: 6_000_000 }), NO_GAINS);
ok(high.slabTax === 1_357_500 && high.surcharge === 135_750 && high.total === 1_552_980, `₹60 L salary: 10% surcharge, then cess (${high.total})`);
const highWithGains = taxUnderRegime("new", withInputs({ grossSalary: 12_000_000 }), { ...NO_GAINS, equityLongTerm: 1_125_000 });
ok(Math.abs(highWithGains.surcharge - ((highWithGains.slabTax - highWithGains.rebate) * 0.15 + 125_000 * 0.15)) < 1, "surcharge on tax on equity gains is capped at 15%");
const setOff = setOffLosses({ ...NO_GAINS, equityShortTerm: -50_000, equityLongTerm: 200_000 });
ok(setOff.gains.equityLongTerm === 150_000 && setOff.carriedForward === 0, "a short-term loss is set off against long-term gains");
ok(setOffLosses({ ...NO_GAINS, equityLongTerm: -80_000, equityShortTerm: 100_000 }).carriedForward === 80_000, "a long-term loss can't reduce short-term gains: it carries forward");

// ---------------------------------------------------------------- the year: paid, due and advance tax
const year = estimateTaxYear(withInputs({ grossSalary: 2_000_000, tdsPaid: 150_000, advanceTaxPaid: 10_000 }), { ...NO_GAINS, equityShortTerm: 300_000 }, "2026-12-17");
ok(year.lower === "new" && year.chosen.total === year.newRegime.total && year.paid === 160_000 && year.balance === year.chosen.total - 160_000, `compares both regimes and uses the lower (new ₹${year.newRegime.total}, old ₹${year.oldRegime.total})`);
ok(year.advanceTaxApplies && year.instalments.map((instalment) => instalment.passed).join() === "true,true,true,false", "advance tax applies; three instalment dates have passed by 17 Dec");
ok(year.instalments[3].dueByDate === year.afterTds && year.instalments[2].dueByDate === Math.round(year.afterTds * 0.75) && year.instalments[2].short === year.instalments[2].dueByDate - 10_000, "75% due by 15 Dec, less the ₹10,000 already paid");
ok(!estimateTaxYear(withInputs({ grossSalary: 1_500_000, tdsPaid: 200_000 }), NO_GAINS, "2026-12-17").advanceTaxApplies, "no advance tax when TDS covers all but ₹10,000");

// ---------------------------------------------------------------- holding periods and fund gains
ok(!heldMoreThan("2025-12-01", "2026-12-01", 12) && heldMoreThan("2025-12-01", "2026-12-02", 12), "long-term means more than 12 months, not exactly 12");
ok(fundGainBucket("Debt", "2024-01-10", "2026-06-01") === "atSlabRate" && fundGainBucket("Debt", "2022-01-10", "2026-06-01") === "otherLongTerm" && fundGainBucket("Gold", "2024-01-01", "2026-06-01") === "otherLongTerm" && fundGainBucket("Gold", "2025-01-01", "2026-06-01") === "atSlabRate", "debt from April 2023 at slab; older debt and gold long-term after 24 months");
const order = (fundId: string, type: "BUY" | "SELL", traded_on: string, units: number, amount: number): PlanningOrder => ({ fund_id: fundId, fund: fundId, transaction_type: type, is_sip: false, status: "COMPLETE", units, amount, traded_on });
const fundYear = realisedFundGains(
  [
    order("EQ", "BUY", "2025-01-10", 100, 10_000),
    order("EQ", "BUY", "2026-06-01", 100, 15_000),
    order("EQ", "SELL", "2026-12-01", 150, 24_000),
    order("GOLD", "BUY", "2024-01-01", 10, 1_000),
    order("GOLD", "SELL", "2026-02-01", 5, 900),
    order("GOLD", "SELL", "2026-06-01", 5, 1_000),
    order("GONE", "BUY", "2026-05-01", 10, 1_000),
    order("GONE", "SELL", "2026-08-01", 10, 1_100),
  ],
  { EQ: "Equity", GOLD: "Gold" },
  "2026-27",
);
ok(fundYear.gains.equityLongTerm === 6_000 && fundYear.gains.equityShortTerm === 600, `oldest units first: 100 long-term units gain ₹6,000; 50 short-term units gain ₹500, plus ₹100 from the fund sold in full (${fundYear.gains.equityLongTerm}, ${fundYear.gains.equityShortTerm})`);
ok(fundYear.gains.otherLongTerm === 500 && fundYear.sales.filter((sale) => sale.fundId === "GOLD").length === 1, "a sale before the year isn't counted but still uses up the oldest units; gold over 24 months at 12.5%");
ok(fundYear.assumedEquity.join() === "GONE" && fundYear.gains.equityShortTerm === 600, "a fund sold in full (no type from Kite) is treated as equity and flagged");
const unmatched = realisedFundGains([order("EQ", "BUY", "2026-05-01", 10, 1_000), order("EQ", "SELL", "2026-10-01", 15, 1_800)], { EQ: "Equity" }, "2026-27");
ok(unmatched.unmatchedUnits === 5 && unmatched.gains.equityShortTerm === 200, "units with no purchase on record are flagged and left out of the gain");
const combined = combineGains(fundYear.gains, { shortTerm: 1_000, longTerm: 2_000, intraday: 300 });
ok(combined.equityShortTerm === 1_600 && combined.equityLongTerm === 8_000 && combined.intraday === 300, "stock gains add to the equity buckets");

console.log(`${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
