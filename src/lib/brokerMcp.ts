/**
 * The pure half of talking to brokers' MCP servers (Kite, INDmoney, Upstox,
 * FYERS and Dhan MCP):
 *
 * - **The read-only rule.** `assertReadOnlyCall` is the one gate every MCP
 *   tool call goes through (src/lib/mcpClient.ts calls it before anything is
 *   sent). Only tools on `READ_ONLY_TOOLS` pass: holdings, positions, profile
 *   and mutual fund holdings. Order, GTT, alert, transfer and every other tool
 *   is refused, and so is any argument that names such an action.
 * - **Finding the holdings tool.** Brokers name their tools differently and
 *   change them, so the tools are listed at run time (`tools/list`) and
 *   `pickHoldingsTools` picks the allowed read tools by name and by shape
 *   (callable without arguments Miradhana doesn't know).
 * - **Reading what came back.** `readHoldings` finds the rows in a tool's
 *   JSON answer whatever it's wrapped in, and maps the field names brokers
 *   use (trading_symbol, tradingsymbol, avg_price, ltp, ...).
 * - **OAuth discovery.** The well-known URLs of MCP authorization
 *   (protected-resource metadata, RFC 9728; authorization-server metadata,
 *   RFC 8414) and the `WWW-Authenticate` hint.
 *
 * Tested in scripts/test-broker-mcp.ts.
 */
import type { BrokerId } from "./brokers";
import { fundCategory, fundTitle, stockKind } from "./instruments";
import type { StockHolding } from "./portfolioData";
import type { Holding } from "./types";

// ---- the read-only rule ----

/**
 * Every MCP tool Miradhana may call, on any server. A list of modes means the
 * tool takes a `mode` argument and only those modes are allowed (Kite MCP's
 * `portfolio` and `mutual_funds`); null means the tool takes no mode.
 */
export const READ_ONLY_TOOLS: ReadonlyMap<string, readonly string[] | null> = new Map<string, readonly string[] | null>([
  // Zerodha Kite MCP
  ["portfolio", ["profile", "holdings", "positions"]],
  ["mutual_funds", ["holdings"]],
  // Stock holdings (INDmoney and other servers; the name is found with tools/list)
  ["get_holdings_for_user", null],
  ["get_holdings", null],
  ["get_stock_holdings", null],
  ["get_equity_holdings", null],
  ["get_portfolio_holdings", null],
  ["get_portfolio", null],
  ["portfolio_holdings", null],
  ["holdings", null],
  // Mutual fund holdings
  ["get_mf_holdings", null],
  ["get_mutual_fund_holdings", null],
  ["mf_holdings", null],
  ["mutual_fund_holdings", null],
  // Holdings of every kind in one list (INDmoney's networth_holdings)
  ["networth_holdings", null],
  // Positions
  ["get_positions_for_user", null],
  ["get_positions", null],
  ["positions", null],
  // Profile
  ["get_user_profile", null],
  ["get_profile", null],
  ["user_profile", null],
  ["profile", null],
]);

/** A tool's name as the lists here spell it: lower case, with Upstox's hyphens (`get-holdings`) as underscores. */
const toolKey = (name: string) => name.trim().toLowerCase().replaceAll("-", "_");

/** Words that mean an action rather than a read; a call that carries one is refused even if its tool is allowed. */
const ACTION_WORDS = /(^|[^a-z])(place|modify|cancel|order|orders|buy|sell|exit|gtt|trigger|alert|alerts|transfer|withdraw|redeem|switch|basket|pledge|delete|create|update|login|logout)([^a-z]|$)/i;

/** Why a call was refused. */
export class ReadOnlyViolation extends Error {}

/**
 * The read-only rule, in one place: throws unless `name` is on
 * {@link READ_ONLY_TOOLS}, its `mode` (if it has modes) is allowed, and no
 * argument names an action such as placing or cancelling an order.
 */
