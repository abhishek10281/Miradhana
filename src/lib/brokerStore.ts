import "server-only";
import { db, mustSave } from "@/lib/db";
import { decrypt, encrypt } from "@/lib/crypto";
import { secretContext } from "@/lib/secretColumns";
import { asBrokerId, type BrokerId, type ConnectMethod } from "@/lib/brokers";

/**
 * Each person's broker connections other than Zerodha (`broker_connections`,
 * migration 0010) and the OAuth clients Miradhana registered with MCP servers
 * (`mcp_oauth_clients`). Tokens are encrypted (AES-256-GCM, src/lib/crypto.ts)
 * before they're stored and decrypted only here. Zerodha keeps its own tables
 * (src/lib/kiteStore.ts, src/lib/kiteMcpStore.ts).
 */

/** A stored broker connection, with its tokens decrypted (null when missing or unreadable). */
export interface StoredConnection {
  id: string;
  broker: BrokerId;
  method: ConnectMethod;
  serverUrl: string | null;
  clientId: string | null;
  accessToken: string | null;
  refreshToken: string | null;
  expiresAt: string | null;
  accountId: string | null;
  accountName: string | null;
  status: string;
  statusDetail: string | null;
  connectedAt: string | null;
  lastSyncedAt: string | null;
}

/** The context a connection's token is encrypted for: its column, person and connection. */
const tokenContext = (column: "access_token_enc" | "refresh_token_enc", userId: string, id: string) => secretContext("broker_connections", column, { user_id: userId, id });

const readSecret = (value: string | null, context: string) => {
  if (!value) return null;
  try {
    return decrypt(value, context);
  } catch {
    return null;
  }
};

/** True when a database error says the table isn't there (migration not applied). */
const missingTable = (error: { message?: string; code?: string } | null) => Boolean(error && /does not exist|PGRST205|Could not find the table/i.test(`${error.message} ${error.code}`));

/** The person's broker connections, oldest first; null when migration 0010 isn't applied yet. */
export async function brokerConnections(userId: string): Promise<StoredConnection[] | null> {
  const client = db();
  if (!client) return [];
  const { data, error } = await client.from("broker_connections").select("*").eq("user_id", userId).order("connected_at", { ascending: true });
  if (error) {
    if (missingTable(error)) return null;
    throw new Error(error.message);
  }
  return (data ?? []).map((row) => ({
    id: row.id,
    broker: asBrokerId(row.broker),
    method: row.method,
    serverUrl: row.server_url,
    clientId: row.client_id,
    accessToken: readSecret(row.access_token_enc, tokenContext("access_token_enc", userId, row.id)),
    refreshToken: readSecret(row.refresh_token_enc, tokenContext("refresh_token_enc", userId, row.id)),
    expiresAt: row.token_expires_at,
    accountId: row.account_id,
    accountName: row.account_name,
    status: row.status,
    statusDetail: row.status_detail,
    connectedAt: row.connected_at,
    lastSyncedAt: row.last_synced_at,
  }));
}

/** Saves a new or renewed connection; tokens are encrypted here. */
export async function saveConnection(
  userId: string,
  connection: { id: string; broker: BrokerId; method: ConnectMethod; serverUrl?: string | null; clientId?: string | null; accessToken?: string | null; refreshToken?: string | null; expiresAt?: Date | null; status?: string; statusDetail?: string | null; lastSyncedAt?: Date | null },
) {
  const client = db();
  if (!client) throw new Error("database not configured");
  const now = new Date().toISOString();
  const saved = await client.from("broker_connections").upsert(
    {
      user_id: userId,
      id: connection.id,
      broker: connection.broker,
      method: connection.method,
      server_url: connection.serverUrl ?? null,
      client_id: connection.clientId ?? null,
      access_token_enc: connection.accessToken ? encrypt(connection.accessToken, tokenContext("access_token_enc", userId, connection.id)) : null,
      refresh_token_enc: connection.refreshToken ? encrypt(connection.refreshToken, tokenContext("refresh_token_enc", userId, connection.id)) : null,
      token_expires_at: connection.expiresAt?.toISOString() ?? null,
      status: connection.status ?? "connected",
      status_detail: connection.statusDetail ?? null,
      connected_at: now,
      last_synced_at: connection.lastSyncedAt?.toISOString() ?? null,
      updated_at: now,
    },
    { onConflict: "user_id,id" },
  );
  mustSave(saved);
}

/** Records how a read went: status, a short detail, the account when known, a new token after a refresh, and when it last returned holdings. */
export async function updateConnection(
  userId: string,
  id: string,
  patch: { status?: string; statusDetail?: string | null; accountId?: string | null; accountName?: string | null; lastSyncedAt?: Date; accessToken?: string | null; refreshToken?: string | null; expiresAt?: Date | null },
) {
  const row: Record<string, string | null> = { updated_at: new Date().toISOString() };
  if (patch.status !== undefined) row.status = patch.status;
  if (patch.statusDetail !== undefined) row.status_detail = patch.statusDetail;
  if (patch.accountId) row.account_id = patch.accountId;
  if (patch.accountName) row.account_name = patch.accountName;
  if (patch.lastSyncedAt) row.last_synced_at = patch.lastSyncedAt.toISOString();
  if (patch.accessToken !== undefined) row.access_token_enc = patch.accessToken ? encrypt(patch.accessToken, tokenContext("access_token_enc", userId, id)) : null;
  if (patch.refreshToken !== undefined) row.refresh_token_enc = patch.refreshToken ? encrypt(patch.refreshToken, tokenContext("refresh_token_enc", userId, id)) : null;
  if (patch.expiresAt !== undefined) row.token_expires_at = patch.expiresAt?.toISOString() ?? null;
  await db()?.from("broker_connections").update(row).eq("user_id", userId).eq("id", id);
}

/** Deletes a connection and its tokens. */
export async function removeConnection(userId: string, id: string) {
  await db()?.from("broker_connections").delete().eq("user_id", userId).eq("id", id);
}

/** The OAuth client id Miradhana has with this MCP server for this redirect URL, registering the first time. */
export async function mcpClientId(serverUrl: string, redirectUri: string, register: () => Promise<string>): Promise<string> {
  const client = db();
  if (!client) throw new Error("database not configured");
  const { data } = await client.from("mcp_oauth_clients").select("client_id").eq("server_url", serverUrl).eq("redirect_uri", redirectUri).maybeSingle();
  if (data?.client_id) return data.client_id;
  const clientId = await register();
  // Unsaved, the callback would find no client and the sign-in would fail after the broker's page.
  mustSave(await client.from("mcp_oauth_clients").upsert({ server_url: serverUrl, redirect_uri: redirectUri, client_id: clientId }, { onConflict: "server_url,redirect_uri" }));
  return clientId;
}

/** Forgets a client id the server no longer accepts, so the next sign-in registers again. */
export async function forgetMcpClient(serverUrl: string, redirectUri: string) {
  await db()?.from("mcp_oauth_clients").delete().eq("server_url", serverUrl).eq("redirect_uri", redirectUri);
}
