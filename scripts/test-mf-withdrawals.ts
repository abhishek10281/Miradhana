/* Unit tests for src/lib/mfWithdrawals.ts (SWP/STP plans, ELSS lock-in per instalment, tax, Coin recording) and the Kite sync token header check */
import { matchToPlans, monthsFundLasts, monthsUnitsLast, parseFigure, parsePastedTable, parsePlanInput, parseTradeDate, parseTransactions, planSchedule, planTax, recordsByPlan, transactionKind, transactionsToSave, upcomingInstalments, missingPlanTables, type MfPlan, type PlanFund, type PlanTransaction } from "../src/lib/mfWithdrawals";
import { buildLots, type PlanningOrder } from "../src/lib/planning";
import { syncTokenFromHeader } from "../src/lib/kiteSync";

let pass = 0;
let fail = 0;
const ok = (condition: boolean, message: string) => {
  if (condition) pass++;
  else fail++;
  console.log(condition ? "✓" : "✗", message);
};
const near = (actual: number, expected: number, tolerance = 0.01) => Math.abs(actual - expected) <= tolerance;
const today = new Date(2026, 11, 16); // 16 Dec 2026

const plan = (fields: Partial<MfPlan>): MfPlan => ({ id: "p1", kind: "swp", from_fund_id: "ELSS1", from_fund: "Mirae Asset ELSS Tax Saver Fund", to_fund_id: null, to_fund: null, amount: 10000, units: null, day_of_month: 10, starts_on: "2026-12-01", ends_on: null, status: "active", ...fields });

// ---------------------------------------------------------------- instalment dates
ok(JSON.stringify(upcomingInstalments(plan({}), today, 3)) === JSON.stringify(["2027-01-10", "2027-02-10", "2027-03-10"]), "upcomingInstalments: today's day passed, so it starts next month");
ok(upcomingInstalments(plan({ day_of_month: 20 }), today, 1)[0] === "2026-12-20", "upcomingInstalments: later this month when the day is still ahead");
ok(upcomingInstalments(plan({ day_of_month: 31 }), today, 3)[2] === "2027-02-28", "upcomingInstalments: day 31 falls on the last day of February");
ok(upcomingInstalments(plan({ starts_on: "2027-04-15" }), today, 1)[0] === "2027-05-10", "upcomingInstalments: nothing before the start date");
ok(upcomingInstalments(plan({ ends_on: "2027-02-15" }), today, 6).length === 2, "upcomingInstalments: stops at the end date");
ok(upcomingInstalments(plan({ status: "paused" }), today, 6).length === 0, "upcomingInstalments: a paused plan has none");

// ---------------------------------------------------------------- how long a fund lasts
ok(monthsFundLasts(120000, 10000, 0).months === 12, "monthsFundLasts: ₹1.2 L put in at ₹10 K a month and 0% lasts 12 months");
const withGrowth = monthsFundLasts(200000, 10000, 12).months ?? 0;
ok(withGrowth > 20 && withGrowth < 26, `monthsFundLasts: a 12% return stretches ₹2 L at ₹10 K a month past 20 months (${withGrowth})`);
ok(monthsFundLasts(1000000, 5000, 8).months === null, "monthsFundLasts: lasts for ever when growth beats the withdrawal");
ok(monthsFundLasts(5000, 10000, 12).months === 0, "monthsFundLasts: less than one instalment pays none");
ok(monthsUnitsLast(100, 7).months === 14, "monthsUnitsLast: whole instalments of units");

