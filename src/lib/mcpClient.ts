import { createHash, randomBytes } from "node:crypto";
import {
  assertReadOnlyCall,
  authorizationServerUrls,
  endpointsFrom,
  isAllowedEndpoint,
  pickHoldingsTools,
  protectedResourceUrls,
  readHoldings,
  readProfile,
  resourceMetadataHint,
  sortByHeldAt,
  splitMixedRows,
  toFundHoldings,
  toStockHoldings,
  type AuthEndpoints,
  type BrokerHoldingRow,
  type McpTool,
} from "./brokerMcp";
import type { BrokerId, LinkedHoldings } from "./brokers";
import type { StockHolding } from "./portfolioData";
import type { Holding } from "./types";

/**
 * A small client for brokers' hosted MCP servers (Zerodha's Kite MCP,
 * INDmoney, Upstox, FYERS and Dhan), used on the server only:
 *
 * - **Sign-in** with OAuth 2.1 the way MCP servers expect it: discover the
 *   authorization server (protected-resource metadata, then
 *   authorization-server metadata, then the spec's default paths), register
 *   Miradhana as a public client where the server offers dynamic client
 *   registration, send the person to the broker's own page with PKCE (S256),
 *   swap the code for a token, and refresh it when the server gave a refresh
 *   token.
 * - **MCP** spoken by hand: JSON-RPC over streamable HTTP (`initialize`,
 *   `notifications/initialized`, `tools/list`, `tools/call`, then `DELETE` to
 *   close), reading replies as JSON or server-sent events.
 * - **Read-only**: every tool call goes through `assertReadOnlyCall`
 *   (src/lib/brokerMcp.ts) before it is sent, so order, GTT and other action
 *   tools are never called.
 *
 * No secrets live here: tokens come in from the caller, which keeps them
 * encrypted in the database. Tested against a local stand-in MCP server in
 * scripts/test-broker-mcp.ts.
 */

const PROTOCOL = "2025-06-18";

/**
 * An error from an MCP server or its OAuth endpoints. `needsLogin`: the token
 * was refused, sign in again. Code `address-not-approved`: the broker only
 * registers apps at addresses it has approved, and this install's isn't one.
 */
export class McpError extends Error {
  constructor(
    message: string,
    public needsLogin = false,
    public code: "no-holdings-tool" | "unreadable" | "address-not-approved" | null = null,
  ) {
    super(message);
  }
}

