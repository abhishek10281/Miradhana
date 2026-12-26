/**
 * Brokers: where each holding sits, and one consolidated portfolio across
 * them. Every fund and stock carries one part per broker it is held at
 * (`BrokerPart`), so the same scheme at Zerodha and Groww is two rows in the
 * database and one row on screen whose totals add both, with a pill for each.
 *
 * A sync reads some brokers fresh. `consolidate` replaces those brokers'
 * holdings and keeps the last saved holdings of every other broker that is
 * still connected (and of manual entry), so a broker that was slow or signed
 * out never looks sold. Pure and shared by the server and the browser.
 * Tested in scripts/test-brokers.ts.
 */
import type { DataSourceKey } from "./dataSources";
import type { StockHolding } from "./portfolioData";
import type { BrokerPart, Holding } from "./types";

/** A broker, or another place holdings come from (a CAS statement, manual entry, the demo). */
export type BrokerId = "zerodha" | "groww" | "indmoney" | "upstox" | "fyers" | "dhan" | "angelone" | "cas" | "manual" | "demo";

/** How a connection is made: sign-in on the broker's MCP server (OAuth), the person's own API key, or a file they upload. */
export type ConnectMethod = "mcp-oauth" | "api-key" | "upload";

/** One broker in the registry: how it connects and which data source must be on for it. */
export interface BrokerDefinition {
  id: BrokerId;
  label: string;
  /** the pill's dot and the By-broker bar: a CSS colour variable, AA on both themes (the label always goes with it) */
  color: string;
  /** how a connection is made; null where nothing is connected (manual entry, the demo) */
  method: ConnectMethod | null;
  /** the data sources that offer it (any one on is enough) */
  dataSources: readonly DataSourceKey[];
  /** one line for Settings → Brokers */
  description: string;
  /** true when the broker also shows accounts linked from other brokers (INDmoney): what it says is held elsewhere is counted there, once */
  showsLinkedAccounts?: boolean;
}

/** Every broker, in the order Settings and the filters list them. */
export const BROKERS: readonly BrokerDefinition[] = [
  {
    id: "zerodha",
    color: "var(--b-zerodha)",
    label: "Zerodha",
    method: "mcp-oauth",
    dataSources: ["kite-mcp", "kite"],
    description: "Sign in on Zerodha's Kite page: funds and stocks through Kite MCP. Your own Kite app (Kite settings) adds SIPs.",
  },
  {
    id: "groww",
    color: "var(--b-groww)",
    label: "Groww",
    method: "upload",
    dataSources: ["manual"],
    description: "Upload the stock holdings statement you download from Groww. Funds held there come in with a CAS statement.",
  },
  {
    id: "indmoney",
    color: "var(--b-indmoney)",
    label: "INDmoney",
    method: "mcp-oauth",
    dataSources: ["indmoney-mcp"],
    description: "Sign in on INDmoney's page: Indian stocks and mutual funds through INDmoney's official MCP server.",
    showsLinkedAccounts: true,
  },
  {
    id: "upstox",
    color: "var(--b-upstox)",
    label: "Upstox",
    method: "mcp-oauth",
    dataSources: ["upstox-mcp"],
    description: "Sign in on Upstox's page: stocks and mutual funds through Upstox's official MCP server. It asks again once a day.",
  },
  {
    id: "fyers",
    color: "var(--b-fyers)",
    label: "FYERS",
    method: "mcp-oauth",
    dataSources: ["fyers-mcp"],
    description: "Sign in on FYERS' page: stocks and mutual funds through FYERS' official MCP server.",
  },
  {
    id: "dhan",
    color: "var(--b-dhan)",
    label: "Dhan",
    method: "mcp-oauth",
    dataSources: ["dhan-mcp"],
    description: "Sign in on Dhan's page: stocks through Dhan's official MCP server. Miradhana only reads, though that server can place orders.",
  },
  {
    id: "angelone",
    color: "var(--b-angelone)",
    label: "Angel One",
    method: "upload",
    dataSources: ["manual"],
    description: "Upload the holdings file you download from Angel One. A live connection is planned.",
  },
  {
    id: "cas",
    color: "var(--b-cas)",
    label: "CAS",
    method: "upload",
    dataSources: ["manual"],
    description: "Your consolidated account statement (CAS) from CAMS or KFintech: every mutual fund folio you hold, wherever you bought it. Read in your browser; only fund rows are saved.",
  },
  { id: "manual", label: "Manual", color: "var(--b-manual)", method: null, dataSources: ["manual"], description: "Holdings typed in or imported as CSV in Your holdings." },
  { id: "demo", label: "Demo", color: "var(--b-demo)", method: null, dataSources: ["demo"], description: "Made-up holdings." },
];

