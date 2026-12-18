"use client";

import { useEffect, useState } from "react";
import type { PlanningOrder } from "./planning";

/** What `/api/finance/lots` answers. */
export interface FundOrders {
  configured: boolean;
  error?: string;
  orders: PlanningOrder[];
  /** fund id → day of the month of its first SIP order */
  debitDays: Record<string, number>;
}

/** Saved mutual fund orders for the signed-in user (null while loading; `failed` if the request didn't go through). */
export function useFundOrders(): { data: FundOrders | null; failed: boolean } {
  const [data, setData] = useState<FundOrders | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let cancelled = false;
    fetch("/api/finance/lots", { cache: "no-store" })
      .then(async (response) => {
        const body = (await response.json().catch(() => ({}))) as Partial<FundOrders>;
        if (cancelled) return;
        setData({ configured: body.configured !== false, error: body.error ?? (response.ok || body.configured === false ? undefined : `server error ${response.status}`), orders: body.orders ?? [], debitDays: body.debitDays ?? {} });
      })
      .catch(() => !cancelled && setFailed(true));
    return () => {
      cancelled = true;
    };
  }, []);
  return { data, failed };
}
