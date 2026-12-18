import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { db } from "@/lib/db";

/**
 * Personal tokens that let something other than the browser act for one
 * person on one route (the Kite sync ingest). The
 * token is shown once; only its SHA-256 hash is stored. Each kind has its own
 * table with at least: user_id (primary key), token_hash (unique),
 * token_hint, created_at, last_used_at.
 */

/** What Miradhana shows about a personal token (never the token itself). */
export interface PersonalTokenStatus {
  active: boolean;
  hint?: string;
  createdAt?: string;
  lastUsedAt?: string;
}

/** SHA-256 of a token, as stored. */
const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

/** Whether this person has a token in `table`, and when it was made and last used. */
export async function readTokenStatus(table: string, email: string): Promise<PersonalTokenStatus> {
  const { data, error } = await db()!.from(table).select("token_hint, created_at, last_used_at").eq("user_id", email).maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) return { active: false };
  return { active: true, hint: data.token_hint, createdAt: data.created_at, lastUsedAt: data.last_used_at ?? undefined };
}

/**
 * Make a new token for this person in `table`, replacing any old one.
 * `prefix` marks what the token is for (e.g. "kst_" for the Kite sync token);
 * `extraColumns` resets any per-table columns. The token is returned once and not stored.
 */
export async function createToken(table: string, email: string, prefix: string, extraColumns: Record<string, unknown> = {}): Promise<{ token: string; status: PersonalTokenStatus }> {
  const token = `${prefix}${randomBytes(32).toString("base64url")}`;
  const createdAt = new Date().toISOString();
  const row = { user_id: email, token_hash: hashToken(token), token_hint: token.slice(-4), created_at: createdAt, last_used_at: null, ...extraColumns };
  const { error } = await db()!.from(table).upsert(row, { onConflict: "user_id" });
  if (error) throw new Error(error.message);
  return { token, status: { active: true, hint: row.token_hint, createdAt } };
}

/** Revoke this person's token in `table`. */
export async function revokeToken(table: string, email: string): Promise<void> {
  const { error } = await db()!.from(table).delete().eq("user_id", email);
  if (error) throw new Error(error.message);
}

/** The email a token belongs to, or null for an unknown token. Reads only. */
export async function tokenOwner(table: string, token: string): Promise<string | null> {
  const { data, error } = await db()!.from(table).select("user_id").eq("token_hash", hashToken(token)).maybeSingle();
  if (error) throw new Error(error.message);
  return data?.user_id ?? null;
}

/** Record that a token was used (call only when it changed something). */
export async function markTokenUsed(table: string, email: string): Promise<void> {
  await db()!.from(table).update({ last_used_at: new Date().toISOString() }).eq("user_id", email);
}
