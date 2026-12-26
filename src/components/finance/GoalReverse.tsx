"use client";

import { useMemo, type ReactNode } from "react";
import { inrCompact, inrFull } from "@/lib/format";
import { formatRate, monthKey, monthsUntilMonth, simulateNeed, type GoalInputs, type GoalResult } from "@/lib/goalSimulator";
import { durationLabel, type CategoryReturns, type SipPlan } from "@/lib/sipPlan";
import { Stat } from "@/components/ui";
import { DEFAULT_GOAL_MONTHS, PlanGoalFields } from "./PlanGoalFields";
import { PlanReturnChoice } from "./PlanReturnChoice";
import { PlanSimulationChart } from "./PlanSimulationChart";

const monthLabel = (monthsAhead: number) => new Date(new Date().getFullYear(), new Date().getMonth() + monthsAhead, 1).toLocaleDateString("en-IN", { month: "short", year: "numeric" });
/** Return used when someone turns rates by fund type off. */
const DEFAULT_SINGLE_RETURN = 10;

/** Why "What SIP do I need?" has no SIP to give, and what to change. */
function BlockedAnswer({ result, targetMonth, target }: { result: GoalResult; targetMonth: number; target: number }) {
  const withToday = result.surplus >= 0 ? `${inrCompact(result.surplus)} more than the target` : `${inrCompact(-result.surplus)} short${result.monthWithExisting ? `; you'd reach it in ${monthLabel(result.monthWithExisting)}` : ""}`;
  if (result.blockedBy === "datePassed") {
    return (
      <>
        <p className="plan-answer-line">Pick a date after this month</p>
        <p className="small mute">The reach-by date has passed.</p>
      </>
    );
  }
  if (result.blockedBy === "sipStartsLate") {
    return (
      <>
        <p className="plan-answer-line">The SIP starts after the date</p>
        <p className="small mute">Choose a later date or an earlier SIP start (More options).</p>
      </>
    );
  }
  if (result.blockedBy === "fixedByChanges") {
    return (
      <>
        <p className="plan-answer-line">Fine-tune already sets every month</p>
        <p className="small mute">
          Your Fine-tune changes fix the SIP for all {targetMonth} months up to {monthLabel(targetMonth)}, so there&apos;s no SIP left to work out. With them you&apos;d have {inrCompact(result.corpusWithExisting)} by then: {withToday}. Pick a later date, or shorten or clear the changes in Fine-tune.
        </p>
      </>
    );
  }
  return (
    <>
      <p className="plan-answer-line">No monthly SIP gets there by {monthLabel(targetMonth)}</p>
      <p className="small mute">
        Only {result.sipMonths} {result.sipMonths === 1 ? "month is" : "months are"} left for the SIP to reach {inrCompact(target)}{result.fixedMonths ? `; Fine-tune changes set the other ${result.fixedMonths}` : ""}. Pick a later date{result.fixedMonths ? ", or shorten the changes in Fine-tune" : ""}.
      </p>
    </>
  );
}

/** The return setting as Plan keeps it: one rate, or rates by fund type when `singleReturn` is null. */
export interface PlanReturnSetting {
  singleReturn: number | null;
  returns: CategoryReturns;
}

/**
 * Plan → "What SIP do I need?": target, date and return in; out
 * comes the monthly SIP that reaches the target by then, today's SIP and the
 * extra needed, money put in and returns by then, the shortfall at today's
 * SIP, and the chart of the simulation behind it (at the SIP needed, at
 * today's SIP and money put in). Step-up, SIP start month, lump sum and
 * rates by fund type sit under "More options". Today's SIP is context here,
 * not an input: the SIP is the answer.
 */
