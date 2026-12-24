/**
 * Which tables stay in the install's own database when people bring their own
 * (src/lib/personDatabase.ts). Everything else is someone's money or settings
 * and lives in that person's database. Pure; `scripts/test-person-tables.ts`
 * checks that every table in the migrations was placed on purpose.
 */

/** Tables Miradhana needs to run the service: who may come in, where their database is, sign-ins and errors. */
export const SERVICE_TABLES: readonly string[] = ["schema_migrations", "members", "person_databases", "audit_log", "error_reports", "kite_sync_tokens", "kite_mcp_clients", "mcp_oauth_clients"];

/** Whether a supabase-js request is for one of the service's tables. Anything unknown, functions included, counts as someone's own data. */
export function isServiceRequest(address: string): boolean {
  const name = new URL(address).pathname.match(/^\/rest\/v1\/([^/]+)$/)?.[1];
  return Boolean(name && SERVICE_TABLES.includes(name));
}
