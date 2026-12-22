/**
 * Small trend lines: the series behind them (worth and gain at each saved
 * snapshot, then now) and the SVG path that draws one. Pure; tested in
 * scripts/test-trend.ts.
 */
import type { SnapshotTotals } from "./overview";

/** What a trend line covers: funds and stocks together, or stocks alone. */
export type TrendScope = "all" | "stocks";

/** Worth and gain over time, oldest first, ending with now. */
export interface Trend {
  /** when the first snapshot was taken (ISO) */
  since: string;
  worth: number[];
  /** worth minus money put in at that moment, so new money never looks like profit */
  gain: number[];
}

/** The portfolio totals a trend ends with. */
interface TotalsNow {
  invested: number;
  current: number;
  stockTotals: { invested: number; current: number };
}

/** The trend from the saved snapshots to now, or null with no snapshot to start from. */
export function trendOf(snapshots: readonly SnapshotTotals[], now: TotalsNow, scope: TrendScope): Trend | null {
  if (!snapshots.length) return null;
  const ordered = [...snapshots].sort((left, right) => left.taken_at.localeCompare(right.taken_at));
  const points = ordered.map((snapshot) => {
    const stocks = { invested: Number(snapshot.stocks_invested), current: Number(snapshot.stocks_current) };
    if (scope === "stocks") return stocks;
    return { invested: stocks.invested + Number(snapshot.mf_invested), current: stocks.current + Number(snapshot.mf_current) };
  });
  const today = scope === "stocks" ? now.stockTotals : now;
  const latest = points[points.length - 1];
  // On a day without fresh prices the portfolio is the last snapshot itself: don't draw it twice.
  if (points.length < 2 || latest.current !== today.current || latest.invested !== today.invested) points.push(today);
  return { since: ordered[0].taken_at, worth: points.map((point) => point.current), gain: points.map((point) => point.current - point.invested) };
}

/** SVG path data for a line through `values` in a `width` × `height` box, `inset` away from the top and bottom. A flat series sits in the middle. */
export function trendPath(values: readonly number[], width: number, height: number, inset = 2): string {
  if (values.length < 2) return "";
  const lowest = Math.min(...values);
  const range = Math.max(...values) - lowest;
  return values
    .map((value, index) => {
      const across = (index / (values.length - 1)) * width;
      const down = range ? inset + (1 - (value - lowest) / range) * (height - 2 * inset) : height / 2;
      return `${index ? "L" : "M"}${across.toFixed(1)} ${down.toFixed(1)}`;
    })
    .join("");
}
