"use client";

import { useState } from "react";
import { fmtMonth, inrFull } from "@/lib/format";
import { starterPlan, type BudgetCategory, type BudgetView, type SetupGroup } from "@/lib/budget";
import { budgetRequest } from "@/lib/budgetClient";
import { FixedCostRow, type SaveResult } from "./FixedCostRow";

const percent = (share: number | null) => (share == null ? "" : ` · ${share > 0 && share < 0.01 ? "under 1" : Math.round(share * 100)}% of salary`);

/** The category most of a group's items have, for a new item added to it (Bills when it's empty). */
function usualCategory(group: SetupGroup): BudgetCategory {
  const counts = new Map<BudgetCategory, number>();
  for (const line of group.lines) counts.set(line.category, (counts.get(line.category) ?? 0) + 1);
  return [...counts.entries()].sort((left, right) => right[1] - left[1])[0]?.[0] ?? "Bills";
}

/** Adds an item to a group in one line: name and amount. */
function AddToGroup({ group, month, onSaved, busy }: { group: SetupGroup; month: string; onSaved: SaveResult; busy: boolean }) {
  const [name, setName] = useState("");
  const [amount, setAmount] = useState("");
  return (
    <form
      className="setup-add"
      onSubmit={async (event) => {
        event.preventDefault();
        if (!name.trim()) return;
        const outcome = await budgetRequest("/api/budget/items", "POST", {
          name: name.trim(),
          amount: Number(amount) || 0,
          fromMonth: month,
          category: usualCategory(group),
          parentId: group.id,
        });
        if (outcome.ok) {
          setName("");
          setAmount("");
        }
        await onSaved(`${name.trim()} added to ${group.name}.`, outcome);
      }}
    >
      <input aria-label={`New item in ${group.name}`} value={name} maxLength={80} placeholder={`Add to ${group.name}…`} onChange={(event) => setName(event.target.value)} />
      <label className="setup-amount">
        <span aria-hidden>₹</span>
        <input aria-label="Its amount per month in rupees" type="number" min={0} step="any" inputMode="decimal" value={amount} placeholder="amount" onChange={(event) => setAmount(event.target.value)} />
      </label>
      <button type="submit" className="btn sm" disabled={busy || !name.trim()}>
        Add
      </button>
    </form>
  );
}

/** Rename or delete a group: a small button at the bottom of the group that opens a one-line form. */
function GroupActions({ group, onSaved, busy }: { group: SetupGroup; onSaved: SaveResult; busy: boolean }) {
  const [name, setName] = useState(group.name);
  const [open, setOpen] = useState(false);
  if (!open) {
    return (
      <div className="setup-group-actions">
        <button type="button" className="btn ghost sm" onClick={() => setOpen(true)}>
          Rename or delete {group.name}
        </button>
      </div>
    );
  }
  return (
    <div className="setup-group-actions">
      <form
        className="setup-add"
        onSubmit={async (event) => {
          event.preventDefault();
          if (name.trim() && name.trim() !== group.name)
            await onSaved(
              `Group renamed to ${name.trim()}.`,
              await budgetRequest("/api/budget/items", "PATCH", {
                id: group.id,
                name: name.trim(),
              }),
            );
        }}
      >
        <input aria-label={`New name for the ${group.name} group`} value={name} maxLength={80} onChange={(event) => setName(event.target.value)} />
        <button type="submit" className="btn sm" disabled={busy || !name.trim() || name.trim() === group.name}>
          Rename
        </button>
        <button
          type="button"
          className="btn ghost sm"
          disabled={busy}
          onClick={async () => {
            if (!window.confirm(`Delete ${group.name} and everything in it from every month?`)) return;
            await onSaved(`${group.name} deleted.`, await budgetRequest(`/api/budget/items?id=${encodeURIComponent(group.id!)}`, "DELETE"));
          }}
        >
          Delete group
        </button>
        <button type="button" className="btn ghost sm" onClick={() => setOpen(false)}>
          Cancel
        </button>
      </form>
    </div>
  );
}

/**
 * Your setup → Fixed monthly costs: groups (Home, Family, Utilities...) with
 * their items edited in place, each group's subtotal and share of salary.
 * Groups with an item still missing its amount open by themselves. Add an
 * item to a group in one line, add or rename groups, and add the suggested
 * starter items someone doesn't have yet.
 */
