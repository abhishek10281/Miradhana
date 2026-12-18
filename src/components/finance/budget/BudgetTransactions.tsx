"use client";

import { useState } from "react";
import { fmtDate, fmtMonth, inrFull } from "@/lib/format";
import { BUDGET_CATEGORIES, isBudgetCategory, type BudgetCategory, type BudgetTransaction, type BudgetView } from "@/lib/budget";
import { budgetRequest } from "@/lib/budgetClient";

type Filter = "all" | "out" | "in" | "other";
const FILTERS: { id: Filter; label: string }[] = [
  { id: "all", label: "All" },
  { id: "out", label: "Money out" },
  { id: "in", label: "Money in" },
  { id: "other", label: "Uncategorised" },
];
const SHOWN = 40;

/**
 * The month's statement lines, newest first. Changing a line's category can
 * be saved as a rule for that merchant, which also re-categorises every saved
 * line from it and future imports.
 */
export function BudgetTransactions({ view, reload }: { view: BudgetView; reload: () => Promise<void> }) {
  const [filter, setFilter] = useState<Filter>("all");
  const [showAll, setShowAll] = useState(false);
  const [offer, setOffer] = useState<{ transaction: BudgetTransaction; category: BudgetCategory } | null>(null);
  const [message, setMessage] = useState<{ text: string; bad?: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const lines = view.transactions
    .filter((transaction) => (filter === "all" ? true : filter === "other" ? transaction.category === "Other" : transaction.direction === filter))
    .sort((left, right) => right.date.localeCompare(left.date) || left.sequence - right.sequence);
  const shown = showAll ? lines : lines.slice(0, SHOWN);

  const change = async (transaction: BudgetTransaction, category: BudgetCategory, remember: boolean) => {
    setBusy(true);
    const outcome = await budgetRequest("/api/budget/transactions", "PATCH", { key: transaction.key, category, remember });
    setBusy(false);
    if (!outcome.ok) return setMessage({ text: outcome.error ?? "Couldn't save.", bad: true });
    const updated = Number(outcome.data.updated ?? 1);
    setOffer(remember ? null : { transaction, category });
    setMessage(remember ? { text: `${transaction.merchant} is now always ${category}${updated > 1 ? `; ${updated} lines updated` : ""}.` } : null);
    await reload();
  };
  const remove = async (transaction: BudgetTransaction) => {
    setBusy(true);
    const outcome = await budgetRequest(`/api/budget/transactions?key=${encodeURIComponent(transaction.key)}`, "DELETE");
    setBusy(false);
    setMessage(outcome.ok ? { text: `Removed ${transaction.merchant} on ${fmtDate(transaction.date, false)}.` } : { text: outcome.error ?? "Couldn't remove.", bad: true });
    if (outcome.ok) await reload();
  };

  return (
    <section className="panel section" aria-labelledby="budget-lines-h">
      <div className="panel-head">
        <h2 id="budget-lines-h">Transactions in {fmtMonth(view.month)}</h2>
        <span className="small mute">{view.transactions.length} lines</span>
      </div>
      {view.transactions.length === 0 ? (
        <div className="empty">
          <strong>No statement lines for {fmtMonth(view.month)}</strong>Import this month&apos;s bank statement and card bill above.
        </div>
      ) : (
        <>
          <div className="chips" role="group" aria-label="Show" style={{ marginBottom: 12 }}>
            {FILTERS.map((option) => (
              <button key={option.id} type="button" className={`chip${filter === option.id ? " on" : ""}`} aria-pressed={filter === option.id} onClick={() => setFilter(option.id)}>
                {option.label}
              </button>
            ))}
          </div>
          {offer && (
            <div className="notice ok row" role="status" style={{ marginBottom: 12, justifyContent: "space-between" }}>
              <span>
                Use <b>{offer.category}</b> for every {offer.transaction.merchant} line, now and in future imports?
              </span>
              <span className="row-actions">
                <button type="button" className="btn sm" disabled={busy} onClick={() => void change(offer.transaction, offer.category, true)}>
                  Yes, always
                </button>
                <button type="button" className="btn ghost sm" onClick={() => setOffer(null)}>
                  Just this one
                </button>
              </span>
            </div>
          )}
          {message && (
            <p className={`notice ${message.bad ? "bad" : "ok"}`} role="status" style={{ marginBottom: 12 }}>
              {message.text}
            </p>
          )}
          <div className="scroll">
            <table className="cards-sm budget-table">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Line</th>
                  <th>Category</th>
                  <th className="num">Amount</th>
                  <th aria-label="Actions" />
                </tr>
              </thead>
              <tbody>
                {shown.map((transaction) => (
                  <tr key={transaction.key}>
                    <td data-hide-sm className="nowrap">
                      {fmtDate(transaction.date, false)}
                    </td>
                    <td className="cell-line">
                      <b style={{ fontWeight: 500 }}>{transaction.merchant}</b>
                      <span className="cell-sub" style={{ whiteSpace: "normal" }} title={transaction.description}>
                        {fmtDate(transaction.date, false)} · {transaction.account === "card" ? "card" : "bank"}
                        <span className="line-detail"> · {transaction.description.length > 60 ? `${transaction.description.slice(0, 60)}…` : transaction.description}</span>
                      </span>
                    </td>
                    <td className="cell-category">
                      <select
                        value={transaction.category}
                        disabled={busy}
                        aria-label={`Category for ${transaction.merchant} on ${fmtDate(transaction.date, false)}`}
                        onChange={(event) => isBudgetCategory(event.target.value) && void change(transaction, event.target.value, false)}
                      >
                        {BUDGET_CATEGORIES.map((category) => (
                          <option key={category}>{category}</option>
                        ))}
                      </select>
                    </td>
                    <td className="num cell-amount">
                      <span className={transaction.direction === "in" ? "gain" : undefined}>{transaction.direction === "in" ? `+${inrFull(transaction.amount)}` : inrFull(transaction.amount)}</span>
                    </td>
                    <td className="cell-actions">
                      <div className="row-actions">
                        <button type="button" className="btn ghost sm" disabled={busy} aria-label={`Remove ${transaction.merchant} on ${fmtDate(transaction.date, false)}`} onClick={() => window.confirm(`Remove this ${transaction.merchant} line?`) && void remove(transaction)}>
                          Remove
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {lines.length > SHOWN && (
            <button type="button" className="btn ghost sm" style={{ marginTop: 8 }} onClick={() => setShowAll(!showAll)}>
              {showAll ? "Show fewer" : `Show all ${lines.length}`}
            </button>
          )}
        </>
      )}
    </section>
  );
}
