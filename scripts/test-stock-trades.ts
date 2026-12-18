/* Unit tests for src/lib/stockTrades.ts and the sector allocation in src/lib/stockInsights.ts. Every expected number is worked out by hand in the comments. */
import { buildLedgers, daysBetween, harvestPlan, isLongTerm, longTermFrom, lotViews, parseEquityTradebook, quantityGaps, realisedByYear, stockTaxNumbers, taxForYear, tradeReturns, type StockTrade } from "../src/lib/stockTrades";
import { sectorAllocation } from "../src/lib/stockInsights";
import type { StockHolding } from "../src/lib/portfolioData";

let pass = 0;
let fail = 0;
const ok = (condition: boolean, message: string) => {
  if (condition) pass++;
  else fail++;
  console.log(condition ? "✓" : "✗", message);
};
const near = (actual: number | null | undefined, expected: number, tolerance = 0.005) => actual != null && Math.abs(actual - expected) <= tolerance;

let tradeNumber = 0;
const trade = (symbol: string, traded_on: string, transaction_type: "BUY" | "SELL", quantity: number, price: number): StockTrade => {
  tradeNumber++;
  return { trade_key: `NSE:${traded_on}:${String(tradeNumber).padStart(4, "0")}`, symbol, isin: null, exchange: "NSE", transaction_type, quantity, price, traded_on, order_id: null, trade_id: String(tradeNumber) };
};

// ------------------------------------------------------------------ import

const csv = `﻿symbol,isin,trade_date,exchange,segment,series,trade_type,auction,quantity,price,trade_id,order_id,order_execution_time
INFY,INE009A01021,2025-04-07,NSE,EQ,EQ,buy,false,10.000000,1410.50,55001,1100001,2025-04-07T09:20:01
INFY,INE009A01021,2025-04-07,NSE,EQ,EQ,buy,false,10.000000,1410.50,55001,1100001,2025-04-07T09:20:01
INFY,INE009A01021,2025-04-07,BSE,EQ,EQ,buy,false,5.000000,1411.00,55001,1100002,2025-04-07T09:21:00
IDEA-BE,INE669E01016,2025-05-02,NSE,EQ,BE,sell,false,100,8.10,77002,1100003,2025-05-02T10:00:00
PARAG PARIKH FLEXI CAP FUND,INF879O01027,2025-04-05,,MF,,buy,,220.5,90.7,,1001,
NIFTY25APRFUT,,2025-04-10,NFO,FO,,buy,false,75,22000,88003,1100004,
TCS,INE467B01029,not-a-date,NSE,EQ,EQ,buy,false,1,3500,99004,1100005,
`;
const imported = parseEquityTradebook(csv);
ok(!imported.error && imported.trades.length === 3, `parseEquityTradebook: 3 equity trades (duplicate row kept once), got ${imported.trades.length}`);
ok(imported.skipped === 3, `parseEquityTradebook: skips fund, F&O and bad rows (${imported.skipped})`);
ok(imported.trades.some((stockTrade) => stockTrade.trade_key === "NSE:2025-04-07:55001") && imported.trades.some((stockTrade) => stockTrade.trade_key === "BSE:2025-04-07:55001"), "parseEquityTradebook: same trade id on two exchanges stays two trades");
ok(imported.trades.some((stockTrade) => stockTrade.symbol === "IDEA" && stockTrade.transaction_type === "SELL" && stockTrade.quantity === 100), "parseEquityTradebook: series suffix dropped (IDEA-BE → IDEA), sell read");
ok(parseEquityTradebook(csv).trades.map((stockTrade) => stockTrade.trade_key).join() === imported.trades.map((stockTrade) => stockTrade.trade_key).join(), "parseEquityTradebook: same file → same keys, so a re-import adds nothing");
ok(!!parseEquityTradebook("a,b\n1,2").error, "parseEquityTradebook: explains a wrong file");

// ------------------------------------------------------------------ holding period

