"use client";

import { useMemo, useState } from "react";
import { useFunds, useSettings } from "@/lib/store";
import { fmtDate, inr, inrFull, parseISO, signedInr } from "@/lib/format";
import { splitName } from "@/lib/fundInsights";
import { TAX, fyOf, isElss } from "@/lib/insights";
import { buildLots, type FundLots } from "@/lib/planning";
import { monthsFundLasts, monthsUnitsLast, planSchedule, planTax, recordsByPlan, upcomingInstalments, type MfPlan, type PlanRecord } from "@/lib/mfWithdrawals";
import { sendJson, useMfPlans } from "@/lib/useMfPlans";
import type { FundOrders } from "@/lib/useFundOrders";
import type { Category, Fund } from "@/lib/types";
import { effectiveReturns } from "@/lib/sim";
import { PlanForm } from "./PlanForm";
import { RecordTransactions } from "./RecordTransactions";
import { RecordedTransactions } from "./RecordedTransactions";

const units = (amount: number) => amount.toLocaleString("en-IN", { maximumFractionDigits: 3 });
const day = (iso: string) => fmtDate(parseISO(iso));
const ordinal = (dayOfMonth: number) => `${dayOfMonth}${dayOfMonth % 10 === 1 && dayOfMonth !== 11 ? "st" : dayOfMonth % 10 === 2 && dayOfMonth !== 12 ? "nd" : dayOfMonth % 10 === 3 && dayOfMonth !== 13 ? "rd" : "th"}`;
/** Instalments checked for the lock-in and tax: a year ahead. */
const INSTALMENTS_CHECKED = 12;
/** Instalments listed in a plan's table. */
const INSTALMENTS_LISTED = 6;

/**
 * Insights → Withdrawals and transfers (SWP/STP): each plan with its
 * next date, how long the fund lasts at that amount (from the money put in, at
 * the return set in Plan), for ELSS funds the units free on
 * each instalment and a warning when one would need locked units, the tax the
 * instalments book this year, and redemptions and switches recorded from Coin.
 */
export function Withdrawals({ orders }: { orders: FundOrders | null }) {
  const funds = useFunds();
  const { data, failed, reload } = useMfPlans();
  const [adding, setAdding] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const lots = useMemo(() => buildLots(orders?.orders ?? [], Object.fromEntries(funds.filter((fund) => fund.units > 0).map((fund) => [fund.id, fund.units]))), [orders, funds]);
  const records = useMemo(() => recordsByPlan(data?.transactions ?? []), [data]);
  const ready = Boolean(data && data.configured && !data.needsMigration && !data.error);

  const change = async (request: Promise<{ error?: string }>) => {
    const result = await request;
    setProblem(result.error ?? null);
    reload();
  };

  return (
    <section className="panel" aria-labelledby="swp-h">
      <div className="panel-head">
        <h2 id="swp-h">Withdrawals and transfers (SWP/STP)</h2>
        {ready && !adding && (
          <button type="button" className="btn sm" onClick={() => setAdding(true)} disabled={!funds.length}>
            Add a plan
          </button>
        )}
      </div>
      {failed ? (
        <p className="mute">Couldn&apos;t load your plans. Try again in a moment.</p>
      ) : !data ? (
        <p className="mute">Loading…</p>
      ) : !data.configured ? (
        <p className="mute">Plans need the database, which isn&apos;t set up yet.</p>
      ) : data.needsMigration ? (
        <p className="notice">
          SWP and STP plans need migration <code>{data.needsMigration}</code>. Run <code>npm run db:migrate</code> (or paste the file into the Supabase SQL editor), then reload.
        </p>
      ) : data.error ? (
        <p className="notice bad">{data.error}</p>
      ) : (
        <>
          {adding && (
            <PlanForm
              funds={funds.filter((fund) => fund.units > 0)}
              onCancel={() => setAdding(false)}
              onSaved={() => {
                setAdding(false);
                reload();
              }}
            />
          )}
          {problem && <p className="field-error">{problem}</p>}
          {data.plans.length === 0 && !adding ? (
            <div className="empty">
              <strong>No plans yet</strong>Add an SWP (a monthly withdrawal) or an STP (a monthly transfer between funds) to see its dates, how long the fund lasts and, for ELSS, which instalments the lock-in would block.
            </div>
          ) : (
            <ul className="sellcheck" aria-label="Plans">
              {data.plans.map((plan) => (
                <PlanRow
                  key={plan.id}
                  plan={plan}
                  fund={funds.find((fund) => fund.id === plan.from_fund_id)}
                  toFund={funds.find((fund) => fund.id === plan.to_fund_id)}
                  fundLots={lots[plan.from_fund_id]}
                  record={records[plan.id]}
                  onToggle={() => change(sendJson("/api/finance/mf-plans", "POST", { ...plan, status: plan.status === "active" ? "paused" : "active" }))}
                  onDelete={() => change(sendJson(`/api/finance/mf-plans?id=${encodeURIComponent(plan.id)}`, "DELETE"))}
                />
              ))}
            </ul>
          )}

          <h3 style={{ margin: "20px 0 8px" }}>Recorded redemptions and switches</h3>
          <RecordedTransactions
            transactions={data.transactions}
            plans={data.plans}
            limit={10}
            onDelete={(transaction) => change(sendJson(`/api/finance/plan-transactions?order_id=${encodeURIComponent(transaction.order_id)}&kind=${transaction.kind}`, "DELETE"))}
          />
          <RecordTransactions funds={funds} onSaved={reload} />
          <p className="small mute" style={{ marginBottom: 0 }}>
            To record from Coin, open Coin → Mutual funds → Orders in your browser and ask a Claude session to read the page and send the redemptions and switches to Miradhana with your Kite sync token (Settings). It only reads the page; recording the same orders again adds nothing. How long a fund lasts starts from the money you put in, not today&apos;s value. Lock-in and tax use today&apos;s NAV and count only units you hold now (future SIPs aren&apos;t counted). A guide, not tax advice.
          </p>
        </>
      )}
    </section>
  );
}

