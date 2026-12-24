import "server-only";
import { db } from "@/lib/db";
import { LOCAL_USER, accessMode, ownerEmails, storageMode } from "@/lib/config";

export { ownerEmails };

/**
 * Who may use Miradhana.
 * - Open mode (no Google sign-in configured): only the one local user.
 * - Owners: MIRADHANA_OWNER_EMAILS, comma-separated. Owners can always sign in and manage invites.
 * - Members: emails an owner invited, kept in the `members` table (a database of your own only).
 */
export const isOwner = (email?: string | null) => {
  if (!email) return false;
  if (accessMode() === "open") return email.toLowerCase() === LOCAL_USER.email;
  return ownerEmails.includes(email.toLowerCase());
};

const cache = new Map<string, { ok: boolean; at: number }>();
const TTL = 60_000;

/** Owner, or invited member. Cached for a minute so page loads don't hit the database each time. */
export async function isAllowed(email?: string | null): Promise<boolean> {
  if (!email) return false;
  const normalized = email.toLowerCase();
  if (accessMode() === "locked") return false;
  if (isOwner(normalized)) return true;
  if (accessMode() === "open" || !["supabase", "postgres"].includes(storageMode())) return false;
  const hit = cache.get(normalized);
  if (hit && Date.now() - hit.at < TTL) return hit.ok;
  const client = db();
  if (!client) return false;
  const { data, error } = await client.from("members").select("email").eq("email", normalized).maybeSingle();
  if (error) return hit?.ok ?? false;
  const ok = Boolean(data);
  cache.set(normalized, { ok, at: Date.now() });
  return ok;
}

/** Call after inviting or removing someone so the change applies at once on this server. */
export const forgetAccess = (email: string) => cache.delete(email.toLowerCase());
