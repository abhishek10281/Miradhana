import "server-only";
import { createHash, randomBytes } from "node:crypto";
import type { KiteHolding, KiteMfHolding } from "@/lib/kite";

/**
 * Kite quick connect through Zerodha's hosted Kite MCP server
 * (https://mcp.kite.trade). The user signs in on Kite's own pages with OAuth
 * 2.1 (dynamic client registration + PKCE), so nobody needs a Kite Connect
 * app or API keys. Miradhana then speaks MCP (JSON-RPC over streamable HTTP)
 * to read holdings. Read-only: Miradhana never calls order tools.
 */
const MCP_BASE = (process.env.KITE_MCP_URL ?? "https://mcp.kite.trade").replace(/\/$/, "");
const RESOURCE = `${MCP_BASE}/mcp`;
const PROTOCOL = "2025-06-18";

/** An error from the Kite MCP server or its OAuth endpoints. */
export class McpError extends Error {
  constructor(message: string, public needsLogin = false) {
    super(message);
  }
}

interface AuthServer {
  authorization_endpoint: string;
  token_endpoint: string;
  registration_endpoint: string;
}
let meta: AuthServer | null = null;

/** OAuth endpoints from the server's metadata (RFC 8414), with the known defaults as fallback. */
async function authServer(): Promise<AuthServer> {
  if (meta) return meta;
  const fallback = { authorization_endpoint: `${MCP_BASE}/authorize`, token_endpoint: `${MCP_BASE}/token`, registration_endpoint: `${MCP_BASE}/register` };
  try {
    const response = await fetch(`${MCP_BASE}/.well-known/oauth-authorization-server`, { cache: "no-store", signal: AbortSignal.timeout(8000) });
    const metadata = response.ok ? ((await response.json()) as Partial<AuthServer>) : {};
    meta = { ...fallback, ...Object.fromEntries(Object.entries(metadata).filter(([key, value]) => key in fallback && typeof value === "string")) } as AuthServer;
  } catch {
    meta = fallback;
  }
  return meta;
}

/** Register Miradhana as a public OAuth client for this redirect URL (RFC 7591). */
export async function registerClient(redirectUri: string): Promise<string> {
  const { registration_endpoint } = await authServer();
  const response = await fetch(registration_endpoint, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      client_name: "Miradhana",
      redirect_uris: [redirectUri],
      grant_types: ["authorization_code"],
      response_types: ["code"],
      token_endpoint_auth_method: "none",
    }),
    cache: "no-store",
    signal: AbortSignal.timeout(10000),
  });
  const registration = (await response.json().catch(() => ({}))) as { client_id?: string; error_description?: string; error?: string };
  if (!response.ok || !registration.client_id) throw new McpError(registration.error_description ?? registration.error ?? `Kite MCP registration failed (${response.status})`);
  return registration.client_id;
}

const b64url = (buffer: Buffer) => buffer.toString("base64url");
/** PKCE pair for the quick-connect OAuth flow: a random verifier and its S256 challenge. */
export function pkce() {
  const verifier = b64url(randomBytes(32));
  const challenge = b64url(createHash("sha256").update(verifier).digest());
  return { verifier, challenge };
}

/** Kite MCP authorisation URL to send the person to, for the registered client. */
export async function authorizeUrl(options: { clientId: string; redirectUri: string; challenge: string; state: string }) {
  const { authorization_endpoint } = await authServer();
  const urlSearchParams = new URLSearchParams({
    response_type: "code",
    client_id: options.clientId,
    redirect_uri: options.redirectUri,
    code_challenge: options.challenge,
    code_challenge_method: "S256",
    state: options.state,
    scope: "default",
    resource: RESOURCE,
  });
  return `${authorization_endpoint}?${urlSearchParams}`;
}

/** Swap the authorization code for an access token. */
export async function exchangeCode(options: { code: string; verifier: string; clientId: string; redirectUri: string }) {
  const { token_endpoint } = await authServer();
  const response = await fetch(token_endpoint, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded", accept: "application/json" },
    body: new URLSearchParams({ grant_type: "authorization_code", code: options.code, redirect_uri: options.redirectUri, client_id: options.clientId, code_verifier: options.verifier, resource: RESOURCE }),
    cache: "no-store",
    signal: AbortSignal.timeout(10000),
  });
  const tokenResponse = (await response.json().catch(() => ({}))) as { access_token?: string; expires_in?: number; error?: string; error_description?: string };
  if (!response.ok || !tokenResponse.access_token) throw new McpError(tokenResponse.error_description ?? tokenResponse.error ?? `Kite MCP token exchange failed (${response.status})`, response.status === 400 || response.status === 401);
  return { accessToken: tokenResponse.access_token, expiresIn: typeof tokenResponse.expires_in === "number" ? tokenResponse.expires_in : null };
}

