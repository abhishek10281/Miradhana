"use client";

import { Fragment, useEffect, useMemo, useState } from "react";
import { PURPOSES, useFunds, useSettings } from "@/lib/store";
import { categoryTotals } from "@/lib/sim";
import { inr, inrFull, signedInr, signedPct } from "@/lib/format";
import { FUND_SORTS, fundRows, fundSummary, sortRows, splitName, type FundRow, type FundSort } from "@/lib/fundInsights";
import { MIN_XIRR_DAYS, trackedReturn, type TrackedHolding } from "@/lib/insights";
import { CATEGORY_COLOR } from "@/lib/colors";
import { AllocationBar } from "@/components/viz";
import { useUndoable } from "@/lib/undo";
import { useFundOrders, type FundOrders } from "@/lib/useFundOrders";
import { brokerDefinition, brokerParts, brokersHeld, chosenBroker, filterByBroker, type BrokerId } from "@/lib/brokers";
import { BrokerPills } from "@/components/brokers/BrokerPills";
import { BrokerFilter } from "@/components/brokers/BrokerFilter";
import { FundDetail } from "./FundDetail";

const PURPOSE_COLORS = ["var(--d-equity)", "var(--d-debt)", "var(--d-gold)", "var(--d-stocks)", "var(--c-5)", "var(--c-6)", "var(--c-8)", "var(--c-7)"];

function PurposeSelect({ id, name }: { id: string; name: string }) {
  const value = useSettings((state) => state.fundPurpose[id] ?? "");
  const custom = useSettings((state) => state.customPurposes);
  const setPurpose = useSettings((state) => state.setPurpose);
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState("");
  const options = [...new Set([...PURPOSES, ...custom])];
  if (adding) {
    const done = (save: boolean) => {
      if (save && draft.trim()) setPurpose(id, draft);
      setAdding(false);
      setDraft("");
    };
    return (
      <input
        autoFocus
        value={draft}
        placeholder="New purpose"
        aria-label={`New purpose for ${name}`}
        onChange={(event) => setDraft(event.target.value)}
        onBlur={() => done(true)}
        onKeyDown={(event) => {
          if (event.key === "Enter") done(true);
          if (event.key === "Escape") done(false);
        }}
      />
    );
  }
  return (
    <select
      value={value}
      aria-label={`Purpose for ${name}`}
      onChange={(event) => (event.target.value === "__new" ? setAdding(true) : setPurpose(id, event.target.value))}
    >
      <option value="">Set purpose</option>
      {options.map((option) => (
        <option key={option}>{option}</option>
      ))}
      <option value="__new">+ Add purpose…</option>
    </select>
  );
}

