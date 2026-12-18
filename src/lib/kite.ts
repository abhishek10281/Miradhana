import "server-only";
import { createHash } from "node:crypto";
import type { Category, Holding } from "@/lib/types";

/** Kite Connect v3 (https://kite.trade/docs/connect/v3/). Each user brings their own Personal app. */
const API = "https://api.kite.trade";

/** Kite Connect login page for an app, carrying a one-time state value. */
export const kiteLoginUrl = (apiKey: string, state: string) =>
  `https://kite.zerodha.com/connect/login?v=3&api_key=${encodeURIComponent(apiKey)}&redirect_params=${encodeURIComponent(`state=${state}`)}`;

/** An error answered by the Kite Connect API, with its HTTP status. */
export class KiteError extends Error {
  constructor(message: string, public status: number, public type?: string) {
    super(message);
  }
  /** Token expired or revoked: the user needs to log in to Kite again. */
  get needsLogin() {
    return this.status === 403 || this.type === "TokenException";
  }
}

async function call<T>(path: string, init: RequestInit & { auth?: { apiKey: string; token: string } } = {}): Promise<T> {
  const headers: Record<string, string> = { "X-Kite-Version": "3" };
  if (init.auth) headers.Authorization = `token ${init.auth.apiKey}:${init.auth.token}`;
  const response = await fetch(`${API}${path}`, { ...init, headers: { ...headers, ...(init.headers as Record<string, string>) }, cache: "no-store" });
  const body = (await response.json().catch(() => ({}))) as { status?: string; data?: T; message?: string; error_type?: string };
  if (!response.ok || body.status !== "success") throw new KiteError(body.message ?? `Kite error ${response.status}`, response.status, body.error_type);
  return body.data as T;
}

/** Exchange the request_token from the login redirect for today's access token. */
export async function createSession(apiKey: string, apiSecret: string, requestToken: string) {
  const checksum = createHash("sha256").update(apiKey + requestToken + apiSecret).digest("hex");
  const form = new URLSearchParams({ api_key: apiKey, request_token: requestToken, checksum });
  return call<{ access_token: string; user_id: string; user_name?: string; user_shortname?: string }>("/session/token", {
    method: "POST",
    body: form,
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
  });
}

/** End a Kite Connect session (logout). Errors are ignored. */
export async function deleteSession(apiKey: string, token: string) {
  await call(`/session/token?api_key=${encodeURIComponent(apiKey)}&access_token=${encodeURIComponent(token)}`, { method: "DELETE" }).catch(() => {});
}

/** Kite access tokens expire at 6 AM IST the next day. */
export function tokenExpiry(now = new Date()): Date {
  const indiaTime = new Date(now.getTime() + 5.5 * 3600e3);
  const six = new Date(Date.UTC(indiaTime.getUTCFullYear(), indiaTime.getUTCMonth(), indiaTime.getUTCDate(), 6, 0, 0));
  if (indiaTime >= six) six.setUTCDate(six.getUTCDate() + 1);
  return new Date(six.getTime() - 5.5 * 3600e3);
}

// ---- raw shapes (subset) ----
export interface KiteMfHolding { tradingsymbol: string; fund: string; folio: string | null; average_price: number; last_price: number; last_price_date?: string; quantity: number; pnl?: number }
/** A stock holding as Kite Connect returns it. */
export interface KiteHolding { tradingsymbol: string; exchange: string; isin: string; quantity: number; t1_quantity?: number; average_price: number; last_price: number; day_change_percentage?: number }
/** A SIP as Kite Connect returns it. */
export interface KiteSip { sip_id: string; tradingsymbol: string; fund: string; status: "ACTIVE" | "PAUSED" | "CANCELLED" | string; frequency: string; instalment_amount: number; transaction_type?: string; step_up?: Record<string, number> }

/** A stock holding as Miradhana uses it. */
export interface StockHolding { symbol: string; exchange: string; isin: string; kind: string; quantity: number; avgPrice: number; lastPrice: number; invested: number; current: number; dayChangePct: number }
/** A fund's SIP as Miradhana uses it: monthly amount, status and whether it steps up. */
export interface SipInfo { amount: number; status: "active" | "paused"; stepUp: boolean; pausedAmount?: number; fund: string }

/** Read fund holdings, stock holdings and SIPs from Kite Connect in parallel. */
export async function fetchPortfolio(apiKey: string, token: string) {
  const auth = { apiKey, token };
  const [fundHoldings, stockHoldings, sips] = await Promise.all([
    call<KiteMfHolding[]>("/mf/holdings", { auth }),
    call<KiteHolding[]>("/portfolio/holdings", { auth }),
    call<KiteSip[]>("/mf/sips", { auth }),
  ]);
  return { fundHoldings, stockHoldings, sips };
}

