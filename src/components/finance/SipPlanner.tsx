"use client";

import { useMemo, useState } from "react";
import { useFunds, useSettings } from "@/lib/store";
import { inr, inrCompact, inrFull, newId } from "@/lib/format";
import { categoryTotals, effectiveReturns, THRESHOLDS } from "@/lib/sim";
import { contributionWarnings, firstCrossings, growWithReturns, normalizeSipPlan, planSips, runPlan, whenWorthReaches, type SavedPlan, type SipPhase } from "@/lib/sipPlan";
import type { GoalInputs } from "@/lib/goalSimulator";
import { useUndoable } from "@/lib/undo";
import { SipStepUps } from "./SipStepUps";
import { PlanRoadAhead } from "./PlanRoadAhead";
import { PlanSnapshot } from "./PlanSnapshot";
import { GoalReverse } from "./GoalReverse";
import { GoalReach } from "./GoalReach";
import { SavedPlans, type PlanOutcome } from "./SavedPlans";

const monthLabel = (date: Date, long = false) => date.toLocaleDateString("en-IN", { month: "short", year: long ? "numeric" : "2-digit" });
/** Rows of the month-by-month table shown before "Show all". */
const TABLE_ROWS = 30;
/** Return used when the setting is rates by fund type and one rate is needed (the slider). */
const DEFAULT_SINGLE_RETURN = 10;
/** Years the road ahead looks forward. */
const ROAD_YEARS = 20;

/**
 * Plan, in order of priority: the portfolio snapshot (what you
 * actually have, where every projection starts), the goal simulator with two
 * questions ("What SIP do I need?" and "Can my SIP get me there?") and its
 * answer, the chart of the simulation behind that answer, Fine-tune (changes,
 * per-fund step-ups, the month-by-month table, unusual-contribution warnings;
 * both questions and the chart use it), saved plans to compare scenarios, and
 * the road ahead over 20 years.
 * Every projection starts from the money put in (Kite's figure) and adds
 * returns monthly; the monthly SIP comes from Kite and can be tried at
 * another amount in the second question (never saved).
 */