export function assertReadOnlyCall(name: string, args: Record<string, unknown>): void {
  const key = toolKey(name);
  if (!READ_ONLY_TOOLS.has(key) || ACTION_WORDS.test(key)) throw new ReadOnlyViolation(`Miradhana only calls read tools; "${name}" isn't one`);
  const modes = READ_ONLY_TOOLS.get(key);
  if (modes) {
    if (typeof args.mode !== "string" || !modes.includes(args.mode)) throw new ReadOnlyViolation(`"${name}" may only be read (${modes.join(", ")})`);
  } else if ("mode" in args) throw new ReadOnlyViolation(`"${name}" takes no mode`);
  for (const [argument, value] of Object.entries(args)) {
    if (ACTION_WORDS.test(argument) || (typeof value === "string" && ACTION_WORDS.test(value))) throw new ReadOnlyViolation(`"${name}" was asked to do something other than read`);
    if (value !== null && typeof value === "object") throw new ReadOnlyViolation(`"${name}" got an argument Miradhana doesn't send`);
  }
}

/** True when the read-only rule allows the call. */
export function isReadOnlyCall(name: string, args: Record<string, unknown>): boolean {
  try {
    assertReadOnlyCall(name, args);
    return true;
  } catch {
    return false;
  }
}

// ---- picking the holdings tools from tools/list ----

/** A tool as `tools/list` describes it (the part Miradhana reads). */
export interface McpTool {
  name: string;
  description?: string;
  inputSchema?: { properties?: Record<string, { default?: unknown }>; required?: string[] };
  annotations?: { readOnlyHint?: boolean; destructiveHint?: boolean };
}

/** A tool Miradhana will call, with the arguments it sends. */
interface PickedTool {
  name: string;
  args: Record<string, unknown>;
}

/** The read tools found on a server: stock holdings, fund holdings and the profile (each may be missing). */
export interface PickedTools {
  stocks: PickedTool | null;
  funds: PickedTool | null;
  /** one tool listing stocks and funds together (INDmoney), picked only when the server has neither of the separate ones */
  mixed: PickedTool | null;
  profile: PickedTool | null;
}

const STOCK_TOOLS = ["get_holdings_for_user", "get_holdings", "get_stock_holdings", "get_equity_holdings", "get_portfolio_holdings", "portfolio_holdings", "holdings", "get_portfolio"];
const FUND_TOOLS = ["get_mf_holdings", "get_mutual_fund_holdings", "mf_holdings", "mutual_fund_holdings"];
const MIXED_TOOLS = ["networth_holdings"];
const PROFILE_TOOLS = ["get_user_profile", "get_profile", "user_profile", "profile"];

/**
 * The arguments to call a tool with: its schema's defaults for required
 * arguments, or null when it needs one Miradhana can't fill (then it isn't
 * called) or the result wouldn't pass the read-only rule.
 */
export function argumentsFor(tool: McpTool): Record<string, unknown> | null {
  if (tool.annotations?.destructiveHint === true || tool.annotations?.readOnlyHint === false) return null;
  const args: Record<string, unknown> = {};
  for (const required of tool.inputSchema?.required ?? []) {
    const fallback = tool.inputSchema?.properties?.[required]?.default;
    if (fallback === undefined || (fallback !== null && typeof fallback === "object")) return null;
    args[required] = fallback;
  }
  return isReadOnlyCall(tool.name, args) ? args : null;
}

/** Picks the stock holdings, fund holdings and profile tools from a server's tool list, by name (in order of preference) and shape. */
export function pickHoldingsTools(tools: McpTool[]): PickedTools {
  const byName = new Map(tools.map((tool) => [toolKey(tool.name), tool]));
  const pick = (names: string[]): PickedTool | null => {
    for (const name of names) {
      const tool = byName.get(name);
      const args = tool ? argumentsFor(tool) : null;
      if (tool && args) return { name: tool.name, args };
    }
    return null;
  };
  const stocks = pick(STOCK_TOOLS);
  const funds = pick(FUND_TOOLS);
  return { stocks, funds, mixed: stocks || funds ? null : pick(MIXED_TOOLS), profile: pick(PROFILE_TOOLS) };
}