/** A mutual fund order as Kite Connect returns it (/mf/orders lists the last 7 days). */
interface KiteMfOrder {
  order_id: string;
  tradingsymbol: string;
  fund: string;
  transaction_type: "BUY" | "SELL";
  status: string;
  amount: number;
  quantity: number;
  average_price: number;
  variety?: string;
  tag?: string | null;
  purchase_type?: string;
  folio?: string | null;
  order_timestamp?: string | null;
  exchange_timestamp?: string | null;
}

/** Mutual fund orders from the last 7 days, in the shape stored in mf_orders. */
export async function fetchMfOrders(apiKey: string, token: string) {
  const rows = await call<KiteMfOrder[]>("/mf/orders", { auth: { apiKey, token } });
  return rows
    .filter((row) => row.order_id && (row.exchange_timestamp || row.order_timestamp))
    .map((row) => ({
      order_key: row.order_id,
      source: "kite" as const,
      fund_id: row.tradingsymbol || null,
      fund: row.fund || null,
      transaction_type: row.transaction_type,
      is_sip: row.variety === "sip" || /sip/i.test(row.tag ?? "") ? true : null,
      status: row.status,
      amount: row.average_price && row.quantity ? Math.round(row.average_price * row.quantity * 100) / 100 : row.amount,
      units: row.quantity || null,
      nav: row.average_price || null,
      traded_on: String(row.exchange_timestamp || row.order_timestamp).slice(0, 10),
      folio: row.folio ?? null,
    }));
}

// ---- mapping into Miradhana shapes (same rules as the old sync scripts) ----
const toTitle = (text: string) =>
  text
    .replace(/\s*-\s*DIRECT PLAN.*$/i, "")
    .toLowerCase()
    .replace(/\b(\w)/g, (letter) => letter.toUpperCase())
    .replace(/\bElss\b/g, "ELSS")
    .replace(/\bHdfc\b/g, "HDFC")
    .replace(/\bSbi\b/g, "SBI")
    .replace(/\bIcici\b/g, "ICICI");

const categorise = (name: string): Category =>
  /liquid|arbitrage|debt|gilt|bond|overnight|money market|duration/i.test(name) ? "Debt" : /gold|silver/i.test(name) ? "Gold" : "Equity";

const stockKind = (symbol: string) =>
  /GOLD/i.test(symbol) ? "Gold ETF" : /SILVER/i.test(symbol) ? "Silver ETF" : /LIQUID/i.test(symbol) ? "Liquid ETF" : /BEES$/i.test(symbol) ? "Index ETF" : "Stock";

/** Kite fund holdings → Miradhana holdings; the category comes from the fund name unless overridden. */
export function mapFunds(rows: KiteMfHolding[], overrides: Record<string, Category> = {}): Holding[] {
  return rows
    .filter((row) => row.quantity > 0)
    .map((row) => ({
      id: row.tradingsymbol,
      name: toTitle(row.fund),
      folio: row.folio ?? "",
      category: overrides[row.tradingsymbol] ?? categorise(row.fund),
      units: row.quantity,
      avgNav: row.average_price,
      lastNav: row.last_price,
      invested: Math.round(row.average_price * row.quantity),
      current: Math.round(row.last_price * row.quantity),
    }));
}

/** Kite stock holdings → Miradhana stock holdings (only those with quantity). */
export function mapStocks(rows: KiteHolding[]): StockHolding[] {
  return rows
    .map((row) => ({ ...row, qty: row.quantity + (row.t1_quantity ?? 0) }))
    .filter((holding) => holding.qty > 0)
    .map((holding) => ({
      symbol: holding.tradingsymbol,
      exchange: holding.exchange,
      isin: holding.isin,
      kind: stockKind(holding.tradingsymbol),
      quantity: holding.qty,
      avgPrice: holding.average_price,
      lastPrice: holding.last_price,
      invested: Math.round(holding.average_price * holding.qty),
      current: Math.round(holding.last_price * holding.qty),
      dayChangePct: holding.day_change_percentage ?? 0,
    }));
}

const PER_MONTH: Record<string, number> = { monthly: 1, weekly: 52 / 12, quarterly: 1 / 3 };

/** One entry per fund: monthly amount of its active BUY SIPs; paused ones keep their amount aside. */
export function mapSips(rows: KiteSip[]): Record<string, SipInfo> {
  const out: Record<string, SipInfo> = {};
  for (const kiteSip of rows) {
    if (kiteSip.status === "CANCELLED" || (kiteSip.transaction_type && kiteSip.transaction_type !== "BUY")) continue;
    const monthly = Math.round(kiteSip.instalment_amount * (PER_MONTH[kiteSip.frequency] ?? 1));
    const existing = out[kiteSip.tradingsymbol] ?? { amount: 0, status: "paused" as const, stepUp: false, fund: toTitle(kiteSip.fund) };
    if (kiteSip.status === "ACTIVE") {
      existing.amount += monthly;
      existing.status = "active";
    } else {
      existing.pausedAmount = (existing.pausedAmount ?? 0) + monthly;
    }
    if (kiteSip.step_up && Object.keys(kiteSip.step_up).length) existing.stepUp = true;
    out[kiteSip.tradingsymbol] = existing;
  }
  return out;
}
