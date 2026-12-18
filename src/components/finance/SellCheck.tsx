"use client";

import { useMemo } from "react";
import { useFunds, useSettings } from "@/lib/store";
import { fmtDate, inr, inrFull, parseISO, signedInr } from "@/lib/format";
import { splitName } from "@/lib/fundInsights";
import { buildLots, sellCheck, type ExitLoadRule, type SellCheck as FundSellCheck } from "@/lib/planning";
import { TAX } from "@/lib/insights";
import type { FundOrders } from "@/lib/useFundOrders";
import { Stat } from "@/components/ui";

const COMMON_RULE: ExitLoadRule = { percent: 1, days: 365 };
const units = (amount: number) => amount.toLocaleString("en-IN", { maximumFractionDigits: 3 });
const day = (iso: string) => fmtDate(parseISO(iso));

/**
 * Insights → Before you sell: per fund, units still in the ELSS
 * lock-in, units under the exit load the person set, and what selling
 * everything that can be sold today would cost. Lots come from saved orders.
 */
export function SellCheck({ orders, failed }: { orders: FundOrders | null; failed: boolean }) {
  const funds = useFunds();
  const exitLoads = useSettings((state) => state.exitLoads);
  const setExitLoad = useSettings((state) => state.setExitLoad);
  const held = useMemo(() => funds.filter((fund) => fund.units > 0), [funds]);
  const checks = useMemo(() => {
    const lots = buildLots(orders?.orders ?? [], Object.fromEntries(held.map((fund) => [fund.id, fund.units])));
    const today = new Date();
    return held.map((fund) => sellCheck(fund, lots[fund.id], exitLoads[fund.id], today)).sort((left, right) => right.sellableValue + right.lockedValue - (left.sellableValue + left.lockedValue));
  }, [orders, held, exitLoads]);

  const totals = checks.reduce(
    (sum, check) => ({
      exitLoad: sum.exitLoad + check.exitLoadCost,
      locked: sum.locked + check.lockedValue,
      maybeLocked: sum.maybeLocked + check.maybeLockedValue,
      shortTerm: sum.shortTerm + check.shortTermGain,
      knownValue: sum.knownValue + check.lots.reduce((total, lot) => total + lot.value, 0),
      value: sum.value + check.lockedValue + check.maybeLockedValue + check.sellableValue,
    }),
    { exitLoad: 0, locked: 0, maybeLocked: 0, shortTerm: 0, knownValue: 0, value: 0 },
  );
  const nextUnlock = checks
    .map((check) => check.nextUnlock)
    .filter((unlock) => unlock != null)
    .sort((left, right) => left.date.localeCompare(right.date))[0];
  const knownShare = totals.value ? Math.round((totals.knownValue / totals.value) * 100) : 0;
  const unruledEquity = checks.filter((check) => !check.rule && !check.elss && funds.find((fund) => fund.id === check.id)?.category === "Equity").length;

  return (
    <section className="panel" aria-labelledby="sell-h">
      <div className="panel-head">
        <h2 id="sell-h">Before you sell</h2>
        <span className="small mute">exit load and ELSS lock-in</span>
      </div>
      {failed ? (
        <p className="mute">Couldn&apos;t load your fund orders. Try again in a moment.</p>
      ) : !orders ? (
        <p className="mute">Loading…</p>
      ) : orders.configured === false ? (
        <p className="mute">The sell check needs the database, which isn&apos;t set up yet.</p>
      ) : orders.error ? (
        <p className="notice bad">{orders.error}</p>
      ) : (
        <>
          <div className="figs" style={{ marginBottom: 12 }}>
            <Stat label="Exit load if you sold today" value={inrFull(totals.exitLoad)} sub={unruledEquity ? `${unruledEquity} equity ${unruledEquity === 1 ? "fund has" : "funds have"} no rule set` : "on everything that can be sold"} />
            <Stat label="Locked in ELSS" value={inrFull(totals.locked)} sub={[nextUnlock ? `next ${inr(nextUnlock.value)} frees up ${day(nextUnlock.date)}` : totals.locked ? "" : "nothing known to be locked", totals.maybeLocked ? `${inr(totals.maybeLocked)} more may be` : ""].filter(Boolean).join(" · ")} />
            <Stat label="Short-term gains" value={<span className={totals.shortTerm >= 0 ? "gain" : "loss"}>{signedInr(totals.shortTerm)}</span>} sub={`equity held ${TAX.longTermMonths} months or less, taxed ${TAX.stcgRate}%`} />
            <Stat label="Purchase dates known" value={`${knownShare}%`} sub="of the value, from saved orders" />
          </div>
          {knownShare < 100 && (
            <p className="small mute" style={{ marginTop: 0 }}>
              Units bought before Miradhana saved your orders have no known date: they count as sellable with no exit load, except ELSS units, which may still be locked (they are free 3 years after the earliest saved order at the latest). Import your Zerodha Console tradebook in History → SIPs by financial year to fill them in.
            </p>
          )}
          <ul className="sellcheck" aria-label="Funds">
            {checks.map((check) => (
              <FundRow key={check.id} check={check} onRule={(rule) => setExitLoad(check.id, rule)} />
            ))}
          </ul>
          <p className="small mute" style={{ marginBottom: 0 }}>
            Exit loads differ by fund and change over time: copy each fund&apos;s from its factsheet. A sale on the day the period ends (365 days after buying, for &quot;within 365 days&quot;) counts as outside it here; check the fund&apos;s exact wording. ELSS instalments are locked for {TAX.elssLockYears} years from their own purchase date. Values use today&apos;s NAV; tax is a guide, not advice.
          </p>
        </>
      )}
    </section>
  );
}

