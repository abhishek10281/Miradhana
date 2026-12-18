import "server-only";
import { db } from "@/lib/db";
import { createRateLimiter, type ErrorReport, type StoredErrorReport } from "@/lib/errorReports";

/** At most 20 reports per sender a minute, and 120 a minute for the whole server, so a broken page can't flood the table. */
const perSender = createRateLimiter(20, 60_000);
const perServer = createRateLimiter(120, 60_000);

/**
 * Saves one cleaned error report. Never throws: reporting an error must not
 * cause another. `senderKey` only feeds the rate limit and is not stored.
 */
export async function saveErrorReport(report: ErrorReport, senderKey = "server"): Promise<boolean> {
  if (!perSender(senderKey) || !perServer("all")) return false;
  try {
    const client = db();
    if (!client) return false;
    const { error } = await client.from("error_reports").insert(report);
    return !error;
  } catch {
    return false;
  }
}

/** The most recent error reports, newest first, for owners. */
export async function listErrorReports(limit = 50): Promise<{ configured: boolean; reports: StoredErrorReport[]; error?: string }> {
  const client = db();
  if (!client) return { configured: false, reports: [] };
  const { data, error } = await client.from("error_reports").select("id, at, source, kind, message, path, digest").order("at", { ascending: false }).limit(limit);
  if (error) return { configured: true, reports: [], error: "Error reports aren't set up yet: apply migration 0007 (npm run db:migrate)." };
  return { configured: true, reports: (data ?? []) as StoredErrorReport[] };
}
