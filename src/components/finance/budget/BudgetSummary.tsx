"use client";

import { fmtDate, fmtMonth, inr, inrFull } from "@/lib/format";
import type { MonthSummary } from "@/lib/budget";
import { Stat } from "@/components/ui";

const percent = (share: number | null) => (share == null ? "—" : `${Math.round(share * 100)}%`);

/** Jumps to the salary in Your setup and puts the cursor in its amount field. */
const focusSalary = () => {
  window.setTimeout(() => document.querySelector<HTMLInputElement>("#budget-setup-salary input")?.focus({ preventScroll: true }), 0);
};

/** The month's key figures: left, spent (against last month and the 3-month average), saved and the opening balance. */
export function BudgetSummary({ summary }: { summary: MonthSummary }) {
  const salary = summary.salary?.amount ?? null;
  const comparisons = [
    summary.lastMonth ? `last month ${summary.lastMonth.spentShare != null ? percent(summary.lastMonth.spentShare) : inr(summary.lastMonth.spent)}` : null,
    summary.threeMonthAverage ? `${summary.threeMonthAverage.months}-month avg ${summary.threeMonthAverage.spentShare != null ? percent(summary.threeMonthAverage.spentShare) : inr(summary.threeMonthAverage.spent)}` : null,
  ].filter(Boolean);
  return (
    <div className="figs section">
      <Stat
        lead
        label={`Left in ${fmtMonth(summary.month)}`}
        value={summary.left == null ? "—" : <span className={summary.left >= 0 ? undefined : "loss"}>{summary.left < 0 ? "−" : ""}{inrFull(Math.abs(summary.left))}</span>}
        sub={
          salary != null ? (
            `of ${inrFull(salary)} salary${summary.stillDue > 0 ? ` · ${inr(summary.stillDue)} still due` : ""}`
          ) : (
            <a href="#budget-setup-salary" onClick={focusSalary}>
              Set your salary to see what&apos;s left
            </a>
          )
        }
      />
      <Stat label="Spent" value={inrFull(summary.spent)} sub={[salary != null ? `${percent(summary.spentShare)} of salary` : null, ...comparisons].filter(Boolean).join(" · ") || "import a statement"} />
      <Stat label="Saved" value={inrFull(summary.saved)} sub={`SIPs and investments${summary.savedShare != null ? ` · ${percent(summary.savedShare)} of salary` : ""}`} />
      <Stat
        label="Started the month with"
        value={summary.openingBalance ? inrFull(summary.openingBalance.amount) : "—"}
        sub={summary.openingBalance ? (summary.openingBalance.source === "manual" ? "entered by hand" : "from the bank statement") : summary.salary?.on ? `salary landed ${fmtDate(summary.salary.on, false)}` : "import a bank statement"}
      />
    </div>
  );
}