// ---- reading holdings out of a tool's answer ----

/** One holding as a broker's MCP server returns it, in Miradhana's words. */
export interface BrokerHoldingRow {
  symbol: string;
  isin: string;
  name: string;
  exchange: string;
  quantity: number;
  averagePrice: number;
  /** null when the broker didn't send a price */
  lastPrice: number | null;
  dayChangePct: number;
  /** what kind of holding the broker says it is ("mf", "IND_STOCK", "US_STOCK"…), lower case; empty when it doesn't say */
  assetType: string;
  /** the broker or account a broker that shows linked accounts says the row is held at ("Zerodha", "ICICI Direct"…), lower case; empty when it doesn't say */
  heldAt: string;
}

const FIELD_NAMES = {
  symbol: ["trading_symbol", "tradingsymbol", "tradingSymbol", "symbol", "nse_symbol", "ticker", "scrip", "stock_symbol"],
  isin: ["isin", "ISIN", "instrument_key"],
  name: ["scheme_name", "schemeName", "fund", "fund_name", "company_name", "companyName", "name"],
  exchange: ["exchange"],
  quantity: ["quantity", "qty", "total_quantity", "totalQuantity", "totalQty", "holding_quantity", "units"],
  averagePrice: ["average_price", "averagePrice", "avg_price", "avgPrice", "average_buy_price", "buy_average", "avg_cost", "costPrice", "avgCostPrice"],
  lastPrice: ["ltp", "last_price", "lastPrice", "lastTradedPrice", "current_price", "currentPrice", "market_price", "close_price", "last_nav", "nav"],
  currentValue: ["current_value", "currentValue", "market_value", "marketValue", "marketVal"],
  investedValue: ["invested_value", "investedValue", "invested_amount", "buy_value"],
  dayChangePct: ["day_change_percentage", "day_change_percent", "dayChangePerc", "day_change_pct"],
  assetType: ["asset_type", "assetType", "asset_class", "assetClass", "instrument_type", "instrumentType", "holding_type", "holdingType", "type"],
  heldAt: ["broker", "broker_name", "brokerName", "linked_broker", "linkedBroker", "source_broker", "sourceBroker", "held_at", "heldAt", "platform", "account_source", "accountSource"],
} as const;

const fieldOf = (row: Record<string, unknown>, names: readonly string[]) => names.map((name) => row[name]).find((value) => value !== undefined && value !== null && value !== "");
const numberOf = (value: unknown) => {
  const parsed = typeof value === "number" ? value : typeof value === "string" ? Number(value.replace(/[₹,\s]/g, "")) : NaN;
  return Number.isFinite(parsed) ? parsed : null;
};
const isRecord = (value: unknown): value is Record<string, unknown> => value !== null && typeof value === "object" && !Array.isArray(value);
const looksLikeHolding = (row: unknown) => isRecord(row) && fieldOf(row, [...FIELD_NAMES.symbol, ...FIELD_NAMES.isin]) !== undefined && numberOf(fieldOf(row, FIELD_NAMES.quantity)) !== null;

/** An ISIN on its own: Upstox names an instrument "NSE_EQ|INE009A01021". */
const plainIsin = (value: unknown) => String(value ?? "").split("|").pop()!.trim();

/** A ticker on its own: FYERS writes "NSE:INFY-EQ". */
const plainSymbol = (value: string) => value.toUpperCase().replace(/^(NSE|BSE):/, "").replace(/-(EQ|BE|BZ|SM|ST)$/, "");

/** NSE or BSE from what the broker sends: its name, a symbol that starts with it, or NSE when it's a number or "ALL". */
function exchangeOf(sent: unknown, symbol: string): string {
  const named = String(sent ?? "").trim().toUpperCase();
  if (/^[A-Z]+$/.test(named) && named !== "ALL") return named;
  return /^BSE:/i.test(symbol) ? "BSE" : "NSE";
}

