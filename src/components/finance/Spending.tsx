"use client";

import { useState } from "react";
import { useSettings } from "@/lib/store";
import { fmtMonth } from "@/lib/format";
import { SPEND_CATS, type SpendCat } from "@/lib/insights";
import { AllocationBar } from "@/components/viz";
import { useUndoable } from "@/lib/undo";

const CAT_COLOR: Record<SpendCat, string> = {
  Food: "#b4533c",
  Groceries: "#2f7a5c",
  Shopping: "#6a5fb0",
  Travel: "#4b6fa8",
  Bills: "#7a8b3a",
  Rent: "#a64d6e",
  Health: "#2c7a7b",
  Fun: "#b07a1f",
  Fuel: "#8a6a3a",
  Education: "#3a6a8a",
  Other: "#8a8a8a",
};
const monthLabel = (monthKey: string) => fmtMonth(monthKey);

/**
 * Budget → Earlier imports: monthly totals by category from the
 * old statement import (kept in synced settings, never transactions). New
 * statements go through the budget's importer above, so this only shows
 * months already saved and lets you remove them. Renders nothing when there
 * are none.
 */
export function Spending() {
  const spending = useSettings((state) => state.spending);
  const setSpending = useSettings((state) => state.setSpending);
  const undoable = useUndoable();
  const months = Object.keys(spending).sort().reverse();
  const [selectedMonth, setSel] = useState<string | null>(null);
  const month = selectedMonth && spending[selectedMonth] ? selectedMonth : months[0];
  const monthSpend = month ? spending[month] : null;
  return (
    <>
      {months.length > 0 && monthSpend && (
        <section className="panel section" aria-labelledby="sp-mo-h">
          <div className="panel-head">
            <h2 id="sp-mo-h">Earlier imports · totals by category</h2>
            <button type="button" className="btn ghost sm" onClick={() => undoable(`${monthLabel(month!)} removed`, () => setSpending(Object.fromEntries(Object.entries(spending).filter(([monthKey]) => monthKey !== month))))}>
              Remove {monthLabel(month!)}
            </button>
          </div>
          <div className="chips" style={{ marginBottom: 12 }}>
            {months.map((monthOption) => (
              <button key={monthOption} type="button" className={`chip${monthOption === month ? " on" : ""}`} onClick={() => setSel(monthOption)}>
                {monthLabel(monthOption)}
              </button>
            ))}
          </div>
          <AllocationBar
            label={`Spending in ${monthLabel(month!)}`}
            parts={SPEND_CATS.filter((category) => (monthSpend[category] ?? 0) > 0)
              .sort((left, right) => (monthSpend[right] ?? 0) - (monthSpend[left] ?? 0))
              .map((category): { key: string; label: string; value: number; color: string } => ({ key: category, label: category, value: monthSpend[category] ?? 0, color: CAT_COLOR[category] }))}
          />
        </section>
      )}
    </>
  );
}
