"use client";

import { useMemo, useState } from "react";
import { useHydrated } from "@/lib/store";
import { usePortfolio, type StockHolding } from "@/lib/portfolio";
import { DataStatus, EmptyPortfolio } from "@/components/DataStatus";
import { inr, inrFull, signedInr as signed, signedPct as pct } from "@/lib/format";
import { toneOf as tone } from "@/lib/colors";
import { Stat, PageSkeleton } from "@/components/ui";
import { concentration, movers } from "@/lib/stockInsights";
import { SectorAllocation } from "@/components/stocks/SectorAllocation";
import { StockTrades } from "@/components/stocks/StockTrades";
import { GainByHolding } from "@/components/stocks/GainByHolding";

type SortKey = "symbol" | "invested" | "current" | "pnl" | "pnlPct" | "day";

const profit = (stockHolding: StockHolding) => stockHolding.current - stockHolding.invested;
const pnlPct = (stockHolding: StockHolding) => (stockHolding.invested ? (profit(stockHolding) / stockHolding.invested) * 100 : 0);

/** Stocks: holdings table, today's movers, concentration and sector warnings, and the tradebook (lots, realised gains, tax, returns). */
export default function Stocks() {
  const ok = useHydrated();
  const [sort, setSort] = useState<SortKey>("invested");
  const [asc, setAsc] = useState(false);
  const portfolio = usePortfolio();
  const list = portfolio.stocks;

  const rows = useMemo(() => {
    const sortValue: Record<SortKey, (stockHolding: StockHolding) => number | string> = {
      symbol: (stockHolding) => stockHolding.symbol,
      invested: (stockHolding) => stockHolding.invested,
      current: (stockHolding) => stockHolding.current,
      pnl: profit,
      pnlPct,
      day: (stockHolding) => stockHolding.dayChangePct,
    };
    return [...list].sort((left, right) => {
      const leftValue = sortValue[sort](left);
      const rightValue = sortValue[sort](right);
      const comparison = typeof leftValue === "string" ? leftValue.localeCompare(rightValue as string) : (leftValue as number) - (rightValue as number);
      return asc ? comparison : -comparison;
    });
  }, [sort, asc, list]);

  if (!ok) return <PageSkeleton />;

  const { invested, current } = portfolio.stockTotals;
  const gain = current - invested;
  const winners = list.filter((stockHolding) => profit(stockHolding) > 0).length;
  const top = [...list].sort((left, right) => right.invested - left.invested)[0];
  const byInvested = [...list].sort((left, right) => right.invested - left.invested);
  const maxInv = byInvested[0]?.invested || 1;
  const concentrationResult = concentration(list, portfolio.fundTotals.current);
  const moved = movers(list);
  const synced = portfolio.asOf ? new Date(portfolio.asOf).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : "—";

  const headerCell = (key: SortKey, label: string, numeric = true) => (
    <th className={numeric ? "num" : undefined} aria-sort={sort === key ? (asc ? "ascending" : "descending") : "none"}>
      <button
        type="button"
        className="sortbtn"
        onClick={() => {
          if (sort === key) setAsc(!asc);
          else {
            setSort(key);
            setAsc(key === "symbol");
          }
        }}
      >
        {label}
        <span aria-hidden className="mute">{sort === key ? (asc ? " ↑" : " ↓") : ""}</span>
      </button>
    </th>
  );

  return (
    <>
      <header className="pagehead">
        <div>
          <h1>Stocks</h1>
          <p className="sub">Direct equity and ETFs in your Zerodha demat. Tracked apart from the mutual fund projections.</p>
          <DataStatus />
        </div>
      </header>

      {!list.length ? (
        portfolio.empty ? (
          <EmptyPortfolio />
        ) : (
          <div className="panel">
            <p className="mute">No stocks or ETFs in your demat right now.</p>
          </div>
        )
      ) : (
        <>
      <div className="figs">
        <Stat lead label="Invested" value={inrFull(invested)} sub={`${list.length} holdings, at cost`} />
        <Stat label="Current value" value={inrFull(current)} sub={`at last traded price, ${synced}`} />
        <Stat label="Gain so far" value={<span style={tone(gain)}>{signed(gain)}</span>} sub={`${pct((gain / invested) * 100)} on what you put in`} />
        <Stat label="In profit" value={`${winners} of ${list.length}`} sub={top ? `Largest: ${top.symbol} (${inr(top.invested)})` : undefined} />
      </div>

      <div className="split section">
        <section className="panel" aria-labelledby="today-h">
          <div className="panel-head">
            <h2 id="today-h">Today</h2>
            <span className="small mute">{portfolio.source === "live" ? "since yesterday's close" : `as of ${synced}`}</span>
          </div>
          <p style={{ margin: "0 0 12px" }}>
            <b style={tone(moved.total)}>{signed(moved.total)}</b> <span className="mute">({pct(moved.pct)}) across your stocks</span>
          </p>
          <div className="movers">
            <div>
              <p className="small mute">Up most</p>
              {moved.up.length ? moved.up.map((mover) => (
                <div key={mover.symbol} className="mover">
                  <b>{mover.symbol}</b>
                  <span className="num" style={tone(mover.pct)}>{pct(mover.pct)}</span>
                  <span className="num small mute">{signed(mover.amount)}</span>
                </div>
              )) : <p className="small mute">Nothing up today.</p>}
            </div>
            <div>
              <p className="small mute">Down most</p>
              {moved.down.length ? moved.down.map((mover) => (
                <div key={mover.symbol} className="mover">
                  <b>{mover.symbol}</b>
                  <span className="num" style={tone(mover.pct)}>{pct(mover.pct)}</span>
                  <span className="num small mute">{signed(mover.amount)}</span>
                </div>
              )) : <p className="small mute">Nothing down today.</p>}
            </div>
          </div>
        </section>
        <section className="panel" aria-labelledby="watch-h">
          <div className="panel-head">
            <h2 id="watch-h">Watch-outs</h2>
            <span className="small mute">by value today</span>
          </div>
          {concentrationResult.warnings.length ? (
            <ul className="plain">
              {concentrationResult.warnings.map((warning) => (
                <li key={warning.text} className={`watch ${warning.level}`}>
                  {warning.text}
                </li>
              ))}
            </ul>
          ) : (
            <p>
              <b>Nothing concentrated.</b> <span className="mute">No stock is over 15% of your stocks and the top 3 are under 60%.</span>
            </p>
          )}
          <p className="small mute">Stocks are {concentrationResult.ofEverything.toFixed(0)}% of everything in Kite; the top 3 hold {concentrationResult.top3.toFixed(0)}% of your stocks.</p>
        </section>
      </div>

      <div className="split section">
        <section className="panel" aria-labelledby="conc-h">
          <div className="panel-head">
            <h2 id="conc-h">Concentration</h2>
            <span className="small mute">share of money put in</span>
          </div>
          <div className="stack" style={{ gap: 4 }}>
            {byInvested.map((stockHolding) => (
              <div className="hbar" key={stockHolding.isin}>
                <span className="small" style={{ fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis" }}>{stockHolding.symbol}</span>
                <span className="track" aria-hidden>
                  <i style={{ width: `${(stockHolding.invested / maxInv) * 100}%`, background: stockHolding.kind === "Stock" ? "var(--d-stocks)" : "var(--d-gold)" }} />
                </span>
                <span className="v">
                  {((stockHolding.invested / invested) * 100).toFixed(1)}% <span className="mute">· {inr(stockHolding.invested)}</span>
                </span>
              </div>
            ))}
          </div>
          <p className="small mute" style={{ marginTop: 12 }}>
            Top 3 hold {((byInvested.slice(0, 3).reduce((total, stockHolding) => total + stockHolding.invested, 0) / invested) * 100).toFixed(0)}% of the money.
          </p>
        </section>
        <GainByHolding holdings={list} />
      </div>

      <div className="panel flush section scroll">
        <table className="cards-sm">
          <thead>
            <tr>
              {headerCell("symbol", "Holding", false)}
              <th className="num">Qty</th>
              <th className="num">Avg cost</th>
              <th className="num">Last price</th>
              {headerCell("invested", "Invested")}
              {headerCell("current", "Current")}
              {headerCell("pnl", "Gain")}
              {headerCell("pnlPct", "Gain %")}
              {headerCell("day", "Today")}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.isin}>
                <td>
                  <span style={{ fontWeight: 600 }}>{row.symbol}</span>
                  <span className="mute small"> · {row.exchange}</span>
                  {row.kind !== "Stock" && <span className="badge" style={{ marginLeft: 6 }}>{row.kind}</span>}
                </td>
                <td className="num" data-hide-sm>{row.quantity}</td>
                <td className="num" data-hide-sm>{row.avgPrice.toLocaleString("en-IN", { maximumFractionDigits: 2 })}</td>
                <td className="num" data-hide-sm>{row.lastPrice.toLocaleString("en-IN", { maximumFractionDigits: 2 })}</td>
                <td className="num" data-hide-sm>{inrFull(row.invested)}</td>
                <td className="num">{inrFull(row.current)}</td>
                <td className="num" style={tone(profit(row))} data-hide-sm>{signed(profit(row))}</td>
                <td className="num" style={tone(pnlPct(row))}>{pct(pnlPct(row))}</td>
                <td className="num" style={tone(row.dayChangePct)} data-hide-sm>{pct(row.dayChangePct)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="tot">
              <td>Total</td>
              <td colSpan={3} data-hide-sm />
              <td className="num" data-hide-sm>{inrFull(invested)}</td>
              <td className="num">{inrFull(current)}</td>
              <td className="num" style={tone(gain)} data-hide-sm>{signed(gain)}</td>
              <td className="num" style={tone(gain)}>{pct((gain / invested) * 100)}</td>
              <td data-hide-sm />
            </tr>
          </tfoot>
        </table>
      </div>
      <p className="small mute" style={{ marginTop: 12 }}>Tap a column heading to sort. Prices are the last traded price from Kite each time you open or refresh.</p>

      <SectorAllocation stocks={list} />
        </>
      )}

      <StockTrades holdings={list} />
    </>
  );
}