/** The first list of holding-like rows in a value: the value itself, or under keys like data, holdings or payload (three levels at most). */
function holdingRowsIn(value: unknown, depth = 0): Record<string, unknown>[] | null {
  if (Array.isArray(value)) return value.length === 0 || value.some(looksLikeHolding) ? value.filter(looksLikeHolding) : null;
  if (!isRecord(value) || depth >= 3) return null;
  for (const key of ["holdings", "data", "payload", "result", "items", "stocks", "funds"]) {
    const found = key in value ? holdingRowsIn(value[key], depth + 1) : null;
    if (found) return found;
  }
  for (const nested of Object.values(value)) {
    const found = holdingRowsIn(nested, depth + 1);
    if (found) return found;
  }
  return null;
}

/**
 * Reads the holdings out of a tool's answer, or null when nothing in it looks
 * like a list of holdings (then the broker's format has changed and Settings
 * says so). An empty list is a real answer: nothing held.
 */
export function readHoldings(value: unknown): BrokerHoldingRow[] | null {
  const rows = holdingRowsIn(value);
  if (!rows) return null;
  return rows
    .map((row) => {
      const quantity = numberOf(fieldOf(row, FIELD_NAMES.quantity)) ?? 0;
      const invested = numberOf(fieldOf(row, FIELD_NAMES.investedValue));
      const current = numberOf(fieldOf(row, FIELD_NAMES.currentValue));
      const averagePrice = numberOf(fieldOf(row, FIELD_NAMES.averagePrice)) ?? (invested !== null && quantity ? invested / quantity : 0);
      const lastPrice = numberOf(fieldOf(row, FIELD_NAMES.lastPrice)) ?? (current !== null && quantity ? current / quantity : null);
      const isin = plainIsin(fieldOf(row, FIELD_NAMES.isin));
      const sentSymbol = String(fieldOf(row, FIELD_NAMES.symbol) ?? isin);
      const symbol = plainSymbol(sentSymbol);
      return {
        symbol,
        isin,
        name: String(fieldOf(row, FIELD_NAMES.name) ?? symbol),
        exchange: exchangeOf(fieldOf(row, FIELD_NAMES.exchange), sentSymbol),
        quantity,
        averagePrice,
        lastPrice,
        dayChangePct: numberOf(fieldOf(row, FIELD_NAMES.dayChangePct)) ?? 0,
        assetType: String(fieldOf(row, FIELD_NAMES.assetType) ?? "").toLowerCase(),
        heldAt: String(fieldOf(row, FIELD_NAMES.heldAt) ?? "").trim().toLowerCase(),
      };
    })
    .filter((row) => row.symbol && row.quantity > 0);
}

/**
 * Splits the rows of a tool that lists every kind of holding together
 * (INDmoney's net worth holdings) into Indian stocks and mutual funds. The
 * broker's own asset type decides first (stock, equity, share or ETF is a
 * stock; mf or mutual fund is a fund), then the ISIN (INE is a company, INF a
 * fund). Foreign holdings (US stocks, an ISIN not starting IN) and anything
 * else, such as deposits or bonds, are left out and counted in `skipped`, so
 * Settings can say so.
 */
export function splitMixedRows(rows: BrokerHoldingRow[]): { funds: BrokerHoldingRow[]; stocks: BrokerHoldingRow[]; skipped: number } {
  const funds: BrokerHoldingRow[] = [];
  const stocks: BrokerHoldingRow[] = [];
  let skipped = 0;
  for (const row of rows) {
    const type = row.assetType;
    const foreign = /(^|[^a-z])(us|global|foreign|international)([^a-z]|$)|us_?stock/.test(type) || (row.isin !== "" && !row.isin.toUpperCase().startsWith("IN"));
    if (foreign) skipped++;
    else if (/stock|equity|share|etf/.test(type)) stocks.push(row);
    else if (/(^|[^a-z])mf([^a-z]|$)|mutual/.test(type)) funds.push(row);
    else if (type === "" && row.isin.toUpperCase().startsWith("INF")) funds.push(row);
    else if (type === "" && row.isin.toUpperCase().startsWith("INE")) stocks.push(row);
    else skipped++;
  }
  return { funds, stocks, skipped };
}

