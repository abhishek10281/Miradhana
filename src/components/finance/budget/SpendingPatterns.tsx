"use client";

import { fmtMonth, inr } from "@/lib/format";
import { BUDGET_COLOR } from "@/lib/colors";
import type { SpendingPatterns as Patterns } from "@/lib/budget";

/** Spending by category over six months, the month's top merchants against usual, and the biggest changes against usual. */
export function SpendingPatterns({ patterns, month }: { patterns: Patterns; month: string }) {
  if (!patterns.categories.length) return null;
  const topMerchant = patterns.merchants[0]?.amount || 1;
  return (
    <section className="section" aria-labelledby="budget-patterns-h">
      <div className="section-head">
        <h2 id="budget-patterns-h">Spending patterns</h2>
        <p>Usual = average of the previous three months with data. Savings and card bill payments are left out.</p>
      </div>
      <div className="grid">
        <div className="panel">
          <div className="panel-head">
            <h3>By category, month by month</h3>
          </div>
          <div className="scroll">
            <table aria-label="Spending by category per month">
              <thead>
                <tr>
                  <th>Category</th>
                  {patterns.months.map((key) => (
                    <th key={key} className="num">
                      {fmtMonth(key, true)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {patterns.categories.map((row) => (
                  <tr key={row.category}>
                    <td className="nowrap">
                      <span className="row" style={{ gap: 8, flexWrap: "nowrap" }}>
                        <i className="sw" style={{ background: BUDGET_COLOR[row.category] }} aria-hidden />
                        {row.category}
                      </span>
                    </td>
                    {patterns.months.map((key) => (
                      <td key={key} className="num" style={key === month ? { fontWeight: 600 } : undefined}>
                        {row.amounts[key] ? inr(row.amounts[key]) : "—"}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
        <div className="grid cols-2">
          <div className="panel">
            <div className="panel-head">
              <h3>Biggest changes against usual</h3>
            </div>
            {patterns.changes.length ? (
              <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "grid", gap: 10 }}>
                {patterns.changes.map((change) => (
                  <li key={change.category} className="spread">
                    <span>
                      {change.category}
                      <span className="cell-sub">
                        {inr(change.amount)} vs usual {inr(change.usual)}
                      </span>
                    </span>
                    <b className={change.change > 0 ? "loss" : "gain"}>
                      {change.change > 0 ? "+" : "−"}
                      {inr(Math.abs(change.change))}
                      {change.changePct != null && <span className="small"> ({change.change > 0 ? "+" : "−"}{Math.abs(Math.round(change.changePct * 100))}%)</span>}
                    </b>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="small mute" style={{ margin: 0 }}>Nothing moved by ₹500 or more against usual.</p>
            )}
          </div>
          <div className="panel">
            <div className="panel-head">
              <h3>Top merchants in {fmtMonth(month)}</h3>
            </div>
            {patterns.merchants.length ? (
              <div style={{ display: "grid", gap: 4 }}>
                {patterns.merchants.map((merchant) => (
                  <div key={merchant.merchant} className="hbar" title={`${merchant.count} ${merchant.count === 1 ? "payment" : "payments"}${merchant.usual ? ` · usually ${inr(merchant.usual)}` : ""}`}>
                    <span className="small" style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                      {merchant.merchant}
                    </span>
                    <span className="track">
                      <i style={{ width: `${(merchant.amount / topMerchant) * 100}%`, background: "var(--accent)" }} />
                    </span>
                    <span className="v">
                      {inr(merchant.amount)}
                      {merchant.usual > 0 && <span className="cell-sub">usual {inr(merchant.usual)}</span>}
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <p className="small mute" style={{ margin: 0 }}>No spending lines this month.</p>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
