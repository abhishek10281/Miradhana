import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { storageMode, supabaseUrl } from "@/lib/config";
import { isDemoRequest } from "@/lib/demoRequest";

/**
 * Server-only Supabase client. With SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY
 * it talks to that database with the service role key (never import this from
 * a client component: the key bypasses row-level security). Without them the
 * same client talks to your own Postgres by connection string
 * (src/lib/postgresDb.ts) or to the built-in database (src/lib/embeddedDb.ts),
 * so every query works unchanged. Which of the two is decided per request,
 * because Settings → Database can change it while the app runs.
 * A visitor of `/demo` always gets the demo's own in-memory database, whatever
 * the install uses: that choice comes first and is made here, so no route can
 * send a demo visitor's query to real data.
 */
let client: SupabaseClient | undefined;

/** Placeholder address when there is no Supabase; requests never leave the process. */
const EMBEDDED_URL = "http://embedded.miradhana.local";

/** The database client: Supabase or your own Postgres when configured, otherwise the built-in database. */
export function db(): SupabaseClient {
  if (client) return client;
  const external = storageMode() === "supabase";
  client = createClient(external ? supabaseUrl()! : EMBEDDED_URL, external ? process.env.SUPABASE_SERVICE_ROLE_KEY! : "embedded", {
    auth: { persistSession: false, autoRefreshToken: false },
    global: {
      fetch: async (input, init) => {
        if (await isDemoRequest()) return (await import("@/lib/embeddedDb")).embeddedFetch(input, init, "demo");
        // never let a slow database hang a page or an API call
        if (external) return fetch(input, { ...init, signal: init?.signal ?? AbortSignal.timeout(10_000) });
        if (storageMode() === "postgres") return (await import("@/lib/postgresDb")).postgresFetch(input, init);
        return (await import("@/lib/embeddedDb")).embeddedFetch(input, init, "install");
      },
    },
  });
  return client;
}

/** Always true: there is always a database, Supabase, your own Postgres or the built-in one. */
export const dbConfigured = () => true;