// ---------------------------------------------------------------- ELSS lock-in per instalment
const order = (fields: Partial<PlanningOrder>): PlanningOrder => ({ fund_id: "ELSS1", fund: "Mirae", transaction_type: "BUY", is_sip: true, status: "COMPLETE", units: 100, amount: 5000, traded_on: "2023-12-05", ...fields });
const elssFund: PlanFund = { id: "ELSS1", name: "Mirae Asset ELSS Tax Saver Fund", category: "Equity", units: 400, invested: 20000, current: 40000 }; // NAV ₹100
const lots = buildLots(
  [order({ traded_on: "2023-12-05" }), order({ traded_on: "2024-01-05" }), order({ traded_on: "2024-02-05" }), order({ traded_on: "2024-03-05" })],
  { ELSS1: 400 },
);
const schedule = planSchedule(plan({ amount: 10000 }), elssFund, true, lots.ELSS1, today, 5);
ok(near(schedule.nav, 100), "planSchedule: NAV from today's value");
ok(near(schedule.unlockedToday, 100) && near(schedule.lockedToday, 300), "planSchedule: only the Dec 2023 lot is free on 16 Dec 2026");
ok(near(schedule.instalments[0].unitsNeeded, 100) && schedule.instalments[0].date === "2027-01-10", "planSchedule: ₹10,000 at ₹100 sells 100 units on 10 Jan");
ok(near(schedule.instalments[0].unlockedBefore, 200) && schedule.instalments[0].lockedNeeded === 0, "planSchedule: Jan lot frees on 5 Jan, so 10 Jan is fine");
ok(schedule.instalments[1].lockedNeeded === 0 && schedule.instalments[2].lockedNeeded === 0, "planSchedule: Feb and Mar instalments use lots freed just before");
ok(schedule.instalments[3].missingUnits === 0 && near(schedule.instalments[4].missingUnits, 100), "planSchedule: April uses the last lot; May needs more units than are held");
ok(schedule.firstProblem?.date === "2027-05-10", "planSchedule: the first problem is the May instalment");
const early = planSchedule(plan({ amount: 20000, day_of_month: 1 }), elssFund, true, lots.ELSS1, today, 2);
ok(near(early.instalments[0].lockedNeeded, 100), "planSchedule: 1 Jan needs 200 units, but the Jan lot is locked until 5 Jan");
ok(near(schedule.instalments[0].longTermGain, 5000) && schedule.instalments[0].shortTermGain === 0, "planSchedule: 100 units bought at ₹50 and sold at ₹100 gain ₹5,000 long-term");
// Units bought before the first saved order: possibly locked until 3 years after it.
const partial = buildLots([order({ traded_on: "2024-06-05", units: 100 })], { ELSS1: 400 });
const undated = planSchedule(plan({ amount: 10000 }), elssFund, true, partial.ELSS1, today, 1);
ok(near(undated.maybeLockedToday, 300) && near(undated.instalments[0].maybeLockedNeeded, 100), "planSchedule: undated ELSS units may be locked until 3 years after the first saved order");
const noOrders = planSchedule(plan({ amount: 10000 }), elssFund, false, undefined, today, 1);
ok(near(noOrders.unlockedToday, 400) && noOrders.firstProblem === null, "planSchedule: a non-ELSS fund with no orders is all free");
const byUnits = planSchedule(plan({ amount: null, units: 150 }), elssFund, true, lots.ELSS1, today, 1);
ok(near(byUnits.instalments[0].unitsNeeded, 150) && near(byUnits.instalments[0].lockedNeeded, 0), "planSchedule: a units plan sells that many units");

// ---------------------------------------------------------------- tax
const bigFund: PlanFund = { ...elssFund, units: 10000, invested: 300000, current: 1000000 }; // NAV ₹100, cost ₹30 a unit
const taxSchedule = planSchedule(plan({ amount: 100000 }), bigFund, false, buildLots([order({ traded_on: "2022-01-05", units: 10000, amount: 300000 })], { ELSS1: 10000 }).ELSS1, today, 6);
const tax = planTax(taxSchedule.instalments, 40000, "2026-27");
ok(tax.instalments === 3, "planTax: Jan, Feb and Mar fall in FY 2026-27");
ok(near(tax.longTermGain, 210000), "planTax: 3 × ₹70,000 long-term gains");
ok(near(tax.exemptionLeft, 85000) && near(tax.taxableLongTerm, 125000) && near(tax.longTermTax, 15625), "planTax: 12.5% over what's left of ₹1.25 L after ₹40 K booked");