interface RpcResponse {
  id?: number | string;
  result?: { content?: { type: string; text?: string }[]; isError?: boolean; structuredContent?: unknown };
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

const AUTH_HINT = /(log ?in|authenticat|access token|session (has )?expired|token (is )?(invalid|expired))/i;

/** A short-lived MCP session for one request. */
class KiteMcp {
  private sessionId: string | null = null;
  private nextId = 1;
  constructor(private token: string) {}

  private async post(body: object, expectReply: boolean) {
    const headers: Record<string, string> = {
      authorization: `Bearer ${this.token}`,
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
      "mcp-protocol-version": PROTOCOL,
    };
    if (this.sessionId) headers["mcp-session-id"] = this.sessionId;
    const response = await fetch(RESOURCE, { method: "POST", headers, body: JSON.stringify(body), cache: "no-store", signal: AbortSignal.timeout(20000) });
    if (response.status === 401 || response.status === 403) throw new McpError("Kite sign-in has expired", true);
    if (!response.ok && response.status !== 202) throw new McpError(`Kite MCP error ${response.status}`);
    const sessionId = response.headers.get("mcp-session-id");
    if (sessionId) this.sessionId = sessionId;
    if (!expectReply) {
      await response.body?.cancel().catch(() => {});
      return null;
    }
    return readRpc(response, (body as { id: number }).id);
  }

  async init() {
    const id = this.nextId++;
    const reply = await this.post({ jsonrpc: "2.0", id, method: "initialize", params: { protocolVersion: PROTOCOL, capabilities: {}, clientInfo: { name: "miradhana", version: "1.0.0" } } }, true);
    if (reply?.error) throw new McpError(reply.error.message);
    await this.post({ jsonrpc: "2.0", method: "notifications/initialized" }, false);
    return this;
  }

  /** Call a tool and parse its JSON text result. */
  async tool<T>(name: string, args: Record<string, unknown>): Promise<T> {
    const id = this.nextId++;
    const reply = await this.post({ jsonrpc: "2.0", id, method: "tools/call", params: { name, arguments: args } }, true);
    if (!reply) throw new McpError(`Kite MCP sent no reply to ${name}`);
    if (reply.error) throw new McpError(reply.error.message, AUTH_HINT.test(reply.error.message));
    const text = (reply.result?.content ?? []).map((content) => content.text ?? "").join("");
    if (reply.result?.isError) throw new McpError(text || `${name} failed`, AUTH_HINT.test(text));
    if (reply.result?.structuredContent !== undefined && !text) return reply.result.structuredContent as T;
    try {
      return JSON.parse(text) as T;
    } catch {
      throw new McpError(`Kite MCP returned something unexpected from ${name}`, AUTH_HINT.test(text));
    }
  }

  async close() {
    if (!this.sessionId) return;
    await fetch(RESOURCE, { method: "DELETE", headers: { authorization: `Bearer ${this.token}`, "mcp-session-id": this.sessionId }, cache: "no-store" }).catch(() => {});
  }
}

/** The Zerodha profile the Kite MCP session belongs to. */
export interface McpProfile {
  user_id?: string;
  user_name?: string;
  user_shortname?: string;
}

/** Profile, mutual funds and demat holdings through Kite MCP. SIPs aren't exposed there. */
export async function fetchPortfolioViaMcp(token: string) {
  const mcp = await new KiteMcp(token).init();
  try {
    const profile = await mcp.tool<McpProfile>("portfolio", { mode: "profile" });
    const fundHoldings = await mcp.tool<KiteMfHolding[] | { data: KiteMfHolding[] }>("mutual_funds", { mode: "holdings" });
    const stockHoldings: KiteHolding[] = [];
    // Advance by the rows actually returned; the server may send shorter pages than asked for.
    for (let from = 0, guard = 0; guard < 50; guard++) {
      const page = await mcp.tool<{ data: KiteHolding[]; pagination?: { has_more?: boolean } } | KiteHolding[]>("portfolio", { mode: "holdings", type: "full", from, limit: 500 });
      const rows = Array.isArray(page) ? page : (page.data ?? []);
      stockHoldings.push(...rows);
      if (Array.isArray(page) || !page.pagination?.has_more || rows.length === 0) break;
      from += rows.length;
    }
    return { profile, fundHoldings: Array.isArray(fundHoldings) ? fundHoldings : (fundHoldings.data ?? []), stockHoldings };
  } finally {
    await mcp.close();
  }
}