/** The broker Miradhana connects that a name means ("Zerodha", "Kite", "Groww", "Angel One", "INDmoney"), or null for any other (ICICI Direct, Kotak…). */
export function brokerNamed(name: string): BrokerId | null {
  const lower = name.toLowerCase();
  if (/zerodha|kite|(^|[^a-z])coin([^a-z]|$)/.test(lower)) return "zerodha";
  if (/groww/.test(lower)) return "groww";
  if (/angel/.test(lower)) return "angelone";
  if (/ind ?money/.test(lower)) return "indmoney";
  if (/upstox/.test(lower)) return "upstox";
  if (/fyers/.test(lower)) return "fyers";
  if (/(^|[^a-z])dhan([^a-z]|$)/.test(lower)) return "dhan";
  return null;
}

/**
 * Sorts the rows of a broker that shows linked accounts (INDmoney) by where it
 * says each is held: its own and other brokers Miradhana doesn't connect
 * (counted under it), each broker Miradhana connects (counted there when that
 * broker is connected), and rows that don't say (left to `consolidate`).
 */
export function sortByHeldAt(rows: BrokerHoldingRow[], self: BrokerId): { own: BrokerHoldingRow[]; linked: { from: BrokerId; rows: BrokerHoldingRow[] }[]; unmarked: BrokerHoldingRow[] } {
  const own: BrokerHoldingRow[] = [];
  const unmarked: BrokerHoldingRow[] = [];
  const linked = new Map<BrokerId, BrokerHoldingRow[]>();
  for (const row of rows) {
    const from = row.heldAt ? brokerNamed(row.heldAt) : null;
    if (!row.heldAt) unmarked.push(row);
    else if (from && from !== self) linked.set(from, [...(linked.get(from) ?? []), row]);
    else own.push(row);
  }
  return { own, linked: [...linked].map(([from, linkedRows]) => ({ from, rows: linkedRows })), unmarked };
}

/** Holdings rows as Miradhana stock holdings. A row without a price is valued at its average price (and counted in `unpriced`). */
export function toStockHoldings(rows: BrokerHoldingRow[]): { stocks: StockHolding[]; unpriced: number } {
  let unpriced = 0;
  const stocks = rows.map((row) => {
    if (row.lastPrice === null) unpriced++;
    const lastPrice = row.lastPrice ?? row.averagePrice;
    return {
      symbol: row.symbol,
      exchange: row.exchange,
      isin: row.isin,
      kind: stockKind(row.symbol),
      quantity: row.quantity,
      avgPrice: row.averagePrice,
      lastPrice,
      invested: Math.round(row.averagePrice * row.quantity),
      current: Math.round(lastPrice * row.quantity),
      dayChangePct: row.dayChangePct,
    };
  });
  return { stocks, unpriced };
}

/** Fund holdings rows as Miradhana funds, keyed by ISIN when there is one. */
export function toFundHoldings(rows: BrokerHoldingRow[]): { funds: Holding[]; unpriced: number } {
  let unpriced = 0;
  const funds = rows.map((row) => {
    if (row.lastPrice === null) unpriced++;
    const lastNav = row.lastPrice ?? row.averagePrice;
    return {
      id: row.isin || row.symbol,
      name: fundTitle(row.name),
      folio: "",
      category: fundCategory(row.name),
      units: row.quantity,
      avgNav: row.averagePrice,
      lastNav,
      invested: Math.round(row.averagePrice * row.quantity),
      current: Math.round(lastNav * row.quantity),
    };
  });
  return { funds, unpriced };
}

/** The account id and name in a profile tool's answer, when it has them. */
export function readProfile(value: unknown): { id: string | null; name: string | null } {
  const record = isRecord(value) ? (isRecord(value.data) ? value.data : isRecord(value.profile) ? value.profile : value) : {};
  const text = (names: string[]) => {
    const found = fieldOf(record, names);
    return typeof found === "string" || typeof found === "number" ? String(found) : null;
  };
  return { id: text(["user_id", "userId", "ucc", "client_id", "clientId", "vendor_user_id"]), name: text(["user_name", "userName", "name", "user_shortname", "display_name"]) };
}

