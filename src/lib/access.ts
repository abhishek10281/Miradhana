import "server-only";
import { db } from "@/lib/db";
import { LOCAL_USER, accessMode, ownerEmails } from "@/lib/config";

export { ownerEmails };

/**
 * Who may use Miradhana.
 * - Open mode (no Google sign-in configured): only the one local user.
 * - Owners: MIRADHANA_OWNER_EMAILS, comma-separated. Owners can always sign in and manage invites.
 * - Members: emails an owner invited, kept in the `members` table of the install's database.
 */
export const isOwner = (email?: string | null) => {
  if (!email) return false;
  if (accessMode() === "open") return email.toLowerCase() === LOCAL_USER.email;
  return ownerEmails.includes(email.toLowerCase());
};

const TTL = 60_000;
// One memory per server process, shared by every route (Next.js may load this module more than once), so an invite or a removal counts everywhere at once.
const GLOBAL_KEY = Symbol.for("miradhana.invitedPeople");
const holder = globalThis as typeof globalThis & { [GLOBAL_KEY]?: Map<string, number> };
const invited = (holder[GLOBAL_KEY] ??= new Map<string, number>());

/** Owner, or invited member. An invite is remembered for a minute so page loads don't hit the database each time; "not invited" isn't, so a new invite works at once on every server. */
export async function isAllowed(email?: string | null): Promise<boolean> {
  if (!email) return false;
  const normalized = email.toLowerCase();
  if (accessMode() === "locked") return false;
  if (isOwner(normalized)) return true;
  if (accessMode() === "open") return false;
  const confirmedAt = invited.get(normalized) ?? 0;
  if (Date.now() - confirmedAt < TTL) return true;
  const client = db();
  if (!client) return false;
  const { data, error } = await client.from("members").select("email").eq("email", normalized).maybeSingle();
  if (error) return confirmedAt > 0;
  if (data) invited.set(normalized, Date.now());
  else invited.delete(normalized);
  return Boolean(data);
}

/** Call after inviting or removing someone so the change applies at once on this server. */
export const forgetAccess = (email: string) => invited.delete(email.toLowerCase());