// ---------------------------------------------------------------- plans from the browser
ok(parsePlanInput({ kind: "swp", from_fund_id: "F1", amount: 5000, day_of_month: 5, starts_on: "2027-01-01" }).error === undefined, "parsePlanInput: a simple SWP");
ok(Boolean(parsePlanInput({ kind: "swp", from_fund_id: "F1", amount: 5000, units: 10, day_of_month: 5, starts_on: "2027-01-01" }).error), "parsePlanInput: amount and units together are refused");
ok(Boolean(parsePlanInput({ kind: "stp", from_fund_id: "F1", to_fund_id: "F1", amount: 5000, day_of_month: 5, starts_on: "2027-01-01" }).error), "parsePlanInput: STP into the same fund is refused");
ok(Boolean(parsePlanInput({ kind: "swp", from_fund_id: "F1", amount: 5000, day_of_month: 32, starts_on: "2027-01-01" }).error), "parsePlanInput: day 32 is refused");
ok(Boolean(parsePlanInput({ kind: "swp", from_fund_id: "F1", amount: 5000, day_of_month: 5, starts_on: "2027-01-01", ends_on: "2026-01-01" }).error), "parsePlanInput: an end before the start is refused");
const stp = parsePlanInput({ kind: "stp", from_fund_id: "F1", to_fund_id: "F2", amount: 5000, units: 3, day_of_month: 5, starts_on: "2027-02-30" });
ok(Boolean(stp.error), "parsePlanInput: 30 Feb is not a date");

// ---------------------------------------------------------------- recording from Coin
ok(parseTradeDate("2026-12-05") === "2026-12-05" && parseTradeDate("05-12-2026") === "2026-12-05" && parseTradeDate("5/12/2026 10:31") === "2026-12-05", "parseTradeDate: ISO and day-first numeric dates");
ok(parseTradeDate("5 Dec 2026") === "2026-12-05" && parseTradeDate("Dec 5, 2026") === "2026-12-05" && parseTradeDate("31-02-2026") === null, "parseTradeDate: month names; 31 Feb refused");
ok(parseFigure("₹1,25,000.50") === 125000.5 && parseFigure("abc") === null && parseFigure(12) === 12, "parseFigure: rupees with Indian grouping");
ok(transactionKind("Redemption") === "redemption" && transactionKind("SWP") === "redemption" && transactionKind("Switch out") === "switch_out" && transactionKind("STP-In") === "switch_in" && transactionKind("Purchase") === null && transactionKind("SIP") === null, "transactionKind: redemptions and switch legs; purchases skipped");

const coinBody = {
  transactions: [
    { order_id: "C1", date: "2026-12-10", fund: "Mirae Asset ELSS Tax Saver Fund", fund_id: "elss1", type: "SWP", amount: "₹10,000", units: "99.5", nav: 100.5, status: "Processed" },
    { order_id: "C2", date: "2026-12-11", fund: "Parag Parikh Flexi Cap", type: "Purchase", amount: 20000 },
    { order_id: "C3", date: "2026-12-12", fund: "Mirae", type: "Redemption", amount: 5000, status: "Failed" },
    { order_id: "C4", date: "2026-12-15", fund: "Liquid Fund", type: "Switch out", amount: 5000 },
    { order_id: "C4", date: "2026-12-15", fund: "Flexi Cap Fund", type: "Switch in", amount: 5000 },
  ],
};
const parsed = parseTransactions(coinBody, "coin");
ok(parsed.error === undefined && parsed.transactions.length === 3 && parsed.skipped === 2, "parseTransactions: purchases and failed orders skipped, both switch legs kept");
ok(parsed.error === undefined && parsed.transactions[0].fund_id === "ELSS1" && parsed.transactions[0].amount === 10000 && parsed.transactions[0].units === 99.5, "parseTransactions: ISIN upper-cased, figures read");
ok(Boolean(parseTransactions({ transactions: [{ type: "Redemption", fund: "X", amount: 1 }] }, "coin").error), "parseTransactions: a redemption without a date is refused");
ok(Boolean(parseTransactions({ transactions: new Array(2001).fill({}) }, "coin").error), "parseTransactions: more than 2,000 rows refused");
ok(Boolean(parseTransactions({ rows: [] }, "coin").error), "parseTransactions: needs a transactions list");
const manual = parseTransactions({ transactions: [{ date: "2026-12-10", fund: "Mirae", type: "redemption", amount: 10000 }] }, "manual");
ok(manual.error === undefined && manual.transactions[0].order_id.startsWith("manual-2026-12-10-redemption-mirae"), "parseTransactions: a row with no order id gets a stable id");