const MANUAL = BROKERS.find((broker) => broker.id === "manual")!;
const BROKER_IDS = new Set<string>(BROKERS.map((broker) => broker.id));

/** True for a known broker id. */
export const isBrokerId = (value: unknown): value is BrokerId => typeof value === "string" && BROKER_IDS.has(value);

/** A broker id from stored data; anything unknown counts as manual entry. */
export const asBrokerId = (value: unknown): BrokerId => (isBrokerId(value) ? value : "manual");

/** The registry entry for a broker. */
export const brokerDefinition = (id: BrokerId): BrokerDefinition => BROKERS.find((broker) => broker.id === id) ?? MANUAL;

/** The broker a holding saved before brokers were tracked belongs to, from its snapshot's source. */
export const brokerForSource = (source: string | null | undefined): BrokerId => (source === "kite" ? "zerodha" : source === "demo" ? "demo" : "manual");

/** Brokers named in words, in registry order: "Zerodha", "Zerodha and Groww", "Zerodha, Groww and Angel One". */
export function brokerNames(ids: readonly BrokerId[]): string {
  const labels = [...new Set(ids)].sort((left, right) => byRegistryOrder(left, right)).map((id) => brokerDefinition(id).label);
  return labels.length < 2 ? (labels[0] ?? "") : `${labels.slice(0, -1).join(", ")} and ${labels[labels.length - 1]}`;
}

/** Sort brokers in registry order. */
const byRegistryOrder = (left: BrokerId, right: BrokerId) => BROKERS.findIndex((broker) => broker.id === left) - BROKERS.findIndex((broker) => broker.id === right);

// ---- holdings tagged with brokers ----

const unitsOf = (holding: Holding | StockHolding) => ("units" in holding ? holding.units : holding.quantity);

/** A holding's broker parts; a holding without any is all at `fallback`. */
export function brokerParts(holding: Holding | StockHolding, fallback: BrokerId = "manual"): BrokerPart[] {
  if (holding.brokers?.length) return holding.brokers;
  return [{ broker: fallback, units: unitsOf(holding), invested: holding.invested, current: holding.current }];
}

/** Tag every holding from one broker with that broker (one part each). */
export function tagWithBroker<Item extends Holding | StockHolding>(holdings: Item[], broker: BrokerId): Item[] {
  return holdings.map((holding) => ({ ...holding, brokers: [{ broker, units: unitsOf(holding), invested: holding.invested, current: holding.current }] }));
}

/** Parts for the same broker added together, in registry order. */
function addParts(parts: BrokerPart[]): BrokerPart[] {
  const byBroker = new Map<BrokerId, BrokerPart>();
  for (const part of parts) {
    const existing = byBroker.get(part.broker);
    byBroker.set(part.broker, existing ? { broker: part.broker, units: existing.units + part.units, invested: existing.invested + part.invested, current: existing.current + part.current } : { ...part });
  }
  return [...byBroker.values()].sort((left, right) => byRegistryOrder(left.broker, right.broker));
}

const totals = (parts: BrokerPart[]) => parts.reduce((sum, part) => ({ units: sum.units + part.units, invested: sum.invested + part.invested, current: sum.current + part.current }), { units: 0, invested: 0, current: 0 });

/**
 * Funds held at several brokers become one fund per scheme: units, money put
 * in and worth today add up, every broker keeps its part, the average NAV is
 * worked out again and the latest NAV is the first one known.
 */
export function mergeFunds(funds: Holding[], fallback: BrokerId = "manual"): Holding[] {
  const merged = new Map<string, Holding>();
  for (const fund of funds) {
    const existing = merged.get(fund.id);
    const parts = addParts([...(existing?.brokers ?? []), ...brokerParts(fund, fallback)]);
    const sum = totals(parts);
    merged.set(fund.id, {
      ...(existing ?? fund),
      folio: existing?.folio || fund.folio,
      lastNav: existing?.lastNav || fund.lastNav,
      units: sum.units,
      invested: sum.invested,
      current: sum.current,
      avgNav: sum.units ? sum.invested / sum.units : (existing ?? fund).avgNav,
      brokers: parts,
    });
  }
  return [...merged.values()];
}

