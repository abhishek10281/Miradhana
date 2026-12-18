/* Unit tests for src/lib/stockInsights.ts. */
import { concentration, movers, dayChange, divergingScale } from "../src/lib/stockInsights";
import type { StockHolding } from "../src/lib/portfolioData";

let pass = 0;
let fail = 0;
const ok = (condition: boolean, message: string) => {
  if (condition) pass++;
  else fail++;
  console.log(condition ? "✓" : "✗", message);
};
const makeStock = (symbol: string, current: number, dayChangePct = 0): StockHolding => ({ symbol, exchange: "NSE", isin: symbol, kind: "Stock", quantity: 1, avgPrice: current, lastPrice: current, invested: current, current, dayChangePct });

const concentrationResult = concentration([makeStock("A", 50000), makeStock("B", 10000), makeStock("C", 10000), makeStock("D", 10000), makeStock("E", 20000)], 900000);
ok(concentrationResult.warnings.some((warning) => warning.text.startsWith("A is 50%")) && concentrationResult.warnings.some((warning) => warning.text.startsWith("E is 20%")), "concentration: single-stock warnings over 15%");
ok(concentrationResult.warnings.some((warning) => warning.text.includes("top 3")) && Math.round(concentrationResult.top3) === 80, "concentration: top-3 warning");
ok(!concentrationResult.warnings.some((warning) => warning.level === "info"), "concentration: stocks small vs funds -> no info");
ok(concentration([makeStock("A", 10)], 0).warnings.some((warning) => warning.level === "info"), "concentration: all stocks -> info");
ok(concentration([], 100).warnings.length === 0, "concentration: empty");

ok(Math.abs(dayChange(makeStock("X", 110, 10)) - 10) < 1e-9, "dayChange: ₹110 after +10% = +₹10");
const moved = movers([makeStock("A", 100, 2), makeStock("B", 100, -3), makeStock("C", 100, 5), makeStock("D", 100, 0)]);
ok(moved.up[0].symbol === "C" && moved.down[0].symbol === "B" && moved.up.length === 2, "movers: sorted gainers/fallers, flat excluded");

// ---------------------------------------------------------------- Gain by holding: diverging bars on one scale
{
  // The live widget: +20.30% best, −9.01% worst.
  const live = divergingScale([20.3, 3.8, 0.4, -0.35, -9.01]);
  const near = (actual: number, expected: number) => Math.abs(actual - expected) < 0.01;
  ok(near(live.zero, (9.01 / 29.31) * 100), `zero sits where the biggest loss needs it (${live.zero.toFixed(1)}%), not in the middle`);
  ok(near(live.bars[0].left, live.zero) && near(live.bars[0].left + live.bars[0].width, 100), "the biggest gain runs from zero to the right edge");
  ok(near(live.bars[4].left, 0) && near(live.bars[4].width, live.zero), "the biggest loss runs from the left edge to zero");
  ok(live.bars[2].width === 1.5 && near(live.bars[3].left + live.bars[3].width, live.zero) && live.bars[3].width === 1.5, "small moves (+0.40%, −0.35%) still get a visible bar on the right side of zero");
  const gainsOnly = divergingScale([5, 2]);
  ok(gainsOnly.zero === 0 && gainsOnly.bars[0].width === 100, "only gains: zero at the left edge, the best fills the track");
  ok(divergingScale([-4, -1]).zero === 100 && divergingScale([0, 0]).bars.every((bar) => bar.width === 0), "only losses: zero at the right edge; all zero: no bars");
}
console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
