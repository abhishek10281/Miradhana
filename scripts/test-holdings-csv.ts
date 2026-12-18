/* Unit tests for src/lib/holdingsCsv.ts (the manual data source). */
import { HOLDINGS_CSV_TEMPLATE, manualFundId, parseHoldingsCsv } from "../src/lib/holdingsCsv";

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

console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
