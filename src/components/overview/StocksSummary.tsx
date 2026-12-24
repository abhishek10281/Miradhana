"use client";

import { AppLink } from "@/components/AppLink";
import { usePortfolio } from "@/lib/portfolio";
import { inrFull } from "@/lib/format";
import { brokersHeld } from "@/lib/brokers";
import { BrokerPills } from "@/components/brokers/BrokerPills";

/** Overview's stocks line: totals and the brokers they sit at here, details on the Stocks page when that module is on. */
export function StocksSummary({ stocksHref }: { stocksHref: string | null }) {
  const portfolio = usePortfolio();
  if (!portfolio.stocks.length) return null;
  const gain = portfolio.stockTotals.current - portfolio.stockTotals.invested;
  const brokers = brokersHeld(portfolio.stocks);
  return (
    <section className="panel section" aria-labelledby="stocks-h">
      <div className="panel-head">
        <h2 id="stocks-h">Stocks</h2>
        {stocksHref && (
          <AppLink href={stocksHref} className="small">
            Open Stocks
          </AppLink>
        )}
      </div>
      <p className="small" style={{ margin: 0 }}>
        {portfolio.stocks.length} holdings · {inrFull(portfolio.stockTotals.invested)} put in · {inrFull(portfolio.stockTotals.current)} today ·{" "}
        <span className={gain >= 0 ? "gain" : "loss"}>
          {gain >= 0 ? "+" : "−"}
          {inrFull(Math.abs(gain))}
        </span>
      </p>
      <p className="small mute" style={{ margin: "8px 0 0", display: "flex", flexWrap: "wrap", alignItems: "center", gap: 6 }}>
        Held at <BrokerPills parts={brokers.map((broker) => ({ broker }))} />
      </p>
    </section>
  );
}
