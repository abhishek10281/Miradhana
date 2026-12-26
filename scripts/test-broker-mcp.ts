/*
 * Tests for talking to brokers' MCP servers: the read-only rule, picking the
 * holdings tools, reading holdings out of answers and OAuth discovery
 * (src/lib/brokerMcp.ts), then the client end to end (src/lib/mcpClient.ts)
 * against a stand-in MCP server on 127.0.0.1 that behaves like a broker's:
 * protected-resource and authorization-server metadata, dynamic client
 * registration, PKCE, refresh tokens, a paged tools/list with order tools in
 * it, and answers as JSON, server-sent events and structured content.
 * Nothing here reaches a real broker.
 */
import { createHash } from "node:crypto";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import {
  READ_ONLY_TOOLS,
  ReadOnlyViolation,
  argumentsFor,
  assertReadOnlyCall,
  brokerNamed,
  authorizationServerUrls,
  endpointsFrom,
  isReadOnlyCall,
  pickHoldingsTools,
  protectedResourceUrls,
  readHoldings,
  splitMixedRows,
  readProfile,
  resourceMetadataHint,
  sortByHeldAt,
  toFundHoldings,
  toStockHoldings,
  type McpTool,
} from "../src/lib/brokerMcp";
import { McpError, McpSession, authorizeUrl, discoverAuth, exchangeCode, fetchMcpHoldings, pkce, refreshAccessToken, registerClient } from "../src/lib/mcpClient";

let pass = 0;
let fail = 0;
const ok = (condition: boolean, message: string) => {
  if (condition) pass++;
  else fail++;
  console.log(condition ? "✓" : "✗", message);
};
const throwsReadOnly = (name: string, args: Record<string, unknown>) => {
  try {
    assertReadOnlyCall(name, args);
    return false;
  } catch (error) {
    return error instanceof ReadOnlyViolation;
  }
};

// --- the read-only rule
ok(isReadOnlyCall("portfolio", { mode: "holdings", type: "full", from: 0, limit: 500 }) && isReadOnlyCall("portfolio", { mode: "profile" }) && isReadOnlyCall("mutual_funds", { mode: "holdings" }), "allowed: Kite MCP's portfolio (profile, holdings) and mutual_funds (holdings)");
ok(isReadOnlyCall("get_holdings_for_user", {}) && isReadOnlyCall("get_positions_for_user", { segment: "FNO" }) && isReadOnlyCall("get_user_profile", {}) && isReadOnlyCall("get_mf_holdings", {}), "allowed: holdings, positions, profile and fund holdings tools");
ok(["place_order", "modify_order", "cancel_order", "orders", "gtt", "alerts", "place_gtt", "create_alert", "get_order_list", "session", "constructor", "__proto__", "toString"].every((name) => throwsReadOnly(name, {})), "refused: order, GTT, alert and session tools, and names off the list (even object built-ins)");
ok(throwsReadOnly("portfolio", { mode: "place" }) && throwsReadOnly("portfolio", {}) && throwsReadOnly("mutual_funds", { mode: "sips" }) && throwsReadOnly("mutual_funds", { mode: "place_order" }), "refused: a moded tool asked for anything but its read modes");
ok(throwsReadOnly("get_holdings", { action: "sell" }) && throwsReadOnly("get_holdings", { mode: "holdings" }) && throwsReadOnly("get_holdings", { note: "cancel everything" }) && throwsReadOnly("get_holdings", { filter: { side: "buy" } }), "refused: an allowed tool carrying an action, a mode it doesn't take, or nested arguments");
ok([...READ_ONLY_TOOLS.keys()].every((name) => !/order|gtt|alert|place|cancel|modify/.test(name)), "the allowlist itself names no action tool");