function FundGroup({ title, rows, empty, orders }: { title: string; rows: FundRow[]; empty: string; orders: FundOrders | null }) {
  const setSip = useSettings((state) => state.setSip);
  const [openFund, setOpenFund] = useState<string | null>(null);
  const invested = rows.reduce((total, row) => total + row.fund.invested, 0);
  const current = rows.reduce((total, row) => total + row.fund.current, 0);
  const sip = rows.reduce((total, row) => total + row.fund.sip, 0);
  return (
    <details className="grp" open>
      <summary>
        <span className="grp-title">{title}</span>
        <span className="small mute num">
          {rows.length} {rows.length === 1 ? "fund" : "funds"} · {inr(invested)} put in · {inr(current)} today{sip ? ` · ${inr(sip)}/mo` : ""}
        </span>
      </summary>
      {rows.length ? (
        <div className="scroll">
          <table className="funds">
            <thead>
              <tr>
                <th>Fund</th>
                <th className="num">Put in</th>
                <th className="num">Value today</th>
                <th className="num">Gain</th>
                <th className="num">Share</th>
                <th className="num">NAV</th>
                <th className="num" title={`Annualised return since Miradhana started tracking; shows after ${MIN_XIRR_DAYS} days`}>XIRR</th>
                <th className="num" style={{ minWidth: 104 }}>Monthly SIP ₹</th>
                <th style={{ minWidth: 124 }}>Purpose</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(({ fund, gain, gainPct, share, xirr }) => {
                const nameParts = splitName(fund.name);
                const navMove = fund.avgNav ? ((fund.lastNav - fund.avgNav) / fund.avgNav) * 100 : 0;
                const open = openFund === fund.id;
                return (
                  <Fragment key={fund.id}>
                    <tr>
                      <td>
                        <span className="fund-name" title={fund.name}>
                          {nameParts.short}
                        </span>
                        <div className="fund-sub">
                          <i className="sw" style={{ background: CATEGORY_COLOR[fund.category] }} aria-hidden />
                          {fund.category === "Debt" ? "Debt & arbitrage" : fund.category}
                          {nameParts.plan && <> · {nameParts.plan}</>}
                          {fund.folio && <> · folio {fund.folio}</>}
                        </div>
                        <div style={{ marginTop: 4 }}>
                          <BrokerPills parts={brokerParts(fund)} />
                        </div>
                        {(fund.sipStatus === "paused" || fund.sipStepUp || fund.sipEstimated) && (
                          <div className="row" style={{ gap: 4, marginTop: 4 }}>
                            {fund.sipStatus === "paused" && <span className="badge" title={`Paused at ${inrFull(fund.sipPausedAmount ?? 0)}/mo`}>SIP paused</span>}
                            {fund.sipStepUp && <span className="badge link">step-up</span>}
                            {fund.sipEstimated && <span className="badge est">est.</span>}
                          </div>
                        )}
                        <button type="button" className="linkbtn small" style={{ marginTop: 4 }} aria-expanded={open} aria-controls={`fund-detail-${fund.id}`} onClick={() => setOpenFund(open ? null : fund.id)}>
                          {open ? "Hide NAV history" : "NAV history and returns"}
                        </button>
                      </td>
                      <td className="num" data-label="Put in">{inrFull(fund.invested)}</td>
                      <td className="num" data-label="Value today">{inrFull(fund.current)}</td>
                      <td className="num" data-label="Gain">
                        <span className={gain >= 0 ? "gain" : "loss"}>{signedInr(gain)}</span>
                        <div><span className={`delta ${gain >= 0 ? "gain" : "loss"}`}>{signedPct(gainPct)}</span></div>
                      </td>
                      <td className="num" data-label="Share">
                        {share.toFixed(1)}%
                        <div className="sharebar" aria-hidden>
                          <i style={{ width: `${Math.min(100, share)}%`, background: CATEGORY_COLOR[fund.category] }} />
                        </div>
                      </td>
                      <td className="num" data-label="NAV">
                        ₹{fund.lastNav.toLocaleString("en-IN", { maximumFractionDigits: 2 })}
                        <div className="small mute" title={`${fund.units.toLocaleString("en-IN", { maximumFractionDigits: 3 })} units at an average of ₹${fund.avgNav.toLocaleString("en-IN", { maximumFractionDigits: 2 })}`}>
                          avg ₹{fund.avgNav.toLocaleString("en-IN", { maximumFractionDigits: 2 })} ({signedPct(navMove, 1)})
                        </div>
                        <div className="small mute">{fund.units.toLocaleString("en-IN", { maximumFractionDigits: 3 })} units</div>
                      </td>
                      <td className="num" data-label="XIRR">{xirr == null ? <span className="mute">—</span> : signedPct(xirr * 100, 1)}</td>
                      <td className="num" data-label="Monthly SIP ₹">
                        <input
                          type="number"
                          inputMode="numeric"
                          min={0}
                          step={500}
                          value={fund.sip}
                          aria-label={`Monthly SIP for ${fund.name}`}
                          style={{ width: "100%", textAlign: "right" }}
                          onChange={(event) => setSip(fund.id, Number(event.target.value))}
                        />
                      </td>
                      <td data-label="Purpose">
                        <PurposeSelect id={fund.id} name={fund.name} />
                      </td>
                    </tr>
                    {open && (
                      <tr id={`fund-detail-${fund.id}`}>
                        <td colSpan={9} style={{ whiteSpace: "normal" }}>
                          <FundDetail fund={fund} orders={orders} />
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}
            </tbody>
            <tfoot>
              <tr className="tot">
                <td>Total</td>
                <td className="num" data-label="Put in">{inrFull(invested)}</td>
                <td className="num" data-label="Value today">{inrFull(current)}</td>
                <td className="num" data-label="Gain">
                  <span className={current - invested >= 0 ? "gain" : "loss"}>{signedInr(current - invested)}</span>
                </td>
                <td colSpan={3} />
                <td className="num" data-label="Monthly SIPs">{inrFull(sip)}/mo</td>
                <td />
              </tr>
            </tfoot>
          </table>
        </div>
      ) : (
        <p className="small mute" style={{ padding: "0 16px 16px", margin: 0 }}>{empty}</p>
      )}
    </details>
  );
}

/** Returns since tracking for each fund, from /api/finance/returns. */
function useTrackedFunds() {
  const [data, setData] = useState<{ since: string | null; holdings: TrackedHolding[] } | null>(null);
  useEffect(() => {
    let live = true;
    fetch("/api/finance/returns", { cache: "no-store" })
      .then((response) => (response.ok ? response.json() : null))
      .then((response) => live && response?.holdings && setData({ since: response.since, holdings: (response.holdings as TrackedHolding[]).filter((holding) => holding.kind === "mf") }))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, []);
  return data;
}

/**
 * Overview → Mutual funds: every fund in detail (sortable), each
 * with a detail row for its NAV history, trailing returns and XIRR from day
 * one (FundDetail), and the split by purpose. Totals are in the Overview cards; returns since tracking
 * and the split by fund type (with targets) are in Insights.
 */
export function Holdings() {
  const allFunds = useFunds();
  const fundBrokers = useMemo(() => brokersHeld(allFunds), [allFunds]);
  const [brokerChoice, setBrokerChoice] = useState<BrokerId | "all">("all");
  const broker = chosenBroker(brokerChoice, fundBrokers);
  const funds = useMemo(() => filterByBroker(allFunds, broker), [allFunds, broker]);
  const monthlySip = funds.reduce((total, fund) => total + fund.sip, 0);
  const resetSips = useSettings((state) => state.resetSips);
  const undoable = useUndoable();
  const tracked = useTrackedFunds();
  const fundOrders = useFundOrders();
  const [sort, setSort] = useState<FundSort>("value");
  const totals = categoryTotals(funds);
  const invested = totals.Equity.invested + totals.Debt.invested + totals.Gold.invested;

  const valueNow = useMemo(() => Object.fromEntries(funds.map((fund) => [`mf:${fund.id}`, fund.current])), [funds]);
  const xirrById = useMemo(() => {
    const xirrByFund: Record<string, number | null> = {};
    for (const trackedHolding of tracked?.holdings ?? []) xirrByFund[trackedHolding.id] = trackedReturn(trackedHolding, valueNow[`mf:${trackedHolding.id}`] ?? 0).xirr;
    return xirrByFund;
  }, [tracked, valueNow]);
  const rows = useMemo(() => sortRows(fundRows(funds, xirrById), sort), [funds, xirrById, sort]);
  const sum = fundSummary(rows);
  const running = rows.filter((row) => row.fund.sip > 0);
  const held = rows.filter((row) => row.fund.sip <= 0);

  const purposeOf = useSettings((state) => state.fundPurpose);
  const sums = new Map<string, number>();
  for (const projectedFund of allFunds) {
    const purpose = purposeOf[projectedFund.id] || "No purpose yet";
    sums.set(purpose, (sums.get(purpose) ?? 0) + projectedFund.invested);
  }
  const unassigned = allFunds.filter((fund) => !purposeOf[fund.id]).length;
  const byPurpose = [...sums.entries()]
    .sort((left, right) => (left[0] === "No purpose yet" ? 1 : right[0] === "No purpose yet" ? -1 : right[1] - left[1]))
    .map(([key, value], index) => ({ key, label: key, value, color: key === "No purpose yet" ? "var(--d-invested)" : PURPOSE_COLORS[index % PURPOSE_COLORS.length] }));

  return (
    <>
      <section className="panel section" aria-labelledby="funds-h" style={{ marginBottom: 16 }}>
        <div className="panel-head">
          <h2 id="funds-h">Mutual funds</h2>
          <span className="small mute">{sum.count} funds · {sum.running} with a running SIP</span>
        </div>
        {sum.best && (
          <p className="small fund-highlights">
            <span>
              Best: <b>{splitName(sum.best.fund.name).short}</b> <span className="gain">{signedPct(sum.best.gainPct)}</span>
            </span>
            {sum.worst && (
              <span>
                Weakest: <b>{splitName(sum.worst.fund.name).short}</b> <span className={sum.worst.gainPct >= 0 ? "gain" : "loss"}>{signedPct(sum.worst.gainPct)}</span>
              </span>
            )}
            {sum.biggest && (
              <span>
                Largest: <b>{splitName(sum.biggest.fund.name).short}</b> {sum.biggest.share.toFixed(0)}% of funds
              </span>
            )}
          </p>
        )}
      </section>

      <BrokerFilter brokers={fundBrokers} value={broker} onChange={setBrokerChoice} />
      <div className="spread" style={{ alignItems: "end", flexWrap: "wrap", gap: 8, margin: "0 0 12px" }}>
        <p className="small mute" style={{ margin: 0, maxWidth: "70ch" }}>
          SIPs come from your data source (Kite, a CSV import or the demo); paused SIPs count as ₹0. Change an amount to try a different plan; your edits stay until you reset them.
        </p>
        <label className="field" style={{ width: 180 }}>
          <span>Sort by</span>
          <select value={sort} onChange={(event) => setSort(event.target.value as FundSort)}>
            {FUND_SORTS.map((option) => (
              <option key={option.id} value={option.id}>
                {option.label}
              </option>
            ))}
          </select>
        </label>
      </div>
      <FundGroup title="Running SIPs" rows={running} empty="No running SIPs. Give a fund a monthly SIP to move it here." orders={fundOrders.data} />
      <FundGroup title="Already in portfolio · no SIP" rows={held} empty="Every fund has a running SIP." orders={fundOrders.data} />
      <div className="grand">
        <span>{broker === "all" ? `All ${funds.length} funds` : `${funds.length} ${funds.length === 1 ? "fund" : "funds"} at ${brokerDefinition(broker).label}`}</span>
        <span className="num">
          {inrFull(invested)} put in · {inrFull(sum.current)} today · {inrFull(monthlySip)}/mo
        </span>
      </div>
      <button className="btn ghost" onClick={() => undoable("SIPs reset to the Kite values", resetSips)} style={{ marginTop: 8 }}>
        Reset SIPs to saved values
      </button>

      <div className="section">
        <section className="panel" aria-labelledby="bypurpose-h">
          <div className="panel-head">
            <h2 id="bypurpose-h">By purpose</h2>
            <span className="small mute">{unassigned ? `${unassigned} without a purpose` : "every fund has a purpose"}</span>
          </div>
          <AllocationBar label="Mutual funds by purpose" parts={byPurpose} />
        </section>
      </div>
    </>
  );
}
