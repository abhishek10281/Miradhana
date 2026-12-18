"use client";

import { useCallback, useEffect, useState } from "react";
import type { MfPlan, PlanTransaction } from "./mfWithdrawals";

/** What `/api/finance/mf-plans` answers. */
export interface MfPlansData {
  configured: boolean;
  /** the migration to run when the plan tables are missing */
  needsMigration?: string;
  error?: string;
  plans: MfPlan[];
  /** recorded redemptions and switches, newest first */
  transactions: PlanTransaction[];
}

/** The signed-in person's SWP/STP plans and recorded transactions (null while loading), with a way to load them again after a change. */
export function useMfPlans(): { data: MfPlansData | null; failed: boolean; reload: () => void } {
  const [data, setData] = useState<MfPlansData | null>(null);
  const [failed, setFailed] = useState(false);
  const [version, setVersion] = useState(0);
  useEffect(() => {
    let cancelled = false;
    fetch("/api/finance/mf-plans", { cache: "no-store" })
      .then(async (response) => {
        const body = (await response.json().catch(() => ({}))) as Partial<MfPlansData>;
        if (cancelled) return;
        setFailed(false);
        setData({
          configured: body.configured !== false,
          needsMigration: body.needsMigration,
          error: body.error ?? (response.ok ? undefined : `server error ${response.status}`),
          plans: body.plans ?? [],
          transactions: body.transactions ?? [],
        });
      })
      .catch(() => !cancelled && setFailed(true));
    return () => {
      cancelled = true;
    };
  }, [version]);
  const reload = useCallback(() => setVersion((previous) => previous + 1), []);
  return { data, failed, reload };
}

/** Send JSON to a Miradhana route; answers the parsed body, with `error` set when the request failed. */
export async function sendJson(url: string, method: "POST" | "DELETE", body?: unknown): Promise<Record<string, unknown> & { error?: string }> {
  try {
    const response = await fetch(url, { method, headers: body === undefined ? undefined : { "content-type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
    const parsed = (await response.json().catch(() => ({}))) as Record<string, unknown>;
    if (!response.ok) return { ...parsed, error: typeof parsed.error === "string" ? parsed.error : `server error ${response.status}` };
    return parsed;
  } catch {
    return { error: "Couldn't reach Miradhana. Try again." };
  }
}
