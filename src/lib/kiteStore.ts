import "server-only";
import { db } from "@/lib/db";
import { decrypt, encrypt } from "@/lib/crypto";
import { secretContext } from "@/lib/secretColumns";

/** A stored Kite Connect app (the person's own) and its current session. */
export interface KiteConn {
  apiKey: string;
  apiSecret: string;
  token: string | null;
  kiteUserId: string | null;
  kiteUserName: string | null;
  expiresAt: Date | null;
  lastSyncAt: Date | null;
}

/** The person's own Kite Connect app and session, with secrets decrypted, or null. */
export async function getKite(userId: string): Promise<KiteConn | null> {
  const client = db();
  if (!client) return null;
  const { data } = await client.from("kite_connections").select("*").eq("user_id", userId).maybeSingle();
  if (!data) return null;
  let token: string | null = null;
  try {
    token = data.access_token_enc ? decrypt(data.access_token_enc, secretContext("kite_connections", "access_token_enc", { user_id: userId })) : null;
  } catch {
    token = null;
  }
  return {
    apiKey: data.api_key,
    apiSecret: decrypt(data.api_secret_enc, secretContext("kite_connections", "api_secret_enc", { user_id: userId })),
    token,
    kiteUserId: data.kite_user_id,
    kiteUserName: data.kite_user_name,
    expiresAt: data.token_expires_at ? new Date(data.token_expires_at) : null,
    lastSyncAt: data.last_sync_at ? new Date(data.last_sync_at) : null,
  };
}

/** True when the Kite Connect token exists and hasn't expired (Kite ends sessions at 6 AM IST). */
export const tokenValid = (connection: KiteConn | null) => Boolean(connection?.token && connection.expiresAt && connection.expiresAt.getTime() > Date.now());

/** Save the person's Kite Connect API key and secret (the secret is encrypted). */
export async function saveKeys(userId: string, apiKey: string, apiSecret: string) {
  const client = db();
  if (!client) throw new Error("database not configured");
  const { error } = await client.from("kite_connections").upsert(
    { user_id: userId, api_key: apiKey, api_secret_enc: encrypt(apiSecret, secretContext("kite_connections", "api_secret_enc", { user_id: userId })), access_token_enc: null, token_expires_at: null, updated_at: new Date().toISOString() },
    { onConflict: "user_id" },
  );
  if (error) throw new Error(error.message);
}

/** Save a Kite Connect access token (encrypted), when it expires and the Zerodha user. */
export async function saveSession(userId: string, token: string, expiresAt: Date, kiteUserId: string, kiteUserName?: string) {
  const client = db();
  if (!client) throw new Error("database not configured");
  const { error } = await client
    .from("kite_connections")
    .update({ access_token_enc: encrypt(token, secretContext("kite_connections", "access_token_enc", { user_id: userId })), token_expires_at: expiresAt.toISOString(), kite_user_id: kiteUserId, kite_user_name: kiteUserName ?? null, updated_at: new Date().toISOString() })
    .eq("user_id", userId);
  if (error) throw new Error(error.message);
}

/** Forget the access token but keep the app keys (logged out until next Kite login). */
export async function clearSession(userId: string) {
  await db()?.from("kite_connections").update({ access_token_enc: null, token_expires_at: null }).eq("user_id", userId);
}

/** Delete the person's Kite Connect app keys and session entirely. */
export async function removeKite(userId: string) {
  await db()?.from("kite_connections").delete().eq("user_id", userId);
}

/** Record when the portfolio was last read through this app. */
export async function markSynced(userId: string) {
  await db()?.from("kite_connections").update({ last_sync_at: new Date().toISOString() }).eq("user_id", userId);
}