/** Stocks held at several brokers become one per symbol, the same way as {@link mergeFunds}. */
export function mergeStocks(stocks: StockHolding[], fallback: BrokerId = "manual"): StockHolding[] {
  const merged = new Map<string, StockHolding>();
  for (const stock of stocks) {
    const existing = merged.get(stock.symbol);
    const parts = addParts([...(existing?.brokers ?? []), ...brokerParts(stock, fallback)]);
    const sum = totals(parts);
    merged.set(stock.symbol, {
      ...(existing ?? stock),
      isin: existing?.isin || stock.isin,
      lastPrice: existing?.lastPrice || stock.lastPrice,
      quantity: sum.units,
      invested: sum.invested,
      current: sum.current,
      avgPrice: sum.units ? sum.invested / sum.units : (existing ?? stock).avgPrice,
      brokers: parts,
    });
  }
  return [...merged.values()];
}

/** One broker's share of a fund: its units, money put in and worth only, or null when the fund isn't held there. */
function fundAtBroker(fund: Holding, broker: BrokerId, fallback: BrokerId = "manual"): Holding | null {
  const part = brokerParts(fund, fallback).find((candidate) => candidate.broker === broker);
  if (!part) return null;
  return { ...fund, units: part.units, invested: part.invested, current: part.current, avgNav: part.units ? part.invested / part.units : fund.avgNav, brokers: [part] };
}

/** One broker's share of a stock, or null when it isn't held there. */
function stockAtBroker(stock: StockHolding, broker: BrokerId, fallback: BrokerId = "manual"): StockHolding | null {
  const part = brokerParts(stock, fallback).find((candidate) => candidate.broker === broker);
  if (!part) return null;
  return { ...stock, quantity: part.units, invested: part.invested, current: part.current, avgPrice: part.units ? part.invested / part.units : stock.avgPrice, brokers: [part] };
}

/** Keep only what sits at one broker (each holding cut down to that broker's part); `all` keeps everything. */
export function filterByBroker<Item extends Holding | StockHolding>(holdings: Item[], broker: BrokerId | "all"): Item[] {
  if (broker === "all") return holdings;
  return holdings
    .map((holding) => ("units" in holding ? fundAtBroker(holding, broker) : stockAtBroker(holding as StockHolding, broker)) as Item | null)
    .filter((holding): holding is Item => holding !== null);
}

/** The broker a filter shows: the one picked while it still holds something, otherwise all. */
export const chosenBroker = (value: BrokerId | "all", held: readonly BrokerId[]): BrokerId | "all" => (value !== "all" && held.includes(value) ? value : "all");

/** The brokers that hold anything, in registry order. */
export function brokersHeld(holdings: (Holding | StockHolding)[]): BrokerId[] {
  const found = new Set<BrokerId>();
  for (const holding of holdings) for (const part of brokerParts(holding)) found.add(part.broker);
  return [...found].sort(byRegistryOrder);
}

/** Value today, money put in, holdings and share of the total per broker, largest first. */
export interface BrokerShare {
  broker: BrokerId;
  label: string;
  current: number;
  invested: number;
  holdings: number;
  /** share of the worth of everything, 0–100 */
  share: number;
}

/** How the portfolio splits across brokers by value today (Overview → By broker). */
export function brokerSplit(holdings: (Holding | StockHolding)[]): BrokerShare[] {
  const byBroker = new Map<BrokerId, BrokerShare>();
  for (const holding of holdings) {
    for (const part of brokerParts(holding)) {
      const existing = byBroker.get(part.broker) ?? { broker: part.broker, label: brokerDefinition(part.broker).label, current: 0, invested: 0, holdings: 0, share: 0 };
      existing.current += part.current;
      existing.invested += part.invested;
      existing.holdings += 1;
      byBroker.set(part.broker, existing);
    }
  }
  const total = [...byBroker.values()].reduce((sum, share) => sum + share.current, 0);
  return [...byBroker.values()].map((share) => ({ ...share, share: total ? (share.current / total) * 100 : 0 })).sort((left, right) => right.current - left.current || byRegistryOrder(left.broker, right.broker));
}