ok(longTermFrom("2024-01-10") === "2025-01-11", "longTermFrom: day after the 12-month anniversary");
ok(longTermFrom("2024-02-29") === "2025-03-01", "longTermFrom: 29 Feb → anniversary 28 Feb, long-term from 1 Mar");
ok(longTermFrom("2025-01-31") === "2026-02-01" && longTermFrom("2024-03-31") === "2025-04-01", "longTermFrom: month ends");
ok(!isLongTerm("2024-01-10", "2025-01-10") && isLongTerm("2024-01-10", "2025-01-11"), "isLongTerm: exactly 12 months is short-term, one day more is long-term");
ok(daysBetween("2024-06-01", "2025-03-01") === 273, "daysBetween: 1 Jun 2024 → 1 Mar 2025 = 273 days");

// ------------------------------------------------------------------ FIFO
// AAA: buy 10 @ 100 (10 Jan 2024), buy 10 @ 150 (1 Jun 2024)
//   10 Jan 2025 sell 5 @ 200: from lot 1, held exactly 12 months → short-term, 5 × 100 = 500
//   11 Jan 2025 sell 8 @ 210: 5 from lot 1 (long-term, 5 × 110 = 550), 3 from lot 2 (short-term, 3 × 60 = 180)
//   3 Feb 2025 buy 4 @ 160 and sell 6 @ 170: 4 intraday (4 × 10 = 40); the other 2 from lot 2 (short-term, 2 × 20 = 40)
// Left: 5 @ 150 from 1 Jun 2024. FY 2024-25: short-term 500 + 180 + 40 = 720, long-term 550, intraday 40.
const aaa = [
  trade("AAA", "2024-01-10", "BUY", 10, 100),
  trade("AAA", "2024-06-01", "BUY", 10, 150),
  trade("AAA", "2025-01-10", "SELL", 5, 200),
  trade("AAA", "2025-01-11", "SELL", 8, 210),
  trade("AAA", "2025-02-03", "BUY", 4, 160),
  trade("AAA", "2025-02-03", "SELL", 6, 170),
];
const [aaaLedger] = buildLedgers(aaa);
ok(aaaLedger.openQuantity === 5 && aaaLedger.openLots[0].boughtOn === "2024-06-01" && aaaLedger.openLots[0].price === 150, "buildLedgers: FIFO leaves 5 @ 150 from 1 Jun 2024");
ok(aaaLedger.openCost === 750, "buildLedgers: open cost 5 × 150 = 750");
ok(aaaLedger.sales[0].shortTermGain === 500 && aaaLedger.sales[0].longTermGain === 0, "buildLedgers: sale on the anniversary is short-term (500)");
ok(aaaLedger.sales[1].longTermGain === 550 && aaaLedger.sales[1].shortTermGain === 180 && aaaLedger.sales[1].matched.length === 2, "buildLedgers: one sale split over two lots (550 long, 180 short)");
ok(aaaLedger.sales[1].proceeds === 1680 && aaaLedger.sales[1].cost === 950, "buildLedgers: proceeds 8 × 210 = 1680, cost 5 × 100 + 3 × 150 = 950");
ok(aaaLedger.intraday.length === 1 && aaaLedger.intraday[0].quantity === 4 && aaaLedger.intraday[0].gain === 40, "buildLedgers: same-day buy and sell is intraday (4 shares, +40)");
ok(aaaLedger.sales[2].quantity === 2 && aaaLedger.sales[2].shortTermGain === 40, "buildLedgers: rest of that day's sale uses the oldest lot (2 × 20 = 40)");

const years = realisedByYear([aaaLedger]);
ok(years.length === 1 && years[0].fy === "2024-25", "realisedByYear: all sales fall in FY 2024-25");
ok(years[0].shortTermGain === 720 && years[0].longTermGain === 550 && years[0].intradayGain === 40, "realisedByYear: short-term 720, long-term 550, intraday 40");
ok(years[0].shortTermTax === 144 && years[0].longTermTax === 0 && years[0].taxableLongTerm === 0, "realisedByYear: 20% of 720 = 144; 550 is inside the ₹1.25 L allowance");
ok(realisedByYear([aaaLedger], { "2024-25": 300 })[0].longTermTax === 31.25, "realisedByYear: with ₹300 allowance left, 12.5% of (550 − 300) = 31.25");

