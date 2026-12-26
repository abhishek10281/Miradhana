"use client";

import { CATEGORY_COLOR } from "@/lib/colors";
import { useEffect, useMemo, useState } from "react";
import { useFunds, useSettings } from "@/lib/store";
import { usePortfolio } from "@/lib/portfolio";
import { fmtDate, inr, parseISO, signedInr, signedPct } from "@/lib/format";
import { CATS, MIN_XIRR_DAYS, drift, fireYear, portfolioTrackedReturn, sipChecks, trackedReturn, type MoveRow, type SipRow, type Split, type TrackedHolding } from "@/lib/insights";
import { PageTabs } from "@/components/PageTabs";
import { Stat } from "@/components/ui";
import { fundStepUp, normalizeSipPlan } from "@/lib/sipPlan";
import { useFundOrders } from "@/lib/useFundOrders";
import { SipCalendar } from "./SipCalendar";
import { SellCheck } from "./SellCheck";
import { Withdrawals } from "./Withdrawals";
import { DataScope } from "./DataScope";

const signedFraction = (fraction: number | null) => signedPct(fraction == null ? null : fraction * 100, 1);

interface Returns {
  configured: boolean;
  since: string | null;
  holdings: TrackedHolding[];
}
interface History {
  configured: boolean;
  investments?: MoveRow[];
  sips?: SipRow[];
  snapshots?: { taken_at: string }[];
}

/** Insights in four tabs: Returns (since tracking, rebalancing, financial independence), SIPs (checks and calendar), Before you sell, and Withdrawals (SWP and STP plans). */
export function Insights() {
  const [returns, setRet] = useState<Returns | null>(null);
  const [history, setHist] = useState<History | null>(null);
  const [err, setErr] = useState(false);
  const fundOrders = useFundOrders();
  useEffect(() => {
    Promise.all([fetch("/api/finance/returns", { cache: "no-store" }).then((response) => response.json()), fetch("/api/finance/history", { cache: "no-store" }).then((response) => response.json())])
      .then(([key, value]) => {
        setRet(key);
        setHist(value);
      })
      .catch(() => setErr(true));
  }, []);
  return (
    <>
      <PageTabs
        label="Insights"
        tabs={[
          {
            key: "returns",
            label: "Returns",
            content: (
              <>
                <ReturnsSection data={returns} failed={err} />
                <div className="grid cols-2 section">
                  <Rebalance />
                  <Fire />
                </div>
              </>
            ),
          },
          {
            key: "sips",
            label: "SIPs",
            content: (
              <div className="grid">
                <SipCheck data={history} failed={err} />
                <SipCalendar orders={fundOrders.data} />
              </div>
            ),
          },
          { key: "sell", label: "Before you sell", content: <SellCheck orders={fundOrders.data} failed={fundOrders.failed} /> },
          { key: "withdrawals", label: "Withdrawals", content: <Withdrawals orders={fundOrders.data} /> },
        ]}
      />
      <p className="small mute" style={{ marginTop: 24, maxWidth: "80ch" }}>
        These are calculations from your own numbers to help you decide, not financial or tax advice.
      </p>
    </>
  );
}

