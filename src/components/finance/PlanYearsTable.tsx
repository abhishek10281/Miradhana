"use client";

import { inrCompact } from "@/lib/format";
import type { PlanYear } from "@/lib/sipPlan";

const monthLabel = (date: Date) => date.toLocaleDateString("en-IN", { month: "short", year: "numeric" });

/**
 * A plan's years as a table, labelled by their months (never "year 1"):
 * SIPs that year, money put in by then, returns added and worth at the end,
 * with the year a target is first reached marked. Used by both "When do I
 * reach it?" and "What SIP do I need?" in Plan.
 */
export function PlanYearsTable({ years, target, caption }: { years: PlanYear[]; target: number; caption: string }) {
  const firstReached = target > 0 ? years.findIndex((planYear) => planYear.worthAtEnd >= target) : -1;
  return (
    <div className="scroll">
      <table className="wide plan-years">
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr>
            <th scope="col">Months</th>
            <th scope="col" className="num">
              SIPs
            </th>
            <th scope="col" className="num">
              Put in by then
            </th>
            <th scope="col" className="num">
              Returns added
            </th>
            <th scope="col" className="num">
              Worth at the end
            </th>
          </tr>
        </thead>
        <tbody>
          {years.map((planYear, index) => (
            <tr key={planYear.year} className={index === firstReached ? "hit" : undefined}>
              <th scope="row" style={{ fontWeight: 400 }}>
                {monthLabel(planYear.from)} – {monthLabel(planYear.to)}
              </th>
              <td className="num">{inrCompact(planYear.sipsThisYear)}</td>
              <td className="num">{inrCompact(planYear.investedByEnd)}</td>
              <td className="num">{inrCompact(planYear.returnsThisYear)}</td>
              <td className="num">
                {inrCompact(planYear.worthAtEnd)}
                {index === firstReached && <div className="small good">target reached</div>}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
