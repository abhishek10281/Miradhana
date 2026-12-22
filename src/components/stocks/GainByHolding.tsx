"use client";

import type { StockHolding } from "@/lib/portfolio";
import { signedInr, signedPct } from "@/lib/format";
import { toneOf } from "@/lib/colors";
import { divergingScale } from "@/lib/stockInsights";

/** Gain or loss in rupees on a holding. */
const gainOf = (holding: StockHolding) => holding.current - holding.invested;
/** Gain or loss as % of the money put in. */
const gainPercentOf = (holding: StockHolding) => (holding.invested ? (gainOf(holding) / holding.invested) * 100 : 0);

/**
 * Stocks → "Gain by holding": each holding's gain or loss as % of what it
 * cost, best first, as a diverging bar chart with one continuous zero line.
 * Zero sits where the biggest loss and gain need it, so the bars use the
 * whole width; small moves still show as short bars; each row also gives
 * the gain in rupees.
 */
export function GainByHolding({ holdings }: { holdings: StockHolding[] }) {
  const sorted = [...holdings].sort((first, second) => gainPercentOf(second) - gainPercentOf(first));
  const scale = divergingScale(sorted.map(gainPercentOf));
  const gainers = sorted.filter((holding) => gainOf(holding) > 0).length;

  return (
    <section className="panel" aria-labelledby="pl-h">
      <div className="panel-head">
        <h2 id="pl-h">Gain by holding</h2>
        <span className="small mute">% on cost</span>
      </div>
      <div className="diverge-list" style={{ ["--zero" as string]: `${scale.zero}%` }}>
        {sorted.map((holding, index) => {
          const percent = gainPercentOf(holding);
          const bar = scale.bars[index];
          return (
            <div className="hbar diverge-row" key={holding.symbol}>
              <span className="small diverge-label">{holding.symbol}</span>
              <span className="diverge" aria-hidden>
                <i style={{ left: `${bar.left}%`, width: `${bar.width}%`, background: percent >= 0 ? "var(--gain-line)" : "var(--loss-line)" }} />
              </span>
              <span className="v diverge-value">
                <span style={toneOf(percent)}>{signedPct(percent)}</span>
                <span className="mute">{signedInr(gainOf(holding))}</span>
              </span>
            </div>
          );
        })}
      </div>
      <p className="small mute" style={{ marginTop: 12 }}>
        {gainers} of {sorted.length} in profit.
      </p>
    </section>
  );
}
