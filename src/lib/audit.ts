/**
 * Audit log: which events are recorded and how they read in Settings ->
 * Activity. Pure; writing and reading the table lives in `auditDb.ts`.
 */
import { brokerDefinition, isBrokerId } from "./brokers";

/** Every event Miradhana records. Matches the check constraint on audit_log (migration 0005, widened in 0010 and 0011). */
export const AUDIT_ACTIONS = ["sign_in", "kite_connected", "kite_disconnected", "member_invited", "member_removed", "data_exported", "account_deleted", "broker_connected", "broker_disconnected", "database_connected", "database_disconnected", "secrets_encrypted_again"] as const;

/** One kind of recorded event. */
export type AuditAction = (typeof AUDIT_ACTIONS)[number];

/** One row of the audit log as the API returns it. */
export interface AuditEntry {
  id: number;
  at: string;
  actor: string;
  action: AuditAction;
  target: string | null;
  detail: Record<string, string | number | boolean> | null;
}

/** Who is shown for an account that has been deleted (its email isn't kept). */
export const DELETED_ACTOR = "deleted account";

/** True when `value` is one of the recorded actions. */
export const isAuditAction = (value: unknown): value is AuditAction => typeof value === "string" && (AUDIT_ACTIONS as readonly string[]).includes(value);

/**
 * Keeps only small, flat, non-secret details: at most 8 keys, short strings,
 * numbers and booleans. Anything that looks like a token is dropped.
 */
export function cleanAuditDetail(detail: Record<string, unknown> | undefined): Record<string, string | number | boolean> | null {
  if (!detail) return null;
  const cleaned: Record<string, string | number | boolean> = {};
  for (const [key, value] of Object.entries(detail).slice(0, 8)) {
    if (!/^[a-z][a-zA-Z0-9_]{0,40}$/.test(key) || /token|secret|key|password/i.test(key)) continue;
    if (typeof value === "number" && Number.isFinite(value)) cleaned[key] = value;
    else if (typeof value === "boolean") cleaned[key] = value;
    else if (typeof value === "string" && value.length <= 80 && !/[A-Za-z0-9_\-]{32,}/.test(value)) cleaned[key] = value;
  }
  return Object.keys(cleaned).length ? cleaned : null;
}

const KITE_ROUTE: Record<string, string> = { app: "own Kite app", mcp: "quick connect" };
/** A broker's name for an audit target such as `groww`. */
const brokerName = (target: string | null) => (target && isBrokerId(target) ? brokerDefinition(target).label : (target ?? "a broker"));

/** A short sentence for one entry, e.g. "Connected Kite (quick connect)". */
export function describeAudit(entry: Pick<AuditEntry, "action" | "target" | "detail">): string {
  const route = entry.target ? KITE_ROUTE[entry.target] ?? entry.target : null;
  switch (entry.action) {
    case "sign_in":
      return "Signed in with Google";
    case "kite_connected":
      return route ? `Connected Kite (${route})` : "Connected Kite";
    case "kite_disconnected":
      return route ? `Disconnected Kite (${route})` : "Disconnected Kite";
    case "member_invited":
      return `Invited ${entry.target ?? "someone"}`;
    case "member_removed":
      return `Removed the invite for ${entry.target ?? "someone"}`;
    case "data_exported":
      return `Exported data (${entry.detail?.format ?? "json"})`;
    case "account_deleted":
      return typeof entry.detail?.rows === "number" ? `Deleted an account (${entry.detail.rows} rows removed)` : "Deleted an account";
    case "broker_connected":
      return entry.detail?.method === "upload" ? `Uploaded holdings from ${brokerName(entry.target)}` : `Connected ${brokerName(entry.target)}`;
    case "broker_disconnected":
      return `Disconnected ${brokerName(entry.target)}`;
    case "database_connected":
      return `Connected the database at ${entry.target ?? "another server"}`;
    case "database_disconnected":
      return `Disconnected the database at ${entry.target ?? "another server"}`;
    case "secrets_encrypted_again":
      return typeof entry.detail?.count === "number" ? `Encrypted ${entry.detail.count} saved ${entry.detail.count === 1 ? "secret" : "secrets"} again` : "Encrypted saved secrets again";
  }
}

/** Reads `?limit=` for the audit list: 1 to 500, default 100. */
export function auditLimit(value: string | null): number {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed >= 1 ? Math.min(parsed, 500) : 100;
}