// ---- consolidating a sync ----

/** What one broker returned on a sync: all its holdings (each tagged with it by the caller or here). */
export interface BrokerRead {
  broker: BrokerId;
  funds: Holding[];
  stocks: StockHolding[];
  /** only from a broker that shows linked accounts: what it says is held at another broker Miradhana connects */
  linked?: LinkedHoldings[];
  /** only from a broker that shows linked accounts: what it shows without saying which account it is in */
  unsure?: { funds: Holding[]; stocks: StockHolding[] };
}

/** Holdings a broker that shows linked accounts (INDmoney) says are held at another broker. */
export interface LinkedHoldings {
  from: BrokerId;
  funds: Holding[];
  stocks: StockHolding[];
}

/** A holding left out of the total because another connection already counts it: `from` is the broker it is linked from, or null when the broker didn't say and one connected directly holds the same. */
export interface LeftOutHolding {
  broker: BrokerId;
  from: BrokerId | null;
  name: string;
}

const sameFund = (one: Holding, other: Holding) => one.id === other.id;
const sameStock = (one: StockHolding, other: StockHolding) => one.symbol === other.symbol || (one.isin !== "" && one.isin === other.isin);

/**
 * The same stock under one symbol. Groww's and Angel One's files can name the
 * company ("HDFC BANK LTD") where Zerodha gives the ticker ("HDFCBANK"), so
 * rows with the same ISIN take Zerodha's symbol, or else the shortest one.
 * Rows without an ISIN stay as they are.
 */
function oneSymbolPerIsin(stocks: StockHolding[]): StockHolding[] {
  const isTicker = (stock: StockHolding) => stock.brokers?.some((part) => part.broker === "zerodha") ?? false;
  const named = new Map<string, StockHolding>();
  for (const stock of stocks) {
    if (!stock.isin || stock.symbol === stock.isin) continue;
    const known = named.get(stock.isin);
    const better = !known || (isTicker(stock) !== isTicker(known) ? isTicker(stock) : stock.symbol.length < known.symbol.length);
    if (better) named.set(stock.isin, stock);
  }
  return stocks.map((stock) => ({ ...stock, symbol: named.get(stock.isin)?.symbol ?? stock.symbol }));
}

/**
 * The portfolio after a sync: brokers read now replace their holdings, the
 * last saved holdings of brokers in `keep` that weren't read stay as they
 * were, and anything else (a disconnected broker, the demo) drops out.
 * Two reads from the same broker add up.
 *
 * A broker that shows linked accounts (INDmoney) is counted once with the
 * rest: a direct connection wins. What it says is held at a broker that is
 * read now or has saved holdings is left out (that broker counts it); what it
 * doesn't place is left out when a broker connected directly holds the same
 * fund or stock. Both come back in `leftOut`, so Settings can say so.
 */
export function consolidate(saved: { funds: Holding[]; stocks: StockHolding[] }, reads: BrokerRead[], keep: Iterable<BrokerId>): { funds: Holding[]; stocks: StockHolding[]; leftOut: LeftOutHolding[] } {
  const readBrokers = new Set(reads.map((read) => read.broker));
  const kept = [...new Set(keep)].filter((broker) => !readBrokers.has(broker));
  const keptFunds = kept.flatMap((broker) => saved.funds.map((fund) => fundAtBroker(fund, broker)).filter((fund): fund is Holding => fund !== null));
  const keptStocks = kept.flatMap((broker) => saved.stocks.map((stock) => stockAtBroker(stock, broker)).filter((stock): stock is StockHolding => stock !== null));
  const funds = [...keptFunds, ...reads.flatMap((read) => tagWithBroker(read.funds, read.broker))];
  const stocks = [...keptStocks, ...reads.flatMap((read) => tagWithBroker(read.stocks, read.broker))];
  const counted = new Set<BrokerId>([...readBrokers, ...brokersHeld([...keptFunds, ...keptStocks])]);
  const direct = { funds: [...funds], stocks: [...stocks] };
  const leftOut: LeftOutHolding[] = [];
  for (const read of reads) {
    for (const group of read.linked ?? []) {
      if (counted.has(group.from)) {
        leftOut.push(...group.funds.map((fund) => ({ broker: read.broker, from: group.from, name: fund.name })), ...group.stocks.map((stock) => ({ broker: read.broker, from: group.from, name: stock.symbol })));
      } else {
        funds.push(...tagWithBroker(group.funds, read.broker));
        stocks.push(...tagWithBroker(group.stocks, read.broker));
      }
    }
    for (const fund of read.unsure?.funds ?? []) {
      if (direct.funds.some((other) => sameFund(other, fund))) leftOut.push({ broker: read.broker, from: null, name: fund.name });
      else funds.push(...tagWithBroker([fund], read.broker));
    }
    for (const stock of read.unsure?.stocks ?? []) {
      if (direct.stocks.some((other) => sameStock(other, stock))) leftOut.push({ broker: read.broker, from: null, name: stock.symbol });
      else stocks.push(...tagWithBroker([stock], read.broker));
    }
  }
  return { funds: mergeFunds(funds), stocks: mergeStocks(oneSymbolPerIsin(stocks)), leftOut };
}

