"use client";

import { useMemo, type ReactNode } from "react";
import { inr, inrCompact, inrFull } from "@/lib/format";
import { formatRate, monthKey, monthsUntilMonth, simulateReach, type GoalInputs } from "@/lib/goalSimulator";
import { durationLabel, type SipPlan } from "@/lib/sipPlan";
import { DEFAULT_GOAL_MONTHS, PlanGoalFields } from "./PlanGoalFields";
import { PlanReturnChoice } from "./PlanReturnChoice";
import { PlanSimulationChart } from "./PlanSimulationChart";

const monthLabel = (monthsAhead: number) => new Date(new Date().getFullYear(), new Date().getMonth() + monthsAhead, 1).toLocaleDateString("en-IN", { month: "short", year: "numeric" });
/** Slider range for the return, % a year. */
const SLIDER_MAX = 15;
/** Returns needed above this are flagged as not realistic. */
const REALISTIC_RETURN = 15;

/**
 * Plan → "Can my SIP get me there?": a monthly SIP (Kite's, or one
 * typed in), a target and a date in; a return slider (0–15%, with 8/10/12%
 * shortcuts) shows where that SIP gets by the date and when it reaches the
 * target. Two solved answers sit side by side: the return needed to get there
 * by the date, and when the money put in alone (no returns) gets there. The
 * chart below draws the same series: at the slider's rate, at the rate
 * needed, and money put in. Fine-tune changes and the yearly step-up apply.
 */
