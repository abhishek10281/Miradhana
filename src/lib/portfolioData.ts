/** Shapes shared by /api/portfolio and the client portfolio store. */
import type { Holding } from "@/lib/types";

/** A stock holding as `/api/portfolio` returns it. */
export interface StockHolding {
  symbol: string;
  exchange: string;
  isin: string;
  kind: string;
  quantity: number;
  avgPrice: number;
  lastPrice: number;
  invested: number;
  current: number;
  dayChangePct: number;
}

/** A fund's SIP as `/api/portfolio` returns it. */
export interface SipInfo {
  amount: number;
  status: "active" | "paused";
  stepUp: boolean;
  pausedAmount?: number;
  fund: string;
}

type KiteStatus = "live" | "expired" | "no-keys" | "error" | "unavailable";

/** What `/api/portfolio` returns: holdings, SIPs, when they were read and where from. */
export interface PortfolioPayload {
  /** live: fetched from Kite just now · saved: last snapshot in the database · none: nothing yet */
  source: "live" | "saved" | "none";
  /** how a live fetch reached Kite: the user's own Kite Connect app, or quick connect (Kite MCP, no SIPs) */
  via?: "app" | "mcp";
  asOf: string | null;
  kite: KiteStatus;
  kiteMessage?: string;
  funds: Holding[];
  stocks: StockHolding[];
  sips: Record<string, SipInfo>;
}
