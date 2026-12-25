import "server-only";
import { db, mustSave } from "@/lib/db";
import { decrypt, encrypt } from "@/lib/crypto";
import { secretContext } from "@/lib/secretColumns";
import { registerClient } from "@/lib/kiteMcp";

/** A stored quick-connect (Kite MCP) connection. */
export interface McpConn {
  token: string | null;
  expiresAt: Date | null;
  kiteUserId: string | null;
  kiteUserName: string | null;
  connectedAt: Date | null;
  lastSyncAt: Date | null;
}

/** The OAuth client id for this redirect URL, registering Miradhana with Kite MCP the first time. */
export async function clientIdFor(redirectUri: string): Promise<string> {
  const client = db();
  if (!client) throw new Error("database not configured");
  const { data } = await client.from("kite_mcp_clients").select("client_id").eq("redirect_uri", redirectUri).maybeSingle();
  if (data?.client_id) return data.client_id;
  const clientId = await registerClient(redirectUri);
  // Unsaved, the callback would register a second client and the broker would refuse the code.
  mustSave(await client.from("kite_mcp_clients").upsert({ redirect_uri: redirectUri, client_id: clientId }, { onConflict: "redirect_uri" }));
  return clientId;
}

/** Forget a client id Kite no longer accepts, so the next login registers again. */
export async function forgetClient(redirectUri: string) {
  await db()?.from("kite_mcp_clients").delete().eq("redirect_uri", redirectUri);
}

/** The person's quick-connect (Kite MCP) connection, with the token decrypted, or null. */
export async function getMcp(userId: string): Promise<McpConn | null> {
  const client = db();
  if (!client) return null;
  const { data } = await client.from("kite_mcp_connections").select("*").eq("user_id", userId).maybeSingle();
  if (!data) return null;
  let token: string | null = null;
  try {
    token = data.access_token_enc ? decrypt(data.access_token_enc, secretContext("kite_mcp_connections", "access_token_enc", { user_id: userId })) : null;
  } catch {
    token = null;
  }
  const toDate = (value: string | null) => (value ? new Date(value) : null);
  return { token, expiresAt: toDate(data.token_expires_at), kiteUserId: data.kite_user_id, kiteUserName: data.kite_user_name, connectedAt: toDate(data.connected_at), lastSyncAt: toDate(data.last_sync_at) };
}

/** True when the quick-connect token exists and hasn't expired. */
export const mcpValid = (connection: McpConn | null) => Boolean(connection?.token && connection.expiresAt && connection.expiresAt.getTime() > Date.now());

/** Save a new quick-connect access token (encrypted) and when it expires. */
export async function saveMcp(userId: string, token: string, expiresAt: Date) {
  const client = db();
  if (!client) throw new Error("database not configured");
  const now = new Date().toISOString();
  const saved = await client
    .from("kite_mcp_connections")
    .upsert({ user_id: userId, access_token_enc: encrypt(token, secretContext("kite_mcp_connections", "access_token_enc", { user_id: userId })), token_expires_at: expiresAt.toISOString(), connected_at: now, updated_at: now }, { onConflict: "user_id" });
  mustSave(saved);
}

/** Record a successful sync, and the Zerodha user id and name when known. */
export async function markMcpSynced(userId: string, kiteUserId?: string | null, kiteUserName?: string | null) {
  const patch: Record<string, string> = { last_sync_at: new Date().toISOString() };
  if (kiteUserId) patch.kite_user_id = kiteUserId;
  if (kiteUserName) patch.kite_user_name = kiteUserName;
  await db()?.from("kite_mcp_connections").update(patch).eq("user_id", userId);
}

/** Forget the quick-connect token but keep the row (logged out until next sign-in). */
export async function clearMcp(userId: string) {
  await db()?.from("kite_mcp_connections").update({ access_token_enc: null, token_expires_at: null }).eq("user_id", userId);
}

/** Delete the quick-connect connection entirely. */
export async function removeMcp(userId: string) {
  await db()?.from("kite_mcp_connections").delete().eq("user_id", userId);
}