export function GoalReach({
  plan,
  setPlan,
  base,
  kiteSip,
  monthlySip,
  setTypedSip,
  ratePercent,
  setRatePercent,
  fineTuneInUse,
  header,
  footer,
}: {
  plan: SipPlan;
  setPlan: (changes: Partial<SipPlan>) => void;
  /** start, SIP split and the plan's SIP schedule (Fine-tune and step-up applied); the return comes from the slider */
  base: Omit<GoalInputs, "target" | "targetMonth">;
  kiteSip: number;
  monthlySip: number;
  /** null goes back to Kite's SIP */
  setTypedSip: (amount: number | null) => void;
  ratePercent: number;
  setRatePercent: (ratePercent: number) => void;
  /** Fine-tune has changes, single months or per-fund step-ups */
  fineTuneInUse: boolean;
  /** the question card's top (start line, heading, question switch) */
  header: ReactNode;
  /** the question card's bottom ("How this is worked out") */
  footer: ReactNode;
}) {
  const targetMonth = monthsUntilMonth(plan.goalMonth ?? monthKey(DEFAULT_GOAL_MONTHS));
  const inputs: GoalInputs = useMemo(() => ({ ...base, target: plan.target, targetMonth }), [base, plan.target, targetMonth]);
  const simulation = useMemo(() => simulateReach(inputs, monthlySip, ratePercent), [inputs, monthlySip, ratePercent]);
  const startPutIn = base.investedSoFar + base.lumpSum;
  const dateText = monthLabel(targetMonth);
  const needed = simulation.neededReturn;
  const unrealistic = needed == null || needed > REALISTIC_RETURN;
  const readyToAnswer = plan.target > 0 && targetMonth >= 1;

  const readout = !readyToAnswer
    ? ""
    : `At ${formatRate(ratePercent)}: ${inrCompact(simulation.worthAtTarget)} by ${dateText}, ${simulation.gapAtTarget >= 0 ? `${inrCompact(simulation.gapAtTarget)} over` : `${inrCompact(-simulation.gapAtTarget)} short`} · ${simulation.monthAtRate ? `reaches ${inrCompact(plan.target)} in ${monthLabel(simulation.monthAtRate)}` : `doesn't reach ${inrCompact(plan.target)} within 50 years`}`;
  const caption = `Starts from ${inrCompact(base.investedSoFar)} put in; ${formatRate(ratePercent)} a year added monthly; SIP ${inrFull(monthlySip)} from ${monthLabel(1)}${plan.stepUp ? `, stepping up ${plan.stepUp}% a year` : ""}${fineTuneInUse ? ", with your Fine-tune changes" : ""}.`;
  const summary = `${readout}. Return needed by ${dateText}: ${needed == null ? "over 100% a year" : `${formatRate(needed)} a year`}. With no returns the money put in reaches the target ${simulation.monthWithNoReturns ? `in ${monthLabel(simulation.monthWithNoReturns)}` : "not within 50 years"}. The table view lists every year.`;

  return (
    <>
      <section className="panel section" aria-labelledby="sp-h" style={{ marginTop: 0 }}>
        {header}
        <div className="row" style={{ gap: 12, alignItems: "end" }}>
          <label className="field" style={{ width: 170 }}>
            <span>Monthly SIP ₹</span>
            <input type="number" min={0} step={1000} inputMode="numeric" value={Math.round(monthlySip)} onChange={(event) => setTypedSip(event.target.value === "" ? 0 : Math.max(0, Number(event.target.value)))} />
          </label>
          <PlanGoalFields plan={plan} setPlan={setPlan} />
        </div>
        {monthlySip !== kiteSip && (
          <p className="small mute" style={{ margin: "8px 0 0" }}>
            Trying {inrFull(monthlySip)} a month instead of your current {inrFull(kiteSip)}.{" "}
            <button type="button" className="btn ghost sm" onClick={() => setTypedSip(null)}>
              Use your current {inr(kiteSip)}
            </button>
          </p>
        )}

        <div className="plan-rate">
          <label className="plan-rate-slider">
            <span className="small mute">Return a year</span>
            <input type="range" min={0} max={SLIDER_MAX} step={0.5} value={Math.min(SLIDER_MAX, ratePercent)} aria-valuetext={`${formatRate(ratePercent)} a year`} onChange={(event) => setRatePercent(Number(event.target.value))} />
            <output className="plan-rate-value">{formatRate(ratePercent)}</output>
          </label>
          <PlanReturnChoice rate={ratePercent} onChange={setRatePercent} allowCustom={false} label="Shortcuts" />
        </div>

        <details className="plan-more">
          <summary className="small">More options{plan.stepUp ? " (in use)" : ""}</summary>
          <div className="row" style={{ gap: 12, alignItems: "end" }}>
            <label className="field" style={{ width: 150 }}>
              <span>Yearly step-up %</span>
              <input type="number" min={0} max={50} step={1} inputMode="numeric" value={plan.stepUp || ""} placeholder="0" onChange={(event) => setPlan({ stepUp: Math.min(50, Math.max(0, Number(event.target.value) || 0)) })} />
            </label>
          </div>
          <p className="small mute" style={{ marginBottom: 0 }}>
            Changes, single months and per-fund step-ups from Fine-tune apply to both questions. SIP start month, lump sum and rates by fund type are in &quot;What SIP do I need?&quot;.
          </p>
        </details>

        {!readyToAnswer ? (
          <div className="plan-answer tint tint-navy" role="status">
            <p className="plan-answer-line">{plan.target ? "Pick a date after this month." : "Set a target to see where your SIP gets."}</p>
          </div>
        ) : (
          <>
            <p className="plan-readout" role="status">
              {readout}
            </p>
            <div className="plan-answer plan-answers tint tint-navy">
              <div>
                <p className="small mute plan-answer-label">Return needed by {dateText}</p>
                {needed === 0 ? (
                  <>
                    <p className="plan-answer-line">None</p>
                    <p className="small mute">The money put in gets there with no returns.</p>
                  </>
                ) : (
                  <>
                    <p className={`plan-answer-line${unrealistic ? " warn" : ""}`}>{needed == null ? "Over 100%" : formatRate(needed)} a year</p>
                    <p className={`small ${unrealistic ? "warn" : "mute"}`}>{unrealistic ? "Not realistic: raise the SIP or push the date." : `at ${inrFull(monthlySip)} a month`}</p>
                  </>
                )}
              </div>
              <div>
                <p className="small mute plan-answer-label">With no returns (money put in only)</p>
                {simulation.monthWithNoReturns ? (
                  <>
                    <p className="plan-answer-line plan-answer-second">
                      {monthLabel(simulation.monthWithNoReturns)} · in {durationLabel(simulation.monthWithNoReturns)}
                    </p>
                    <p className="small mute">the 0% end of the slider</p>
                  </>
                ) : (
                  <p className="plan-answer-line plan-answer-second">Not within 50 years</p>
                )}
              </div>
            </div>
          </>
        )}
        {footer}
      </section>

      {readyToAnswer && (
        <PlanSimulationChart lines={simulation.lines} target={plan.target} targetMonth={targetMonth} startPutIn={startPutIn} gap={simulation.gapAtTarget < 0 ? { lineKey: "atRate", amount: simulation.gapAtTarget } : undefined} caption={caption} summary={summary} />
      )}
    </>
  );
}
