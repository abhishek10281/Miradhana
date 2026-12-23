/**
 * What this install has plugged in, read from environment variables only (no
 * database), so middleware can use it too. Nothing here is required: with no
 * variables at all Miradhana runs in demo mode with the built-in database and
 * no sign-in.
 */
import { parseModuleList, type ModuleKey } from "./modules";
import { readAskSettings } from "./askAnswers";
import { parseDataSources, type DataSourceKey } from "./dataSources";
import { parseOwnerEmails, signInSetup } from "./signIn";

/** Who the app serves when Google sign-in isn't configured. */
export const LOCAL_USER = { email: "you@example.com", name: "You" } as const;

/** Who a visitor of `/demo` is, on an install with Google sign-in. Never an owner. */
export const DEMO_USER = { email: "demo@example.com", name: "Demo" } as const;

/** The cookie that keeps a visitor in the demo until the browser closes or they sign in. */
export const DEMO_COOKIE = "miradhana-demo";

/** The request header middleware marks a demo visitor's requests with. Dropped from any request that arrives with it. */
export const DEMO_HEADER = "x-miradhana-demo";

/** Modules switched on for this install (`MIRADHANA_MODULES`, default all). */
export const enabledModules = (): ModuleKey[] => parseModuleList(process.env.MIRADHANA_MODULES);

/** Data sources switched on for this install (`MIRADHANA_DATA_SOURCES`, default demo and manual). */
export const enabledDataSources = (): DataSourceKey[] => parseDataSources(process.env.MIRADHANA_DATA_SOURCES);

/** Owners, comma-separated in `MIRADHANA_OWNER_EMAILS`. */
export const ownerEmails = parseOwnerEmails(process.env.MIRADHANA_OWNER_EMAILS);

/** Where data is kept: a Supabase (or PostgREST) database, the built-in database in a folder, or the built-in database in memory. */
export type StorageMode = "supabase" | "local" | "memory";

/** SUPABASE_URL, or NEXT_PUBLIC_SUPABASE_URL as set by Vercel's Supabase integration. */
export const supabaseUrl = () => process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;

/** The storage this install uses; see {@link StorageMode}. */
export function storageMode(): StorageMode {
  if (supabaseUrl() && process.env.SUPABASE_SERVICE_ROLE_KEY) return "supabase";
  return process.env.MIRADHANA_DATA_DIR ? "local" : "memory";
}

/** How people get in: Google sign-in, open (one local user, no sign-in), or locked (nobody, until sign-in is set up). */
export type AccessMode = "google" | "open" | "locked";

/**
 * Google when it's configured. Otherwise open, as the one local user, except
 * when sign-in is half set up or the data is on a hosted Supabase database:
 * neither is served without sign-in unless `MIRADHANA_ALLOW_OPEN=true` says so
 * on purpose.
 */
export function accessMode(): AccessMode {
  const { state } = signInSetup(process.env);
  if (state === "ready") return "google";
  if (process.env.MIRADHANA_ALLOW_OPEN === "true") return "open";
  return state === "incomplete" || storageMode() === "supabase" ? "locked" : "open";
}

/** What a locked install answers: which variables sign-in still needs (names only, never values) and the way out. */
export function lockedMessage(): string {
  const { state, missing } = signInSetup(process.env);
  const reason = state === "incomplete" ? "Google sign-in is only partly set up" : "this install uses a hosted database but no sign-in";
  return `Miradhana is locked: ${reason}. Set ${missing.join(", ")}, or MIRADHANA_ALLOW_OPEN=true to serve it without sign-in.`;
}

/** Groww's MCP server: `GROWW_MCP_URL`, or Groww's hosted one. */
export const growwMcpUrl = () => (process.env.GROWW_MCP_URL?.trim() || "https://mcp.groww.in/mcp").replace(/\/$/, "");

/** INDmoney's MCP server: `INDMONEY_MCP_URL`, or INDmoney's hosted one. */
export const indmoneyMcpUrl = () => (process.env.INDMONEY_MCP_URL?.trim() || "https://mcp.indmoney.com/mcp").replace(/\/$/, "");

/** How Ask answers free-form questions: `MIRADHANA_ASK_ENGINE`, `MIRADHANA_ASK_MODEL` and `MIRADHANA_OLLAMA_URL`. */
export const askSettings = () => readAskSettings(process.env);