function FundRow({ check, onRule }: { check: FundSellCheck; onRule: (rule: ExitLoadRule | null) => void }) {
  const name = splitName(check.name).short;
  const ruleInput = (field: keyof ExitLoadRule, raw: string) => {
    const amount = Number(raw);
    const next = { ...(check.rule ?? COMMON_RULE), [field]: Number.isFinite(amount) ? Math.max(0, amount) : 0 };
    onRule(next.percent > 0 && next.days > 0 ? next : null);
  };
  return (
    <li className="sellcheck-row">
      <div className="spread" style={{ flexWrap: "wrap" }}>
        <span className="fund-name">
          {name}
          {check.elss && <span className="badge" style={{ marginLeft: 8 }}>ELSS</span>}
        </span>
        <span className="num">{inrFull(check.sellableValue + check.lockedValue + check.maybeLockedValue)}</span>
      </div>
      <div className="sellcheck-facts small">
        <span>
          Can sell <b className="num">{inrFull(check.sellableValue)}</b>
        </span>
        {check.lockedValue > 0 && (
          <span>
            Locked <b className="num">{inrFull(check.lockedValue)}</b>
            {check.nextUnlock && <span className="mute"> · next {inr(check.nextUnlock.value)} on {day(check.nextUnlock.date)}</span>}
          </span>
        )}
        {check.rule && (
          <span>
            Exit load <b className="num">{inrFull(check.exitLoadCost)}</b>
            <span className="mute">{check.exitLoadUnits > 0 && check.exitLoadFreeFrom ? ` · none from ${day(check.exitLoadFreeFrom)}` : " · no units under it"}</span>
          </span>
        )}
        {check.shortTermGain !== 0 && (
          <span>
            Short-term gains <b className={`num ${check.shortTermGain >= 0 ? "gain" : "loss"}`}>{signedInr(check.shortTermGain)}</b>
          </span>
        )}
        {check.maybeLockedUnits > 0 ? (
          <span className="mute">
            {units(check.maybeLockedUnits)} units ({inr(check.maybeLockedValue)}) with no known date may be locked
            {check.maybeLockedUntil ? `, until ${day(check.maybeLockedUntil)} at the latest` : ""}
          </span>
        ) : (
          check.unknownUnits > 0 && <span className="mute">{units(check.unknownUnits)} units with no known date</span>
        )}
      </div>
      {!check.elss && (
        <div className="row small sellcheck-rule">
          <span className="mute">Exit load</span>
          {check.rule ? (
            <>
              <label className="row" style={{ gap: 4 }}>
                <input className="cell-input" style={{ width: 64 }} type="number" min={0} max={5} step={0.25} inputMode="decimal" value={check.rule.percent} onChange={(event) => ruleInput("percent", event.target.value)} aria-label={`${name}: exit load %`} />%
              </label>
              <label className="row" style={{ gap: 4 }}>
                if sold within
                <input className="cell-input" style={{ width: 72 }} type="number" min={1} max={1825} step={1} inputMode="numeric" value={check.rule.days} onChange={(event) => ruleInput("days", event.target.value)} aria-label={`${name}: exit load days`} />
                days
              </label>
              <button type="button" className="btn ghost sm" onClick={() => onRule(null)}>
                No exit load
              </button>
            </>
          ) : (
            <>
              <span>none set</span>
              <button type="button" className="btn sm" onClick={() => onRule(COMMON_RULE)}>
                Set 1% within 1 year
              </button>
            </>
          )}
        </div>
      )}
      {check.lots.length > 0 && (
        <details className="sellcheck-lots">
          <summary className="small">Purchases still held ({check.lots.length})</summary>
          <div className="scroll">
            <table className="wide">
              <thead>
                <tr>
                  <th>Bought</th>
                  <th className="num">Units</th>
                  <th className="num">Put in</th>
                  <th className="num">Worth today</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {check.lots.map((lot) => (
                  <tr key={lot.id}>
                    <td>{day(lot.date)}</td>
                    <td className="num">{units(lot.units)}</td>
                    <td className="num">{inrFull(lot.cost)}</td>
                    <td className="num">{inrFull(lot.value)}</td>
                    <td className="small">
                      {lot.lockedUntil ? `Locked until ${day(lot.lockedUntil)}` : lot.exitLoadUntil ? `Exit load until ${day(lot.exitLoadUntil)}` : "Free to sell"}
                      <span className="mute"> · {lot.longTerm ? "long-term" : "short-term"}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      )}
    </li>
  );
}
