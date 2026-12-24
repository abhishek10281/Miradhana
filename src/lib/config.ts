/**
 * What this install has plugged in, read from environment variables (no
 * database), so middleware can use it too. The one exception is whether a
 * database connection was saved in Settings (decision 0018). Nothing here is required: with no
 * variables at all Miradhana runs in demo mode with the built-in database and
 * no sign-in.
 */
import { parseModuleList, type ModuleKey } from "./modules";
import { readAskSettings } from "./askAnswers";
import { parseDataSources, type DataSourceKey } from "./dataSources";
import { savedDatabaseVersion } from "./databaseFile";

/** Who the app serves when Google sign-in isn't configured. */
export const LOCAL_USER = { email: "you@example.com", name: "You" } as const;

/** Modules switched on for this install (`MIRADHANA_MODULES`, default all). */
export const enabledModules = (): ModuleKey[] => parseModuleList(process.env.MIRADHANA_MODULES);

/** Data sources switched on for this install (`MIRADHANA_DATA_SOURCES`, default demo and manual). */
export const enabledDataSources = (): DataSourceKey[] => parseDataSources(process.env.MIRADHANA_DATA_SOURCES);

/** Owners, comma-separated in `MIRADHANA_OWNER_EMAILS`. */
export const ownerEmails = (process.env.MIRADHANA_OWNER_EMAILS ?? "")
  .split(",")
  .map((part) => part.trim().toLowerCase())
  .filter(Boolean);

/** True when Google sign-in has everything it needs: a session secret, a Google client and at least one owner. */
const googleSignInConfigured = () => Boolean(process.env.AUTH_SECRET && process.env.AUTH_GOOGLE_ID && process.env.AUTH_GOOGLE_SECRET && ownerEmails.length);

/** Where data is kept: a Supabase (or PostgREST) database, your own Postgres by connection string, the built-in database in a folder, or the built-in database in memory. */
export type StorageMode = "supabase" | "postgres" | "local" | "memory";

/** SUPABASE_URL, or NEXT_PUBLIC_SUPABASE_URL as set by Vercel's Supabase integration. */
export const supabaseUrl = () => process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;

/** The database the environment names, if any. It always wins over one saved in Settings, which then can't be changed there. */
export function environmentDatabase(): "supabase" | "postgres" | null {
  if (supabaseUrl() && process.env.SUPABASE_SERVICE_ROLE_KEY) return "supabase";
  return process.env.MIRADHANA_DATABASE_URL?.trim() ? "postgres" : null;
}

/** The storage this install uses; see {@link StorageMode}. */
export function storageMode(): StorageMode {
  const named = environmentDatabase();
  if (named) return named;
  if (savedDatabaseVersion()) return "postgres";
  return process.env.MIRADHANA_DATA_DIR ? "local" : "memory";
}

/** True when the owner said that running without sign-in is meant (`MIRADHANA_ALLOW_OPEN=true`, private networks only). */
export const openOnPurpose = () => process.env.MIRADHANA_ALLOW_OPEN === "true";

/** How people get in: Google sign-in, or open (one local user, no sign-in). */
export type AccessMode = "google" | "open" | "locked";

/**
 * Google when it's configured. Otherwise open, as the one local user, except
 * on a database of its own (Supabase or a connection string): real data there
 * is never served without sign-in unless `MIRADHANA_ALLOW_OPEN=true` says so on purpose.
 */
export function accessMode(): AccessMode {
  if (googleSignInConfigured()) return "google";
  if (["supabase", "postgres"].includes(storageMode()) && !openOnPurpose()) return "locked";
  return "open";
}

/** Groww's MCP server: `GROWW_MCP_URL`, or Groww's hosted one. */
export const growwMcpUrl = () => (process.env.GROWW_MCP_URL?.trim() || "https://mcp.groww.in/mcp").replace(/\/$/, "");

/** INDmoney's MCP server: `INDMONEY_MCP_URL`, or INDmoney's hosted one. */
export const indmoneyMcpUrl = () => (process.env.INDMONEY_MCP_URL?.trim() || "https://mcp.indmoney.com/mcp").replace(/\/$/, "");

/** How Ask answers free-form questions: `MIRADHANA_ASK_ENGINE`, `MIRADHANA_ASK_MODEL` and `MIRADHANA_OLLAMA_URL`. */
export const askSettings = () => readAskSettings(process.env);
