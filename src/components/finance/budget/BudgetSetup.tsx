"use client";

import { fmtMonth, inrFull } from "@/lib/format";
import type { BudgetView } from "@/lib/budget";
import { Stat } from "@/components/ui";
import { SalarySetup } from "./SalarySetup";
import { FixedCosts } from "./FixedCosts";

const percent = (share: number | null) => (share == null ? null : `${Math.round(share * 100)}% of salary`);

/**
 * Budget → Your setup, at the top of the tab: the salary (set
 * once, carried into every month until changed), the fixed monthly costs by
 * group, and salary minus fixed costs = what's left for everything else
 * (variable spending and saving). What you plan lives here; what got paid
 * this month is in "Bills this month" further down.
 */
export function BudgetSetup({ view, reload }: { view: BudgetView; reload: () => Promise<void> }) {
  const { setup, month, summary } = view;
  const salary = summary.salary?.amount ?? null;
  const salarySource = summary.salary?.source === "manual" ? `${fmtMonth(month)} only` : summary.salary?.source === "statement" ? "from the statement" : summary.salary ? "every month" : null;
  return (
    <section className="panel" id="budget-setup" aria-labelledby="budget-setup-h">
      <div className="panel-head">
        <h2 id="budget-setup-h">Your setup</h2>
        <span className="small mute">salary and fixed costs, as of {fmtMonth(month)}</span>
      </div>
      <div className="figs" style={{ marginBottom: 20 }}>
        <Stat label="Salary" value={salary != null ? inrFull(salary) : "—"} sub={salarySource ?? "not set yet"} />
        <Stat label="Fixed costs" value={inrFull(setup.fixedTotal)} sub={[percent(setup.fixedShare), setup.unset ? `${setup.unset} without an amount` : null].filter(Boolean).join(" · ") || "a month"} />
        <Stat
          lead
          label="Left after fixed costs"
          value={
            setup.leftAfterFixed == null ? (
              "—"
            ) : (
              <span className={setup.leftAfterFixed >= 0 ? undefined : "warn"}>
                {setup.leftAfterFixed < 0 ? "−" : ""}
                {inrFull(Math.abs(setup.leftAfterFixed))}
              </span>
            )
          }
          sub={setup.leftAfterFixed == null ? "set your salary" : "for spending and saving"}
        />
      </div>
      {!view.setupReady && (
        <p className="notice" style={{ marginBottom: 16 }}>
          To keep one salary for every month and to add empty groups, the owner needs to apply migration <code>0008_budget_setup.sql</code>. Until then the salary is saved for the month shown.
        </p>
      )}
      <div className="setup-columns">
        <SalarySetup key={month} view={view} reload={reload} />
        <FixedCosts view={view} reload={reload} />
      </div>
    </section>
  );
}