const holdingCount = (count: number) => `${count} holding${count === 1 ? "" : "s"}`;

/** What Settings says on a broker's connection about the holdings `consolidate` left out for it; empty when nothing was. */
export function leftOutNote(leftOut: LeftOutHolding[], broker: BrokerId): string {
  const label = brokerDefinition(broker).label;
  const mine = leftOut.filter((item) => item.broker === broker);
  const notes = BROKERS.flatMap(({ id, label: fromLabel }) => {
    const linked = mine.filter((item) => item.from === id).length;
    return linked ? [`${holdingCount(linked)} from your linked ${fromLabel} account ${linked === 1 ? "is" : "are"} counted under ${fromLabel}, not twice.`] : [];
  });
  const doubtful = mine.filter((item) => item.from === null).map((item) => item.name);
  if (doubtful.length) {
    const names = doubtful.slice(0, 3).join(", ") + (doubtful.length > 3 ? ` and ${doubtful.length - 3} more` : "");
    notes.push(`Left out ${holdingCount(doubtful.length)} a broker you connected directly also holds (${names}), because ${label} didn't say which account ${doubtful.length === 1 ? "it is" : "they are"} in.`);
  }
  return notes.join(" ");
}

/** The `source` a consolidated snapshot is saved with: `kite` for Zerodha alone, `manual` for manual entry alone, otherwise `brokers`. */
export function snapshotSource(reads: BrokerRead[]): "kite" | "manual" | "brokers" {
  const brokers = new Set(reads.map((read) => read.broker));
  if (brokers.size === 1 && brokers.has("zerodha")) return "kite";
  if (brokers.size === 1 && brokers.has("manual")) return "manual";
  return "brokers";
}

/** One row per holding and broker, as `ingest_snapshot` stores them. */
export function snapshotRows<Row extends { units: number; invested: number; current: number }>(holding: Holding | StockHolding, row: Row, fallback: BrokerId): (Row & { broker: BrokerId })[] {
  return brokerParts(holding, fallback).map((part) => ({ ...row, units: part.units, invested: part.invested, current: part.current, broker: part.broker }));
}

// ---- connections, as Settings → Brokers lists them ----

/** Where a connection stands. `uploaded`: holdings from a file; `demo`: a made-up connection. */
export type ConnectionStatus = "connected" | "expired" | "error" | "no-holdings-tool" | "uploaded" | "demo";

/** One connection as `GET /api/brokers` returns it. */
export interface BrokerConnectionView {
  /** `zerodha-mcp`, `zerodha-app`, `groww`, `angelone`, `manual` or `demo-<broker>` */
  id: string;
  broker: BrokerId;
  /** how it's connected, in words: "Kite quick connect", "INDmoney MCP", "Holdings file"… */
  via: string;
  status: ConnectionStatus;
  /** one line under the status, when there is something to say */
  detail: string | null;
  /** the broker's account id and name, when known */
  account: string | null;
  lastSyncedAt: string | null;
  /** holdings and their worth in the current portfolio */
  holdings: number;
  value: number;
  canSync: boolean;
  canDisconnect: boolean;
}

/** Words for a connection's status pill. */
export const STATUS_LABEL: Record<ConnectionStatus, string> = {
  connected: "Connected",
  expired: "Sign in again",
  error: "Didn't answer",
  "no-holdings-tool": "No holdings yet",
  uploaded: "From a file",
  demo: "Demo",
};

