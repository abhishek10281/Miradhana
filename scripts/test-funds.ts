/* Unit tests for src/lib/fundInsights.ts */
import { fundRows, fundSummary, sortRows, splitName } from "../src/lib/fundInsights";
import type { Fund } from "../src/lib/types";

let pass = 0;
let fail = 0;
const ok = (condition: boolean, message: string) => {
  if (condition) pass++;
  else fail++;
  console.log(condition ? "✓" : "✗", message);
};
const makeFund = (id: string, invested: number, current: number, sip = 0): Fund => ({ id, name: id, folio: "1", category: "Equity", units: 10, avgNav: invested / 10, lastNav: current / 10, invested, current, sip, sipEstimated: false });
const rows = fundRows([makeFund("A", 100, 150, 1000), makeFund("B", 200, 180), makeFund("C", 100, 170, 500)], { A: 0.12 });
ok(rows[0].gain === 50 && rows[0].gainPct === 50 && Math.round(rows[0].share) === 30 && rows[0].xirr === 0.12 && rows[1].xirr === null, "fundRows: gain, %, share, xirr");
ok(sortRows(rows, "gainPct").map((fundRow) => fundRow.fund.id).join("") === "CAB" && sortRows(rows, "value").map((fundRow) => fundRow.fund.id).join("") === "BCA" && sortRows(rows, "name").map((fundRow) => fundRow.fund.id).join("") === "ABC", "sortRows");
const summary = fundSummary(rows);
ok(summary.invested === 400 && summary.current === 500 && summary.gain === 100 && summary.gainPct === 25 && summary.sip === 1500 && summary.running === 2, "fundSummary: totals");
ok(summary.best?.fund.id === "C" && summary.worst?.fund.id === "B" && summary.biggest?.fund.id === "B", "fundSummary: best, worst, biggest");
ok(fundSummary([]).best === null && fundSummary([]).gainPct === 0, "fundSummary: empty");
const nameParts = splitName("MIRAE ASSET ELSS TAX SAVER FUND - DIRECT PLAN");
ok(nameParts.short === "Mirae Asset ELSS Tax Saver Fund" && nameParts.plan === "Direct", `splitName: ${nameParts.short} / ${nameParts.plan}`);
ok(splitName("Parag Parikh Flexi Cap Fund").plan === null && splitName("HDFC MID CAP FUND - REGULAR PLAN - GROWTH").short === "HDFC Mid Cap Fund", "splitName: no plan, keeps acronyms");
console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
