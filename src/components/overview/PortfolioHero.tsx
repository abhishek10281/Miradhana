"use client";

import Link from "next/link";
import { useFunds } from "@/lib/store";
import { usePortfolio } from "@/lib/portfolio";
import { categoryTotals } from "@/lib/sim";
import { fmtDate, inr, inrFull, signedPct } from "@/lib/format";
import { trendOf } from "@/lib/trend";
import { useOverviewData } from "@/lib/useOverviewData";
import { Sparkline } from "@/components/Sparkline";
import { AllocationBar } from "@/components/viz";

const NO_MONTHS: string[] = [];

/**
 * Overview's opening answer: money put in (the base of every projection), then
 * worth today, gain and monthly SIPs with small trend lines from the saved
 * snapshots, and where it's invested at cost.
 * Projections live in Plan, never here.
 */
export function PortfolioHero({ planHref }: { planHref: string | null }) {
  const portfolio = usePortfolio();
  const funds = useFunds();
  const { history } = useOverviewData(NO_MONTHS);
  const trend = trendOf(history?.snapshots ?? [], portfolio, "all");
  const totals = categoryTotals(funds);
  const gain = portfolio.current - portfolio.invested;
  const monthlySip = funds.reduce((total, fund) => total + fund.sip, 0);
  const gold = portfolio.stocks.filter((stock) => /gold/i.test(stock.kind)).reduce((total, stock) => total + stock.invested, 0);
  return (
    <div className="split section">
      <section className="hero rise" aria-label="Where your money stands">
        <div>
          <div className="eyebrow">Put in so far · mutual funds and stocks</div>
          <div className="figure-hero" style={{ marginTop: 6 }}>{inrFull(portfolio.invested)}</div>
          <p className="lede">
            Today&apos;s position.{planHref && (
              <>
                {" "}Where it&apos;s heading, and when you reach your number, is in <Link href={planHref}>Plan</Link>.
              </>
            )}
          </p>
          <dl className="hero-meta">
            <div>
              <dt>Worth today</dt>
              <dd>{inrFull(portfolio.current)}</dd>
            </div>
            <div>
              <dt>Gain so far</dt>
              <dd className={gain >= 0 ? "gain" : "loss"}>
                {gain >= 0 ? "+" : "−"}
                {inr(Math.abs(gain))} <span className={`delta ${gain >= 0 ? "gain" : "loss"}`}>{signedPct((gain / (portfolio.invested || 1)) * 100, 1)}</span>
              </dd>
            </div>
            <div>
              <dt>Monthly SIPs</dt>
              <dd>{inrFull(monthlySip)}</dd>
            </div>
          </dl>
        </div>
        {trend && (
          <div className="trends">
            <div className="trend">
              <span className="small mute">Worth since {fmtDate(trend.since, false)}</span>
              <Sparkline values={trend.worth} tone="accent" label={`Worth since ${fmtDate(trend.since)}: from ${inr(trend.worth[0])} to ${inr(portfolio.current)}, money put in included`} />
            </div>
            <div className="trend">
              <span className="small mute">Gain since {fmtDate(trend.since, false)}</span>
              <Sparkline values={trend.gain} tone={gain >= 0 ? "gain" : "loss"} label={`Gain since ${fmtDate(trend.since)}: from ${inr(trend.gain[0])} to ${inr(gain)}`} />
            </div>
          </div>
        )}
      </section>
      <section className="panel" aria-labelledby="alloc-h">
        <div className="panel-head">
          <h2 id="alloc-h">Where it&apos;s invested</h2>
          <span className="small mute">at cost</span>
        </div>
        <AllocationBar
          label="Allocation at cost"
          parts={[
            { key: "eq", label: "Equity funds", value: totals.Equity.invested, color: "var(--d-equity)" },
            { key: "debt", label: "Debt & arbitrage", value: totals.Debt.invested, color: "var(--d-debt)" },
            { key: "st", label: "Stocks", value: portfolio.stockTotals.invested - gold, color: "var(--d-stocks)" },
            { key: "gold", label: "Gold", value: totals.Gold.invested + gold, color: "var(--d-gold)" },
          ]}
        />
        <p className="small mute" style={{ marginTop: 16 }}>
          Monthly SIPs split {inr(totals.Equity.sip)} equity / {inr(totals.Debt.sip)} debt.
        </p>
      </section>
    </div>
  );
}
