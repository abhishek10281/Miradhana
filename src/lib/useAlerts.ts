"use client";

import { useEffect, useMemo } from "react";
import { create } from "zustand";
import { activeAlerts, visibleAlerts, type Alert, type AlertInputs } from "./alerts";
import type { BudgetView } from "./budget";
import type { MoveRow, SipRow } from "./insights";
import { useFunds, useSettings } from "./store";

/** Reload the history and budget after this long, when an alert view mounts again. */
const STALE_AFTER_MS = 5 * 60_000;

interface AlertSources {
  history: AlertInputs["history"];
  budget: AlertInputs["budget"];
  loadedAt: number;
  loading: boolean;
  load: () => Promise<void>;
}

interface HistoryAnswer {
  configured?: boolean;
  investments?: MoveRow[];
  sips?: SipRow[];
  snapshots?: { taken_at: string }[];
}

/** The two answers the alert rules read besides the portfolio: SIP history and this month's budget. Loaded once and shared by the nav badge and the home card. */
const useAlertSources = create<AlertSources>((set, get) => ({
  history: null,
  budget: null,
  loadedAt: 0,
  loading: false,
  load: async () => {
    if (get().loading) return;
    set({ loading: true });
    const readJson = async <Answer>(path: string): Promise<Answer | null> => {
      try {
        const response = await fetch(path, { cache: "no-store" });
        return response.ok ? ((await response.json()) as Answer) : null;
      } catch {
        return null;
      }
    };
    const [history, budget] = await Promise.all([readJson<HistoryAnswer>("/api/finance/history"), readJson<BudgetView>("/api/budget")]);
    set({
      history: history?.configured ? { sips: history.sips ?? [], moves: history.investments ?? [], trackingSince: history.snapshots?.[0]?.taken_at ?? null } : null,
      budget: budget?.configured && !budget.error && budget.summary ? { month: budget.summary.month, planned: budget.summary.planned } : null,
      loadedAt: Date.now(),
      loading: false,
    });
  },
}));

/** Alerts for the signed-in person: what the switched-on rules raise today, and which of those aren't dismissed or snoozed. */
export function useAlerts(): { visible: Alert[]; all: Alert[] } {
  const funds = useFunds();
  const targetSplit = useSettings((state) => state.targetSplit);
  const rules = useSettings((state) => state.alertRules);
  const dismissals = useSettings((state) => state.alertDismissals);
  const { history, budget } = useAlertSources();
  useEffect(() => {
    const sources = useAlertSources.getState();
    if (Date.now() - sources.loadedAt > STALE_AFTER_MS) sources.load();
  }, []);
  return useMemo(() => {
    const all = activeAlerts({ funds, targetSplit, history, budget }, rules);
    return { all, visible: visibleAlerts(all, dismissals) };
  }, [funds, targetSplit, history, budget, rules, dismissals]);
}
