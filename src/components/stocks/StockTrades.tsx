"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useSettings } from "@/lib/store";
import { inrFull, signedInr, signedPct, todayISO } from "@/lib/format";
import { toneOf } from "@/lib/colors";
import { TAX, fyOf } from "@/lib/insights";
import type { StockHolding } from "@/lib/portfolio";
import { buildLedgers, harvestPlan, plainSymbol, quantityGaps, realisedByYear, tradeReturns, type StockTrade } from "@/lib/stockTrades";
import { Stat } from "@/components/ui";
import { TradebookImport } from "./TradebookImport";
import { RealisedGains } from "./RealisedGains";
import { StockLots } from "./StockLots";
import { HarvestPlan } from "./HarvestPlan";
import { TradeReturns } from "./TradeReturns";

interface TradesResponse {
  configured: boolean;
  error?: string;
  trades?: StockTrade[];
  coverage?: { count: number; first: string | null; last: string | null };
}

/**
 * Stocks → everything worked out from the imported equity tradebook: realised
 * gains by financial year, lots held, tax-free harvesting and returns since the
 * first trade. Prices are today's from Kite (the holdings on this page).
 */
export function StockTrades({ holdings }: { holdings: StockHolding[] }) {
  const [response, setResponse] = useState<TradesResponse | null>(null);
  const fy = fyOf();
  const bookedEntered = useSettings((state) => state.bookedGains[fy] ?? 0);

  const load = useCallback(async () => {
    const answer = await fetch("/api/stocks/trades", { cache: "no-store" }).catch(() => null);
    setResponse(answer ? await answer.json().catch(() => null) : null);
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  const today = todayISO();
  const prices = useMemo(() => Object.fromEntries(holdings.filter((holding) => holding.lastPrice > 0).map((holding) => [plainSymbol(holding.symbol), holding.lastPrice])), [holdings]);
  const analysis = useMemo(() => {
    const trades = response?.trades ?? [];
    if (!trades.length) return null;
    const ledgers = buildLedgers(trades);
    const bookedFromStocks = Math.max(0, realisedByYear(ledgers).find((year) => year.fy === fy)?.longTermGain ?? 0);
    const room = Math.max(0, TAX.ltcgExemption - bookedEntered - bookedFromStocks);
    const years = realisedByYear(ledgers, { [fy]: Math.max(0, TAX.ltcgExemption - bookedEntered) });
    return {
      ledgers,
      years,
      thisYear: years.find((year) => year.fy === fy) ?? null,
      bookedFromStocks,
      plan: harvestPlan(ledgers, prices, room, today),
      returns: tradeReturns(ledgers, prices, today),
      gaps: holdings.length ? quantityGaps(ledgers, holdings) : [],
    };
  }, [response, prices, holdings, fy, bookedEntered, today]);

  const header = (
    <div className="section-head section">
      <h2 id="trades-h">From your tradebook</h2>
      <p>Lots, realised gains and tax, from the trades you import</p>
    </div>
  );

  if (!response) return <section aria-labelledby="trades-h">{header}<p className="mute">Loading trades…</p></section>;
  if (response.configured === false) return <section aria-labelledby="trades-h">{header}<p className="mute">The tradebook needs the database, which isn&apos;t set up yet.</p></section>;
  if (response.error)
    return (
      <section aria-labelledby="trades-h">
        {header}
        <p className="notice bad">{response.error}</p>
      </section>
    );

  return (
    <section aria-labelledby="trades-h">
      {header}
      {!analysis ? (
        <div className="panel">
          <div className="empty">
            <strong>No trades imported yet</strong>Import your Console equity tradebook to see each lot&apos;s buy date, when it turns long-term, realised gains by financial year and which lots you can sell tax-free.
          </div>
          <TradebookImport coverage={response.coverage ?? null} onImported={load} />
        </div>
      ) : (
        <>
          <div className="figs">
            <Stat lead label="Put in since first trade" value={inrFull(analysis.returns.overall?.putIn ?? 0)} sub={`${inrFull(analysis.returns.overall?.takenOut ?? 0)} taken out by selling`} />
            <Stat
              label={`Realised, FY ${fy}`}
              value={<span style={toneOf((analysis.thisYear?.shortTermGain ?? 0) + (analysis.thisYear?.longTermGain ?? 0))}>{signedInr((analysis.thisYear?.shortTermGain ?? 0) + (analysis.thisYear?.longTermGain ?? 0))}</span>}
              sub={`${signedInr(analysis.thisYear?.shortTermGain ?? 0)} short · ${signedInr(analysis.thisYear?.longTermGain ?? 0)} long`}
            />
            <Stat label="Tax-free room left" value={inrFull(analysis.plan.room)} sub={`of ${inrFull(TAX.ltcgExemption)} long-term allowance`} />
            <Stat
              label="Return a year (XIRR)"
              value={<span style={toneOf(analysis.returns.overall?.xirr ?? 0)}>{analysis.returns.overall?.xirr == null ? "—" : signedPct(analysis.returns.overall.xirr * 100, 1)}</span>}
              sub="all stocks, since the first trade"
            />
          </div>

          {analysis.gaps.length > 0 && (
            <p className="notice bad section" role="status">
              The trades don&apos;t add up to what Kite holds for {analysis.gaps.map((gap) => `${gap.symbol} (trades ${gap.trades}, Kite ${gap.held})`).join(", ")}. Import older tradebooks (or later ones) so every lot is known; bonus issues and splits aren&apos;t in the tradebook either.
            </p>
          )}

          <StockLots ledgers={analysis.ledgers} prices={prices} today={today} />

          <div className="split section">
            <TradeReturns perStock={analysis.returns.perStock} overall={analysis.returns.overall} />
            <HarvestPlan plan={analysis.plan} fy={fy} bookedFromStocks={analysis.bookedFromStocks} bookedEntered={bookedEntered} />
          </div>

          <RealisedGains years={analysis.years} />

          <div className="panel section">
            <TradebookImport coverage={response.coverage ?? null} onImported={load} />
          </div>
        </>
      )}
    </section>
  );
}