/**
 * Whether a token-based connection can be read now: connected while its token
 * is there and not past its expiry (no expiry: until the broker refuses it),
 * expired otherwise. A saved error or missing-tool status stays until the next read.
 */
export function tokenStatus(connection: { hasToken: boolean; expiresAt: string | null; saved: string | null }, now: Date): ConnectionStatus {
  if (!connection.hasToken) return "expired";
  if (connection.expiresAt && new Date(connection.expiresAt).getTime() <= now.getTime()) return "expired";
  if (connection.saved === "error" || connection.saved === "no-holdings-tool") return connection.saved;
  return "connected";
}

/** True when the install has the demo on and no source a real broker could come from. */
export const demoOnly = (sources: readonly DataSourceKey[]) => sources.includes("demo") && !sources.some((source) => source !== "demo");

/** One way Miradhana can read holdings, as Settings → Brokers lists it. */
export interface Connector {
  /** matches the connection id it makes: `zerodha-mcp`, `zerodha-app`, `groww`, `indmoney`, `angelone`, `cas` */
  id: string;
  broker: BrokerId;
  /** the card's title: "Kite quick connect", "INDmoney MCP"… */
  label: string;
  method: ConnectMethod;
  /** what it brings in, in a few words */
  reads: string;
  /** the data source (MIRADHANA_DATA_SOURCES) that switches it on */
  dataSource: DataSourceKey;
  /** its data source is on for this install */
  on: boolean;
  /** listed but not usable: the public demo, except the CAS statement */
  disabled: boolean;
  /** a connection made this way exists */
  connected: boolean;
}

/** Every connector, in the order Settings → Brokers lists them. */
const CONNECTORS: readonly Omit<Connector, "on" | "disabled" | "connected">[] = [
  { id: "zerodha-mcp", broker: "zerodha", label: "Kite quick connect", method: "mcp-oauth", reads: "Mutual funds and stocks", dataSource: "kite-mcp" },
  { id: "zerodha-app", broker: "zerodha", label: "Your own Kite app", method: "api-key", reads: "Mutual funds, stocks and SIPs", dataSource: "kite" },
  { id: "groww", broker: "groww", label: "Groww holdings file", method: "upload", reads: "Stocks from its Excel file", dataSource: "manual" },
  { id: "indmoney", broker: "indmoney", label: "INDmoney MCP", method: "mcp-oauth", reads: "Indian stocks and mutual funds", dataSource: "indmoney-mcp" },
  { id: "upstox", broker: "upstox", label: "Upstox MCP", method: "mcp-oauth", reads: "Stocks and mutual funds", dataSource: "upstox-mcp" },
  { id: "fyers", broker: "fyers", label: "FYERS MCP", method: "mcp-oauth", reads: "Stocks and mutual funds", dataSource: "fyers-mcp" },
  { id: "dhan", broker: "dhan", label: "Dhan MCP", method: "mcp-oauth", reads: "Stocks", dataSource: "dhan-mcp" },
  { id: "angelone", broker: "angelone", label: "Angel One holdings file", method: "upload", reads: "Stocks from its Excel or CSV file", dataSource: "manual" },
  { id: "cas", broker: "cas", label: "CAS statement", method: "upload", reads: "Every mutual fund folio, any platform", dataSource: "manual" },
];

/**
 * Every connector Miradhana has, whether or not this install switches it on:
 * `on` when its data source is enabled, `disabled` on a demo-only install
 * (the public demo) except the CAS statement, which is read in the browser
 * so the demo lets people try it (it counts as on there; saving stays off),
 * and `connected` when one of `connectionIds` was made by it (the demo's
 * made-up connections don't count: nothing can connect there).
 */
export function connectorCatalog(sources: readonly DataSourceKey[], connectionIds: readonly string[]): Connector[] {
  const demo = demoOnly(sources);
  return CONNECTORS.map((connector) => ({
    ...connector,
    on: sources.includes(connector.dataSource) || (demo && connector.id === "cas"),
    disabled: demo && connector.id !== "cas",
    connected: connectionIds.includes(connector.id),
  }));
}

/** Why a broker can't connect on this install; the note under its Connect button says which. */
type ConnectBlock = "public-demo" | "switched-off" | "needs-setup" | "needs-migration";

/** What a broker row's Connect does here: open the broker's sign-in, the Kite keys form or an upload, or explain why it can't. */
type ConnectAction =
  | { kind: "sign-in"; href: string }
  | { kind: "keys" }
  | { kind: "upload" }
  | { kind: "blocked"; reason: ConnectBlock; dataSource: DataSourceKey };

