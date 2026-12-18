"use client";

import { useEffect } from "react";
import { create } from "zustand";
import type { BudgetView } from "./budget";
import type { SipRow } from "./insights";
import type { InvestmentMove, SipEvent, SnapshotTotals } from "./overview";
import { useMe } from "./me";

/** What `/api/finance/history` answers, as the morning card and weekly review read it. */
export interface OverviewHistory {
  snapshots: SnapshotTotals[];
  moves: InvestmentMove[];
  sipEvents: SipEvent[];
  sips: SipRow[];
}

interface OverviewData {
  /** undefined while loading, null when unavailable */
  history: OverviewHistory | null | undefined;
  /** budget by month (YYYY-MM): undefined while loading, null when unavailable */
  budgets: Record<string, BudgetView | null | undefined>;
  historyRequested: boolean;
  loadHistory: () => void;
  loadBudget: (month: string) => void;
}

const readJson = async <Answer>(path: string): Promise<Answer | null> => {
  try {
    const response = await fetch(path, { cache: "no-store" });
    return response.ok ? ((await response.json()) as Answer) : null;
  } catch {
    return null;
  }
};

/** History and budgets loaded once per visit and shared by the morning card and the weekly review. */
const useOverviewStore = create<OverviewData>((set, get) => ({
  history: undefined,
  budgets: {},
  historyRequested: false,
  loadHistory: () => {
    if (get().historyRequested) return;
    set({ historyRequested: true });
    readJson<{ configured?: boolean; snapshots?: SnapshotTotals[]; investments?: InvestmentMove[]; sipEvents?: SipEvent[]; sips?: SipRow[] }>("/api/finance/history").then((answer) =>
      set({ history: answer?.configured ? { snapshots: answer.snapshots ?? [], moves: answer.investments ?? [], sipEvents: answer.sipEvents ?? [], sips: answer.sips ?? [] } : null }),
    );
  },
  loadBudget: (month) => {
    if (month in get().budgets) return;
    set((state) => ({ budgets: { ...state.budgets, [month]: undefined } }));
    readJson<BudgetView>(`/api/budget?month=${month}`).then((answer) => set((state) => ({ budgets: { ...state.budgets, [month]: answer?.configured && !answer.error && answer.summary ? answer : null } })));
  },
}));

/**
 * Finance history and the budgets of the given months, for Overview. Budgets
 * are skipped (null) when the Budget module is off, whose routes answer 404.
 */
export function useOverviewData(months: string[]): { history: OverviewHistory | null | undefined; budgets: Record<string, BudgetView | null | undefined> } {
  const me = useMe((state) => state.me);
  const budgetAllowed = !me || me.modules.includes("budget");
  const { history, budgets, loadHistory, loadBudget } = useOverviewStore();
  const monthKey = months.join(",");
  useEffect(() => {
    loadHistory();
    if (budgetAllowed) for (const month of monthKey.split(",").filter(Boolean)) loadBudget(month);
  }, [budgetAllowed, monthKey, loadHistory, loadBudget]);
  if (!budgetAllowed) return { history, budgets: Object.fromEntries(months.map((month) => [month, null])) };
  return { history, budgets };
}
