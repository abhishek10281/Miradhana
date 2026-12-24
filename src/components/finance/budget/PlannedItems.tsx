"use client";

import { AppLink } from "@/components/AppLink";
import { useState } from "react";
import { fmtDate, fmtMonth, inrFull } from "@/lib/format";
import type { BudgetView, PlannedRow } from "@/lib/budget";
import { budgetRequest } from "@/lib/budgetClient";

/** 1 → "1st", 22 → "22nd", 13 → "13th". */
const ordinal = (day: number) => `${day}${day % 100 >= 11 && day % 100 <= 13 ? "th" : (["th", "st", "nd", "rd"][day % 10] ?? "th")}`;
const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;
const dueDate = (month: string, dueDay: number | null) => (dueDay ? fmtDate(`${month}-${String(dueDay).padStart(2, "0")}T00:00:00`, false) : null);

/** Status pill text and tone: words carry the meaning, colour only repeats it. */
function statusOf(row: PlannedRow, month: string): { text: string; tone: "ok" | "warn" | "bad" | "" } {
  const due = dueDate(month, row.dueDay);
  switch (row.status) {
    case "paid":
      return {
        text: row.byHand ? "Paid (ticked)" : row.paidOn ? `Paid ${fmtDate(row.paidOn, false)}` : "Paid",
        tone: "ok",
      };
    case "late":
      // A group has no date of its own: it's late when one of its items was paid late.
      return {
        text: row.paidOn ? `Late · paid ${fmtDate(row.paidOn, false)}` : "Paid, one late",
        tone: "warn",
      };
    case "overdue":
      return { text: due ? `Overdue since ${due}` : "Overdue", tone: "bad" };
    case "missed":
      return { text: "Not paid", tone: "bad" };
    case "due":
      return { text: due ? `Due ${due}` : "Due", tone: "" };
    default:
      return { text: due ? `Due ${due}` : "Coming", tone: "" };
  }
}

/**
 * Bills this month: each fixed cost from Your setup that has an amount,
 * planned against paid. An item is ticked off from a statement line (payee
 * words, or the same amount and category) or by hand for cash; late and
 * unpaid ones stand out. Amounts, groups and items are changed in Your setup,
 * so this list only says what got paid.
 */
export function PlannedItems({ view, reload }: { view: BudgetView; reload: () => Promise<void> }) {
  const { summary, month } = view;
  const [message, setMessage] = useState<{
    text: string;
    bad?: boolean;
  } | null>(null);
  const [busy, setBusy] = useState(false);
  // Items without an amount are set up in the Setup tab; a group shows when it has something to pay.
  const rows = summary.planned.filter((row) => row.status !== "unset");
  const unsetCount = summary.planned.filter((row) => !row.isGroup && row.status === "unset").length;
  const paidCount = rows.filter((row) => !row.isGroup && (row.status === "paid" || row.status === "late")).length;
  const itemCount = rows.filter((row) => !row.isGroup).length;

  const markPaid = async (row: PlannedRow, paid: boolean) => {
    setBusy(true);
    const outcome = await budgetRequest("/api/budget/month", "PUT", {
      month,
      paid: { id: row.id, paid },
    });
    setMessage(
      outcome.ok
        ? {
            text: paid ? `${row.name} ticked off for ${fmtMonth(month)}.` : `${row.name} no longer ticked.`,
          }
        : { text: outcome.error ?? "Couldn't save.", bad: true },
    );
    if (outcome.ok) await reload();
    setBusy(false);
  };

  return (
    <section className="panel section" aria-labelledby="budget-planned-h">
      <div className="panel-head">
        <h2 id="budget-planned-h">Bills this month</h2>
        <span className="small mute">
          {paidCount} of {itemCount} paid · {inrFull(summary.plannedTotal)} planned
        </span>
      </div>
      {rows.length === 0 ? (
        <div className="empty">
          <strong>No bills with an amount in {fmtMonth(month)}</strong>
          <AppLink href="/budget?tab=setup">Fill in your fixed costs</AppLink> and they show here to tick off.
        </div>
      ) : (
        <div className="scroll">
          <table className="cards-sm budget-table">
            <thead>
              <tr>
                <th>Item</th>
                <th>Status</th>
                <th className="num">Planned</th>
                <th className="num">Paid</th>
                <th aria-label="Actions" />
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => {
                const status = statusOf(row, month);
                return (
                  <tr key={row.id} className={row.isGroup ? "group" : row.parentId ? "sub-item" : undefined}>
                    <td>
                      {row.name}
                      <span className="cell-sub">{row.isGroup ? plural(rows.filter((child) => child.parentId === row.id).length, "item") : [row.dueDay ? `due on the ${ordinal(row.dueDay)}` : "no due day", row.category].join(" · ")}</span>
                    </td>
                    <td className="num" style={{ textAlign: "left" }}>
                      <span className={`pill ${status.tone}`}>{status.text}</span>
                    </td>
                    <td className="num" data-hide-sm>
                      {row.planned ? inrFull(row.planned) : "—"}
                    </td>
                    <td className="num" data-hide-sm>
                      {row.actual ? inrFull(row.actual) : "—"}
                      {row.amountDiffers && !row.isGroup && (
                        <span className="cell-sub" style={{ color: "var(--warn)" }}>
                          {row.actual > row.planned ? "more" : "less"} than planned
                        </span>
                      )}
                    </td>
                    <td>
                      <div className="row-actions">
                        {!row.isGroup &&
                          (row.status === "paid" && row.byHand ? (
                            <button type="button" className="btn ghost sm" disabled={busy} onClick={() => void markPaid(row, false)}>
                              Untick
                            </button>
                          ) : row.status !== "paid" && row.status !== "late" ? (
                            <button type="button" className="btn sm" disabled={busy} onClick={() => void markPaid(row, true)} aria-label={`Mark ${row.name} paid`}>
                              Mark paid
                            </button>
                          ) : null)}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {message && (
        <p className={`notice ${message.bad ? "bad" : "ok"}`} role="status" style={{ marginTop: 12 }}>
          {message.text}
        </p>
      )}
      <p className="small mute" style={{ marginTop: 12, maxWidth: "80ch" }}>
        An item is ticked off when a statement line has one of its words (or, without words, the same amount and category). Paid more than 3 days after the due day counts as late. Cash payments: use Mark paid.
        {unsetCount ? (
          <>
            {" "}
            {unsetCount} item{unsetCount === 1 ? " has" : "s have"} no amount: <AppLink href="/budget?tab=setup">set {unsetCount === 1 ? "it" : "them"} in Your setup</AppLink>.
          </>
        ) : null}
      </p>
    </section>
  );
}