// ---- OAuth discovery ----

/** True for an https URL, or http on this machine (for local test servers). */
export function isAllowedEndpoint(value: unknown): value is string {
  if (typeof value !== "string") return false;
  try {
    const url = new URL(value);
    return url.protocol === "https:" || (url.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname));
  } catch {
    return false;
  }
}

/** Where a server's protected-resource metadata may be (RFC 9728): with the resource's path, then at the root. */
export function protectedResourceUrls(resource: string): string[] {
  const url = new URL(resource);
  const path = url.pathname.replace(/\/$/, "");
  const urls = [`${url.origin}/.well-known/oauth-protected-resource${path}`, `${url.origin}/.well-known/oauth-protected-resource`];
  return [...new Set(urls)];
}

/** Where an authorization server's metadata may be (RFC 8414, then OpenID Connect discovery), for its issuer URL. */
export function authorizationServerUrls(issuer: string): string[] {
  const url = new URL(issuer);
  const path = url.pathname.replace(/\/$/, "");
  const urls = [
    `${url.origin}/.well-known/oauth-authorization-server${path}`,
    `${url.origin}/.well-known/openid-configuration${path}`,
    ...(path ? [`${url.origin}${path}/.well-known/openid-configuration`] : []),
  ];
  return [...new Set(urls)];
}

/** The `resource_metadata` URL in a 401's `WWW-Authenticate: Bearer ...` header, if any. */
export function resourceMetadataHint(header: string | null): string | null {
  const match = header?.match(/resource_metadata\s*=\s*"([^"]+)"/i) ?? header?.match(/resource_metadata\s*=\s*([^\s,]+)/i);
  return match && isAllowedEndpoint(match[1]) ? match[1] : null;
}

/** OAuth endpoints for one MCP server. */
export interface AuthEndpoints {
  /** the MCP server URL, sent as the OAuth `resource` (RFC 8707) */
  resource: string;
  authorizationEndpoint: string;
  tokenEndpoint: string;
  /** null when the server doesn't offer dynamic client registration */
  registrationEndpoint: string | null;
  /** the read scopes the server lists, joined for the `scope` parameter (empty: none sent) */
  scopes: string[];
}

/** Scopes that allow more than reading ("insights:write", "orders"); Miradhana never asks for them. */
const ACTION_SCOPE = /(^|[^a-z])(write|trade|trading|orders?|manage|admin|delete)([^a-z]|$)/i;

/**
 * Endpoints from authorization-server metadata, each falling back to
 * `<base>/authorize`, `/token` and `/register` (the MCP spec's defaults for
 * servers without metadata) when missing or not an allowed URL. Of the scopes
 * the server lists, only those that read are kept.
 */
export function endpointsFrom(resource: string, base: string, metadata: Record<string, unknown> | null, resourceScopes: unknown = null): AuthEndpoints {
  const pickUrl = (key: string, fallback: string) => (isAllowedEndpoint(metadata?.[key]) ? (metadata![key] as string) : fallback);
  const trimmed = base.replace(/\/$/, "");
  const scopes = (Array.isArray(resourceScopes) ? resourceScopes : Array.isArray(metadata?.scopes_supported) ? (metadata!.scopes_supported as unknown[]) : []).filter((scope): scope is string => typeof scope === "string" && /^[\x21-\x7e]+$/.test(scope) && !ACTION_SCOPE.test(scope));
  return {
    resource,
    authorizationEndpoint: pickUrl("authorization_endpoint", `${trimmed}/authorize`),
    tokenEndpoint: pickUrl("token_endpoint", `${trimmed}/token`),
    registrationEndpoint: metadata ? (isAllowedEndpoint(metadata.registration_endpoint) ? (metadata.registration_endpoint as string) : null) : `${trimmed}/register`,
    scopes,
  };
}
