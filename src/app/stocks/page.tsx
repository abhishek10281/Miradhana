"use client";

import { useMemo, useState } from "react";
import { useHydrated } from "@/lib/store";
import { usePortfolio, type StockHolding } from "@/lib/portfolio";
import { DataStatus, EmptyPortfolio } from "@/components/DataStatus";
import { fmtDate, inr, inrFull, signedInr as signed, signedPct as pct } from "@/lib/format";
import { toneOf as tone } from "@/lib/colors";
import { Stat, PageSkeleton } from "@/components/ui";
import { PageTabs } from "@/components/PageTabs";
import { Sparkline } from "@/components/Sparkline";
import { trendOf } from "@/lib/trend";
import { useOverviewData } from "@/lib/useOverviewData";
import { concentration, movers } from "@/lib/stockInsights";
import { SectorAllocation } from "@/components/stocks/SectorAllocation";
import { StockTrades } from "@/components/stocks/StockTrades";
import { GainByHolding } from "@/components/stocks/GainByHolding";
import { BrokerPills } from "@/components/brokers/BrokerPills";
import { BrokerFilter } from "@/components/brokers/BrokerFilter";
import { brokerDefinition, brokerParts, brokersHeld, chosenBroker, filterByBroker, type BrokerId } from "@/lib/brokers";

type SortKey = "symbol" | "invested" | "current" | "pnl" | "pnlPct" | "day";

const NO_MONTHS: string[] = [];

const profit = (stockHolding: StockHolding) => stockHolding.current - stockHolding.invested;
const pnlPct = (stockHolding: StockHolding) => (stockHolding.invested ? (profit(stockHolding) / stockHolding.invested) * 100 : 0);

