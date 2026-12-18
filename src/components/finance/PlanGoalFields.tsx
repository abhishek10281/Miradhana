"use client";

import { monthKey } from "@/lib/goalSimulator";
import type { SipPlan } from "@/lib/sipPlan";

/** Default "reach by" date: five years out. */
export const DEFAULT_GOAL_MONTHS = 60;

/**
 * Plan: the two goal inputs both questions share, the target and
 * the month to reach it by. Saved in the plan, so switching questions keeps them.
 */
export function PlanGoalFields({ plan, setPlan }: { plan: SipPlan; setPlan: (changes: Partial<SipPlan>) => void }) {
  return (
    <>
      <label className="field" style={{ width: 170 }}>
        <span>Target ₹</span>
        <input type="number" min={0} step={100000} inputMode="numeric" value={plan.target || ""} placeholder="e.g. 5000000" onChange={(event) => setPlan({ target: Math.max(0, Number(event.target.value) || 0) })} />
      </label>
      <label className="field" style={{ width: 170 }}>
        <span>Reach by</span>
        <input type="month" min={monthKey(1)} value={plan.goalMonth ?? monthKey(DEFAULT_GOAL_MONTHS)} onChange={(event) => setPlan({ goalMonth: event.target.value || null })} />
      </label>
    </>
  );
}