const pasted = parsePastedTable(["Date\tFund\tOrder type\tAmount\tUnits\tNAV\tOrder ID\tStatus", "10-12-2026\tMirae Asset ELSS Tax Saver Fund\tSWP\t₹10,000.00\t99.5\t100.5\t771\tProcessed", "11-12-2026\tParag Parikh\tBuy\t20000\t\t\t772\tProcessed", "bad\tMirae\tSWP\t100\t\t\t773\t"].join("\n"));
ok(pasted.transactions.length === 1 && pasted.transactions[0].order_id === "771" && pasted.transactions[0].source === "paste", "parsePastedTable: tab-separated with an order type column");
ok(pasted.skipped === 1 && pasted.errors.length === 1 && pasted.errors[0].startsWith("Line 4"), "parsePastedTable: buys skipped, bad lines reported by line number");
const commas = parsePastedTable('date,scheme,type,amount\n2026-12-10,"Fund, with comma",Redemption,"1,000"');
ok(commas.transactions[0]?.fund === "Fund, with comma" && commas.transactions[0]?.amount === 1000, "parsePastedTable: commas inside quotes");
ok(parsePastedTable("date,fund\n2026-12-10,X").errors[0].includes("type"), "parsePastedTable: missing columns named");

// ---------------------------------------------------------------- saving only what changed, tying to plans
const transaction = (fields: Partial<PlanTransaction>): PlanTransaction => ({ order_id: "C1", kind: "redemption", traded_on: "2026-12-10", fund_id: "ELSS1", fund: "Mirae", amount: 10000, units: 99.5, nav: 100.5, plan_id: null, source: "coin", ...fields });
const saved = [{ ...transaction({}), traded_on: "2026-12-10T00:00:00", amount: 10000 }];
ok(transactionsToSave([transaction({})], saved).length === 0, "transactionsToSave: the same row again writes nothing");
ok(transactionsToSave([transaction({ units: 99.6 })], saved).length === 1, "transactionsToSave: changed units are written");
ok(transactionsToSave([transaction({ kind: "switch_out" })], saved).length === 1, "transactionsToSave: another leg of the same order is new");
const plans = [plan({ id: "swp" }), plan({ id: "stp", kind: "stp", from_fund_id: "LIQ", from_fund: "Liquid Fund", to_fund_id: "FLEXI", to_fund: "Flexi Cap Fund", amount: 5000 })];
const matched = matchToPlans([transaction({}), transaction({ order_id: "C4", kind: "switch_out", fund_id: null, fund: "Liquid Fund - Direct Plan" }), transaction({ order_id: "C4", kind: "switch_in", fund_id: "FLEXI" }), transaction({ order_id: "C9", fund_id: "OTHER" })], plans);
ok(matched[0].plan_id === "swp" && matched[1].plan_id === "stp" && matched[2].plan_id === "stp" && matched[3].plan_id === null, "matchToPlans: by ISIN, by name, and left alone when no plan fits");
const records = recordsByPlan(matched);
ok(records.stp.count === 1 && records.swp.total === 10000, "recordsByPlan: an STP counts its switch-out leg only");
ok(missingPlanTables('relation "mf_plans" does not exist') && missingPlanTables("Could not find the table 'public.mf_plan_transactions' in the schema cache") && !missingPlanTables("timeout"), "missingPlanTables: Postgres and PostgREST wording");

// ---------------------------------------------------------------- Kite sync token header
const token = `cks_${"a".repeat(43)}`;
ok(syncTokenFromHeader(`Bearer ${token}`) === token, "syncTokenFromHeader: a cks_ token is accepted");
ok(syncTokenFromHeader(`Bearer chi_${"a".repeat(43)}`) === null && syncTokenFromHeader(null) === null && syncTokenFromHeader(token) === null, "syncTokenFromHeader: other tokens, no header or no Bearer refused");

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