// --- picking the holdings tools
const growwLike: McpTool[] = [
  { name: "place_order", inputSchema: { required: ["trading_symbol", "quantity"] } },
  { name: "cancel_order", inputSchema: { required: ["order_id"] } },
  { name: "get_order_list" },
  { name: "get_holdings", inputSchema: { properties: { trading_symbol: {} }, required: ["trading_symbol"] } },
  { name: "get_holdings_for_user", inputSchema: { properties: { timeout: { default: 5 } }, required: ["timeout"] }, annotations: { readOnlyHint: true } },
  { name: "get_positions_for_user", inputSchema: { properties: { segment: { default: "CASH" } } } },
  { name: "get_user_profile" },
];
const picked = pickHoldingsTools(growwLike);
ok(picked.stocks?.name === "get_holdings_for_user" && picked.stocks.args.timeout === 5 && picked.funds === null && picked.profile?.name === "get_user_profile", "pickHoldingsTools: holdings and profile by name; a required argument filled from its default; no fund tool");
ok(argumentsFor({ name: "get_holdings", inputSchema: { required: ["trading_symbol"] } }) === null && argumentsFor({ name: "get_holdings", annotations: { destructiveHint: true } }) === null && argumentsFor({ name: "place_order" }) === null, "argumentsFor: unknown required arguments, destructive tools and action tools are never called");
ok(pickHoldingsTools([{ name: "place_order" }, { name: "get_quote" }]).stocks === null, "pickHoldingsTools: a server with no holdings tool gives nothing to call");
ok(pickHoldingsTools([{ name: "Get_MF_Holdings" }]).funds?.name === "Get_MF_Holdings", "pickHoldingsTools: names match without case");
const indmoneyLike = pickHoldingsTools([{ name: "networth_snapshot" }, { name: "networth_holdings" }, { name: "get_indian_stocks_details", inputSchema: { required: ["ind_key"] } }, { name: "mf_sips" }]);
ok(indmoneyLike.mixed?.name === "networth_holdings" && indmoneyLike.stocks === null && indmoneyLike.funds === null, "pickHoldingsTools: INDmoney's one list of every holding is picked when there are no separate stock and fund tools");
ok(pickHoldingsTools([{ name: "get_holdings" }, { name: "networth_holdings" }]).mixed === null, "pickHoldingsTools: separate holdings tools win over a mixed list");
ok(isReadOnlyCall("networth_holdings", {}) && !isReadOnlyCall("networth_snapshot", {}) && !isReadOnlyCall("mf_sips", {}), "read-only rule: INDmoney's holdings list is allowed, its other tools aren't called");

const upstoxLike = pickHoldingsTools([{ name: "get-profile" }, { name: "get-holdings" }, { name: "get-mf-holdings" }, { name: "get-order-book" }]);
ok(upstoxLike.stocks?.name === "get-holdings" && upstoxLike.funds?.name === "get-mf-holdings" && upstoxLike.profile?.name === "get-profile", "pickHoldingsTools: Upstox's names with hyphens, called as the server spells them");
const fyersLike = pickHoldingsTools([{ name: "login" }, { name: "get_holdings" }, { name: "get_mutual_fund_holdings" }, { name: "get_positions" }]);
ok(fyersLike.stocks?.name === "get_holdings" && fyersLike.funds?.name === "get_mutual_fund_holdings", "pickHoldingsTools: FYERS' stock and fund holdings");
ok(!isReadOnlyCall("place-order", {}) && !isReadOnlyCall("get-order-book", {}) && !isReadOnlyCall("get-mf-sips", {}) && !isReadOnlyCall("logout_user", {}), "read-only rule: a hyphen doesn't let an order tool through");

// --- reading holdings
const upstoxFund = readHoldings({ status: "success", data: [{ instrument_key: "INF000DEMO01", folio: "1", fund: "SUNRISE FLEXI CAP FUND - DIRECT PLAN", quantity: 10, average_price: 100, last_price: 110 }] });
ok(upstoxFund?.[0].isin === "INF000DEMO01" && upstoxFund[0].name.startsWith("SUNRISE") && upstoxFund[0].lastPrice === 110, "readHoldings: an Upstox fund, whose ISIN is its instrument_key");
ok(readHoldings([{ instrument_key: "NSE_EQ|INE009A01021", tradingsymbol: "INFY", quantity: 1 }])?.[0].isin === "INE009A01021", "readHoldings: the ISIN out of an Upstox instrument key");
const fyersRow = readHoldings({ holdings: [{ symbol: "NSE:INFY-EQ", isin: "INE009A01021", exchange: 10, quantity: 4, costPrice: 1500, ltp: 1600, marketVal: 6400 }] })?.[0];
ok(fyersRow?.symbol === "INFY" && fyersRow.exchange === "NSE" && fyersRow.averagePrice === 1500 && fyersRow.lastPrice === 1600, "readHoldings: FYERS' ticker, numbered exchange and cost price");
ok(readHoldings([{ symbol: "BSE:BAJAJ-AUTO-EQ", exchange: 12, quantity: 1 }])?.[0].symbol === "BAJAJ-AUTO" && readHoldings([{ symbol: "BSE:X", exchange: 12, quantity: 1 }])?.[0].exchange === "BSE", "readHoldings: a hyphen inside a ticker stays; BSE from the symbol");
const dhanRow = readHoldings([{ exchange: "ALL", tradingSymbol: "ITC", securityId: "1660", isin: "INE154A01025", totalQty: 10, dpQty: 10, t1Qty: 0, avgCostPrice: 430, lastTradedPrice: 440 }])?.[0];
ok(dhanRow?.symbol === "ITC" && dhanRow.quantity === 10 && dhanRow.averagePrice === 430 && dhanRow.lastPrice === 440 && dhanRow.exchange === "NSE", "readHoldings: Dhan's field names");

