"use client";

import { useState, type KeyboardEvent } from "react";
import { fmtMonth, inrFull } from "@/lib/format";
import { BUDGET_CATEGORIES, isBudgetCategory, type SetupLine } from "@/lib/budget";
import { budgetRequest } from "@/lib/budgetClient";

/** Outcome of a save, shown once at the bottom of the setup. */
export type SaveResult = (text: string, outcome: { ok: boolean; error: string | null }) => Promise<void>;

/** Categories a fixed cost can have: everything but income, transfers and investments. */
const COST_CATEGORIES = BUDGET_CATEGORIES.filter((category) => category !== "Income" && category !== "Transfers" && category !== "Investments");

/**
 * One fixed monthly cost in Your setup, edited in place: name, amount (from
 * the month shown onward) and due day save when the field is left or Enter
 * is pressed. "More" opens the category, the words that find it in a
 * statement, the group it's in, stopping it and deleting it.
 */
export function FixedCostRow({ line, month, groups, groupId, onSaved, busy }: { line: SetupLine; month: string; groups: { id: string; name: string }[]; groupId: string | null; onSaved: SaveResult; busy: boolean }) {
  const [name, setName] = useState(line.name);
  const [amount, setAmount] = useState(line.amount ? String(line.amount) : "");
  const [dueDay, setDueDay] = useState(line.dueDay ? String(line.dueDay) : "");
  const [payee, setPayee] = useState(line.payee ?? "");
  const [open, setOpen] = useState(false);

  const patch = async (body: Record<string, unknown>, text: string) =>
    onSaved(
      text,
      await budgetRequest("/api/budget/items", "PATCH", {
        id: line.id,
        ...body,
      }),
    );
  const saveName = () => {
    if (name.trim() && name.trim() !== line.name) void patch({ name: name.trim() }, `Renamed to ${name.trim()}.`);
    else setName(line.name);
  };
  const saveAmount = () => {
    const value = amount === "" ? 0 : Number(amount);
    if (!Number.isFinite(value) || value < 0 || value === line.amount) return;
    void patch({ amount: value, fromMonth: month }, `${line.name}: ${inrFull(value)} from ${fmtMonth(month)} onward.`);
  };
  const saveDueDay = () => {
    const value = dueDay === "" ? null : Number(dueDay);
    if (value === line.dueDay || (value !== null && !(Number.isInteger(value) && value >= 1 && value <= 31))) return;
    void patch({ dueDay: value }, value ? `${line.name} is due on day ${value}.` : `${line.name} has no due day.`);
  };
  const onEnter = (save: () => void) => (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Enter") {
      event.preventDefault();
      save();
    }
  };

  return (
    <li className={`setup-row${line.amount ? "" : " unset"}`}>
      <input className="setup-name" aria-label={`Name of ${line.name}`} value={name} maxLength={80} onChange={(event) => setName(event.target.value)} onBlur={saveName} onKeyDown={onEnter(saveName)} />
      <label className="setup-amount">
        <span aria-hidden>₹</span>
        <input
          aria-label={`${line.name} per month in rupees`}
          type="number"
          min={0}
          step="any"
          inputMode="decimal"
          value={amount}
          placeholder="amount"
          onChange={(event) => setAmount(event.target.value)}
          onBlur={saveAmount}
          onKeyDown={onEnter(saveAmount)}
        />
      </label>
      <label className="setup-due">
        <span aria-hidden>day</span>
        <input
          aria-label={`${line.name} due day of the month`}
          type="number"
          min={1}
          max={31}
          inputMode="numeric"
          value={dueDay}
          placeholder="–"
          onChange={(event) => setDueDay(event.target.value)}
          onBlur={saveDueDay}
          onKeyDown={onEnter(saveDueDay)}
        />
      </label>
      <button type="button" className="btn ghost sm" aria-expanded={open} aria-label={`More for ${line.name}`} onClick={() => setOpen(!open)}>
        More
      </button>
      <span className="setup-note small mute">
        {[
          line.category,
          line.counted ? (line.shareOfSalary != null && line.amount ? `${(line.shareOfSalary * 100).toFixed(1)}% of salary` : null) : "not counted: card spending is variable",
          line.changesLater ? `${inrFull(line.changesLater.amount)} from ${fmtMonth(line.changesLater.fromMonth)}` : null,
          line.stopsMonth ? `stops after ${fmtMonth(line.stopsMonth)}` : null,
        ]
          .filter(Boolean)
          .join(" · ")}
      </span>
      {open && (
        <div className="setup-more">
          <label className="field">
            <span>Category</span>
            <select value={line.category} disabled={busy} onChange={(event) => isBudgetCategory(event.target.value) && void patch({ category: event.target.value }, `${line.name} is now ${event.target.value}.`)}>
              {COST_CATEGORIES.map((category) => (
                <option key={category}>{category}</option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>Group</span>
            <select value={groupId ?? ""} disabled={busy} onChange={(event) => void patch({ parentId: event.target.value || null }, `${line.name} moved.`)}>
              <option value="">On its own</option>
              {groups.map((group) => (
                <option key={group.id} value={group.id}>
                  {group.name}
                </option>
              ))}
            </select>
          </label>
          <label className="field" style={{ gridColumn: "1 / -1" }}>
            <span>Words in the statement line that mean it was paid (comma-separated)</span>
            <input value={payee} maxLength={200} placeholder="e.g. landlord name, rent" onChange={(event) => setPayee(event.target.value)} onBlur={() => payee !== (line.payee ?? "") && void patch({ payee }, `Match words for ${line.name} saved.`)} />
          </label>
          <div
            className="row-actions"
            style={{
              justifyContent: "flex-start",
              flexWrap: "wrap",
              gridColumn: "1 / -1",
            }}
          >
            {line.stopsMonth ? (
              <button type="button" className="btn sm" disabled={busy} onClick={() => void patch({ stopsMonth: null }, `${line.name} runs again.`)}>
                Keep it running
              </button>
            ) : (
              <button type="button" className="btn sm" disabled={busy} onClick={() => void patch({ stopsMonth: month }, `${line.name} stops after ${fmtMonth(month)}; earlier months keep it.`)}>
                Stop after {fmtMonth(month)}
              </button>
            )}
            <button
              type="button"
              className="btn ghost sm"
              disabled={busy}
              onClick={async () => {
                if (!window.confirm(`Delete ${line.name} from every month? To keep past months, stop it instead.`)) return;
                await onSaved(`${line.name} deleted.`, await budgetRequest(`/api/budget/items?id=${encodeURIComponent(line.id)}`, "DELETE"));
              }}
            >
              Delete
            </button>
          </div>
        </div>
      )}
    </li>
  );
}
