"use client";

import { inr, inrFull } from "@/lib/format";
import { BUDGET_COLOR } from "@/lib/colors";
import type { MonthSummary } from "@/lib/budget";
import { AllocationBar } from "@/components/viz";

const percent = (share: number | null) => (share == null ? "—" : `${Math.round(share * 100)}%`);

/** Where the salary went: each category, savings and what's left as a share of salary, with last month and the usual amount. */
export function SalaryShare({ summary }: { summary: MonthSummary }) {
  const salary = summary.salary?.amount ?? 0;
  const parts = [
    ...summary.byCategory.filter((row) => row.amount > 0).map((row) => ({ key: row.category, label: row.category, value: row.amount, color: BUDGET_COLOR[row.category] })),
    { key: "saved", label: "Saved", value: summary.saved, color: BUDGET_COLOR.Investments },
    ...(summary.left != null && summary.left > 0 ? [{ key: "left", label: "Left", value: summary.left, color: "var(--sunken)" }] : []),
  ];
  return (
    <section className="panel section" aria-labelledby="budget-share-h">
      <div className="panel-head">
        <h2 id="budget-share-h">Share of salary</h2>
        <span className="small mute">{salary ? `${inrFull(salary)} salary` : "no salary for this month yet"}</span>
      </div>
      {summary.byCategory.length === 0 && summary.saved === 0 ? (
        <div className="empty">
          <strong>Nothing spent yet this month</strong>Import a bank statement or card bill in Transactions, or tick off bills you paid by hand.
        </div>
      ) : (
        <>
          <AllocationBar label={salary ? "Share of salary" : "Spending by category"} parts={parts} format={inr} />
          <div className="scroll" style={{ marginTop: 16 }}>
            <table className="cards-sm">
              <thead>
                <tr>
                  <th>Category</th>
                  <th className="num">This month</th>
                  <th className="num">Of salary</th>
                  <th className="num">Last month</th>
                  <th className="num">Usual</th>
                </tr>
              </thead>
              <tbody>
                {summary.byCategory.map((row) => (
                  <tr key={row.category}>
                    <td>
                      <span className="row" style={{ gap: 8 }}>
                        <i className="sw" style={{ background: BUDGET_COLOR[row.category] }} aria-hidden />
                        {row.category}
                      </span>
                    </td>
                    <td className="num">
                      <b>{inrFull(row.amount)}</b>
                    </td>
                    <td className="num" data-hide-sm>{percent(row.shareOfSalary)}</td>
                    <td className="num" data-hide-sm>{row.lastMonth ? inr(row.lastMonth) : "—"}</td>
                    <td className="num" data-hide-sm>{row.average ? inr(row.average) : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="small mute" style={{ marginTop: 12, maxWidth: "80ch" }}>
            SIPs and other investments count as saved, not spent. {summary.cardDetail ? "Card purchases are in for this month, so the card bill payment counts as moving money, not spending." : "Without this month's card bill imported, the card bill payment counts as spending."} &quot;Usual&quot; is the average of the previous three months with data.
          </p>
        </>
      )}
    </section>
  );
}
