/* Unit tests for src/lib/holdingsCsv.ts (the manual data source). */
import { holdingsTable, HOLDINGS_CSV_TEMPLATE, manualFundId, parseBrokerHoldingsCsv, parseHoldingsCsv } from "../src/lib/holdingsCsv";

let pass = 0;
let fail = 0;
const ok = (condition: boolean, message: string) => {
  if (condition) pass++;
  else fail++;
  console.log(condition ? "✓" : "✗", message);
};

const template = parseHoldingsCsv(HOLDINGS_CSV_TEMPLATE);
ok(template.problems.length === 0 && template.funds.length === 2 && template.stocks.length === 1, "the template reads cleanly: two funds and a stock");
ok(template.sips !== null && template.sips[template.funds[0].id]?.amount === 10000 && !template.sips[template.funds[1].id], "SIPs come from the sip column, only where set");
ok(template.funds[1].category === "Debt" && Math.abs(template.funds[0].avgNav - 250000 / 1200.5) < 1e-9, "category and average NAV");

const typed = parseHoldingsCsv(['Type,Name,Units,Invested,Current,ID', 'fund,"My Fund, Direct",10,"₹1,000",1100,', "fund,Other Fund,5,500,,", "stock,abc ltd,3,300,330,", "stock,ABC,1,100,90,ABCLTD", "bond,x,1,1,1,", "fund,Bad,ten,1,1,"].join("\n"));
ok(typed.funds.length === 2 && typed.funds[0].invested === 1000 && typed.funds[1].current === 500, "quoted names, ₹ and commas in amounts; current defaults to invested");
ok(manualFundId("My Fund, Direct") === "MANUAL-MY-FUND-DIRECT" && typed.funds[0].id === manualFundId("my fund direct"), "funds without an ISIN get a stable id from the name");
ok(typed.stocks.length === 1 && typed.stocks[0].symbol === "ABCLTD" && typed.stocks[0].quantity === 4 && typed.stocks[0].invested === 400, "stocks: symbol from id or name, repeated rows add up");
ok(typed.sips === null, "no sip column: SIPs are left as they are");
ok(typed.problems.length === 2 && typed.problems[0].startsWith("Row 6") && typed.problems[1].startsWith("Row 7"), "bad rows are reported by line, the rest still read");
ok(parseHoldingsCsv("name,units\nx,1").problems.join(" ").includes('"type"'), "missing columns are named");
ok(parseHoldingsCsv("").problems[0] === "The file is empty.", "empty file");

// --- broker holdings exports (Angel One and others), for Settings → Brokers uploads
const exported = parseBrokerHoldingsCsv(
  ["Holdings report", "Client,EXAMPLE1", "", "Symbol,ISIN,Qty,Avg. Price,LTP,Current Value", "INFY-EQ,INE009A01021,6,1470.00,1601.5,9609", '"HDFCBANK","INE040A01034","3","1,650.00","1700",', "INFY,INE009A01021,2,1500,1601.5,", "GOLDBEES,INF204KB17I5,10,60,,", "Total,,21,,,"].join("\n"),
);
ok(exported.problems.length === 0 && exported.stocks.length === 3, "broker export: header found below title lines, total row skipped");
const infy = exported.stocks.find((holding) => holding.symbol === "INFY");
ok(infy?.quantity === 8 && infy.invested === Math.round(1470 * 6) + 3000 && infy.current === 9609 + Math.round(1601.5 * 2), "broker export: series suffix dropped, the same symbol adds up, current value or LTP × qty");
ok(exported.stocks.find((holding) => holding.symbol === "GOLDBEES")?.current === 600 && exported.stocks.find((holding) => holding.symbol === "GOLDBEES")?.kind === "Gold ETF", "broker export: no price means worth at cost; ETF kind from the symbol");
ok(exported.stocks.find((holding) => holding.symbol === "HDFCBANK")?.invested === 4950, "broker export: quoted cells and commas in prices");
const byValue = parseBrokerHoldingsCsv("Scrip Name,Quantity,Invested Value,Market Value\nTCS,2,6000,6400\nWIPRO,,100,100");
ok(byValue.stocks.length === 1 && byValue.stocks[0].avgPrice === 3000 && byValue.problems[0]?.startsWith("Row 3"), "broker export: invested value instead of average price; a row without quantity is reported");
const asTemplate = parseBrokerHoldingsCsv(HOLDINGS_CSV_TEMPLATE);
ok(asTemplate.stocks.length === 1 && asTemplate.problems.some((problem) => problem.includes("fund row")), "broker upload in Miradhana's template: stocks kept, fund rows reported");
ok(parseBrokerHoldingsCsv("Name,Amount\nx,1").problems[0].includes("header") && parseBrokerHoldingsCsv("Symbol,Qty\nX,1").problems[0].includes("average price"), "broker export: missing columns are explained");

// --- Groww's stock holdings statement: the person's details above the table never leave the browser
const growwRows = [
  ["Name", "Example Person"],
  ["Unique Client Code", "0000000000"],
  [],
  ["Holdings statement for stocks as on 26-12-2026"],
  ["Summary"],
  ["Invested Value", "", "24000"],
  ["Stock Name", "ISIN", "Quantity", "Average buy price", "Buy value", "Closing price", "Closing value", "Unrealised P&L"],
  ["HDFC BANK LTD", "INE040A01034", "10", "1500", "15000", "1600.5", "16005", "1005"],
  ["EXAMPLE, SONS LTD", "INE000A01010", "3", "3000", "", "3100", "", "300"],
  [],
  ["Disclaimer: Example Person"],
];
const table = holdingsTable(growwRows);
ok(table !== null && table.split("\n").length === 3 && !/Example Person|0000000000|Summary/.test(table), "holdingsTable: only the table is kept, not the name, client code or notes around it");
const growwFile = parseBrokerHoldingsCsv(table ?? "");
ok(growwFile.problems.length === 0 && growwFile.stocks.length === 2 && growwFile.stocks[0].isin === "INE040A01034" && growwFile.stocks[0].quantity === 10 && growwFile.stocks[0].invested === 15000 && growwFile.stocks[0].current === 16005, "Groww's file: name, ISIN, quantity, buy value and closing value");
ok(growwFile.stocks[1].invested === 9000 && growwFile.stocks[1].current === 9300, "Groww's file: average buy price and closing price fill in for missing values, a comma in a name is kept together");
ok(holdingsTable([["Date", "Narration"], ["x", "y"]]) === null, "holdingsTable: null when there is no holdings header");

console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
