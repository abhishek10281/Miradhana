/* Unit tests for the small trend lines: src/lib/trend.ts. */
import { trendOf, trendPath } from "../src/lib/trend";

let pass = 0;
let fail = 0;
const ok = (condition: boolean, message: string) => {
  if (condition) pass++;
  else fail++;
  console.log(condition ? "✓" : "✗", message);
};

const now = { invested: 300, current: 360, stockTotals: { invested: 100, current: 90 } };
const snapshots = [
  { taken_at: "2026-11-05T00:00:00Z", mf_invested: 150, mf_current: 170, stocks_invested: 100, stocks_current: 95 },
  { taken_at: "2026-10-05T00:00:00Z", mf_invested: 100, mf_current: 110, stocks_invested: 50, stocks_current: 52 },
];
const everything = trendOf(snapshots, now, "all");
ok(everything?.since === "2026-10-05T00:00:00Z", "starts at the oldest snapshot, whatever the order");
ok(everything?.worth.join() === "162,265,360", "worth is funds plus stocks, then now");
ok(everything?.gain.join() === "12,15,60", "gain leaves out the money put in");
ok(trendOf(snapshots, now, "stocks")?.gain.join() === "2,-5,-10", "stocks alone");
ok(trendOf(snapshots, { invested: 250, current: 265, stockTotals: { invested: 100, current: 95 } }, "all")?.worth.join() === "162,265", "a portfolio that is the last snapshot isn't drawn twice");
ok(trendOf([], now, "all") === null, "no snapshots: no trend");
ok(trendPath([0, 10], 100, 20) === "M0.0 18.0L100.0 2.0", "the highest value sits at the top");
ok(trendPath([5, 5], 100, 20) === "M0.0 10.0L100.0 10.0", "a flat series sits in the middle");
ok(trendPath([5], 100, 20) === "", "one value draws nothing");

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