const unmatched = buildLedgers([trade("BBB", "2025-05-05", "SELL", 5, 100)])[0];
ok(unmatched.sales[0].unmatchedQuantity === 5 && unmatched.sales[0].proceeds === 0, "buildLedgers: a sale with no imported purchase is flagged, not guessed");

// ------------------------------------------------------------------ set-off and tax

const setOff = taxForYear(-50000, 200000, 125000);
ok(setOff.shortTermLossUsed === 50000 && setOff.taxableLongTerm === 25000 && setOff.longTermTax === 3125 && setOff.shortTermTax === 0, "taxForYear: 50k short-term loss against 200k long-term → 25k taxable above 1.25 L, 12.5% = 3125");
const longLoss = taxForYear(10000, -30000);
ok(longLoss.shortTermTax === 2000 && longLoss.lossCarriedForward === 30000 && longLoss.shortTermLossUsed === 0, "taxForYear: a long-term loss can't reduce short-term gains (tax 2000, 30k carried forward)");
ok(taxForYear(-20000, 0).lossCarriedForward === 20000, "taxForYear: unused short-term loss carried forward");
ok(taxForYear(30000, 100000, -5).longTermTax === 12500 && taxForYear(30000, 100000, -5).shortTermTax === 6000, "taxForYear: a negative allowance counts as none (12.5% of 100k = 12,500; 20% of 30k = 6,000)");

// ------------------------------------------------------------------ lots today
// 5 @ 150 bought 1 Jun 2024, on 1 Mar 2025 at ₹180: cost 750, value 900, gain 150,
// long-term from 2 Jun 2025, which is 31 + 30 + 31 + 1 = 93 days away.
const [lot] = lotViews(aaaLedger, 180, "2025-03-01");
ok(lot.cost === 750 && lot.value === 900 && lot.gain === 150, "lotViews: cost 750, value 900, gain 150");
ok(lot.heldDays === 273 && lot.longTermFrom === "2025-06-02" && lot.daysToLongTerm === 93 && !lot.longTerm, "lotViews: held 273 days, long-term in 93 days");
ok(lotViews(aaaLedger, null, "2025-03-01")[0].gain === null, "lotViews: no price → no gain");
ok(lotViews(aaaLedger, 180, "2025-07-01")[0].longTerm && lotViews(aaaLedger, 180, "2025-07-01")[0].daysToLongTerm === 0, "lotViews: long-term once the date passes");

// ------------------------------------------------------------------ harvesting
// Today 1 Mar 2026. CCC at ₹150: 10 @ 100 (Jan 2023, long), 10 @ 120 (Jun 2023, long), 10 @ 200 (Dec 2025, short).
// DDD at ₹100: 5 @ 90 (2023, long). Room ₹700.
// CCC first (₹50 a share on its oldest lot): all 10 of lot 1 = 500; lot 2 at ₹30 a share, floor(200 / 30) = 6 → 180. Total 680.
// DDD with ₹20 left: floor(20 / 10) = 2 shares → 20. Plan books 700, nothing left.
const harvestLedgers = buildLedgers([
  trade("CCC", "2023-01-02", "BUY", 10, 100),
  trade("CCC", "2023-06-01", "BUY", 10, 120),
  trade("CCC", "2025-12-01", "BUY", 10, 200),
  trade("DDD", "2023-03-01", "BUY", 5, 90),
]);
const plan = harvestPlan(harvestLedgers, { CCC: 150, DDD: 100 }, 700, "2026-03-01");
const cccStep = plan.steps.find((step) => step.symbol === "CCC");
const dddStep = plan.steps.find((step) => step.symbol === "DDD");
ok(cccStep?.quantity === 16 && cccStep.gain === 680 && cccStep.lots.length === 2, "harvestPlan: CCC sells 16 shares oldest first for 680");
ok(dddStep?.quantity === 2 && dddStep.gain === 20, "harvestPlan: DDD fills the last ₹20 with 2 shares");
ok(plan.gain === 700 && plan.roomLeft === 0, "harvestPlan: books exactly the ₹700 room");
const bigRoom = harvestPlan(harvestLedgers, { CCC: 150, DDD: 100 }, 125000, "2026-03-01");
ok(bigRoom.steps.find((step) => step.symbol === "CCC")?.quantity === 20 && bigRoom.gain === 850, "harvestPlan: never reaches past a short-term lot (CCC stops at 20; 500 + 300 + 50 = 850)");
ok(harvestPlan(harvestLedgers, { CCC: 150, DDD: 100 }, 0, "2026-03-01").steps.length === 0, "harvestPlan: no room → nothing to sell");