function ReturnsSection({ data, failed }: { data: Returns | null; failed: boolean }) {
  const portfolio = usePortfolio();
  const now = useMemo(() => {
    const byCategory: Record<string, number> = {};
    for (const holding of portfolio.funds) byCategory[`mf:${holding.id}`] = holding.current;
    for (const stockHolding of portfolio.stocks) byCategory[`stock:${stockHolding.symbol}`] = stockHolding.current;
    return byCategory;
  }, [portfolio.funds, portfolio.stocks]);
  const [open, setOpen] = useState(false);
  const rows = useMemo(() => (data?.holdings ?? []).map((trackedHolding) => trackedReturn(trackedHolding, now[`${trackedHolding.kind}:${trackedHolding.id}`] ?? 0)).sort((left, right) => right.gain - left.gain), [data, now]);
  const total = useMemo(() => (data?.holdings?.length ? portfolioTrackedReturn(data.holdings, now) : null), [data, now]);

  return (
    <section className="panel" aria-labelledby="ret-h">
      <div className="panel-head">
        <div className="panel-title">
          <h2 id="ret-h">Returns since tracking</h2>
          <DataScope covers="fundsAndStocks" />
        </div>
        <span className="small mute">{data?.since ? `since ${fmtDate(data.since)}` : ""}</span>
      </div>
      {failed ? (
        <p className="mute">Couldn&apos;t load the money-in history. Try again in a moment.</p>
      ) : !data ? (
        <p className="mute">Loading…</p>
      ) : data.configured === false ? (
        <p className="mute">Returns need the database, which isn&apos;t set up yet.</p>
      ) : !total ? (
        <div className="empty">
          <strong>Nothing tracked yet</strong>Connect Kite once; from then on every SIP and withdrawal is logged and returns build up here.
        </div>
      ) : (
        <>
          <div className="figs tint tint-purple">
            <Stat label="Gain since tracking" value={<span className={total.gain >= 0 ? "gain" : "loss"}>{signedInr(total.gain)}</span>} sub={`on ${inr(total.startValue)} then + ${inr(total.putIn)} put in since`} />
            <Stat
              label="Annualised (XIRR)"
              value={total.xirr == null ? "Not yet" : signedFraction(total.xirr)}
              sub={total.xirr == null ? `shows after ${MIN_XIRR_DAYS} days, from ${fmtDate(new Date(new Date(total.since).getTime() + MIN_XIRR_DAYS * 864e5))}` : `over ${total.days} days`}
            />
          </div>
          <p className="small mute" style={{ maxWidth: "80ch" }}>
            Kite doesn&apos;t share when you bought units before Miradhana started, so returns count from the first day Miradhana saw each holding, at its value that day.
          </p>
          <button type="button" className="btn sm" onClick={() => setOpen((previous) => !previous)} aria-expanded={open}>
            {open ? "Hide holdings" : `By holding (${rows.length})`}
          </button>
          {open && (
            <div className="scroll" style={{ marginTop: 12 }}>
              <table className="wide">
                <thead>
                  <tr>
                    <th>Holding</th>
                    <th className="num">Start value</th>
                    <th className="num">Put in since</th>
                    <th className="num">Worth today</th>
                    <th className="num">Gain</th>
                    <th className="num">XIRR</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row) => (
                    <tr key={`${row.kind}:${row.id}`}>
                      <td>
                        {row.name}
                        <div className="small mute">{row.kind === "mf" ? "Fund" : "Stock"}</div>
                      </td>
                      <td className="num">{inr(row.startValue)}</td>
                      <td className="num">{row.putIn ? inr(row.putIn) : "—"}</td>
                      <td className="num">{row.now ? inr(row.now) : "sold"}</td>
                      <td className={`num ${row.gain >= 0 ? "gain" : "loss"}`}>{signedInr(row.gain)}</td>
                      <td className="num">{row.xirr == null ? <span className="mute">after {MIN_XIRR_DAYS}d</span> : signedFraction(row.xirr)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </section>
  );
}

const PRESETS: { label: string; split: Split }[] = [
  { label: "70 / 20 / 10", split: { Equity: 70, Debt: 20, Gold: 10 } },
  { label: "80 / 10 / 10", split: { Equity: 80, Debt: 10, Gold: 10 } },
  { label: "60 / 30 / 10", split: { Equity: 60, Debt: 30, Gold: 10 } },
];

function Rebalance() {
  const funds = useFunds();
  const target = useSettings((state) => state.targetSplit);
  const setTarget = useSettings((state) => state.setTargetSplit);
  // The same band the rebalancing alert uses (Settings → Alerts).
  const band = useSettings((state) => state.alertRules.drift.band);
  const [draft, setDraft] = useState<Split>(target ?? PRESETS[0].split);
  const [editing, setEditing] = useState(!target);
  const monthly = funds.reduce((total, fund) => total + fund.sip, 0);
  const sum = CATS.reduce((total, category) => total + (Number(draft[category]) || 0), 0);
  const driftResult = target ? drift(funds, target, monthly, band) : null;

  return (
    <section className="panel" aria-labelledby="reb-h">
      <div className="panel-head">
        <div className="panel-title">
          <h2 id="reb-h">Rebalancing</h2>
          <DataScope covers="funds" />
        </div>
        {target && !editing && (
          <button type="button" className="btn ghost sm" onClick={() => setEditing(true)}>
            Change target
          </button>
        )}
      </div>
      {editing || !driftResult ? (
        <>
          <p className="small mute">Pick the split you want between equity, debt and gold funds.</p>
          <div className="chips" style={{ marginBottom: 12 }}>
            {PRESETS.map((preset) => (
              <button key={preset.label} type="button" className={`chip${CATS.every((category) => draft[category] === preset.split[category]) ? " on" : ""}`} onClick={() => setDraft(preset.split)}>
                {preset.label}
              </button>
            ))}
          </div>
          <div className="row" style={{ gap: 12, alignItems: "end" }}>
            {CATS.map((category) => (
              <label key={category} className="field" style={{ width: 96 }}>
                <span>{category} %</span>
                <input type="number" min={0} max={100} inputMode="numeric" value={draft[category]} onChange={(event) => setDraft({ ...draft, [category]: Math.max(0, Math.min(100, Number(event.target.value) || 0)) })} aria-invalid={sum !== 100} />
              </label>
            ))}
            <button
              type="button"
              className="btn primary"
              disabled={sum !== 100}
              onClick={() => {
                setTarget(draft);
                setEditing(false);
              }}
            >
              Save target
            </button>
          </div>
          {sum !== 100 && <p className="field-error">Adds up to {sum}%. Make it 100%.</p>}
        </>
      ) : (
        <>
          <p style={{ margin: "0 0 12px" }}>
            {driftResult.needsAttention ? (
              <b>
                {driftResult.rows.reduce((accumulated, row) => (Math.abs(row.drift) > Math.abs(accumulated.drift) ? row : accumulated)).cat} is {Math.abs(Math.round(driftResult.rows.reduce((accumulated, row) => (Math.abs(row.drift) > Math.abs(accumulated.drift) ? row : accumulated)).drift))} points off target.
              </b>
            ) : (
              <b>Within {band} points of your target. Nothing to do.</b>
            )}
          </p>
          <div className="drift">
            {driftResult.rows.map((row) => (
              <div key={row.cat} className="drift-row">
                <span>{row.cat}</span>
                <div className="drift-bar" aria-hidden>
                  <i style={{ width: `${Math.min(100, row.share)}%`, background: CATEGORY_COLOR[row.cat] }} />
                  <b style={{ left: `${row.target}%` }} />
                </div>
                <span className="num small">
                  {row.share.toFixed(0)}% <span className="mute">/ {row.target.toFixed(0)}%</span>
                </span>
              </div>
            ))}
          </div>
          {driftResult.needsAttention && monthly > 0 && (
            <>
              <p className="small" style={{ margin: "14px 0 6px" }}>
                Without selling anything, send this month&apos;s {inr(monthly)} like this:
              </p>
              <div className="row">
                {driftResult.direct.map((direction) => (
                  <span key={direction.cat} className="badge">
                    <i className="sw" style={{ background: CATEGORY_COLOR[direction.cat] }} />
                    {direction.cat} {inr(direction.amount)}
                  </span>
                ))}
              </div>
              {driftResult.monthsToTarget != null && <p className="small mute">At this pace you&apos;re back on target in about {driftResult.monthsToTarget} {driftResult.monthsToTarget === 1 ? "month" : "months"}.</p>}
            </>
          )}
          <p className="small mute">Shares use today&apos;s value of your funds. The line on each bar is your target.</p>
        </>
      )}
    </section>
  );
}

function Fire() {
  const funds = useFunds();
  const sim = useSettings((state) => state.sim);
  const fire = useSettings((state) => state.fire);
  const setFire = useSettings((state) => state.setFire);
  const setSim = useSettings((state) => state.setSim);
  const savedPlan = useSettings((state) => state.sipPlan);
  const plan = useMemo(() => normalizeSipPlan(savedPlan), [savedPlan]);
  // Each SIP steps up at the Plan tab's rate (its own Fine-tune rate where set).
  const stepUpByFund = useMemo(() => Object.fromEntries(funds.map((fund) => [fund.id, fundStepUp(plan, fund.id)])), [funds, plan]);
  const fireResult = useMemo(() => (fire.monthlyExpense > 0 ? fireYear(funds, sim, fire, 0, 50, stepUpByFund) : null), [funds, sim, fire, stepUpByFund]);
  const nowYear = new Date().getFullYear();
  return (
    <section className="panel" aria-labelledby="fire-h">
      <div className="panel-head">
        <div className="panel-title">
          <h2 id="fire-h">Financial independence</h2>
          <DataScope covers="funds" />
        </div>
        <span className="small mute">from what you&apos;ve put in</span>
      </div>
      <div className="row" style={{ gap: 12, alignItems: "end", marginBottom: 12 }}>
        <label className="field" style={{ width: 170 }}>
          <span>Monthly spend today ₹</span>
          <input type="number" min={0} step={1000} inputMode="numeric" value={fire.monthlyExpense || ""} placeholder="e.g. 60000" onChange={(event) => setFire({ monthlyExpense: Math.max(0, Number(event.target.value) || 0) })} />
        </label>
        <label className="field" style={{ width: 150 }}>
          <span>Withdrawal rate %</span>
          <input type="number" min={2} max={6} step={0.25} value={fire.withdrawalRate} onChange={(event) => setFire({ withdrawalRate: Math.min(6, Math.max(2, Number(event.target.value) || 3.5)) })} />
        </label>
        <label className="field" style={{ width: 120 }}>
          <span>Inflation %</span>
          <input type="number" min={0} max={12} step={0.5} value={sim.inflation} onChange={(event) => setSim({ inflation: Math.min(12, Math.max(0, Number(event.target.value) || 0)) })} />
        </label>
      </div>
      {!fireResult ? (
        <p className="small mute">Enter what you spend in a month and Miradhana works out your FI number and when your plan reaches it.</p>
      ) : (
        <>
          <div className="figs" style={{ gridTemplateColumns: "repeat(2, minmax(0, 1fr))" }}>
            <Stat label="FI number (today's ₹)" value={inr(fireResult.fiToday)} sub={`${fire.withdrawalRate}% a year covers ${inr(fire.monthlyExpense)}/mo`} />
            <Stat label="Reached in" value={fireResult.year == null ? "Not within 50 yrs" : fireResult.year === 0 ? "Already there" : `${nowYear + fireResult.year}`} sub={fireResult.year == null ? "raise SIPs or step-ups in Plan" : `${fireResult.year} years, your SIPs with Plan's step-ups`} />
          </div>
          <p className="small mute">
            {Math.round(fireResult.progress * 100)}% of the way on money put in. The target grows with {sim.inflation}% inflation. SIPs step up as set in Plan ({plan.stepUp}% a year{Object.keys(plan.stepUps).length ? ", some funds their own" : ""}); returns come from Plan.
          </p>
        </>
      )}
    </section>
  );
}

function SipCheck({ data, failed }: { data: History | null; failed: boolean }) {
  const since = data?.snapshots?.[0]?.taken_at ?? null;
  const checks = data?.configured ? sipChecks(data.sips ?? [], data.investments ?? [], since) : null;
  return (
    <section className="panel" aria-labelledby="sipc-h">
      <div className="panel-head">
        <h2 id="sipc-h">SIP checks</h2>
        <span className="small mute">{checks ? `${checks.active} running` : ""}</span>
      </div>
      {failed ? (
        <p className="mute">Couldn&apos;t load SIP history.</p>
      ) : !data ? (
        <p className="mute">Loading…</p>
      ) : !checks ? (
        <p className="mute">SIP checks need the database, which isn&apos;t set up yet.</p>
      ) : !checks.ready ? (
        <p className="small mute">Checks start {checks.readyOn ? `on ${fmtDate(checks.readyOn)}` : "once Miradhana has a month of history"}: Miradhana needs a little over a month of instalments to spot a missed one.</p>
      ) : checks.missing.length === 0 ? (
        <p>
          <b>Every running SIP has an instalment in the last 35 days.</b>
        </p>
      ) : (
        <>
          <p style={{ marginTop: 0 }}>
            <b>
              {checks.missing.length} {checks.missing.length === 1 ? "SIP has" : "SIPs have"} no instalment for over 35 days
            </b>
          </p>
          <ul className="plain small">
            {checks.missing.map((missing) => (
              <li key={missing.fund_id}>
                {missing.fund} <span className="mute num">· {inr(missing.amount)}/mo · {missing.last ? `last seen ${fmtDate(parseISO(missing.last.slice(0, 10)))}` : "none seen yet"}</span>
              </li>
            ))}
          </ul>
          <p className="small mute">A failed mandate or a bank issue is the usual cause. Instalments only show up after Miradhana syncs with Kite, so open Miradhana at least weekly.</p>
        </>
      )}
    </section>
  );
}
