"use client";

import { useState } from "react";
import { fmtMonth, inrFull } from "@/lib/format";
import { BUDGET_CATEGORIES, isBudgetCategory, type BudgetCategory, type ExtraRow } from "@/lib/budget";
import { budgetRequest } from "@/lib/budgetClient";

/** One-month extras (a gift, a repair): add, tick off when paid, delete. They don't carry into the next month. */
export function BudgetExtras({ month, extras, reload }: { month: string; extras: ExtraRow[]; reload: () => Promise<void> }) {
  const [name, setName] = useState("");
  const [amount, setAmount] = useState("");
  const [category, setCategory] = useState<BudgetCategory>("Shopping");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const act = async (request: Promise<{ ok: boolean; error: string | null }>) => {
    setBusy(true);
    const outcome = await request;
    setBusy(false);
    setError(outcome.error);
    if (outcome.ok) await reload();
    return outcome.ok;
  };
  const add = async () => {
    if (await act(budgetRequest("/api/budget/extras", "POST", { month, name, amount: Number(amount), category }))) {
      setName("");
      setAmount("");
    }
  };

  return (
    <section className="panel" aria-labelledby="budget-extras-h">
      <div className="panel-head">
        <h2 id="budget-extras-h">Extras this month</h2>
        <span className="small mute">only {fmtMonth(month)}</span>
      </div>
      {extras.length ? (
        <ul className="todo-list" style={{ listStyle: "none", padding: 0, margin: "0 0 16px", display: "grid", gap: 8 }}>
          {extras.map((extra) => (
            <li key={extra.id} className="spread" style={{ alignItems: "center" }}>
              <label className="row" style={{ gap: 10 }}>
                <input type="checkbox" checked={extra.paid} disabled={busy} onChange={(event) => void act(budgetRequest("/api/budget/month", "PUT", { month, paid: { id: extra.id, paid: event.target.checked } }))} />
                <span>
                  {extra.name}
                  <span className="cell-sub">
                    {extra.category}
                    {extra.paid ? " · paid" : " · not paid yet"}
                  </span>
                </span>
              </label>
              <span className="row" style={{ gap: 4, flexWrap: "nowrap" }}>
                <b className="nowrap">{inrFull(extra.amount)}</b>
                <button type="button" className="btn ghost sm" disabled={busy} aria-label={`Delete ${extra.name}`} onClick={() => void act(budgetRequest(`/api/budget/extras?id=${encodeURIComponent(extra.id)}`, "DELETE"))}>
                  Delete
                </button>
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="small mute" style={{ marginTop: 0 }}>
          Anything unusual this month, like a wedding gift or a repair. Tick it when paid.
        </p>
      )}
      <form
        className="form"
        onSubmit={(event) => {
          event.preventDefault();
          void add();
        }}
      >
        <label className="field">
          <span>What</span>
          <input value={name} maxLength={80} placeholder="e.g. Wedding gift" onChange={(event) => setName(event.target.value)} required />
        </label>
        <label className="field">
          <span>Amount ₹</span>
          <input type="number" min={1} step="any" inputMode="decimal" value={amount} onChange={(event) => setAmount(event.target.value)} required />
        </label>
        <label className="field">
          <span>Category</span>
          <select value={category} onChange={(event) => isBudgetCategory(event.target.value) && setCategory(event.target.value)}>
            {BUDGET_CATEGORIES.filter((option) => !["Income", "Transfers", "Card bill"].includes(option)).map((option) => (
              <option key={option}>{option}</option>
            ))}
          </select>
        </label>
        <button type="submit" className="btn sm" disabled={busy || !name.trim() || !(Number(amount) > 0)} style={{ alignSelf: "end" }}>
          Add extra
        </button>
      </form>
      {error && (
        <p className="notice bad" role="status" style={{ marginTop: 12 }}>
          {error}
        </p>
      )}
    </section>
  );
}