export function SipPlanner() {
  const funds = useFunds();
  const savedPlan = useSettings((state) => state.sipPlan);
  const plan = useMemo(() => normalizeSipPlan(savedPlan), [savedPlan]);
  const set = useSettings((state) => state.setSipPlan);
  const sim = useSettings((state) => state.sim);
  const setSim = useSettings((state) => state.setSim);
  const undoable = useUndoable();
  const kiteSip = funds.reduce((total, fund) => total + fund.sip, 0);
  const kiteInvested = funds.reduce((total, fund) => total + fund.invested, 0);
  const [typedSip, setTypedSip] = useState<number | null>(null);
  const monthlySip = typedSip ?? kiteSip;
  const [mode, setMode] = useState<"need" | "reach">("need");
  const sipOverrides = useSettings((state) => state.sipOverrides);
  const returns = useMemo(() => effectiveReturns(sim), [sim]);
  const singleRate = sim.singleReturn ?? DEFAULT_SINGLE_RETURN;
  const [showAllRows, setShowAllRows] = useState(false);

  const fundSips = useMemo(() => funds.map((fund) => ({ id: fund.id, sip: fund.sip })), [funds]);
  const result = useMemo(() => runPlan(plan, { invested: kiteInvested, monthlySip, fundSips }), [plan, kiteInvested, monthlySip, fundSips]);
  const split = useMemo(() => {
    const totals = categoryTotals(funds);
    return {
      invested: { Equity: totals.Equity.invested, Debt: totals.Debt.invested, Gold: totals.Gold.invested },
      sips: { Equity: totals.Equity.sip, Debt: totals.Debt.sip, Gold: totals.Gold.sip },
    };
  }, [funds]);
  const kiteValue = funds.reduce((total, fund) => total + fund.current, 0);
  const warnings = useMemo(() => contributionWarnings(plan, result.base), [plan, result.base]);
  const sources = useMemo(
    () => ({
      fromKite: funds.filter((fund) => fund.sip > 0 && sipOverrides[fund.id] == null).length,
      typedIn: funds.filter((fund) => sipOverrides[fund.id] != null && fund.sip > 0).length,
    }),
    [funds, sipOverrides],
  );
  const fineTuneInUse = plan.phases.length > 0 || Object.keys(plan.overrides).length > 0 || funds.some((fund) => fund.sip > 0 && plan.stepUps[fund.id] != null);

  /** The plan's SIP each month for a given monthly SIP: yearly and per-fund step-ups plus Fine-tune changes, shared by both questions. */
  const planSchedule = useMemo(
    () => (count: number, candidateSip: number) => planSips(plan, { invested: kiteInvested, monthlySip: candidateSip, fundSips }, count).map((month) => month.sip),
    [plan, kiteInvested, fundSips],
  );
  /** "What SIP do I need?": starts from money put in, today's (Kite's) SIP as context; the SIP is the answer. */
  const needBase = useMemo<Omit<GoalInputs, "target" | "targetMonth" | "sipStartMonth" | "lumpSum">>(
    () => ({ startByCategory: split.invested, investedSoFar: kiteInvested, sipShareByCategory: split.sips, returns, compounding: "monthly", existingSip: kiteSip, stepUp: plan.stepUp, sipSchedule: planSchedule }),
    [split, kiteInvested, returns, kiteSip, plan.stepUp, planSchedule],
  );
  /** "Can my SIP get me there?": the plan's own SIP schedule (Fine-tune and step-ups) at the slider's rate. */
  const reachBase = useMemo<Omit<GoalInputs, "target" | "targetMonth">>(
    () => ({
      startByCategory: split.invested,
      investedSoFar: kiteInvested,
      sipShareByCategory: split.sips,
      returns,
      compounding: "monthly",
      existingSip: monthlySip,
      stepUp: plan.stepUp,
      sipStartMonth: 1,
      lumpSum: 0,
      sipSchedule: planSchedule,
    }),
    [split, kiteInvested, returns, monthlySip, plan.stepUp, planSchedule],
  );

  /** What a saved plan comes to with today's Kite figures. */
  const outcomeOf = (saved: Pick<SavedPlan, "plan" | "monthlySip" | "singleReturn" | "returns">): PlanOutcome => {
    const savedSip = saved.monthlySip ?? kiteSip;
    const savedReturns = effectiveReturns({ returns: saved.returns, singleReturn: saved.singleReturn });
    const planStart = { invested: kiteInvested, monthlySip: savedSip, fundSips };
    return {
      monthlySip: savedSip,
      worthMonths: whenWorthReaches(saved.plan, planStart, split.invested, split.sips, savedReturns).targetMonth,
      putInMonths: runPlan(saved.plan, planStart).targetMonth,
      worthIn20: growWithReturns(planSips(saved.plan, planStart, ROAD_YEARS * 12), split.invested, split.sips, savedReturns, "monthly").at(-1) ?? 0,
    };
  };
  const openSaved = (saved: SavedPlan) => {
    set(saved.plan);
    setTypedSip(saved.monthlySip);
    setSim({ singleReturn: saved.singleReturn, returns: saved.returns });
  };
  const road = useMemo(() => {
    const worthAhead = growWithReturns(planSips(plan, { invested: kiteInvested, monthlySip, fundSips }, ROAD_YEARS * 12), split.invested, split.sips, returns, "monthly");
    return { crossings: firstCrossings(worthAhead, THRESHOLDS), worthAtEnd: worthAhead.at(-1) ?? kiteInvested };
  }, [plan, kiteInvested, monthlySip, fundSips, split, returns]);

  const setPhase = (id: string, changes: Partial<SipPhase>) => set({ phases: plan.phases.map((phase) => (phase.id === id ? { ...phase, ...changes } : phase)) });
  const addPhase = () => set({ phases: [...plan.phases, { id: newId(), amount: plan.phases.at(-1)?.amount ?? Math.max(10000, Math.round((result.base * 1.5) / 5000) * 5000), months: 12 }] });
  const setOverride = (monthIndex: number, amount: number | null) => {
    const overrides = { ...plan.overrides };
    if (amount == null) delete overrides[monthIndex];
    else overrides[monthIndex] = amount;
    set({ overrides });
  };

  const rows = showAllRows ? result.months : result.months.slice(0, TABLE_ROWS);
  const targetHitIndex = result.targetMonth ? result.targetMonth - 1 : -1;
  const targetText = plan.target ? inrCompact(plan.target) : "my target";

  /** Top of the question card, shared by both questions: where projections start, the heading and the question switch. */
  const questionHeader = (
    <>
      <p className="small mute plan-start-line">
        Starting from {inrFull(kiteInvested)} put in mutual funds · today&apos;s SIP {inrFull(kiteSip)}
        {warnings.length > 0 && <span className="warn"> · {warnings.length} unusual {warnings.length === 1 ? "contribution" : "contributions"}: see Fine-tune</span>}
      </p>
      <div className="panel-head">
        <h2 id="sp-h">{mode === "need" ? `What SIP do I need for ${targetText}?` : `Can my SIP get me to ${targetText}?`}</h2>
        <div className="seg" role="group" aria-label="Question">
          <button type="button" aria-pressed={mode === "need"} onClick={() => setMode("need")}>
            What SIP do I need?
          </button>
          <button type="button" aria-pressed={mode === "reach"} onClick={() => setMode("reach")}>
            Can my SIP get me there?
          </button>
        </div>
      </div>
      <p className="small mute" style={{ margin: "0 0 12px" }}>
        Proposed: change anything below to try it; nothing here changes your actual SIPs.
      </p>
    </>
  );
  /** Bottom of the question card: how the numbers are worked out. */
  const method = (
      <details className="plan-method">
        <summary className="small">How this is worked out</summary>
        <ul className="small mute">
          <li>Starts from the {inrFull(kiteInvested)} you&apos;ve put in (gains so far left out: you control what you put in, not the market), split by fund type.</li>
          <li>Returns are added every month at the monthly rate equal to the yearly one; each SIP joins at the end of its month and earns from the next.</li>
          <li>Each month&apos;s SIP is split across equity, debt and gold like today&apos;s SIPs, and steps up every 12 months (each fund at its own rate where Fine-tune sets one). Changes and single months from Fine-tune replace it for those months, in both questions, the chart, saved plans and the road ahead.</li>
          <li>&quot;What SIP do I need?&quot; searches for the smallest monthly SIP, to the rupee, that reaches the target by the date. &quot;Return needed&quot; searches for the smallest yearly return, to 0.1%, that gets your SIP there by the date. Both use the same projection the chart draws, so the answers and the chart always agree.</li>
          <li>The same return setting drives the FI year in Insights and SWP. These are projections at a fixed rate, not advice; real returns vary from year to year.</li>
        </ul>
      </details>
  );

  return (
    <>
      <PlanSnapshot invested={kiteInvested} value={kiteValue} sipTotal={kiteSip} sources={sources} />

      {mode === "need" ? (
        <GoalReverse plan={plan} setPlan={set} base={needBase} returnSetting={{ singleReturn: sim.singleReturn, returns: sim.returns }} setReturnSetting={setSim} fineTuneInUse={fineTuneInUse} header={questionHeader} footer={method} />
      ) : (
        <GoalReach plan={plan} setPlan={set} base={reachBase} kiteSip={kiteSip} monthlySip={monthlySip} setTypedSip={setTypedSip} ratePercent={singleRate} setRatePercent={(ratePercent) => setSim({ singleReturn: ratePercent })} fineTuneInUse={fineTuneInUse} header={questionHeader} footer={method} />
      )}

      <details className="grp section plan-finetune">
        <summary>
          <span className="grp-title">Fine-tune</span>
          <span className="small mute">changes to your SIP, step-up per fund, month by month</span>
        </summary>
        <div className="plan-finetune-body">
          {warnings.length > 0 && (
            <section aria-labelledby="plan-warnings-h" className="notice warn-box">
              <h3 id="plan-warnings-h">Worth a second look</h3>
              <ul className="small">
                {warnings.map((warning) => (
                  <li key={warning}>{warning}</li>
                ))}
              </ul>
            </section>
          )}
          <section aria-labelledby="ph-h">
            <h3 id="ph-h">Changes to your SIP</h3>
            {plan.phases.length === 0 ? (
              <p className="small mute" style={{ marginTop: 0 }}>
                No changes: the plan stays at {inr(result.base)}/mo plus step-ups. Add one, e.g. ₹1,50,000 a month for 12 months.
              </p>
            ) : (
              <ol className="phases">
                {plan.phases.map((phase, index) => {
                  const from = plan.phases.slice(0, index).reduce((total, earlier) => total + Math.max(0, Math.round(earlier.months)), 0) + 1;
                  const fromDate = new Date(new Date().getFullYear(), new Date().getMonth() + from, 1);
                  const toDate = new Date(fromDate.getFullYear(), fromDate.getMonth() + Math.max(1, phase.months) - 1, 1);
                  return (
                    <li key={phase.id} className="phase">
                      <span className="small mute phase-n">{index === 0 ? "First" : "Then"}</span>
                      <label className="field" style={{ width: 160 }}>
                        <span>SIP a month ₹</span>
                        <input aria-label={`Change ${index + 1}: SIP a month`} type="number" min={0} step={1000} inputMode="numeric" value={phase.amount} onChange={(event) => setPhase(phase.id, { amount: Math.max(0, Number(event.target.value)) })} />
                      </label>
                      <label className="field" style={{ width: 110 }}>
                        <span>for months</span>
                        <input aria-label={`Change ${index + 1}: months`} type="number" min={1} max={600} step={1} inputMode="numeric" value={phase.months} onChange={(event) => setPhase(phase.id, { months: Math.min(600, Math.max(1, Math.round(Number(event.target.value)) || 1)) })} />
                      </label>
                      <span className="small mute phase-when">
                        {monthLabel(fromDate, true)} – {monthLabel(toDate, true)}
                      </span>
                      <button type="button" className="btn ghost sm" onClick={() => undoable("Change removed", () => set({ phases: plan.phases.filter((other) => other.id !== phase.id) }))} aria-label={`Remove change ${index + 1}`}>
                        Remove
                      </button>
                    </li>
                  );
                })}
              </ol>
            )}
            <div className="row" style={{ gap: 12, alignItems: "center", marginTop: 8 }}>
              <button type="button" className="btn" onClick={addPhase}>
                + Add a change
              </button>
              {(plan.phases.length > 0 || Object.keys(plan.overrides).length > 0) && (
                <button type="button" className="btn ghost sm" onClick={() => undoable("Changes cleared", () => set({ phases: [], overrides: {} }))}>
                  Clear changes
                </button>
              )}
            </div>
            {plan.phases.length > 0 && <p className="small mute">When the last change ends, the SIP goes back to {inr(result.base)}/mo with its step-ups.</p>}
          </section>

          <SipStepUps />


          <section aria-labelledby="spm-h">
            <h3 id="spm-h">Month by month</h3>
            <p className="small mute" style={{ marginTop: 0 }}>
              Type a different amount for any single month.
            </p>
            <div className="scroll">
              <table className="wide plan-table">
                <thead>
                  <tr>
                    <th>Month</th>
                    <th className="num">SIP ₹</th>
                    <th className="num">Put in by then</th>
                    <th>From</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row, index) => (
                    <tr key={row.monthIndex} className={index === targetHitIndex ? "hit" : undefined}>
                      <td>{monthLabel(row.date, true)}</td>
                      <td className="num">
                        <input
                          className="cell-input"
                          type="number"
                          min={0}
                          step={1000}
                          inputMode="numeric"
                          aria-label={`SIP for ${monthLabel(row.date, true)}`}
                          value={row.sip}
                          onChange={(event) => setOverride(row.monthIndex, event.target.value === "" ? null : Math.max(0, Number(event.target.value)))}
                        />
                      </td>
                      <td className="num">
                        {inrFull(Math.round(row.invested))}
                        {index === targetHitIndex && <div className="small good">target reached</div>}
                      </td>
                      <td className="small">
                        {row.overridden ? (
                          <span className="row" style={{ gap: 6, alignItems: "center" }}>
                            <span className="badge est">this month only</span>
                            <button type="button" className="btn ghost sm" onClick={() => setOverride(row.monthIndex, null)}>
                              Reset
                            </button>
                          </span>
                        ) : (
                          <span className="mute">{row.phase != null ? `change ${row.phase + 1}` : row.sip !== result.base ? "monthly SIP, stepped up" : "monthly SIP"}</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {result.months.length > TABLE_ROWS && (
              <button type="button" className="btn ghost sm" style={{ marginTop: 8 }} onClick={() => setShowAllRows((previous) => !previous)}>
                {showAllRows ? `Show the first ${TABLE_ROWS} months` : `Show all ${result.months.length} months`}
              </button>
            )}
          </section>
        </div>
      </details>

      <SavedPlans current={{ plan, monthlySip: typedSip, singleReturn: sim.singleReturn, returns: sim.returns }} outcomeOf={outcomeOf} onOpen={openSaved} />

      <PlanRoadAhead crossings={road.crossings} years={ROAD_YEARS} startInvested={kiteInvested} worthAtEnd={road.worthAtEnd} />
    </>
  );
}
