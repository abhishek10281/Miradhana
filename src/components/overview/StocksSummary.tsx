"use client";

import Link from "next/link";
import { usePortfolio } from "@/lib/portfolio";
import { inrFull } from "@/lib/format";

/** Overview's stocks line: totals here, details on the Stocks page when that module is on. */
export function StocksSummary({ stocksHref }: { stocksHref: string | null }) {
  const portfolio = usePortfolio();
  if (!portfolio.stocks.length) return null;
  const gain = portfolio.stockTotals.current - portfolio.stockTotals.invested;
  return (
    <section className="panel section" aria-labelledby="stocks-h">
      <div className="panel-head">
        <h2 id="stocks-h">Stocks</h2>
        {stocksHref && (
          <Link href={stocksHref} className="small">
            Open Stocks
          </Link>
        )}
      </div>
      <p className="small" style={{ margin: 0 }}>
        {portfolio.stocks.length} holdings · {inrFull(portfolio.stockTotals.invested)} put in · {inrFull(portfolio.stockTotals.current)} today ·{" "}
        <span className={gain >= 0 ? "gain" : "loss"}>
          {gain >= 0 ? "+" : "−"}
          {inrFull(Math.abs(gain))}
        </span>
      </p>
    </section>
  );
}
