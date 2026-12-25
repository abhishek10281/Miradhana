import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { personalDatabases, storageMode, supabaseUrl } from "@/lib/config";
import { isDemoRequest } from "@/lib/demoRequest";
import { isServiceRequest } from "@/lib/personTables";

/**
 * Server-only Supabase client. With SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY
 * it talks to that database with the service role key (never import this from
 * a client component: the key bypasses row-level security). Without them the
 * same client talks to your own database by connection string
 * (src/lib/ownDatabase.ts) or to the built-in database (src/lib/embeddedDb.ts),
 * so every query works unchanged. Which of the two is decided per request,
 * because Settings → Database can change it while the app runs.
 * A visitor of `/demo` always gets the demo's own in-memory database, whatever
 * the install uses: that choice comes first and is made here, so no route can
 * send a demo visitor's query to real data. Next, where invited people bring
 * their own database, every query about someone's data goes to theirs
 * (src/lib/personDatabase.ts); only the service's own tables stay here.
 */
let client: SupabaseClient | undefined;

/** Placeholder address when there is no Supabase; requests never leave the process. */
const EMBEDDED_URL = "http://embedded.miradhana.local";

/** The database client: Supabase or your own database when configured, otherwise the built-in database. */
export function db(): SupabaseClient {
  if (client) return client;
  const external = storageMode() === "supabase";
  client = createClient(external ? supabaseUrl()! : EMBEDDED_URL, external ? process.env.SUPABASE_SERVICE_ROLE_KEY! : "embedded", {
    auth: { persistSession: false, autoRefreshToken: false },
    global: {
      fetch: async (input, init) => {
        if (await isDemoRequest()) return (await import("@/lib/embeddedDb")).embeddedFetch(input, init, "demo");
        if (personalDatabases() && !isServiceRequest(input instanceof Request ? input.url : String(input))) {
          const answer = await (await import("@/lib/personDatabase")).personFetch(input, init);
          if (answer) return answer;
        }
        // never let a slow database hang a page or an API call
        if (external) return fetch(input, { ...init, signal: init?.signal ?? AbortSignal.timeout(10_000) });
        if (storageMode() === "own") return (await import("@/lib/ownDatabase")).ownFetch(input, init);
        return (await import("@/lib/embeddedDb")).embeddedFetch(input, init, "install");
      },
    },
  });
  return client;
}

/**
 * The rows of an answer, or an error when the query failed. For reads of
 * someone's money: a database that couldn't be reached must never look like
 * an empty one, or holdings would show, and be saved, as sold.
 */
export function answered<Data>({ data, error }: { data: Data; error: { message: string } | null }): Data {
  if (error) throw new Error(error.message);
  return data;
}

/** The database refused to save something. Sign-in routes catch it, so a broker isn't blamed for it. */
export class NotSaved extends Error {}

/** Throws `NotSaved` when a write was refused. */
export function mustSave({ error }: { error: { message: string } | null }) {
  if (error) throw new NotSaved(error.message);
}

/** Always true: there is always a database, Supabase, your own database or the built-in one. */
export const dbConfigured = () => true;