async function getJson(url: string): Promise<Record<string, unknown> | null> {
  try {
    const response = await fetch(url, { headers: { accept: "application/json" }, cache: "no-store", signal: AbortSignal.timeout(8000) });
    if (!response.ok) return null;
    const body = (await response.json()) as unknown;
    return body && typeof body === "object" && !Array.isArray(body) ? (body as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/** The `resource_metadata` hint a server sends with 401 to a request without a token. */
async function probeForHint(serverUrl: string): Promise<string | null> {
  try {
    const response = await fetch(serverUrl, {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json, text/event-stream" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 0, method: "ping" }),
      cache: "no-store",
      signal: AbortSignal.timeout(8000),
    });
    await response.body?.cancel().catch(() => undefined);
    return response.status === 401 ? resourceMetadataHint(response.headers.get("www-authenticate")) : null;
  } catch {
    return null;
  }
}

const discovered = new Map<string, { at: number; endpoints: AuthEndpoints }>();
const DISCOVERY_TTL = 3600e3;

/**
 * The OAuth endpoints of an MCP server. Looks for protected-resource metadata
 * (RFC 9728: well-known URLs, then the `WWW-Authenticate` hint of a 401) to
 * find the authorization server, reads its metadata (RFC 8414 or OpenID
 * discovery), and falls back to `<base>/.well-known/oauth-authorization-server`
 * and `<base>/authorize|token|register`. `base` defaults to the server's origin.
 * Kept for an hour per server.
 */
export async function discoverAuth(serverUrl: string, options: { base?: string } = {}): Promise<AuthEndpoints> {
  const cached = discovered.get(serverUrl);
  if (cached && Date.now() - cached.at < DISCOVERY_TTL) return cached.endpoints;
  const base = (options.base ?? new URL(serverUrl).origin).replace(/\/$/, "");

  let resourceMetadata: Record<string, unknown> | null = null;
  for (const url of protectedResourceUrls(serverUrl)) if (!resourceMetadata) resourceMetadata = await getJson(url);
  if (!resourceMetadata) {
    const hint = await probeForHint(serverUrl);
    if (hint) resourceMetadata = await getJson(hint);
  }
  const servers = Array.isArray(resourceMetadata?.authorization_servers) ? (resourceMetadata!.authorization_servers as unknown[]) : [];
  const issuer = servers.find(isAllowedEndpoint) ?? null;

  let metadata: Record<string, unknown> | null = null;
  const candidates = issuer ? authorizationServerUrls(issuer) : [`${base}/.well-known/oauth-authorization-server`, ...authorizationServerUrls(new URL(serverUrl).origin)];
  for (const url of [...new Set(candidates)]) if (!metadata) metadata = await getJson(url);

  const endpoints = endpointsFrom(serverUrl, issuer ?? base, metadata, resourceMetadata?.scopes_supported ?? null);
  discovered.set(serverUrl, { at: Date.now(), endpoints });
  return endpoints;
}

/**
 * Register Miradhana as a public OAuth client for this redirect URL (RFC 7591);
 * returns its client id. Asks for refresh tokens and the server's scopes unless
 * `options` says otherwise (Kite MCP registers as it always has). Throws
 * `McpError` with code `address-not-approved` when the server refuses the
 * redirect URL itself, as INDmoney does for web addresses it hasn't approved.
 */
export async function registerClient(endpoints: AuthEndpoints, redirectUri: string, options: { grantTypes?: string[]; scope?: string | null } = {}): Promise<string> {
  if (!endpoints.registrationEndpoint) throw new McpError("This server doesn't let apps register themselves");
  const scope = options.scope === undefined ? endpoints.scopes.join(" ") : options.scope;
  const response = await fetch(endpoints.registrationEndpoint, {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json" },
    body: JSON.stringify({
      client_name: "Miradhana",
      redirect_uris: [redirectUri],
      grant_types: options.grantTypes ?? ["authorization_code", "refresh_token"],
      response_types: ["code"],
      token_endpoint_auth_method: "none",
      ...(scope ? { scope } : {}),
    }),
    cache: "no-store",
    signal: AbortSignal.timeout(10000),
  });
  const registration = (await response.json().catch(() => ({}))) as { client_id?: string; error_description?: string; error?: string };
  if (!response.ok && registration.error === "invalid_redirect_uri") throw new McpError(registration.error_description ?? "The redirect URL isn't approved", false, "address-not-approved");
  if (!response.ok || !registration.client_id) throw new McpError(registration.error_description ?? registration.error ?? `client registration failed (${response.status})`);
  return registration.client_id;
}

/** A PKCE pair: a random verifier and its S256 challenge. */
export function pkce() {
  const verifier = randomBytes(32).toString("base64url");
  const challenge = createHash("sha256").update(verifier).digest().toString("base64url");
  return { verifier, challenge };
}

/** The broker's sign-in page to send the person to. `scope` overrides the server's listed scopes. */
export function authorizeUrl(endpoints: AuthEndpoints, options: { clientId: string; redirectUri: string; challenge: string; state: string; scope?: string }) {
  const scope = options.scope ?? endpoints.scopes.join(" ");
  const query = new URLSearchParams({
    response_type: "code",
    client_id: options.clientId,
    redirect_uri: options.redirectUri,
    code_challenge: options.challenge,
    code_challenge_method: "S256",
    state: options.state,
    ...(scope ? { scope } : {}),
    resource: endpoints.resource,
  });
  return `${endpoints.authorizationEndpoint}${endpoints.authorizationEndpoint.includes("?") ? "&" : "?"}${query}`;
}

/** A token as the server issued it. `expiresIn` in seconds, when the server says. */
export interface IssuedToken {
  accessToken: string;
  refreshToken: string | null;
  expiresIn: number | null;
}

async function tokenRequest(endpoints: AuthEndpoints, form: Record<string, string>): Promise<IssuedToken> {
  const response = await fetch(endpoints.tokenEndpoint, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded", accept: "application/json" },
    body: new URLSearchParams({ ...form, resource: endpoints.resource }),
    cache: "no-store",
    signal: AbortSignal.timeout(10000),
  });
  const token = (await response.json().catch(() => ({}))) as { access_token?: string; refresh_token?: string; expires_in?: number; error?: string; error_description?: string };
  if (!response.ok || !token.access_token) throw new McpError(token.error_description ?? token.error ?? `token request failed (${response.status})`, response.status === 400 || response.status === 401);
  return { accessToken: token.access_token, refreshToken: typeof token.refresh_token === "string" ? token.refresh_token : null, expiresIn: typeof token.expires_in === "number" ? token.expires_in : null };
}

/** Swap the authorization code (and PKCE verifier) for a token. */
export function exchangeCode(endpoints: AuthEndpoints, options: { code: string; verifier: string; clientId: string; redirectUri: string }) {
  return tokenRequest(endpoints, { grant_type: "authorization_code", code: options.code, redirect_uri: options.redirectUri, client_id: options.clientId, code_verifier: options.verifier });
}

/** A new access token from a refresh token. */
export function refreshAccessToken(endpoints: AuthEndpoints, options: { refreshToken: string; clientId: string }) {
  return tokenRequest(endpoints, { grant_type: "refresh_token", refresh_token: options.refreshToken, client_id: options.clientId });
}

interface RpcResponse {
  id?: number | string;
  result?: { content?: { type: string; text?: string }[]; isError?: boolean; structuredContent?: unknown; tools?: McpTool[]; nextCursor?: string };
  error?: { code: number; message: string };
}

/** Read a JSON-RPC reply that may come back as JSON or as a server-sent event stream. */
async function readRpc(response: Response, id: number): Promise<RpcResponse | null> {
  const type = response.headers.get("content-type") ?? "";
  const text = await response.text();
  if (!text.trim()) return null;
  if (type.includes("text/event-stream")) {
    for (const block of text.split(/\r?\n\r?\n/)) {
      const data = block
        .split(/\r?\n/)
        .filter((part) => part.startsWith("data:"))
        .map((part) => part.slice(5).trimStart())
        .join("\n");
      if (!data) continue;
      try {
        const message = JSON.parse(data) as RpcResponse;
        if (message.id === id) return message;
      } catch {}
    }
    return null;
  }
  const parsed = JSON.parse(text) as RpcResponse | RpcResponse[];
  return Array.isArray(parsed) ? (parsed.find((rpcResponse) => rpcResponse.id === id) ?? null) : parsed;
}

const AUTH_HINT = /(log ?in|authenticat|access token|session (has )?expired|token (is )?(invalid|expired)|unauthori[sz]ed)/i;

/** A short-lived MCP session for one request: open, list or call read tools, close. */
export class McpSession {
  private sessionId: string | null = null;
  private nextId = 1;
  private constructor(
    private serverUrl: string,
    private token: string,
    private label: string,
  ) {}

  /** Connects and initialises a session with the server at `serverUrl`. `label` names the broker in errors. */
  static async open(serverUrl: string, token: string, label = "The broker"): Promise<McpSession> {
    const session = new McpSession(serverUrl, token, label);
    const id = session.nextId++;
    const reply = await session.post({ jsonrpc: "2.0", id, method: "initialize", params: { protocolVersion: PROTOCOL, capabilities: {}, clientInfo: { name: "miradhana", version: "1.0.0" } } }, true);
    if (reply?.error) throw new McpError(reply.error.message, AUTH_HINT.test(reply.error.message));
    await session.post({ jsonrpc: "2.0", method: "notifications/initialized" }, false);
    return session;
  }

  private async post(body: object, expectReply: boolean) {
    const headers: Record<string, string> = {
      authorization: `Bearer ${this.token}`,
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
      "mcp-protocol-version": PROTOCOL,
    };
    if (this.sessionId) headers["mcp-session-id"] = this.sessionId;
    const response = await fetch(this.serverUrl, { method: "POST", headers, body: JSON.stringify(body), cache: "no-store", signal: AbortSignal.timeout(20000) });
    if (response.status === 401 || response.status === 403) throw new McpError(`${this.label} sign-in has expired`, true);
    if (!response.ok && response.status !== 202) throw new McpError(`${this.label} answered ${response.status}`);
    const sessionId = response.headers.get("mcp-session-id");
    if (sessionId) this.sessionId = sessionId;
    if (!expectReply) {
      await response.body?.cancel().catch(() => {});
      return null;
    }
    return readRpc(response, (body as { id: number }).id);
  }

  /** Every tool the server offers (`tools/list`, following its pages). */
  async listTools(): Promise<McpTool[]> {
    const tools: McpTool[] = [];
    let cursor: string | undefined;
    for (let page = 0; page < 20; page++) {
      const id = this.nextId++;
      const reply = await this.post({ jsonrpc: "2.0", id, method: "tools/list", params: cursor ? { cursor } : {} }, true);
      if (reply?.error) throw new McpError(reply.error.message, AUTH_HINT.test(reply.error.message));
      tools.push(...(reply?.result?.tools ?? []).filter((tool) => typeof tool?.name === "string"));
      cursor = reply?.result?.nextCursor;
      if (!cursor) break;
    }
    return tools;
  }

  /**
   * Calls a read tool and returns its answer: its text parsed as JSON, or
   * its structured content when the text isn't JSON. Refuses (without sending anything) any tool or
   * argument the read-only rule doesn't allow.
   */
  async callTool(name: string, args: Record<string, unknown>): Promise<unknown> {
    assertReadOnlyCall(name, args);
    const id = this.nextId++;
    const reply = await this.post({ jsonrpc: "2.0", id, method: "tools/call", params: { name, arguments: args } }, true);
    if (!reply) throw new McpError(`${this.label} sent no reply to ${name}`);
    if (reply.error) throw new McpError(reply.error.message, AUTH_HINT.test(reply.error.message));
    const text = (reply.result?.content ?? []).map((content) => content.text ?? "").join("");
    if (reply.result?.isError) throw new McpError(text || `${name} failed`, AUTH_HINT.test(text));
    try {
      if (text.trim()) return JSON.parse(text);
    } catch {}
    if (reply.result?.structuredContent !== undefined) return reply.result.structuredContent;
    throw new McpError(`${this.label} returned something unexpected from ${name}`, AUTH_HINT.test(text), "unreadable");
  }

  /** Ends the session on the server. Never throws. */
  async close() {
    if (!this.sessionId) return;
    await fetch(this.serverUrl, { method: "DELETE", headers: { authorization: `Bearer ${this.token}`, "mcp-session-id": this.sessionId }, cache: "no-store" }).catch(() => {});
  }
}

/** What a broker's MCP server holds for the signed-in account. */
export interface McpHoldings {
  funds: Holding[];
  stocks: StockHolding[];
  /** from a broker that shows linked accounts: what it says is held at another broker Miradhana connects */
  linked: LinkedHoldings[];
  /** from a broker that shows linked accounts: what it doesn't say which account holds */
  unsure: { funds: Holding[]; stocks: StockHolding[] };
  account: { id: string | null; name: string | null };
  /** holdings that came without a price (valued at their average price) */
  unpriced: number;
  /** holdings left out because Miradhana doesn't track their kind yet (US stocks, deposits…) */
  skipped: number;
}

/** One tool's rows as holdings: a mixed list is split into stocks and funds first. */
function rowsToHoldings(rows: BrokerHoldingRow[], kind: "mixed" | "stocks" | "funds") {
  const split = kind === "mixed" ? splitMixedRows(rows) : { stocks: kind === "stocks" ? rows : [], funds: kind === "funds" ? rows : [], skipped: 0 };
  const mappedStocks = toStockHoldings(split.stocks);
  const mappedFunds = toFundHoldings(split.funds);
  return { funds: mappedFunds.funds, stocks: mappedStocks.stocks, unpriced: mappedStocks.unpriced + mappedFunds.unpriced, skipped: split.skipped };
}

/**
 * Reads holdings from any broker's MCP server: lists its tools, picks the
 * stock and fund holdings tools (or one tool that lists both, split by
 * `splitMixedRows`) and the profile by name and shape, calls them
 * (read-only) and maps the rows. For a broker that shows accounts linked from
 * other brokers, pass it as `linkedAccountsOf`: rows are then sorted by where
 * it says they are held (`sortByHeldAt`) so `consolidate` counts them once.
 * Throws `McpError` with code `no-holdings-tool` when the server has no
 * holdings tool Miradhana may call, and `unreadable` when the answer doesn't
 * look like holdings.
 */
export async function fetchMcpHoldings(serverUrl: string, token: string, label: string, linkedAccountsOf: BrokerId | null = null): Promise<McpHoldings> {
  const session = await McpSession.open(serverUrl, token, label);
  try {
    const tools = await session.listTools();
    const picked = pickHoldingsTools(tools);
    if (!picked.stocks && !picked.funds && !picked.mixed) {
      const near = tools.map((tool) => tool.name).filter((name) => /holding|portfolio/i.test(name)).slice(0, 4);
      throw new McpError(`${label}'s MCP server has no holdings tool Miradhana can read yet${near.length ? ` (it offers ${near.join(", ")})` : ""}`, false, "no-holdings-tool");
    }
    const result: Omit<McpHoldings, "account"> = { funds: [], stocks: [], linked: [], unsure: { funds: [], stocks: [] }, unpriced: 0, skipped: 0 };
    const tally = (mapped: ReturnType<typeof rowsToHoldings>) => {
      result.unpriced += mapped.unpriced;
      result.skipped += mapped.skipped;
      return mapped;
    };
    for (const [kind, tool] of [["mixed", picked.mixed], ["stocks", picked.stocks], ["funds", picked.funds]] as const) {
      if (!tool) continue;
      const rows = readHoldings(await session.callTool(tool.name, tool.args));
      if (!rows) throw new McpError(`${label}'s ${kind === "funds" ? "fund " : ""}holdings came back in a shape Miradhana can't read`, false, "unreadable");
      const sorted = linkedAccountsOf ? sortByHeldAt(rows, linkedAccountsOf) : { own: rows, linked: [], unmarked: [] };
      const own = tally(rowsToHoldings(sorted.own, kind));
      result.funds.push(...own.funds);
      result.stocks.push(...own.stocks);
      for (const group of sorted.linked) {
        const mapped = tally(rowsToHoldings(group.rows, kind));
        const existing = result.linked.find((linked) => linked.from === group.from);
        if (existing) {
          existing.funds.push(...mapped.funds);
          existing.stocks.push(...mapped.stocks);
        } else result.linked.push({ from: group.from, funds: mapped.funds, stocks: mapped.stocks });
      }
      const unmarked = tally(rowsToHoldings(sorted.unmarked, kind));
      result.unsure.funds.push(...unmarked.funds);
      result.unsure.stocks.push(...unmarked.stocks);
    }
    const account = picked.profile ? await session.callTool(picked.profile.name, picked.profile.args).then(readProfile, () => ({ id: null, name: null })) : { id: null, name: null };
    return { ...result, account };
  } finally {
    await session.close();
  }
}
