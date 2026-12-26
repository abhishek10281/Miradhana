/**
 * Data sources are plugins too: where holdings and orders come from. None is
 * required; demo data and manual entry work without any account. The server
 * switches them on with `MIRADHANA_DATA_SOURCES` (see src/lib/config.ts).
 * Pure and shared by the server and the browser. Tested in scripts/test-modules.ts.
 */

/** The key of a data source plugin. */
export type DataSourceKey = "demo" | "manual" | "kite" | "kite-mcp" | "indmoney-mcp" | "upstox-mcp" | "fyers-mcp" | "dhan-mcp";

/** One data source: what it brings and what it needs. */
export interface DataSourceDefinition {
  key: DataSourceKey;
  label: string;
  description: string;
  needs: string;
}

/** Every data source, in the order Settings lists them. */
export const DATA_SOURCES: readonly DataSourceDefinition[] = [
  {
    key: "demo",
    label: "Demo data",
    description: "A made-up portfolio with five months of history, SIPs, a budget, trades and SWP/STP plans, loaded into the built-in database on first start.",
    needs: "Nothing. Only used with the built-in database.",
  },
  {
    key: "manual",
    label: "Manual entry and CSV import",
    description: "Paste or upload your holdings as CSV, upload the holdings file from Groww or Angel One, import Console tradebooks for funds and stocks, bank and card statements, and type in assets and salary slips.",
    needs: "A database (the built-in one works).",
  },
  {
    key: "kite",
    label: "Kite (your own app keys)",
    description: "Live mutual funds, SIPs, stocks and fund orders from your own free Kite Connect Personal app. The secret is encrypted before it's stored.",
    needs: "A Kite Connect app, a database and HTTPS for the redirect URL.",
  },
  {
    key: "kite-mcp",
    label: "Kite quick connect (Kite MCP)",
    description: "One-click sign-in on Zerodha's page; funds and stocks through Zerodha's hosted Kite MCP service. No API keys, no SIP list.",
    needs: "A database. Optional: KITE_MCP_URL for a self-hosted Kite MCP server.",
  },
  {
    key: "indmoney-mcp",
    label: "INDmoney (INDmoney MCP)",
    description: "Sign in on INDmoney's own page; Indian stocks and mutual funds through INDmoney's official MCP server, tagged INDmoney next to your other brokers. Read-only.",
    needs: "A database and an encryption key. Optional: INDMONEY_MCP_URL for another INDmoney MCP address.",
  },
  {
    key: "upstox-mcp",
    label: "Upstox (Upstox MCP)",
    description: "Sign in on Upstox's own page, once a day; stocks and mutual funds through Upstox's official MCP server. Read-only.",
    needs: "A database and an encryption key. Optional: UPSTOX_MCP_URL for another Upstox MCP address.",
  },
  {
    key: "fyers-mcp",
    label: "FYERS (FYERS MCP)",
    description: "Sign in on FYERS' own page; stocks and mutual funds through FYERS' official MCP server. Read-only.",
    needs: "A database and an encryption key. Optional: FYERS_MCP_URL for another FYERS MCP address.",
  },
  {
    key: "dhan-mcp",
    label: "Dhan (Dhan MCP)",
    description: "Sign in on Dhan's own page; stocks through Dhan's official MCP server. That server can place orders; Miradhana only calls its read tools.",
    needs: "A database and an encryption key. Optional: DHAN_MCP_URL for another Dhan MCP address.",
  },
];

const SOURCE_KEYS = new Set<string>(DATA_SOURCES.map((source) => source.key));

/**
 * The sources on when `MIRADHANA_DATA_SOURCES` isn't set: demo data, manual
 * entry, and the brokers that sign in on their own page (Kite quick connect,
 * INDmoney, Upstox, FYERS, Dhan), so every broker in Settings → Brokers connects with one click once
 * the install has a database and an encryption key. Nothing needs an account
 * until someone clicks Connect. Your own Kite app stays opt-in (`kite`): it
 * needs a Kite developer app and an HTTPS redirect URL.
 */
export const DEFAULT_DATA_SOURCES: readonly DataSourceKey[] = ["demo", "manual", "kite-mcp", "indmoney-mcp", "upstox-mcp", "fyers-mcp", "dhan-mcp"];

/** True for a known data source key. */
const isDataSourceKey = (value: string): value is DataSourceKey => SOURCE_KEYS.has(value);

/**
 * The data sources a comma-separated list switches on, in Settings order.
 * Unset or empty means the defaults; `all` means every source; `none` means
 * none (the app then only shows what's already in the database). Unknown
 * names are ignored.
 */
export function parseDataSources(value: string | undefined | null): DataSourceKey[] {
  const wanted = (value ?? "")
    .split(",")
    .map((part) => part.trim().toLowerCase())
    .filter(Boolean);
  if (!wanted.length) return [...DEFAULT_DATA_SOURCES];
  if (wanted.includes("none")) return [];
  if (wanted.includes("all")) return DATA_SOURCES.map((source) => source.key);
  return DATA_SOURCES.filter((source) => wanted.includes(source.key)).map((source) => source.key);
}

/** Sources Miradhana no longer has: ignored without a warning, so older settings stay valid. Groww is an upload now. */
const RETIRED_SOURCES: readonly string[] = ["groww-mcp"];

/** Names in a data source list that aren't sources, for the setup check. */
export function unknownDataSources(value: string | undefined | null): string[] {
  return (value ?? "")
    .split(",")
    .map((part) => part.trim().toLowerCase())
    .filter((part) => part && part !== "all" && part !== "none" && !isDataSourceKey(part) && !RETIRED_SOURCES.includes(part));
}

/** API prefixes that belong to one data source: they answer 404 while it's off. */
const SOURCE_ROUTES: { key: DataSourceKey; api: string[] }[] = [
  { key: "manual", api: ["/api/portfolio/import", "/api/brokers/upload"] },
  { key: "kite", api: ["/api/kite"] },
  { key: "kite-mcp", api: ["/api/kite-mcp"] },
  { key: "indmoney-mcp", api: ["/api/brokers/indmoney"] },
  { key: "upstox-mcp", api: ["/api/brokers/upstox"] },
  { key: "fyers-mcp", api: ["/api/brokers/fyers"] },
  { key: "dhan-mcp", api: ["/api/brokers/dhan"] },
];

/** The data source an API path belongs to, or null for routes every source shares. */
export function dataSourceForPath(path: string): DataSourceKey | null {
  for (const route of SOURCE_ROUTES) if (route.api.some((prefix) => path === prefix || path.startsWith(`${prefix}/`))) return route.key;
  return null;
}