export function GoalReverse({
  plan,
  setPlan,
  base,
  returnSetting,
  setReturnSetting,
  fineTuneInUse,
  header,
  footer,
}: {
  plan: SipPlan;
  setPlan: (changes: Partial<SipPlan>) => void;
  /** everything but the parts this question sets: target, date, SIP start and lump sum */
  base: Omit<GoalInputs, "target" | "targetMonth" | "sipStartMonth" | "lumpSum">;
  returnSetting: PlanReturnSetting;
  setReturnSetting: (changes: Partial<PlanReturnSetting>) => void;
  /** Fine-tune has changes, single months or per-fund step-ups (they shape the SIP schedule) */
  fineTuneInUse: boolean;
  /** the question card's top (start line, heading, question switch) */
  header: ReactNode;
  /** the question card's bottom ("How this is worked out") */
  footer: ReactNode;
}) {
  const targetMonth = monthsUntilMonth(plan.goalMonth ?? monthKey(DEFAULT_GOAL_MONTHS));
  const sipStart = plan.sipStartMonth ?? monthKey(1);
  const sipStartMonth = Math.max(1, monthsUntilMonth(sipStart));
  const inputs: GoalInputs = useMemo(() => ({ ...base, target: plan.target, targetMonth, sipStartMonth, lumpSum: plan.lumpSum }), [base, plan.target, targetMonth, sipStartMonth, plan.lumpSum]);
  // A few thousand steps per line: cheap enough to work out on every change.
  const simulation = useMemo(() => simulateNeed(inputs), [inputs]);
  const { result } = simulation;
  const byType = returnSetting.singleReturn == null;
  const returnText = byType ? `equity ${base.returns.Equity}%, debt ${base.returns.Debt}%, gold ${base.returns.Gold}% a year` : `${formatRate(returnSetting.singleReturn ?? DEFAULT_SINGLE_RETURN)} a year`;
  const lateBy = result.monthWithExisting != null ? result.monthWithExisting - targetMonth : null;
  const startPutIn = base.investedSoFar + plan.lumpSum;
  const todayLine = simulation.lines.find((line) => line.key === "today");
  const neededLine = simulation.lines.find((line) => line.key === "needed");

  const caption = `Starts from ${inrCompact(base.investedSoFar)} put in${plan.lumpSum ? ` plus ${inrCompact(plan.lumpSum)} now` : ""}; ${returnText} added monthly; SIP ${inrFull(result.requiredSip)} from ${monthLabel(sipStartMonth)}${base.stepUp ? `, stepping up ${base.stepUp}% a year` : ""}${fineTuneInUse ? ", with your Fine-tune changes" : ""}. The grey line is today's ${inrFull(result.existingSip)} a month.`;
  const summary = `At ${inrFull(result.requiredSip)} a month the money reaches ${inrCompact(plan.target)}${neededLine?.crossingMonth ? ` in ${monthLabel(neededLine.crossingMonth)}` : ""}; at today's ${inrFull(result.existingSip)} it ${todayLine?.crossingMonth ? `reaches it in ${monthLabel(todayLine.crossingMonth)}` : "doesn't reach it within the chart"}. The table view lists every year.`;

  return (
    <>
      <section className="panel section" aria-labelledby="sp-h" style={{ marginTop: 0 }}>
        {header}
        <div className="row" style={{ gap: 12, alignItems: "end" }}>
          <PlanGoalFields plan={plan} setPlan={setPlan} />
        </div>
        <PlanReturnChoice rate={returnSetting.singleReturn} onChange={(ratePercent) => setReturnSetting({ singleReturn: ratePercent })} />

        <details className="plan-more">
          <summary className="small">More options{base.stepUp || plan.lumpSum || plan.sipStartMonth || byType ? " (in use)" : ""}</summary>
          <div className="row" style={{ gap: 12, alignItems: "end" }}>
            <label className="field" style={{ width: 150 }}>
              <span>Yearly step-up %</span>
              <input type="number" min={0} max={50} step={1} inputMode="numeric" value={plan.stepUp || ""} placeholder="0" onChange={(event) => setPlan({ stepUp: Math.min(50, Math.max(0, Number(event.target.value) || 0)) })} />
            </label>
            <label className="field" style={{ width: 170 }}>
              <span>SIP starts</span>
              <input type="month" min={monthKey(1)} value={sipStart} onChange={(event) => setPlan({ sipStartMonth: event.target.value || null })} />
            </label>
            <label className="field" style={{ width: 170 }}>
              <span>Lump sum now ₹</span>
              <input type="number" min={0} step={10000} inputMode="numeric" value={plan.lumpSum || ""} placeholder="0" onChange={(event) => setPlan({ lumpSum: Math.max(0, Number(event.target.value) || 0) })} />
            </label>
          </div>
          <label className="row small" style={{ gap: 8, alignItems: "center", marginTop: 12 }}>
            <input type="checkbox" checked={byType} onChange={(event) => setReturnSetting({ singleReturn: event.target.checked ? null : DEFAULT_SINGLE_RETURN })} />
            Use a return for each fund type
          </label>
          {byType && (
            <div className="row" style={{ gap: 12, alignItems: "center", marginTop: 8 }}>
              {(["Equity", "Debt", "Gold"] as const).map((category) => (
                <label key={category} className="row small" style={{ gap: 6, alignItems: "center" }}>
                  {category}
                  <input className="cell-input" style={{ width: 72 }} type="number" min={0} max={30} step={0.5} inputMode="decimal" aria-label={`${category} return % a year`} value={returnSetting.returns[category]} onChange={(event) => setReturnSetting({ returns: { ...returnSetting.returns, [category]: Math.min(30, Math.max(0, Number(event.target.value) || 0)) } })} />%
                </label>
              ))}
            </div>
          )}
        </details>

        <div className="plan-answer tint tint-navy" role="status">
          {!plan.target ? (
            <p className="plan-answer-line">Set a target to work out the SIP.</p>
          ) : !result.feasible ? (
            <BlockedAnswer result={result} targetMonth={targetMonth} target={plan.target} />
          ) : result.requiredSip === 0 ? (
            <>
              <p className="plan-answer-line">No SIP needed</p>
              <p className="small mute">
                What you&apos;ve put in{plan.lumpSum ? " plus the lump sum" : ""} reaches {inrCompact(plan.target)} by {monthLabel(targetMonth)} at {returnText}.
              </p>
            </>
          ) : (
            <>
              <p className="small mute plan-answer-label">
                SIP needed for {inrCompact(plan.target)} by {monthLabel(targetMonth)} at {returnText}
              </p>
              <p className="plan-answer-line">{inrFull(result.requiredSip)} a month</p>
              <p className="small mute">
                today {inrFull(result.existingSip)} · {result.additionalSip > 0 ? `${inrFull(result.additionalSip)} more a month` : "already enough"}
                {sipStartMonth > 1 || base.stepUp ? ` · from ${monthLabel(sipStartMonth)}${base.stepUp ? `, stepping up ${base.stepUp}% a year` : ""}` : ""}
              </p>
              {result.fixedMonths > 0 && (
                <p className="small mute">
                  Fine-tune changes set {result.fixedMonths} of the {targetMonth} months until then at their own amounts; this SIP is for the other {result.sipMonths}.
                </p>
              )}
            </>
          )}
        </div>

        {plan.target > 0 && result.feasible && (
          <>
            <div className="figs" style={{ marginTop: 16 }}>
              <Stat label="Put in by then" value={inrCompact(result.principal)} sub={`so far${plan.lumpSum ? " + lump sum" : ""} + SIPs`} />
              <Stat label="Returns" value={inrCompact(Math.max(0, result.gains))} sub={`at ${returnText}`} />
              <Stat label="Target" value={inrCompact(plan.target)} sub={monthLabel(targetMonth)} />
            </div>
            <p className="small" style={{ margin: "12px 0 0" }}>
              {result.surplus >= 0 ? (
                <>
                  At today&apos;s SIP you&apos;d have {inrCompact(result.corpusWithExisting)} by then: <span className="good">{inrCompact(result.surplus)} more than you need</span>.
                </>
              ) : (
                <>
                  At today&apos;s SIP you&apos;d have {inrCompact(result.corpusWithExisting)} by then: <span className="warn">{inrCompact(-result.surplus)} short</span>;{" "}
                  {lateBy != null && lateBy > 0 ? `or reach it in ${monthLabel(result.monthWithExisting!)}, ${durationLabel(lateBy)} later.` : "and today's SIP doesn't get there within 50 years."}
                </>
              )}
            </p>
          </>
        )}
        {footer}
      </section>

      {plan.target > 0 && result.feasible && (
        <PlanSimulationChart lines={simulation.lines} target={plan.target} targetMonth={targetMonth} startPutIn={startPutIn} gap={result.surplus < 0 ? { lineKey: "today", amount: result.surplus } : undefined} caption={caption} summary={summary} />
      )}
    </>
  );
}
