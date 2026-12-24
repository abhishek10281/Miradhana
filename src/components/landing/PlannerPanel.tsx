"use client";

import { useId, useState } from "react";
import { inrCompact, inrFull } from "@/lib/format";
import { EXAMPLE_RATES, EXAMPLE_TARGETS, EXAMPLE_YEARS, examplePlan, sunMood } from "@/lib/landing";
import { MoodSun } from "./MoodSun";

/** The working goal planner: the sun rises in a full-width panel beside the SIP, and its face follows the goal, the years and the return. */
export function PlannerPanel() {
  const [target, setTarget] = useState(10_000_000);
  const [years, setYears] = useState(15);
  const [ratePercent, setRatePercent] = useState(10);
  const yearsId = useId();
  const plan = examplePlan(target, years, ratePercent);

  return (
    <>
      <div className="land-panel">
        <output className="land-answer" aria-live="polite">
          <span>
            {inrCompact(target)} in {years} years takes
          </span>
          <b>{inrFull(plan.monthlySip)} a month</b>
          <span>
            {inrCompact(plan.putIn)} put in by you, or {inrFull(plan.monthlySipWithoutReturns)} a month if it earns nothing
          </span>
        </output>
        <MoodSun mood={sunMood(target, years, ratePercent)} />
        <div className="land-controls">
          <fieldset>
            <legend>Goal</legend>
            <div className="seg">
              {EXAMPLE_TARGETS.map((amount) => (
                <button key={amount} type="button" aria-pressed={amount === target} onClick={() => setTarget(amount)}>
                  {inrCompact(amount)}
                </button>
              ))}
            </div>
          </fieldset>
          <div className="land-years">
            <label htmlFor={yearsId}>
              Time <b>{years} years</b>
            </label>
            <input id={yearsId} type="range" min={EXAMPLE_YEARS.min} max={EXAMPLE_YEARS.max} value={years} onChange={(event) => setYears(Number(event.target.value))} />
          </div>
          <fieldset>
            <legend>Yearly return you assume</legend>
            <div className="seg">
              {EXAMPLE_RATES.map((rate) => (
                <button key={rate} type="button" aria-pressed={rate === ratePercent} onClick={() => setRatePercent(rate)}>
                  {rate}%
                </button>
              ))}
            </div>
          </fieldset>
        </div>
      </div>
      <p className="land-caveat">Arithmetic on the return you pick, not a forecast. The sun only reacts to the numbers you choose. Real returns go up and down, and you can lose money. Miradhana is a planning tool, not investment advice, and isn&apos;t registered with SEBI.</p>
    </>
  );
}
