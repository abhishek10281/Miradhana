/* Unit tests for src/lib/sipHistory.ts */
import { fyMonths, fyOfDate, orderIdentity, parseTradebook, sipYear, withoutDuplicateOrders, yearsWithData, type MfOrder } from "../src/lib/sipHistory";

let pass = 0;
let fail = 0;
const ok = (condition: boolean, message: string) => {
  if (condition) pass++;
  else fail++;
  console.log(condition ? "✓" : "✗", message);
};

const csv = `symbol,isin,trade_date,exchange,segment,series,trade_type,auction,quantity,price,trade_id,order_id,order_execution_time
PARAG PARIKH FLEXI CAP FUND - DIRECT PLAN,INF879O01027,2026-04-05,,MF,,buy,,220.5,90.7,,1001,
PARAG PARIKH FLEXI CAP FUND - DIRECT PLAN,INF879O01027,2026-05-05,,MF,,buy,,210.1,95.2,,1002,
PARAG PARIKH FLEXI CAP FUND - DIRECT PLAN,INF879O01027,2026-06-05,,MF,,buy,,100,100,,1003,
PARAG PARIKH FLEXI CAP FUND - DIRECT PLAN,INF879O01027,2026-06-05,,MF,,buy,,100,100,,1003,
PARAG PARIKH FLEXI CAP FUND - DIRECT PLAN,INF879O01027,2026-08-05,,MF,,buy,,200,100,,1004,
HDFC MID CAP FUND - DIRECT PLAN,INF179K01XQ0,2026-07-10,,MF,,buy,,50,200,,2001,
HDFC MID CAP FUND - DIRECT PLAN,INF179K01XQ0,2026-09-10,,MF,,sell,,10,220,,2002,
RELIANCE,INE002A01018,2026-07-10,,EQ,,buy,,1,2500,,3001,
bad,row,not-a-date,,MF,,buy,,1,1,,9,
`;
const tradebook = parseTradebook(csv);
ok(!tradebook.error && tradebook.orders.length === 6, `parseTradebook: ${tradebook.orders.length} orders (two trades of one order merged)`);
ok(tradebook.skipped === 2, `parseTradebook: skips equity and bad rows (${tradebook.skipped})`);
const merged = tradebook.orders.find((order) => order.order_key === "1003")!;
ok(merged.amount === 20000 && merged.units === 200 && merged.nav === 100, "parseTradebook: merges trades of one order");
ok(tradebook.orders[0].amount === Math.round(220.5 * 90.7 * 100) / 100 && tradebook.orders[0].transaction_type === "BUY", "parseTradebook: amount = units × NAV");
ok(!!parseTradebook("a,b\n1,2").error, "parseTradebook: explains a wrong file");

ok(fyMonths("2026-27")[0] === "2026-04" && fyMonths("2026-27")[11] === "2027-03", "fyMonths: April to March");
ok(fyOfDate("2027-02-01") === "2026-27" && fyOfDate("2026-04-01") === "2026-27" && fyOfDate("2026-03-31") === "2025-26", "fyOfDate");

const kite: MfOrder = { order_key: "1004", source: "kite", fund_id: "INF879O01027", fund: "PPFAS", transaction_type: "BUY", is_sip: true, status: "COMPLETE", amount: 20000, units: 200, nav: 100, traded_on: "2026-08-05" };
const rejected: MfOrder = { ...kite, order_key: "1005", status: "REJECTED", traded_on: "2026-10-05" };
const all = [...tradebook.orders.filter((order) => order.order_key !== "1004"), kite, rejected];
const year = sipYear("2026-27", all, [{ at: "2026-10-07T10:00:00Z", instrument_id: "INF879O01027", name: "PPFAS", amount: 20000 }, { at: "2026-08-06T10:00:00Z", instrument_id: "INF879O01027", name: "PPFAS", amount: 99999 }], new Date(2026, 11, 15));
const parikh = year.funds.find((fund) => fund.fund_id === "INF879O01027")!;
ok(parikh.months === 5 && parikh.cells["2026-10"].source === "log" && parikh.cells["2026-08"].amount === 20000, "sipYear: orders first, money-in log fills months without orders");
ok(parikh.looksLikeSip && parikh.missed.join(",") === "2026-07,2026-09,2026-11", `sipYear: missed months up to last month (${parikh.missed.join(",")})`);
ok(parikh.usual === 20000, "sipYear: usual amount");
const hdfcMidCap = year.funds.find((fund) => fund.fund_id === "INF179K01XQ0")!;
ok(hdfcMidCap.total === 10000 && !hdfcMidCap.looksLikeSip && hdfcMidCap.missed.length === 0, "sipYear: sells ignored, one-off buy not a SIP");
ok(year.totals["2026-06"] === 20000 && year.usesLog, "sipYear: monthly totals; flags log use");
ok(yearsWithData(all, []).join(",") === "2026-27", "yearsWithData");
// ---------------------------------------------------------------- same order from Kite and from Console
const fromKite: MfOrder = { order_key: "kite-uuid-1", source: "kite", fund_id: "INF000TEST01", fund: "TEST FUND - DIRECT PLAN", transaction_type: "BUY", is_sip: true, status: "COMPLETE", amount: 9998.99, units: 175.083, nav: 57.11, traded_on: "2026-12-07" };
const fromConsole: MfOrder = { ...fromKite, order_key: "3246944329", source: "import", fund: "Test Fund", is_sip: null };
const deduplicated = withoutDuplicateOrders([fromConsole, fromKite]);
ok(deduplicated.length === 1 && deduplicated[0].source === "kite" && deduplicated[0].is_sip === true, "withoutDuplicateOrders: Console and Kite copies of one order count once, Kite's kept");
ok(withoutDuplicateOrders([fromConsole, { ...fromConsole, order_key: "other", units: 10 }]).length === 2, "withoutDuplicateOrders: different units are different orders");
ok(withoutDuplicateOrders([fromConsole, { ...fromConsole, order_key: "sell", transaction_type: "SELL" }]).length === 2, "withoutDuplicateOrders: a buy and a sell are different orders");
ok(orderIdentity({ ...fromConsole, fund_id: null, fund: "SBI GOLD FUND Direct GROWTH" }) === orderIdentity({ ...fromConsole, fund_id: null, fund: "sbi gold fund direct growth" }), "orderIdentity: funds without an ISIN match on name");
ok(orderIdentity({ ...fromConsole, units: null }) === null && withoutDuplicateOrders([{ ...fromConsole, units: null }, { ...fromConsole, units: null }]).length === 2, "orderIdentity: orders without units are never merged");
ok(withoutDuplicateOrders([{ ...fromConsole, traded_on: "2026-12-07T00:00:00Z" }, fromKite]).length === 1, "withoutDuplicateOrders: a timestamp date matches its day");
console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
