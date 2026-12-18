import type { KiteHolding, KiteMfHolding } from "@/lib/kite";

/**
 * Checking what the kite-sync agent (or a script) sends to
 * POST /api/portfolio/ingest: holdings exactly as Kite returns them. Pure,
 * tested in scripts/test-snapshot-changes.ts.
 */

/** Most rows accepted per list; real portfolios are far smaller. */
const INGEST_MAX_ROWS = 2000;

/** A checked ingest body, or the reason it was refused. */
export type IngestParse = { fundHoldings: KiteMfHolding[]; stockHoldings: KiteHolding[]; error?: undefined } | { error: string };

const isText = (value: unknown, maxLength = 200): value is string => typeof value === "string" && value.length > 0 && value.length <= maxLength;
const isAmount = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value) && value >= 0 && value < 1e12;

/** Validate `{ fundHoldings: [...], stockHoldings: [...] }` (Kite's mutual fund and demat holdings). Both lists must be present: an empty list means "none held". */
export function parseIngest(body: unknown): IngestParse {
  if (!body || typeof body !== "object") return { error: "Send JSON: { fundHoldings: [...], stockHoldings: [...] }." };
  const { fundHoldings, stockHoldings } = body as Record<string, unknown>;
  if (!Array.isArray(fundHoldings) || !Array.isArray(stockHoldings)) return { error: "Both fundHoldings and stockHoldings must be lists (send [] for none)." };
  if (fundHoldings.length > INGEST_MAX_ROWS || stockHoldings.length > INGEST_MAX_ROWS) return { error: `At most ${INGEST_MAX_ROWS} rows per list.` };
  const funds: KiteMfHolding[] = [];
  for (const [index, row] of fundHoldings.entries()) {
    const fund = row as Record<string, unknown>;
    if (!isText(fund?.tradingsymbol, 40) || !isText(fund.fund) || !isAmount(fund.quantity) || !isAmount(fund.average_price) || !isAmount(fund.last_price)) return { error: `fundHoldings[${index}] needs tradingsymbol, fund, quantity, average_price and last_price.` };
    funds.push({ tradingsymbol: fund.tradingsymbol, fund: fund.fund, folio: isText(fund.folio, 40) ? fund.folio : null, quantity: fund.quantity, average_price: fund.average_price, last_price: fund.last_price, ...(isText(fund.last_price_date, 40) ? { last_price_date: fund.last_price_date } : {}) });
  }
  const stocks: KiteHolding[] = [];
  for (const [index, row] of stockHoldings.entries()) {
    const stock = row as Record<string, unknown>;
    if (!isText(stock?.tradingsymbol, 40) || !isText(stock.exchange, 10) || !isAmount(stock.quantity) || !isAmount(stock.average_price) || !isAmount(stock.last_price)) return { error: `stockHoldings[${index}] needs tradingsymbol, exchange, quantity, average_price and last_price.` };
    stocks.push({
      tradingsymbol: stock.tradingsymbol,
      exchange: stock.exchange,
      isin: isText(stock.isin, 20) ? stock.isin : "",
      quantity: stock.quantity,
      ...(isAmount(stock.t1_quantity) ? { t1_quantity: stock.t1_quantity } : {}),
      average_price: stock.average_price,
      last_price: stock.last_price,
      ...(typeof stock.day_change_percentage === "number" && Number.isFinite(stock.day_change_percentage) ? { day_change_percentage: stock.day_change_percentage } : {}),
    });
  }
  return { fundHoldings: funds, stockHoldings: stocks };
}

/** Kite sync tokens: the `cks_` prefix and 43 base64url characters (32 random bytes). */
const SYNC_TOKEN_PATTERN = /^cks_[A-Za-z0-9_-]{43}$/;

/** The Kite sync token from an `Authorization: Bearer <token>` header, or null when it is missing or not shaped like one. */
export function syncTokenFromHeader(header: string | null): string | null {
  const match = header?.match(/^Bearer\s+(\S+)\s*$/i);
  return match && SYNC_TOKEN_PATTERN.test(match[1]) ? match[1] : null;
}