const growwRows = readHoldings({ holdings: [{ isin: "INE009A01021", trading_symbol: "INFY", quantity: 5, average_price: 1450.5, t1_quantity: 0 }, { isin: "INE002A01018", trading_symbol: "reliance", quantity: "2", average_price: "2500" }] });
ok(growwRows?.length === 2 && growwRows[0].symbol === "INFY" && growwRows[1].symbol === "RELIANCE" && growwRows[1].quantity === 2 && growwRows[0].lastPrice === null, "readHoldings: Groww-style rows under `holdings`, numbers as text, no price");
const kiteRows = readHoldings({ data: [{ tradingsymbol: "GOLDBEES", exchange: "NSE", isin: "INF204KB17I5", quantity: 60, average_price: 60, last_price: 75, day_change_percentage: 0.4 }] });
ok(kiteRows?.[0].lastPrice === 75 && kiteRows[0].dayChangePct === 0.4, "readHoldings: Kite-style rows under `data` with a price");
const mixedRows = readHoldings({
  data: {
    holdings: [
      { name: "Infosys Ltd", isin: "INE009A01021", asset_type: "IND_STOCK", quantity: 4, avg_price: 1400, current_value: 6000 },
      { name: "Nippon India ETF Nifty BeES", isin: "INF204KB14I2", asset_type: "ETF", quantity: 10, avg_price: 250, ltp: 280 },
      { name: "Sunrise Flexi Cap Fund - Direct Plan", isin: "INF000DEMO01", asset_type: "MF", units: "120.5", invested_amount: 50000, current_value: 61000 },
      { name: "Apple Inc", isin: "US0378331005", asset_type: "US_STOCK", quantity: 2, avg_price: 15000 },
      { name: "Lotus Liquid Fund", isin: "INF000DEMO09", quantity: 8, avg_price: 1000 },
      { name: "HDFC Bank", isin: "INE040A01034", quantity: 3, avg_price: 1500 },
      { name: "Tata Capital FD", isin: "INE306N07LY5", asset_type: "FIXED_DEPOSIT", quantity: 1, avg_price: 100000 },
    ],
  },
});
const split = mixedRows ? splitMixedRows(mixedRows) : null;
ok(mixedRows?.length === 7 && mixedRows[0].assetType === "ind_stock", "readHoldings: INDmoney-style rows keep the broker's asset type, in lower case");
ok(split?.stocks.map((row) => row.symbol).join() === "INE009A01021,INF204KB14I2,INE040A01034", "splitMixedRows: Indian stocks and ETFs by asset type, and an INE ISIN without one, are stocks");
ok(split?.funds.map((row) => row.isin).join() === "INF000DEMO01,INF000DEMO09" && split.funds[0].quantity === 120.5, "splitMixedRows: mutual funds by asset type, and an INF ISIN without one, are funds");
ok(split?.skipped === 2, "splitMixedRows: US stocks and deposits are left out and counted");
ok(!!mixedRows?.every((row) => row.heldAt === ""), "readHoldings: rows that don't say where they are held have an empty heldAt");
const placedRows = readHoldings([
  { symbol: "INFY", isin: "INE009A01021", quantity: 4, avg_price: 1400, broker_name: "Zerodha" },
  { symbol: "TCS", isin: "INE467B01029", quantity: 1, avg_price: 3000, broker_name: "ICICI Direct" },
  { symbol: "ITC", isin: "INE154A01025", quantity: 5, avg_price: 400, broker_name: "INDmoney" },
  { symbol: "GOLDBEES", isin: "INF204KB17I5", quantity: 9, avg_price: 60, platform: "Kite" },
  { symbol: "HDFCBANK", isin: "INE040A01034", quantity: 2, avg_price: 1500 },
]);
ok(placedRows?.[0].heldAt === "zerodha" && placedRows[3].heldAt === "kite", "readHoldings: where a row is held, from broker_name or platform, in lower case");
ok(brokerNamed("Zerodha") === "zerodha" && brokerNamed("Kite by Zerodha") === "zerodha" && brokerNamed("Coin") === "zerodha" && brokerNamed("Bitcoin") === null && brokerNamed("Groww") === "groww" && brokerNamed("Angel One") === "angelone" && brokerNamed("IND money") === "indmoney" && brokerNamed("ICICI Direct") === null, "brokerNamed: the brokers Miradhana connects, by name; any other is null");
const placed = placedRows ? sortByHeldAt(placedRows, "indmoney") : null;
ok(placed?.linked.length === 1 && placed.linked[0].from === "zerodha" && placed.linked[0].rows.map((row) => row.symbol).join() === "INFY,GOLDBEES", "sortByHeldAt: rows held at Zerodha (by name or Kite) are linked from Zerodha");
ok(placed?.own.map((row) => row.symbol).join() === "TCS,ITC" && placed.unmarked.map((row) => row.symbol).join() === "HDFCBANK", "sortByHeldAt: its own rows and a broker Miradhana doesn't connect count as its own; a row that doesn't say is unmarked");
const nested = readHoldings({ status: "SUCCESS", payload: { holdings: [{ symbol: "TCS", qty: 3, avgPrice: 3000, currentValue: 9600 }, { symbol: "ZERO", qty: 0, avgPrice: 1 }] } });
ok(nested?.length === 1 && nested[0].lastPrice === 3200, "readHoldings: nested payload, price from current value, sold-out rows dropped");
ok(readHoldings({ holdings: [] })?.length === 0 && readHoldings("You have 3 holdings") === null && readHoldings({ message: "ok" }) === null, "readHoldings: an empty list is nothing held; text or other answers are unreadable (null)");
const mapped = toStockHoldings(growwRows!);
ok(mapped.unpriced === 2 && mapped.stocks[0].invested === Math.round(1450.5 * 5) && mapped.stocks[0].current === mapped.stocks[0].invested && mapped.stocks[0].kind === "Stock", "toStockHoldings: rows without a price are valued at cost and counted");
const funds = toFundHoldings(readHoldings([{ isin: "INF0001", scheme_name: "SOME LIQUID FUND - DIRECT PLAN", units: 10, avg_price: 1000, nav: 1010 }])!);
ok(funds.funds[0].id === "INF0001" && funds.funds[0].category === "Debt" && funds.funds[0].name === "Some Liquid Fund" && funds.funds[0].current === 10100, "toFundHoldings: keyed by ISIN, title and category from the scheme name");
ok(readProfile({ data: { ucc: "AB1234", name: "Example Person" } }).id === "AB1234" && readProfile({ user_id: "ZX0001", user_name: "Someone" }).name === "Someone" && readProfile("x").id === null, "readProfile: id and name from the usual fields");

