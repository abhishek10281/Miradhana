"use client";

import { useId, useMemo, useState, type ReactNode } from "react";
import { inrCompact, inrFull } from "@/lib/format";
import { EXAMPLE_RATES, EXAMPLE_TARGETS, EXAMPLE_YEARS, examplePlan, sharePath, sunMood } from "@/lib/landing";
import { MoodSun } from "./MoodSun";

/** Drawing box of the curve; it stretches to the scene, so only its proportions matter. */
const CURVE = { width: 1000, height: 400 };

/**
 * The top of the landing page: the logo's horizon as a working planner. The
 * curve climbs from the ground to the goal (the star), over the rising sun,
 * whose face follows the choices.
 * Below the ground, the visitor sets the goal, the years and the return they
 * want to assume, and reads what it takes each month. `children` is the
 * headline, which sits in the empty sky over the start of the curve.
 */
export function GoalScene({ children }: { children: ReactNode }) {
  const [target, setTarget] = useState(10_000_000);
  const [years, setYears] = useState(15);
  const [ratePercent, setRatePercent] = useState(10);
  const yearsId = useId();
  const plan = useMemo(() => examplePlan(target, years, ratePercent), [target, years, ratePercent]);
  const worth = sharePath(plan.worthShare, CURVE.width, CURVE.height);
  const putInEnd = plan.putInShare.at(-1) ?? 0;

  return (
    <section className="land-scene" aria-label="What a goal takes">
      <div className="land-sky">
        <div className="land-headline">{children}</div>
        <div className="land-view" role="img" aria-label={`${inrFull(plan.monthlySip)} a month for ${years} years adds up to ${inrCompact(plan.putIn)}, and reaches ${inrCompact(target)} if it earns ${ratePercent}% a year.`}>
          <svg className="land-curve" viewBox={`0 0 ${CURVE.width} ${CURVE.height}`} preserveAspectRatio="none" aria-hidden>
            <path className="land-curve-fill" d={`${worth}L${CURVE.width} ${CURVE.height}L0 ${CURVE.height}Z`} />
            <path className="land-curve-put-in" d={sharePath(plan.putInShare, CURVE.width, CURVE.height)} />
          </svg>
          <MoodSun mood={sunMood(target, years, ratePercent)} />
          <svg className="land-curve" viewBox={`0 0 ${CURVE.width} ${CURVE.height}`} preserveAspectRatio="none" aria-hidden>
            <path className="land-curve-worth" d={worth} />
          </svg>
          <svg className="land-star" viewBox="26 12 12 12" aria-hidden>
            <path d="M32 12.3l1.7 3.7 3.7 1.7-3.7 1.7L32 23.1l-1.7-3.7-3.7-1.7 3.7-1.7z" />
          </svg>
          <p className="land-mark land-mark-goal">
            <b>{inrCompact(target)}</b>
            <span>your goal</span>
          </p>
          <p className="land-mark land-mark-put-in" style={{ bottom: `clamp(var(--land-sun) + 42px, var(--land-rise) * ${putInEnd.toFixed(3)}, var(--land-rise) - 64px)` }}>
            <b>{inrCompact(plan.putIn)}</b>
            <span>put in by you</span>
          </p>
        </div>
      </div>

      <div className="land-ground">
        <div className="land-wrap land-controls">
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
          <output className="land-answer" aria-live="polite">
            <b>{inrFull(plan.monthlySip)} a month</b>
            <span>{inrFull(plan.monthlySipWithoutReturns)} a month if it earns nothing</span>
          </output>
        </div>
        <p className="land-wrap land-caveat">Arithmetic on the return you pick, not a forecast. The sun only reacts to the numbers you choose. Real returns go up and down, and you can lose money. Miradhana is a planning tool, not investment advice, and isn&apos;t registered with SEBI.</p>
      </div>
    </section>
  );
}
