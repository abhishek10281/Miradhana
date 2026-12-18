import "server-only";
import { db } from "@/lib/db";
import { cleanAuditDetail, type AuditAction, type AuditEntry } from "@/lib/audit";

/**
 * Records one audit event. Never throws and never blocks the action it
 * describes: if the database or the `audit_log` table (migration 0007) is
 * missing, the event is skipped.
 */
export async function recordAudit(actor: string | null | undefined, action: AuditAction, options: { target?: string | null; detail?: Record<string, unknown> } = {}): Promise<void> {
  if (!actor) return;
  try {
    const client = db();
    if (!client) return;
    await client.from("audit_log").insert({ actor: actor.toLowerCase(), action, target: options.target?.slice(0, 200) ?? null, detail: cleanAuditDetail(options.detail) });
  } catch {
    // The audit log must never break sign-in, Kite or invites.
  }
}

/** Recent audit entries, newest first: everyone's for owners, otherwise only the person's own. */
export async function listAudit(email: string, everyone: boolean, limit: number): Promise<{ configured: boolean; entries: AuditEntry[]; error?: string }> {
  const client = db();
  if (!client) return { configured: false, entries: [] };
  let query = client.from("audit_log").select("id, at, actor, action, target, detail");
  if (!everyone) query = query.eq("actor", email);
  const { data, error } = await query.order("at", { ascending: false }).limit(limit);
  if (error) return { configured: true, entries: [], error: "The audit log isn't set up yet: apply migration 0007 (npm run db:migrate)." };
  return { configured: true, entries: (data ?? []) as AuditEntry[] };
}