// --- discovery helpers
ok(protectedResourceUrls("https://mcp.example.in/mcp").join() === "https://mcp.example.in/.well-known/oauth-protected-resource/mcp,https://mcp.example.in/.well-known/oauth-protected-resource", "protectedResourceUrls: with the path, then the root");
ok(authorizationServerUrls("https://auth.example.in").join() === "https://auth.example.in/.well-known/oauth-authorization-server,https://auth.example.in/.well-known/openid-configuration", "authorizationServerUrls: RFC 8414 then OpenID");
ok(authorizationServerUrls("https://example.in/tenant").includes("https://example.in/.well-known/oauth-authorization-server/tenant"), "authorizationServerUrls: issuer with a path");
ok(resourceMetadataHint('Bearer error="invalid_token", resource_metadata="https://mcp.example.in/.well-known/oauth-protected-resource"') === "https://mcp.example.in/.well-known/oauth-protected-resource" && resourceMetadataHint('Bearer resource_metadata="http://evil.example/x"') === null && resourceMetadataHint(null) === null, "resourceMetadataHint: https hints only");
const fallback = endpointsFrom("https://mcp.example.in/mcp", "https://mcp.example.in", null);
ok(fallback.authorizationEndpoint === "https://mcp.example.in/authorize" && fallback.registrationEndpoint === "https://mcp.example.in/register" && fallback.scopes.length === 0, "endpointsFrom: the spec's default paths without metadata");
const fromMeta = endpointsFrom("https://mcp.example.in/mcp", "https://mcp.example.in", { authorization_endpoint: "https://auth.example.in/a", token_endpoint: "javascript:alert(1)", scopes_supported: ["read", "bad scope"] });
ok(fromMeta.authorizationEndpoint === "https://auth.example.in/a" && fromMeta.tokenEndpoint === "https://mcp.example.in/token" && fromMeta.registrationEndpoint === null && fromMeta.scopes.join() === "read", "endpointsFrom: metadata wins when it's an https URL; no registration offered; odd scopes dropped");