// ------------------------------------------------------------------ returns
// Put in 10,000 on 1 Jan 2024; worth 11,000 on 1 Jan 2025 (366 days): XIRR = 1.1^(365/366) − 1 ≈ 9.97%.
const returnLedgers = buildLedgers([trade("EEE", "2024-01-01", "BUY", 100, 100), trade("FFF", "2024-01-01", "BUY", 10, 100), trade("FFF", "2024-07-01", "SELL", 10, 100)]);
const returns = tradeReturns(returnLedgers, { EEE: 110 }, "2025-01-01");
const eee = returns.perStock.find((row) => row.symbol === "EEE")!;
ok(eee.putIn === 10000 && eee.valueNow === 11000 && eee.gain === 1000 && near(eee.xirr, Math.pow(1.1, 365 / 366) - 1, 0.0005), `tradeReturns: EEE gain 1000, XIRR ${((eee.xirr ?? 0) * 100).toFixed(2)}%`);
const fff = returns.perStock.find((row) => row.symbol === "FFF")!;
ok(fff.valueNow === 0 && fff.gain === 0 && fff.takenOut === 1000, "tradeReturns: a stock sold out counts with value 0 and its sale as money back");
ok(returns.overall?.putIn === 11000 && returns.overall.takenOut === 1000 && returns.overall.gain === 1000, "tradeReturns: overall put in 11,000, taken out 1,000, gain 1,000");
ok(tradeReturns(returnLedgers, { EEE: 110 }, "2024-02-01").perStock[0].xirr === null, "tradeReturns: no XIRR before 90 days");

// ------------------------------------------------------------------ numbers for the tax view

const taxNumbers = stockTaxNumbers([aaaLedger], { AAA: 180 }, "2024-25", "2025-03-01");
ok(taxNumbers.realisedShortTerm === 720 && taxNumbers.realisedLongTerm === 550 && taxNumbers.intraday === 40, "stockTaxNumbers: realised 720 short, 550 long, 40 intraday");
ok(taxNumbers.unrealisedShortTerm === 150 && taxNumbers.unrealisedLongTerm === 0, "stockTaxNumbers: open lot's 150 is short-term today");
ok(stockTaxNumbers([aaaLedger], {}, "2025-26", "2025-07-01").unpriced[0] === "AAA", "stockTaxNumbers: lists held stocks with no price");

const gaps = quantityGaps([aaaLedger], [{ symbol: "AAA", quantity: 7 }, { symbol: "ZZZ", quantity: 3 }]);
ok(gaps.length === 2 && gaps[0].trades === 5 && gaps[0].held === 7 && gaps[1].symbol === "ZZZ", "quantityGaps: flags stocks whose trades don't add up to what Kite holds");

// ------------------------------------------------------------------ sectors

const holding = (symbol: string, invested: number, current: number): StockHolding => ({ symbol, exchange: "NSE", isin: symbol, kind: "Stock", quantity: 1, avgPrice: invested, lastPrice: current, invested, current, dayChangePct: 0 });
// Invested 40k + 30k + 20k + 10k = 100k. Banks 70k (70%, warn), IT 20k (20%), untagged 10k.
const sectors = sectorAllocation([holding("HDFCBANK", 40000, 45000), holding("ICICIBANK", 30000, 31000), holding("INFY", 20000, 19000), holding("ITC", 10000, 11000)], { HDFCBANK: "Banks", ICICIBANK: "Banks", INFY: "IT" });
ok(sectors.rows[0].sector === "Banks" && sectors.rows[0].share === 70 && sectors.rows[0].current === 76000, "sectorAllocation: Banks 70% of money put in, worth 76k");
ok(sectors.warnings.length === 1 && sectors.warnings[0].text.startsWith("Banks is 70%"), "sectorAllocation: warns on a sector over 30%");
ok(sectors.untagged.join() === "ITC", "sectorAllocation: untagged stocks listed, not warned on");

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
