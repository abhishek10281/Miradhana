"use client";

import { useCallback, useEffect, useState } from "react";
import { fmtMonth } from "@/lib/format";
import type { BudgetView } from "@/lib/budget";
import { PageTabs } from "@/components/PageTabs";
import { Spending } from "../Spending";
import { BudgetSetup } from "./BudgetSetup";
import { BudgetSummary } from "./BudgetSummary";
import { SalaryShare } from "./SalaryShare";
import { PlannedItems } from "./PlannedItems";
import { BudgetExtras } from "./BudgetExtras";
import { StatementImport } from "./StatementImport";
import { BudgetTransactions } from "./BudgetTransactions";
import { SpendingPatterns } from "./SpendingPatterns";
import { CategoryRules } from "./CategoryRules";

/**
 * Budget: one month at a time, in three tabs. This month (what's left, where
 * the salary went, bills to pay, extras), Transactions (statements, lines and
 * patterns) and Setup (salary, fixed costs, category rules). Loads the month
 * from /api/budget and reloads after every change.
 */
export function Budget() {
  const [month, setMonth] = useState<string | null>(null);
  const [view, setView] = useState<BudgetView | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async (target: string | null) => {
    setLoading(true);
    const response = await fetch(`/api/budget${target ? `?month=${target}` : ""}`, { cache: "no-store" }).catch(() => null);
    const answer: BudgetView | null = response ? await response.json().catch(() => null) : null;
    setView(answer);
    setLoading(false);
  }, []);
  useEffect(() => {
    void load(month);
  }, [month, load]);
  const reload = useCallback(() => load(month), [load, month]);

  if (loading && !view) {
    return (
      <div aria-busy="true" aria-label="Loading the budget">
        <div className="sk" style={{ height: 92, marginBottom: 24 }} />
        <div className="sk" style={{ height: 320 }} />
      </div>
    );
  }
  if (!view || view.configured === false) {
    return (
      <div className="empty">
        <strong>The budget needs the database</strong>Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY, then run migration 0004_budget.sql.
      </div>
    );
  }
  if (view.error || !view.summary) return <p className="notice bad">{view.error ?? "Couldn't load the budget."}</p>;

  return (
    <div aria-busy={loading}>
      <div className="chips" role="group" aria-label="Month" style={{ marginBottom: 16 }}>
        {view.months.map((option) => (
          <button key={option} type="button" className={`chip${option === view.month ? " on" : ""}`} aria-pressed={option === view.month} onClick={() => setMonth(option)}>
            {fmtMonth(option)}
          </button>
        ))}
      </div>
      <PageTabs
        label="Budget"
        tabs={[
          {
            key: "month",
            label: "This month",
            content: (
              <>
                <BudgetSummary summary={view.summary} />
                <SalaryShare summary={view.summary} />
                <PlannedItems view={view} reload={reload} />
                <BudgetExtras month={view.month} extras={view.summary.extras} reload={reload} />
              </>
            ),
          },
          {
            key: "transactions",
            label: "Transactions",
            content: (
              <>
                <StatementImport rules={view.rules} onImported={(latestMonth) => (latestMonth === view.month ? void reload() : setMonth(latestMonth))} />
                <BudgetTransactions view={view} reload={reload} />
                <SpendingPatterns patterns={view.patterns} month={view.month} />
                <Spending />
              </>
            ),
          },
          {
            key: "setup",
            label: "Setup",
            content: (
              <>
                <BudgetSetup view={view} reload={reload} />
                <CategoryRules rules={view.rules} reload={reload} />
              </>
            ),
          },
        ]}
      />
    </div>
  );
}
