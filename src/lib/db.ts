import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { storageMode, supabaseUrl } from "@/lib/config";
import { isDemoRequest } from "@/lib/demoRequest";

/**
 * Server-only Supabase client. With SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY
 * it talks to that database with the service role key (never import this from
 * a client component: the key bypasses row-level security). Without them it
 * talks to the built-in database (src/lib/embeddedDb.ts) through the same
 * client, so every query works unchanged. A visitor of `/demo` always gets the
 * demo's own in-memory database instead: the choice is made here, per
 * request, so no route can send a demo visitor's query to real data.
 */
let client: SupabaseClient | undefined;

/** Placeholder address for the built-in database; requests never leave the process. */
const EMBEDDED_URL = "http://embedded.miradhana.local";

/** The database client: Supabase when configured, otherwise the built-in database. */
export function db(): SupabaseClient {
  if (client) return client;
  const external = storageMode() === "supabase";
  client = createClient(external ? supabaseUrl()! : EMBEDDED_URL, external ? process.env.SUPABASE_SERVICE_ROLE_KEY! : "embedded", {
    auth: { persistSession: false, autoRefreshToken: false },
    global: {
      fetch: async (input, init) => {
        const demo = await isDemoRequest();
        if (demo || !external) return (await import("@/lib/embeddedDb")).embeddedFetch(input, init, demo ? "demo" : "install");
        // never let a slow database hang a page or an API call
        return fetch(input, { ...init, signal: init?.signal ?? AbortSignal.timeout(10_000) });
      },
    },
  });
  return client;
}

/** Always true: there is always a database, Supabase or the built-in one. */
export const dbConfigured = () => true;
