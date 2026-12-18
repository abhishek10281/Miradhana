"use client";

import { useEffect, useMemo, useState } from "react";
import { useFunds } from "./store";
import { useFundOrders } from "./useFundOrders";
import { buildLedgers, realisedByYear, type StockTrade } from "./stockTrades";
import { combineGains, realisedFundGains, type FundGains } from "./taxYear";
import type { CapitalGains } from "./incomeTax";

/** This year's realised gains from Miradhana's own records, for the Tax tab. */
export interface TaxGains {
  loading: boolean;
  /** stocks and funds together, by tax bucket */
  gains: CapitalGains;
  funds: FundGains;
  stocks: { shortTerm: number; longTerm: number; intraday: number; sales: number; unmatchedQuantity: number };
  /** whether each source answered (false: not set up or the request failed) */
  haveStockTrades: boolean;
  haveFundOrders: boolean;
}

/** Shape of /api/stocks/trades. */
interface TradesResponse {
  configured?: boolean;
  trades?: StockTrade[];
}

/**
 * Realised gains in financial year `fy` from the saved mutual fund orders
 * (matched oldest units first, by fund type from Kite) and the imported
 * equity tradebook. Nothing is stored; it is worked out on each visit.
 */
export function useTaxGains(fy: string): TaxGains {
  const funds = useFunds();
  const fundOrders = useFundOrders();
  const [trades, setTrades] = useState<TradesResponse | null>(null);
  const [tradesFailed, setTradesFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/stocks/trades", { cache: "no-store" })
      .then((response) => response.json())
      .then((body: TradesResponse) => !cancelled && setTrades(body))
      .catch(() => !cancelled && setTradesFailed(true));
    return () => {
      cancelled = true;
    };
  }, []);

  return useMemo(() => {
    const categoryById = Object.fromEntries(funds.map((fund) => [fund.id, fund.category]));
    const fundGains = realisedFundGains(fundOrders.data?.orders ?? [], categoryById, fy);
    const year = realisedByYear(buildLedgers(trades?.trades ?? [])).find((gains) => gains.fy === fy);
    const stocks = {
      shortTerm: year?.shortTermGain ?? 0,
      longTerm: year?.longTermGain ?? 0,
      intraday: year?.intradayGain ?? 0,
      sales: year?.sales ?? 0,
      unmatchedQuantity: year?.unmatchedQuantity ?? 0,
    };
    return {
      loading: (!fundOrders.data && !fundOrders.failed) || (!trades && !tradesFailed),
      gains: combineGains(fundGains.gains, stocks),
      funds: fundGains,
      stocks,
      haveStockTrades: !!trades?.configured && (trades.trades?.length ?? 0) > 0,
      haveFundOrders: !!fundOrders.data?.configured && fundOrders.data.orders.length > 0,
    };
  }, [funds, fundOrders, trades, tradesFailed, fy]);
}