/** Stocks in three tabs: Holdings (key figures, today's movers, every holding), Mix (concentration, sectors, gain by holding) and Trades and tax (the tradebook: lots, realised gains, tax-free room, returns). */
export default function Stocks() {
  const ok = useHydrated();
  const [sort, setSort] = useState<SortKey>("invested");
  const [asc, setAsc] = useState(false);
  const [brokerChoice, setBrokerChoice] = useState<BrokerId | "all">("all");
  const portfolio = usePortfolio();
  const { history } = useOverviewData(NO_MONTHS);
  const list = portfolio.stocks;
  const stockBrokers = useMemo(() => brokersHeld(list), [list]);
  const broker = chosenBroker(brokerChoice, stockBrokers);
  const shown = useMemo(() => filterByBroker(list, broker), [list, broker]);

  const rows = useMemo(() => {
    const sortValue: Record<SortKey, (stockHolding: StockHolding) => number | string> = {
      symbol: (stockHolding) => stockHolding.symbol,
      invested: (stockHolding) => stockHolding.invested,
      current: (stockHolding) => stockHolding.current,
      pnl: profit,
      pnlPct,
      day: (stockHolding) => stockHolding.dayChangePct,
    };
    return [...shown].sort((left, right) => {
      const leftValue = sortValue[sort](left);
      const rightValue = sortValue[sort](right);
      const comparison = typeof leftValue === "string" ? leftValue.localeCompare(rightValue as string) : (leftValue as number) - (rightValue as number);
      return asc ? comparison : -comparison;
    });
  }, [sort, asc, shown]);

  if (!ok) return <PageSkeleton />;

  const { invested, current } = portfolio.stockTotals;
  const shownInvested = shown.reduce((total, stockHolding) => total + stockHolding.invested, 0);
  const shownCurrent = shown.reduce((total, stockHolding) => total + stockHolding.current, 0);
  const shownGain = shownCurrent - shownInvested;
  const gain = current - invested;
  const trend = trendOf(history?.snapshots ?? [], portfolio, "stocks");
  const winners = list.filter((stockHolding) => profit(stockHolding) > 0).length;
  const top = [...list].sort((left, right) => right.invested - left.invested)[0];
  const byInvested = [...list].sort((left, right) => right.invested - left.invested);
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

  const nothingHeld = portfolio.empty ? (
    <EmptyPortfolio />
  ) : (
    <div className="panel">
      <p className="mute">No stocks or ETFs in your demat right now.</p>
    </div>
  );

  const holdingsTab = (
    <>
      <div className="figs tint tint-ink">
        <Stat label="Invested" value={inrFull(invested)} sub={`${list.length} holdings, at cost`} />
        <Stat label="Current value" value={inrFull(current)} sub={`at last traded price, ${synced}`} trend={trend && <Sparkline values={trend.worth} tone="accent" label={`Stocks' worth since ${fmtDate(trend.since)}, money put in included`} />} />
        <Stat label="Gain so far" value={<span className={gain >= 0 ? "gain" : "loss"}>{signed(gain)}</span>} sub={`${pct((gain / invested) * 100)} on what you put in`} trend={trend && <Sparkline values={trend.gain} tone={gain >= 0 ? "gain" : "loss"} label={`Gain on stocks since ${fmtDate(trend.since)}: from ${inr(trend.gain[0])} to ${inr(gain)}`} />} />
        <Stat label="In profit" value={`${winners} of ${list.length}`} sub={top ? `Largest: ${top.symbol} (${inr(top.invested)})` : undefined} />
      </div>

      <section className="panel section" aria-labelledby="today-h">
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
                <span className={`delta ${mover.pct >= 0 ? "gain" : "loss"}`}>{pct(mover.pct)}</span>
                <span className="num small mute">{signed(mover.amount)}</span>
              </div>
            )) : <p className="small mute">Nothing up today.</p>}
          </div>
          <div>
            <p className="small mute">Down most</p>
            {moved.down.length ? moved.down.map((mover) => (
              <div key={mover.symbol} className="mover">
                <b>{mover.symbol}</b>
                <span className={`delta ${mover.pct >= 0 ? "gain" : "loss"}`}>{pct(mover.pct)}</span>
                <span className="num small mute">{signed(mover.amount)}</span>
              </div>
            )) : <p className="small mute">Nothing down today.</p>}
          </div>
        </div>
      </section>

      {stockBrokers.length > 1 && (
        <div className="section">
          <BrokerFilter brokers={stockBrokers} value={broker} onChange={setBrokerChoice} />
        </div>
      )}
      <div className={`panel flush scroll${stockBrokers.length > 1 ? "" : " section"}`}>
        <table className="cards-sm two-line" id="stock-holdings">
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
              <tr key={row.symbol}>
                <td>
                  <span style={{ fontWeight: 600 }}>{row.symbol}</span>
                  <span className="mute small"> · {row.exchange}</span>
                  {row.kind !== "Stock" && <span className="badge" style={{ marginLeft: 6 }}>{row.kind}</span>}
                  <span style={{ display: "block", marginTop: 4 }}>
                    <BrokerPills parts={brokerParts(row)} unitWord="shares" />
                  </span>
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
              <td>{broker === "all" ? "Total" : `Total at ${brokerDefinition(broker).label}`}</td>
              <td colSpan={3} data-hide-sm />
              <td className="num" data-hide-sm>{inrFull(shownInvested)}</td>
              <td className="num">{inrFull(shownCurrent)}</td>
              <td className="num" style={tone(shownGain)} data-hide-sm>{signed(shownGain)}</td>
              <td className="num" style={tone(shownGain)}>{pct(shownInvested ? (shownGain / shownInvested) * 100 : 0)}</td>
              <td data-hide-sm />
            </tr>
          </tfoot>
        </table>
      </div>
      <p className="small mute" style={{ marginTop: 12 }}>Tap a column heading to sort. Prices are the last traded price from your brokers each time you open or refresh; a holding at two brokers shows both pills and adds them up.</p>
    </>
  );

  const mixTab = (
    <>
      <div className="split">
        <section className="panel" aria-labelledby="conc-h">
          <div className="panel-head">
            <h2 id="conc-h">Concentration</h2>
            <span className="small mute">share of money put in</span>
          </div>
          <div className="stack" style={{ gap: 4 }}>
            {byInvested.map((stockHolding) => (
              <div className="hbar" key={stockHolding.symbol}>
                <span className="small" style={{ fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis" }}>{stockHolding.symbol}</span>
                <span className="track" aria-hidden>
                  <i style={{ width: `${(stockHolding.invested / invested) * 100}%`, background: stockHolding.kind === "Stock" ? "var(--d-stocks)" : "var(--d-gold)" }} />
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
        <section className="panel" aria-labelledby="watch-h">
          <div className="panel-head">
            <h2 id="watch-h">Watch-outs</h2>
            <span className="small mute">by value today</span>
          </div>
          {concentrationResult.warnings.length ? (
            <ul className="watch-list">
              {concentrationResult.warnings.map((warning) => (
                <li key={warning.text} className={warning.level}>
                  {warning.text}
                </li>
              ))}
            </ul>
          ) : (
            <p>
              <b>Nothing concentrated.</b> <span className="mute">No stock is over 15% of your stocks and the top 3 are under 60%.</span>
            </p>
          )}
          <p className="small mute">Stocks are {concentrationResult.ofEverything.toFixed(0)}% of everything you hold; the top 3 hold {concentrationResult.top3.toFixed(0)}% of your stocks.</p>
        </section>
      </div>
      <SectorAllocation stocks={list} />
      <div className="section">
        <GainByHolding holdings={list} />
      </div>
    </>
  );

  return (
    <>
      <header className="pagehead">
        <div>
          <h1>Stocks</h1>
          <p className="sub">Direct equity and ETFs across your brokers. Tracked apart from the mutual fund projections.</p>
          <DataStatus />
        </div>
      </header>

      <PageTabs
        label="Stocks"
        tabs={[
          { key: "holdings", label: "Holdings", content: list.length ? holdingsTab : nothingHeld },
          ...(list.length ? [{ key: "mix", label: "Mix", content: mixTab }] : []),
          { key: "trades", label: "Trades and tax", content: <StockTrades holdings={list} /> },
        ]}
      />
    </>
  );
}