export function FixedCosts({ view, reload }: { view: BudgetView; reload: () => Promise<void> }) {
  const { setup, month } = view;
  const [message, setMessage] = useState<{
    text: string;
    bad?: boolean;
  } | null>(null);
  const [busy, setBusy] = useState(false);
  const [groupName, setGroupName] = useState("");
  // Groups the person opened or closed; the rest open by themselves while an item has no amount.
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({});
  const groups = setup.groups.filter((group) => group.id !== null);
  const loose = setup.groups.filter((group) => group.id === null);
  const groupOptions = groups.map((group) => ({
    id: group.id!,
    name: group.name,
  }));
  const suggestions = starterPlan(view.items, month).add.filter((item) => !item.isGroup);

  const onSaved: SaveResult = async (text, outcome) => {
    setMessage(outcome.ok ? { text } : { text: outcome.error ?? "Couldn't save.", bad: true });
    if (outcome.ok) {
      setBusy(true);
      await reload();
      setBusy(false);
    }
  };

  return (
    <div className="setup-block">
      <h3>Fixed monthly costs</h3>
      <p className="small mute" style={{ margin: "0 0 12px" }}>
        Amounts apply from {fmtMonth(month)} onward; earlier months keep theirs. Leave an amount empty for things you don&apos;t pay.
      </p>
      {groups.map((group) => {
        const unset = group.lines.filter((line) => !line.amount).length;
        return (
          <details
            key={group.id}
            className="grp setup-group"
            open={openGroups[group.id!] ?? (unset > 0 || group.lines.length === 0)}
            onToggle={(event) => {
              const isOpen = event.currentTarget.open;
              setOpenGroups((current) => (current[group.id!] === isOpen ? current : { ...current, [group.id!]: isOpen }));
            }}
          >
            <summary>
              <span className="grp-title">{group.name}</span>
              <span className="small">
                <b>{inrFull(group.subtotal)}</b>
                <span className="mute">
                  {percent(group.shareOfSalary)} · {group.lines.length} item
                  {group.lines.length === 1 ? "" : "s"}
                  {unset ? ` · ${unset} without an amount` : ""}
                </span>
              </span>
            </summary>
            <ul className="setup-rows">
              {group.lines.map((line) => (
                <FixedCostRow key={`${line.id}-${line.amount}-${line.dueDay}-${line.name}-${month}`} line={line} month={month} groups={groupOptions} groupId={group.id} onSaved={onSaved} busy={busy} />
              ))}
            </ul>
            <AddToGroup group={group} month={month} onSaved={onSaved} busy={busy} />
            <GroupActions key={group.name} group={group} onSaved={onSaved} busy={busy} />
          </details>
        );
      })}
      {loose.length > 0 && (
        <div className="grp setup-group setup-loose">
          <ul className="setup-rows">
            {loose.map((group) => (
              <FixedCostRow key={`${group.lines[0].id}-${group.lines[0].amount}-${group.lines[0].dueDay}-${group.lines[0].name}-${month}`} line={group.lines[0]} month={month} groups={groupOptions} groupId={null} onSaved={onSaved} busy={busy} />
            ))}
          </ul>
        </div>
      )}
      <div className="setup-footer">
        {/* Before migration 0008 a group only exists through its items, so a new empty group isn't offered. */}
        {view.setupReady && (
          <form
            className="setup-add"
            onSubmit={async (event) => {
              event.preventDefault();
              if (!groupName.trim()) return;
              const outcome = await budgetRequest("/api/budget/items", "POST", {
                name: groupName.trim(),
                isGroup: true,
                fromMonth: month,
              });
              if (outcome.ok) setGroupName("");
              await onSaved(`${groupName.trim()} added. Add its items below it.`, outcome);
            }}
          >
            <input aria-label="New group name" value={groupName} maxLength={80} placeholder="New group, e.g. Car, Pets, Loans" onChange={(event) => setGroupName(event.target.value)} />
            <button type="submit" className="btn sm" disabled={busy || !groupName.trim()}>
              Add group
            </button>
          </form>
        )}
        {suggestions.length > 0 && (
          <button
            type="button"
            className="btn ghost sm"
            disabled={busy}
            onClick={async () => onSaved(`Added ${suggestions.length} suggested items. Fill in the ones you pay; delete the rest.`, await budgetRequest("/api/budget/starter", "POST", { month }))}
          >
            Add suggestions:{" "}
            {suggestions
              .slice(0, 4)
              .map((item) => item.name)
              .join(", ")}
            {suggestions.length > 4 ? ` and ${suggestions.length - 4} more` : ""}
          </button>
        )}
      </div>
      {message && (
        <p className={`notice ${message.bad ? "bad" : "ok"}`} role="status" style={{ marginTop: 12 }}>
          {message.text}
        </p>
      )}
    </div>
  );
}