/** How long the plan's fund lasts, in words. */
function runwayText(plan: MfPlan, fund: Fund, annualReturn: number): string {
  if (plan.units) {
    const runway = monthsUnitsLast(fund.units, plan.units);
    return runway.months == null ? "Units last over 100 years" : `${units(fund.units)} units held last ${runway.months} ${runway.months === 1 ? "month" : "months"}`;
  }
  const runway = monthsFundLasts(fund.invested, plan.amount ?? 0, annualReturn);
  if (runway.months == null) return `${inr(fund.invested)} put in lasts beyond 100 years at ${annualReturn}% a year`;
  const first = upcomingInstalments(plan, new Date(), 1)[0];
  const until = first ? parseISO(first) : new Date();
  const lastMonth = new Date(until.getFullYear(), until.getMonth() + Math.max(0, runway.months - 1), 1);
  return `${inr(fund.invested)} put in lasts ${runway.months} ${runway.months === 1 ? "month" : "months"}${runway.months ? ` (to ${lastMonth.toLocaleDateString("en-IN", { month: "short", year: "numeric" })})` : ""} at ${annualReturn}% a year`;
}

/** One plan: what it does, its next date, how long it lasts, lock-in and tax, and what's been recorded. */
function PlanRow({ plan, fund, toFund, fundLots, record, onToggle, onDelete }: { plan: MfPlan; fund: Fund | undefined; toFund: Fund | undefined; fundLots: FundLots | undefined; record: PlanRecord | undefined; onToggle: () => void; onDelete: () => void }) {
  const sim = useSettings((state) => state.sim);
  const returns = useMemo(() => effectiveReturns(sim), [sim]);
  const booked = useSettings((state) => state.bookedGains[fyOf()] ?? 0);
  const fromName = splitName(fund?.name ?? plan.from_fund ?? plan.from_fund_id).short;
  const toName = splitName(toFund?.name ?? plan.to_fund ?? plan.to_fund_id ?? "").short;
  const elss = isElss(fund?.name ?? plan.from_fund ?? "");
  const schedule = useMemo(() => (fund && fund.units > 0 ? planSchedule(plan, fund, elss, fundLots, new Date(), INSTALMENTS_CHECKED) : null), [plan, fund, elss, fundLots]);
  const tax = schedule && fund?.category === "Equity" ? planTax(schedule.instalments, booked) : null;
  const next = upcomingInstalments(plan, new Date(), 1)[0];
  const annualReturn = returns[(fund?.category ?? "Equity") as Category] ?? 0;
  const howMuch = plan.units ? `${units(plan.units)} units` : inrFull(plan.amount ?? 0);
  const problem = schedule?.firstProblem;

  return (
    <li className="sellcheck-row">
      <div className="spread" style={{ flexWrap: "wrap" }}>
        <span className="fund-name">
          <span className="badge" style={{ marginRight: 8 }}>
            {plan.kind.toUpperCase()}
          </span>
          {howMuch} a month from {fromName}
          {plan.kind === "stp" && ` to ${toName}`}
          {elss && <span className="badge" style={{ marginLeft: 8 }}>ELSS</span>}
        </span>
        <span className="small mute">{plan.status === "paused" ? "Paused" : next ? `Next ${day(next)}` : "Ended"}</span>
      </div>
      <div className="sellcheck-facts small">
        <span>
          On the {ordinal(plan.day_of_month)} · from {day(plan.starts_on)}
          {plan.ends_on ? ` to ${day(plan.ends_on)}` : ""}
        </span>
        {fund ? <span>{runwayText(plan, fund, annualReturn)}</span> : <span className="mute">This fund isn&apos;t in your holdings now.</span>}
        {record && (
          <span>
            Recorded <b className="num">{record.count}</b> for <b className="num">{inrFull(record.total)}</b>
            {record.last && <span className="mute"> · last {day(record.last.traded_on)}</span>}
          </span>
        )}
      </div>

      {schedule && elss && (
        <div className="small" style={{ marginTop: 8 }}>
          <p style={{ margin: "0 0 6px" }}>
            Free to sell today: <b className="num">{units(schedule.unlockedToday)} units</b> ({inr(schedule.unlockedToday * schedule.nav)})
            {schedule.lockedToday > 0 && <span className="mute"> · {units(schedule.lockedToday)} still locked</span>}
            {schedule.maybeLockedToday > 0 && <span className="mute"> · {units(schedule.maybeLockedToday)} with no known date may be</span>}
          </p>
          {problem && (
            <p className="notice bad" style={{ margin: "0 0 6px" }}>
              {problem.missingUnits > 0 && problem.lockedNeeded === 0 && problem.maybeLockedNeeded === 0
                ? `The ${day(problem.date)} instalment needs ${units(problem.missingUnits)} more units than you hold.`
                : `The ${day(problem.date)} instalment would need ${units(problem.lockedNeeded + problem.maybeLockedNeeded)} units that ${problem.lockedNeeded > 0 ? "are still in the 3-year lock-in" : "may still be locked (no known purchase date)"}: the AMC rejects a redemption that touches locked units.`}
            </p>
          )}
          <details className="sellcheck-lots">
            <summary className="small">Next {Math.min(INSTALMENTS_LISTED, schedule.instalments.length)} instalments</summary>
            <div className="scroll">
              <table className="wide">
                <thead>
                  <tr>
                    <th>Date</th>
                    <th className="num">Units needed</th>
                    <th className="num">Free that day</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {schedule.instalments.slice(0, INSTALMENTS_LISTED).map((check) => (
                    <tr key={check.date}>
                      <td>{day(check.date)}</td>
                      <td className="num">{units(check.unitsNeeded)}</td>
                      <td className="num">{units(check.unlockedBefore)}</td>
                      <td className="small">{check.lockedNeeded > 0 ? <span className="warn">needs locked units</span> : check.maybeLockedNeeded > 0 ? <span className="warn">may need locked units</span> : check.missingUnits > 0 ? <span className="warn">not enough units</span> : "OK"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        </div>
      )}

      {tax && tax.instalments > 0 && (
        <p className="small" style={{ margin: "8px 0 0" }}>
          FY {tax.fy}: {tax.instalments} more {tax.instalments === 1 ? "instalment books" : "instalments book"} <span className={tax.longTermGain >= 0 ? "gain" : "loss"}>{signedInr(tax.longTermGain)}</span> long-term
          {tax.shortTermGain !== 0 && (
            <>
              {" "}and <span className={tax.shortTermGain >= 0 ? "gain" : "loss"}>{signedInr(tax.shortTermGain)}</span> short-term
            </>
          )}{" "}
          gains: about <b>{inrFull(tax.longTermTax + tax.shortTermTax)}</b> tax
          <span className="mute">
            {" "}
            ({TAX.ltcgRate}% over the {inr(tax.exemptionLeft)} of {inr(TAX.ltcgExemption)} still tax-free this year{tax.shortTermGain > 0 ? `; ${TAX.stcgRate}% short-term` : ""}).
          </span>
        </p>
      )}
      {fund && fund.category !== "Equity" && <p className="small mute" style={{ margin: "8px 0 0" }}>Gains on debt funds bought after March 2023 are taxed at your slab rate; not estimated here.</p>}

      <div className="row" style={{ gap: 8, marginTop: 8 }}>
        <button type="button" className="btn ghost sm" onClick={onToggle}>
          {plan.status === "active" ? "Pause" : "Resume"}
        </button>
        <button type="button" className="btn ghost sm" onClick={onDelete}>
          Remove
        </button>
      </div>
    </li>
  );
}