const indmoneyScopes = endpointsFrom("https://mcp.example.in/mcp", "https://mcp.example.in", null, ["portfolio:read", "market:read", "insights:write", "orders", "trade.place"]);
ok(indmoneyScopes.scopes.join() === "portfolio:read,market:read", "endpointsFrom: only scopes that read are asked for, never write, order or trade");

// --- the client against a stand-in broker MCP server
interface Stand {
  url: string;
  calls: string[];
  close: () => Promise<void>;
  tools: { name: string; inputSchema?: object }[];
}

/** A stand-in broker: OAuth metadata, registration, token endpoint with PKCE and refresh, and an MCP endpoint. */
async function standIn(options: { hintOnly?: boolean; tools?: { name: string; inputSchema?: object }[] } = {}): Promise<Stand> {
  const calls: string[] = [];
  const codes = new Map<string, string>();
  const validTokens = new Set<string>();
  const tools = options.tools ?? [
    { name: "place_order", inputSchema: { required: ["trading_symbol"] } },
    { name: "get_holdings_for_user" },
    { name: "get_positions_for_user" },
    { name: "get_user_profile" },
  ];
  const server = createServer(async (request: IncomingMessage, response: ServerResponse) => {
    const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    const chunks: Buffer[] = [];
    for await (const chunk of request) chunks.push(chunk as Buffer);
    const body = Buffer.concat(chunks).toString("utf8");
    const path = (request.url ?? "").split("?")[0];
    const send = (status: number, value: unknown, headers: Record<string, string> = {}) => {
      response.writeHead(status, { "content-type": "application/json", ...headers });
      response.end(value === undefined ? "" : JSON.stringify(value));
    };
    if (request.method === "GET" && path === "/.well-known/oauth-protected-resource/mcp" && !options.hintOnly) return send(200, { resource: `${origin}/mcp`, authorization_servers: [`${origin}/auth`], scopes_supported: ["portfolio:read"] });
    if (request.method === "GET" && path === "/hidden/resource-metadata") return send(200, { resource: `${origin}/mcp`, authorization_servers: [`${origin}/auth`] });
    if (request.method === "GET" && path === "/.well-known/oauth-authorization-server/auth")
      return send(200, { issuer: `${origin}/auth`, authorization_endpoint: `${origin}/auth/authorize`, token_endpoint: `${origin}/auth/token`, registration_endpoint: `${origin}/auth/register` });
    if (request.method === "POST" && path === "/auth/register") {
      const registration = JSON.parse(body) as { redirect_uris: string[]; token_endpoint_auth_method: string };
      if (registration.redirect_uris[0].includes("not-approved.example")) return send(400, { error: "invalid_redirect_uri", error_description: "Unapproved redirect URI" });
      if (registration.redirect_uris[0].includes("broken.example")) return send(400, { error: "invalid_client_metadata" });
      return send(201, { client_id: `client-for-${registration.redirect_uris[0].length}`, token_endpoint_auth_method: registration.token_endpoint_auth_method });
    }
    if (request.method === "GET" && path === "/auth/authorize") {
      // The person signs in: the stand-in remembers the challenge and hands back a code.
      const query = new URL(request.url ?? "", origin).searchParams;
      const code = `code-${codes.size + 1}`;
      codes.set(code, `${query.get("code_challenge")}|${query.get("resource")}|${query.get("scope")}`);
      return send(200, { code, state: query.get("state") });
    }
    if (request.method === "POST" && path === "/auth/token") {
      const form = new URLSearchParams(body);
      if (form.get("grant_type") === "authorization_code") {
        const [challenge, resource] = (codes.get(form.get("code") ?? "") ?? "").split("|");
        const expected = createHash("sha256").update(form.get("code_verifier") ?? "").digest("base64url");
        if (challenge !== expected || resource !== form.get("resource")) return send(400, { error: "invalid_grant" });
        validTokens.add("token-1");
        return send(200, { access_token: "token-1", refresh_token: "refresh-1", expires_in: 3600, token_type: "Bearer" });
      }
      if (form.get("grant_type") === "refresh_token" && form.get("refresh_token") === "refresh-1") {
        validTokens.add("token-2");
        return send(200, { access_token: "token-2", expires_in: 3600 });
      }
      return send(400, { error: "invalid_grant" });
    }
    if (path === "/mcp") {
      const token = (request.headers.authorization ?? "").replace(/^Bearer /, "");
      if (!validTokens.has(token)) return send(401, { error: "unauthorized" }, { "www-authenticate": `Bearer resource_metadata="${origin}/hidden/resource-metadata"` });
      if (request.method === "DELETE") return send(200, undefined);
      const message = JSON.parse(body) as { id?: number; method: string; params?: { name?: string; cursor?: string } };
      calls.push(message.method === "tools/call" ? `call:${message.params?.name}` : message.method);
      if (message.method === "initialize") return send(200, { jsonrpc: "2.0", id: message.id, result: { protocolVersion: "2025-06-18", capabilities: { tools: {} }, serverInfo: { name: "stand-in" } } }, { "mcp-session-id": "session-1" });
      if (message.method === "notifications/initialized") return send(202, undefined);
      if (message.method === "tools/list") {
        const page = message.params?.cursor ? tools.slice(2) : tools.slice(0, 2);
        return send(200, { jsonrpc: "2.0", id: message.id, result: { tools: page, ...(message.params?.cursor ? {} : { nextCursor: "page-2" }) } });
      }
      if (message.method === "tools/call" && message.params?.name === "get_holdings_for_user") {
        const reply = { jsonrpc: "2.0", id: message.id, result: { content: [{ type: "text", text: JSON.stringify({ holdings: [{ trading_symbol: "INFY", isin: "INE009A01021", quantity: 4, average_price: 1500, ltp: 1600 }, { trading_symbol: "ITC", isin: "INE154A01025", quantity: 10, average_price: 430 }] }) }] } };
        response.writeHead(200, { "content-type": "text/event-stream" });
        return response.end(`event: message\ndata: ${JSON.stringify(reply)}\n\n`);
      }
      if (message.method === "tools/call" && message.params?.name === "networth_holdings") {
        const rows = [
          { name: "Infosys Ltd", isin: "INE009A01021", asset_type: "IND_STOCK", quantity: 4, avg_price: 1400, ltp: 1600, broker_name: "Zerodha" },
          { name: "ITC Ltd", isin: "INE154A01025", asset_type: "IND_STOCK", quantity: 5, avg_price: 400, ltp: 440, broker_name: "INDmoney" },
          { name: "Sunrise Flexi Cap Fund - Direct Plan", isin: "INF000DEMO01", asset_type: "MF", units: 12, avg_price: 100, nav: 110 },
          { name: "Apple Inc", isin: "US0378331005", asset_type: "US_STOCK", quantity: 2, avg_price: 15000, broker_name: "INDmoney" },
        ];
        return send(200, { jsonrpc: "2.0", id: message.id, result: { content: [{ type: "text", text: JSON.stringify({ data: { holdings: rows } }) }] } });
      }
      if (message.method === "tools/call" && message.params?.name === "get_user_profile") return send(200, { jsonrpc: "2.0", id: message.id, result: { content: [], structuredContent: { ucc: "GW0001", name: "Example Person" } } });
      return send(200, { jsonrpc: "2.0", id: message.id, result: { isError: true, content: [{ type: "text", text: "not here" }] } });
    }
    send(404, { error: "not found" });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/mcp`;
  return { url, calls, tools, close: () => new Promise<void>((resolve) => server.close(() => resolve())) };
}

async function clientTests() {
  const stand = await standIn();
  const endpoints = await discoverAuth(stand.url);
  const origin = new URL(stand.url).origin;
  ok(endpoints.authorizationEndpoint === `${origin}/auth/authorize` && endpoints.tokenEndpoint === `${origin}/auth/token` && endpoints.registrationEndpoint === `${origin}/auth/register` && endpoints.scopes.join() === "portfolio:read", "discoverAuth: protected-resource metadata → authorization server → its endpoints and scopes");
  const redirectUri = "http://127.0.0.1/api/brokers/groww/callback";
  const clientId = await registerClient(endpoints, redirectUri);
  ok(clientId === `client-for-${redirectUri.length}`, "registerClient: dynamic client registration returns a client id");
  const refusal = async (address: string) => registerClient(endpoints, address).then(() => null, (error: unknown) => (error instanceof McpError ? error : null));
  const notApproved = await refusal("https://not-approved.example/api/brokers/indmoney/callback");
  ok(notApproved?.code === "address-not-approved" && notApproved.message === "Unapproved redirect URI", "registerClient: a broker that refuses this install's address says so");
  ok((await refusal("https://broken.example/callback"))?.code === null, "registerClient: any other refusal isn't blamed on the address");
  const { verifier, challenge } = pkce();
  const signIn = authorizeUrl(endpoints, { clientId, redirectUri, challenge, state: "state-1" });
  const signInUrl = new URL(signIn);
  ok(signInUrl.searchParams.get("code_challenge_method") === "S256" && signInUrl.searchParams.get("resource") === stand.url && signInUrl.searchParams.get("scope") === "portfolio:read", "authorizeUrl: PKCE S256, the MCP server as resource, the server's scopes");
  const { code } = (await (await fetch(signIn)).json()) as { code: string };
  let refused = false;
  try {
    await exchangeCode(endpoints, { code, verifier: "not-the-verifier", clientId, redirectUri });
  } catch (error) {
    refused = error instanceof McpError && error.needsLogin;
  }
  ok(refused, "exchangeCode: a wrong PKCE verifier is refused");
  const token = await exchangeCode(endpoints, { code, verifier, clientId, redirectUri });
  ok(token.accessToken === "token-1" && token.refreshToken === "refresh-1" && token.expiresIn === 3600, "exchangeCode: access token, refresh token and expiry");
  ok((await refreshAccessToken(endpoints, { refreshToken: "refresh-1", clientId })).accessToken === "token-2", "refreshAccessToken: a new access token");

  const holdings = await fetchMcpHoldings(stand.url, token.accessToken, "Groww");
  ok(holdings.stocks.length === 2 && holdings.stocks[0].symbol === "INFY" && holdings.stocks[0].current === 6400 && holdings.unpriced === 1 && holdings.funds.length === 0, "fetchMcpHoldings: stocks read from a server-sent event answer; one without a price");
  ok(holdings.account.id === "GW0001" && holdings.account.name === "Example Person", "fetchMcpHoldings: account from structured content");
  ok(stand.calls.filter((call) => call === "tools/list").length === 2, "fetchMcpHoldings: tools/list followed to its second page");
  ok(stand.calls.every((call) => !call.startsWith("call:") || ["call:get_holdings_for_user", "call:get_user_profile"].includes(call)), "fetchMcpHoldings: only the holdings and profile tools were called, never place_order");

  const session = await McpSession.open(stand.url, token.accessToken, "Groww");
  const before = stand.calls.length;
  let blocked = false;
  try {
    await session.callTool("place_order", { trading_symbol: "INFY", quantity: 1, transaction_type: "BUY" });
  } catch (error) {
    blocked = error instanceof ReadOnlyViolation;
  }
  ok(blocked && stand.calls.length === before, "McpSession.callTool: an order tool is refused before anything is sent");
  await session.close();

  let expired: unknown = null;
  try {
    await fetchMcpHoldings(stand.url, "expired-token", "Groww");
  } catch (error) {
    expired = error;
  }
  ok(expired instanceof McpError && expired.needsLogin, "a refused token asks for a new sign-in");
  await stand.close();

  // A server whose metadata is only found through the WWW-Authenticate hint, and that has no holdings tool.
  const indmoney = await standIn({ tools: [{ name: "networth_snapshot" }, { name: "networth_holdings" }] });
  const indmoneyEndpoints = await discoverAuth(indmoney.url);
  const indmoneySignIn = (await (await fetch(authorizeUrl(indmoneyEndpoints, { clientId: "client", redirectUri, challenge, state: "state-2" }))).json()) as { code: string };
  const indmoneyToken = await exchangeCode(indmoneyEndpoints, { code: indmoneySignIn.code, verifier, clientId: "client", redirectUri });
  const linkedHoldings = await fetchMcpHoldings(indmoney.url, indmoneyToken.accessToken, "INDmoney", "indmoney");
  ok(linkedHoldings.stocks.map((holding) => holding.symbol).join() === "INE154A01025" && linkedHoldings.linked.length === 1 && linkedHoldings.linked[0].from === "zerodha" && linkedHoldings.linked[0].stocks[0].isin === "INE009A01021", "fetchMcpHoldings: an INDmoney row held at Zerodha comes back as linked from Zerodha, its own row as its own");
  ok(linkedHoldings.unsure.funds.length === 1 && linkedHoldings.unsure.stocks.length === 0 && linkedHoldings.skipped === 1, "fetchMcpHoldings: a row that doesn't say where it is held is unsure; the US stock is skipped");
  ok(indmoney.calls.every((call) => !call.startsWith("call:") || call === "call:networth_holdings"), "fetchMcpHoldings: only networth_holdings was called, never networth_snapshot");
  const plain = await fetchMcpHoldings(indmoney.url, indmoneyToken.accessToken, "INDmoney");
  ok(plain.stocks.length === 2 && plain.funds.length === 1 && plain.linked.length === 0 && plain.unsure.stocks.length === 0, "fetchMcpHoldings: without linkedAccountsOf every row is the broker's own");
  await indmoney.close();
  const hinted = await standIn({ hintOnly: true, tools: [{ name: "place_order" }, { name: "get_quote" }, { name: "get_order_list" }] });
  const hintedEndpoints = await discoverAuth(hinted.url);
  ok(hintedEndpoints.tokenEndpoint === `${new URL(hinted.url).origin}/auth/token`, "discoverAuth: the 401's resource_metadata hint leads to the authorization server");
  const hintedCode = (await (await fetch(authorizeUrl(hintedEndpoints, { clientId: "c", redirectUri, ...pkceFor("v".repeat(43)), state: "s" }))).json()) as { code: string };
  const hintedToken = await exchangeCode(hintedEndpoints, { code: hintedCode.code, verifier: "v".repeat(43), clientId: "c", redirectUri });
  let missing: unknown = null;
  try {
    await fetchMcpHoldings(hinted.url, hintedToken.accessToken, "Groww");
  } catch (error) {
    missing = error;
  }
  ok(missing instanceof McpError && missing.code === "no-holdings-tool" && !hinted.calls.some((call) => call.startsWith("call:")), "no holdings tool: a clear error, and no tool was called");
  await hinted.close();

  // No metadata anywhere: the spec's default paths under the server's origin.
  const bare = createServer((_request, response) => {
    response.writeHead(404);
    response.end();
  });
  await new Promise<void>((resolve) => bare.listen(0, "127.0.0.1", resolve));
  const bareOrigin = `http://127.0.0.1:${(bare.address() as AddressInfo).port}`;
  const bareEndpoints = await discoverAuth(`${bareOrigin}/mcp`);
  ok(bareEndpoints.authorizationEndpoint === `${bareOrigin}/authorize` && bareEndpoints.registrationEndpoint === `${bareOrigin}/register`, "discoverAuth: falls back to /authorize, /token and /register");
  await new Promise<void>((resolve) => bare.close(() => resolve()));
}

/** A PKCE challenge for a fixed verifier. */
const pkceFor = (verifier: string) => ({ challenge: createHash("sha256").update(verifier).digest("base64url") });

clientTests()
  .catch((error) => {
    fail++;
    console.log("✗ client tests crashed:", error);
  })
  .finally(() => {
    console.log(`${pass} passed, ${fail} failed`);
    if (fail) process.exit(1);
  });
