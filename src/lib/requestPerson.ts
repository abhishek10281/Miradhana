import "server-only";
import { AsyncLocalStorage } from "node:async_hooks";
import { headers } from "next/headers";
import { PERSON_HEADER } from "@/lib/config";

/**
 * Whose data the current request is about, for choosing the database
 * (src/lib/db.ts). Middleware writes the signed-in person's email in a header
 * it strips from everything a browser sends. This never decides who may do
 * something: `requireUser` does.
 */

// Shared by every route bundle, because Next.js may load this module more than once.
const GLOBAL_KEY = Symbol.for("miradhana.requestPerson");
const holder = globalThis as typeof globalThis & { [GLOBAL_KEY]?: AsyncLocalStorage<string> };
const acting = (holder[GLOBAL_KEY] ??= new AsyncLocalStorage<string>());

/** Runs `work` with this person's database, for requests that prove who they are for without a session (the Kite sync token) and jobs that go through several people. */
export const asPerson = <Result>(email: string, work: () => Promise<Result>): Promise<Result> => acting.run(email, work);

/** The email of the person this request is for, or null when nobody is known. */
export async function requestPerson(): Promise<string | null> {
  const chosen = acting.getStore();
  if (chosen) return chosen;
  try {
    return (await headers()).get(PERSON_HEADER);
  } catch {
    return null; // outside a request
  }
}
