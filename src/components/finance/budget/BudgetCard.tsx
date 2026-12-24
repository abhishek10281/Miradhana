"use client";

import { AppLink } from "@/components/AppLink";
import { useEffect, useState } from "react";
import { fmtMonth, inr, inrFull } from "@/lib/format";
import type { BudgetView } from "@/lib/budget";

/** Overview card: "₹x left this month, y% of salary spent", linking to Budget. Hidden without the database. */
export function BudgetCard() {
  const [view, setView] = useState<BudgetView | null>(null);
  useEffect(() => {
    fetch("/api/budget", { cache: "no-store" })
      .then((response) => (response.ok ? response.json() : null))
      .then((answer: BudgetView | null) => setView(answer))
      .catch(() => undefined);
  }, []);
  const summary = view?.configured && !view.error ? view.summary : null;
  if (!summary) return null;
  const overdue = summary.planned.filter((row) => !row.isGroup && (row.status === "overdue" || row.status === "missed")).length;
  return (
    <section className="section" aria-labelledby="budget-card-h">
      <div className="section-head">
        <h2 id="budget-card-h">This month</h2>
        <AppLink href="/budget" className="small">
          Open budget
        </AppLink>
      </div>
      <div className="grid cols-3">
        <AppLink href="/budget" className="tile">
          <span className="tile-name">
            <span className="navdot" style={{ background: "var(--accent-2)" }} />
            Budget · {fmtMonth(summary.month)}
          </span>
          <span className="figure">{summary.left != null ? `${summary.left < 0 ? "−" : ""}${inrFull(Math.abs(summary.left))} left` : `${inrFull(summary.spent)} spent`}</span>
          <span className="what">
            {[
              summary.spentShare != null ? `${Math.round(summary.spentShare * 100)}% of salary spent` : "set your salary to see what's left",
              summary.stillDue > 0 ? `${inr(summary.stillDue)} still due` : null,
              overdue ? `${overdue} overdue` : null,
            ]
              .filter(Boolean)
              .join(" · ")}
          </span>
        </AppLink>
      </div>
    </section>
  );
}