/** One row of Settings → Brokers: a broker, the connector its Connect uses and what that does on this install. */
export interface BrokerRow {
  broker: BrokerId;
  /** the connector Connect uses: the first this install can use, else the first listed */
  connector: Connector;
  connect: ConnectAction;
  /** it has a real connection (the demo's made-up ones don't count) */
  connected: boolean;
  /** Zerodha's second way in (your own Kite app) when quick connect is the first and both are on */
  alternative: Connector | null;
}

/** What the install has ready for connecting, as `GET /api/brokers` reports it. */
export interface ConnectReadiness {
  /** the public demo: only made-up data, nothing connects */
  demo: boolean;
  database: boolean;
  encryption: boolean;
  /** the brokers migration isn't applied, so only Zerodha can connect */
  needsMigration: boolean;
}

/** The brokers Settings → Brokers gives a row each, in order. */
const ROW_BROKERS: readonly BrokerId[] = ["zerodha", "groww", "indmoney", "upstox", "fyers", "dhan", "angelone", "cas"];

/** Where a sign-in connector sends the person, coming back to Settings → Brokers. */
export function signInPath(connector: Pick<Connector, "id" | "broker">): string {
  const next = encodeURIComponent("/settings/brokers");
  if (connector.id === "zerodha-mcp") return `/api/kite-mcp/login?next=${next}`;
  return `/api/brokers/${connector.broker}/login?next=${next}`;
}

/** What Connect does for `connector`, or why it can't work here. */
function connectAction(connector: Connector, usable: boolean, ready: ConnectReadiness): ConnectAction {
  if (!usable) return { kind: "blocked", reason: ready.demo ? "public-demo" : "switched-off", dataSource: connector.dataSource };
  if (ready.needsMigration && connector.broker !== "zerodha") return { kind: "blocked", reason: "needs-migration", dataSource: connector.dataSource };
  if (connector.method !== "upload" && (!ready.database || !ready.encryption)) return { kind: "blocked", reason: "needs-setup", dataSource: connector.dataSource };
  if (connector.method === "upload") return { kind: "upload" };
  if (connector.method === "api-key") return { kind: "keys" };
  return { kind: "sign-in", href: signInPath(connector) };
}

/**
 * Settings → Brokers as one row per broker (Zerodha, Groww, Upstox, CAS…),
 * each with one Connect. It uses the first connector this install can use and
 * opens the broker's sign-in, the Kite keys form or an upload. Every row has
 * a Connect, even where it can't work here; there it is `blocked` and its note
 * says why: the public demo, the data source switched off, no database or
 * encryption key for a sign-in, or the brokers migration not applied.
 */
export function brokerRows(connectors: readonly Connector[], ready: ConnectReadiness): BrokerRow[] {
  return ROW_BROKERS.flatMap((broker) => {
    const own = connectors.filter((connector) => connector.broker === broker);
    const usable = own.filter((connector) => connector.on && !connector.disabled);
    const connector = usable[0] ?? own[0];
    if (!connector) return [];
    return [
      {
        broker,
        connector,
        connect: connectAction(connector, usable.length > 0, ready),
        connected: own.some((candidate) => candidate.connected),
        alternative: broker === "zerodha" && usable.length > 1 ? (usable[1] ?? null) : null,
      },
    ];
  });
}

/** Made-up connections for the demo: one per broker the demo portfolio holds, from its holdings. */
export function demoConnections(split: BrokerShare[], asOf: string | null): BrokerConnectionView[] {
  const via: Partial<Record<BrokerId, string>> = { zerodha: "Kite quick connect", groww: "Holdings file", angelone: "Holdings file" };
  return split
    .filter((share) => share.broker !== "manual" && share.broker !== "demo")
    .sort((left, right) => byRegistryOrder(left.broker, right.broker))
    .map((share) => ({
      id: `demo-${share.broker}`,
      broker: share.broker,
      via: via[share.broker] ?? "Demo",
      status: "demo" as const,
      detail: "Made-up connection with made-up holdings.",
      account: null,
      lastSyncedAt: asOf,
      holdings: share.holdings,
      value: share.current,
      canSync: false,
      canDisconnect: false,
    }));
}
