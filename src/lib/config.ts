/**
 * What this install has plugged in, read from environment variables (no
 * database), so middleware can use it too. The one exception is whether a
 * database connection was saved in Settings (decision 0018). Nothing here is
 * required: with no variables at all Miradhana runs in demo mode with the built-in database and
 * no sign-in.
 */
import { parseModuleList, type ModuleKey } from "./modules";
import { readAskSettings } from "./askAnswers";
import { parseDataSources, type DataSourceKey } from "./dataSources";
import { parseOwnerEmails, signInSetup } from "./signIn";
import { savedDatabaseVersion } from "./databaseFile";

/** Who the app serves when Google sign-in isn't configured. */
export const LOCAL_USER = { email: "you@example.com", name: "You" } as const;

/** Who a visitor of `/demo` is, on an install with Google sign-in. Never an owner. */
export const DEMO_USER = { email: "demo@example.com", name: "Demo" } as const;

/** The cookie that keeps a visitor in the demo until the browser closes or they sign in. */
export const DEMO_COOKIE = "miradhana-demo";

/** The request header middleware marks a demo visitor's requests with. Dropped from any request that arrives with it. */
export const DEMO_HEADER = "x-miradhana-demo";

/** Request header middleware sets to the signed-in person's email, so queries go to their own database. It drops the header from everything a browser sends. */
export const PERSON_HEADER = "x-miradhana-person";

/** Modules switched on for this install (`MIRADHANA_MODULES`, default all). */
export const enabledModules = (): ModuleKey[] => parseModuleList(process.env.MIRADHANA_MODULES);

/** Data sources switched on for this install (`MIRADHANA_DATA_SOURCES`, default demo and manual). */
export const enabledDataSources = (): DataSourceKey[] => parseDataSources(process.env.MIRADHANA_DATA_SOURCES);

/** Owners, comma-separated in `MIRADHANA_OWNER_EMAILS`. */
export const ownerEmails = parseOwnerEmails(process.env.MIRADHANA_OWNER_EMAILS);

/** Where data is kept: a Supabase (or PostgREST) database, your own SQL database by connection string, the built-in database in a folder, or the built-in database in memory. */
export type StorageMode = "supabase" | "own" | "local" | "memory";

/**
 * SUPABASE_URL, or NEXT_PUBLIC_SUPABASE_URL as set by Vercel's Supabase integration.
 * Supabase's Data API page shows the address with `/rest/v1` at the end; the client
 * adds that itself, so it is left out here. With both, every request answers 404.
 */
export const supabaseUrl = () => (process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL)?.trim().replace(/\/*(\/rest\/v1)?\/*$/, "");

/** The database the environment names, if any. It always wins over one saved in Settings, which then can't be changed there. */
export function environmentDatabase(): "supabase" | "own" | null {
  if (supabaseUrl() && process.env.SUPABASE_SERVICE_ROLE_KEY) return "supabase";
  return process.env.MIRADHANA_DATABASE_URL?.trim() ? "own" : null;
}

/** The storage this install uses; see {@link StorageMode}. */
export function storageMode(): StorageMode {
  const named = environmentDatabase();
  if (named) return named;
  if (savedDatabaseVersion()) return "own";
  return process.env.MIRADHANA_DATA_DIR ? "local" : "memory";
}

/** True when the owner said that running without sign-in is meant (`MIRADHANA_ALLOW_OPEN=true`, private networks only). */
export const openOnPurpose = () => process.env.MIRADHANA_ALLOW_OPEN === "true";

/** How people get in: Google sign-in, open (one local user, no sign-in), or locked (nobody, until sign-in is set up). */
export type AccessMode = "google" | "open" | "locked";

/**
 * Google when it's configured. Otherwise open, as the one local user, except
 * when sign-in is half set up or the data is on a database of its own (Supabase
 * or a connection string): neither is served without sign-in unless
 * `MIRADHANA_ALLOW_OPEN=true` says so on purpose.
 */
export function accessMode(): AccessMode {
  const { state } = signInSetup(process.env);
  if (state === "ready") return "google";
  if (openOnPurpose()) return "open";
  return state === "incomplete" || ["supabase", "own"].includes(storageMode()) ? "locked" : "open";
}

/**
 * Whether each invited person keeps their data in a database of their own
 * (src/lib/personDatabase.ts). MIRADHANA_SHARED_DATABASE=true keeps everyone's
 * in the install's instead, for a family that shares one.
 */
export const personalDatabases = () => accessMode() === "google" && process.env.MIRADHANA_SHARED_DATABASE !== "true";

/** What a locked install answers: which variables sign-in still needs (names only, never values) and the way out. */
export function lockedMessage(): string {
  const { state, missing } = signInSetup(process.env);
  const reason = state === "incomplete" ? "Google sign-in is only partly set up" : "this install has a database of its own but no sign-in";
  return `Miradhana is locked: ${reason}. Set ${missing.join(", ")}, or MIRADHANA_ALLOW_OPEN=true to serve it without sign-in.`;
}

const mcpUrl = (named: string | undefined, hosted: string) => (named?.trim() || hosted).replace(/\/$/, "");

/** Where each broker that signs in with MCP OAuth has its server: the address its variable names (`UPSTOX_MCP_URL` and the like), or the broker's hosted one. */
export const brokerMcpUrls = {
  indmoney: () => mcpUrl(process.env.INDMONEY_MCP_URL, "https://mcp.indmoney.com/mcp"),
  upstox: () => mcpUrl(process.env.UPSTOX_MCP_URL, "https://mcp.upstox.com/mcp"),
  fyers: () => mcpUrl(process.env.FYERS_MCP_URL, "https://mcp.fyers.in/mcp"),
  dhan: () => mcpUrl(process.env.DHAN_MCP_URL, "https://mcp.dhan.co/mcp"),
};

/** How Ask answers free-form questions: `MIRADHANA_ASK_ENGINE`, `MIRADHANA_ASK_MODEL` and `MIRADHANA_OLLAMA_URL`. */
export const askSettings = () => readAskSettings(process.env);
