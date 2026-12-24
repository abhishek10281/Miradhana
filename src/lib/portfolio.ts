"use client";

import { create } from "zustand";
import { useMemo } from "react";
import type { PortfolioPayload, SipInfo, StockHolding } from "@/lib/portfolioData";
import type { Holding } from "@/lib/types";
import type { BrokerId } from "@/lib/brokers";

export type { StockHolding };

type Status = "idle" | "loading" | "ready" | "error";

interface PortfolioState {
  status: Status;
  refreshing: boolean;
  data: PortfolioPayload | null;
  error: string | null;
  loadedAt: number;
  load: (options?: { quiet?: boolean }) => Promise<void>;
  reset: () => void;
}

/** The signed-in user's portfolio, fetched from /api/portfolio (fresh from Kite on every load). */
export const usePortfolioStore = create<PortfolioState>((set, get) => ({
  status: "idle",
  refreshing: false,
  data: null,
  error: null,
  loadedAt: 0,
  load: async ({ quiet } = {}) => {
    if (get().refreshing) return;
    set(get().data ? { refreshing: true } : { status: "loading", refreshing: true });
    try {
      const response = await fetch("/api/portfolio", { cache: "no-store" });
      if (!response.ok) {
        const answer = (await response.json().catch(() => ({}))) as { error?: string };
        throw new Error(response.status === 401 ? "Your session expired. Sign in again." : response.status === 503 && answer.error ? answer.error : `Couldn't load your portfolio (${response.status}).`);
      }
      const data = (await response.json()) as PortfolioPayload;
      set({ data, status: "ready", error: null, refreshing: false, loadedAt: Date.now() });
    } catch (error) {
      set({ status: get().data ? "ready" : "error", error: quiet ? get().error : error instanceof Error ? error.message : "Couldn't load", refreshing: false });
    }
  },
  reset: () => set({ status: "idle", data: null, error: null, loadedAt: 0, refreshing: false }),
}));

const sum = (holdings: { invested: number; current: number }[]) => ({
  invested: holdings.reduce((total, holding) => total + holding.invested, 0),
  current: holdings.reduce((total, holding) => total + holding.current, 0),
});

/** Portfolio data plus totals, as components use it. */
export interface Portfolio {
  ready: boolean;
  /** loading failed and there is nothing from before to show: not the same as an empty portfolio */
  failed: boolean;
  empty: boolean;
  source: PortfolioPayload["source"];
  kite: PortfolioPayload["kite"];
  /** brokers read fresh on this load (empty when showing a saved snapshot) */
  liveBrokers: BrokerId[];
  /** the demo's made-up portfolio, which the first real connection or upload replaces */
  madeUp: boolean;
  asOf: string | null;
  funds: Holding[];
  stocks: StockHolding[];
  sips: Record<string, SipInfo>;
  fundTotals: { invested: number; current: number };
  stockTotals: { invested: number; current: number };
  invested: number;
  current: number;
}

/** The portfolio in the browser with totals for funds, stocks and both, recomputed when data loads. */
export function usePortfolio(): Portfolio {
  const { data, status } = usePortfolioStore();
  return useMemo(() => {
    const funds = data?.funds ?? [];
    const stocks = data?.stocks ?? [];
    const fundTotals = sum(funds);
    const stockTotals = sum(stocks);
    return {
      ready: status === "ready" || Boolean(data),
      failed: status === "error" && !data,
      empty: !funds.length && !stocks.length,
      source: data?.source ?? "none",
      kite: data?.kite ?? "unavailable",
      liveBrokers: data?.liveBrokers ?? [],
      madeUp: Boolean(data?.madeUp),
      asOf: data?.asOf ?? null,
      funds,
      stocks,
      sips: data?.sips ?? {},
      fundTotals,
      stockTotals,
      invested: fundTotals.invested + stockTotals.invested,
      current: fundTotals.current + stockTotals.current,
    };
  }, [data, status]);
}
