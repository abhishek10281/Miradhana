"use client";

import { inrCompact } from "@/lib/format";
import { RoadAhead } from "@/components/viz";

/**
 * Plan → The road ahead: when the plan's worth first crosses each
 * mark (₹50 L to ₹10 Cr) over the next `years` years, worked out exactly like
 * the answer above it (the same SIP, step-ups and return, returns added once
 * a year, starting from the money put in), so the two never disagree.
 */
export function PlanRoadAhead({ crossings, years, startInvested, worthAtEnd }: { crossings: Record<number, number>; years: number; startInvested: number; worthAtEnd: number }) {
  const horizonYear = new Date().getFullYear() + years;
  return (
    <section className="panel section" aria-labelledby="plan-road-h">
      <div className="panel-head">
        <h2 id="plan-road-h">The road ahead</h2>
        <span className="small mute">next {years} years</span>
      </div>
      <p className="plan-road-lede">
        On this plan your funds are worth about <b className="gain">{inrCompact(worthAtEnd)}</b> by {horizonYear}. Each mark shows the month it&apos;s first reached.
      </p>
      <RoadAhead projection={{ points: [], crossings }} years={years} start={startInvested} />
    </section>
  );
}
