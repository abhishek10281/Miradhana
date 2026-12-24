/**
 * Whether Google single sign-on is off, half set up or ready, worked out from
 * environment variables alone so middleware can use it. Half set up counts as
 * its own state because serving the app without sign-in then would open it to
 * everyone while its owner believes it is protected.
 */
import { HOME_PATH } from "./appPath";

/** Environment variables as the server sees them (process.env, or a test object). */
type SignInEnvironment = Record<string, string | undefined>;

/** Owner emails from a comma-separated list, trimmed and in lower case. */
export const parseOwnerEmails = (value: string | undefined): string[] =>
  (value ?? "")
    .split(",")
    .map((part) => part.trim().toLowerCase())
    .filter(Boolean);

/**
 * The state of Google sign-in and the variables it still needs.
 * `AUTH_SECRET` alone doesn't count as starting: it is also the key broker
 * tokens are encrypted with on an install that has no sign-in.
 */
export function signInSetup(environment: SignInEnvironment): { state: "off" | "incomplete" | "ready"; missing: string[] } {
  const isSet = (name: string) => (name === "MIRADHANA_OWNER_EMAILS" ? parseOwnerEmails(environment[name]).length > 0 : Boolean(environment[name]?.trim()));
  const started = ["AUTH_GOOGLE_ID", "AUTH_GOOGLE_SECRET", "MIRADHANA_OWNER_EMAILS"].some(isSet);
  const missing = ["AUTH_SECRET", "AUTH_GOOGLE_ID", "AUTH_GOOGLE_SECRET", "MIRADHANA_OWNER_EMAILS"].filter((name) => !isSet(name));
  if (!started) return { state: "off", missing };
  return { state: missing.length ? "incomplete" : "ready", missing };
}

/** Whether a request opens a page, rather than fetching data or preparing a link from a page that is already open. */
export const opensPage = (request: { method: string; headers: Headers }): boolean =>
  request.method === "GET" && !request.headers.has("rsc") && Boolean(request.headers.get("accept")?.includes("text/html"));

/**
 * Takes the renewed session out of a response, keeping its other cookies.
 * Auth.js renews the session cookie on every request it sees, so an answer
 * still on its way when someone signs out would sign them back in.
 */
export function withoutSessionRenewal(headers: Headers): void {
  const kept = headers.getSetCookie().filter((cookie) => !/^(__Secure-)?authjs\.session-token(\.\d+)?=/.test(cookie));
  headers.delete("set-cookie");
  for (const cookie of kept) headers.append("set-cookie", cookie);
}

/** Where Google's sign-in ends inside the pop-up: tells the page that opened it, then closes. */
export const SIGN_IN_DONE_PATH = "/signin/done";

/** The browser channel on which the pop-up tells the landing page how sign-in went. */
export const SIGN_IN_CHANNEL = "miradhana-sign-in";

/** What the pop-up reports: signed in, or the reason it didn't work. */
export interface SignInResult {
  error: string | null;
}

/** The page to open after sign-in: an address inside Miradhana, or Overview. Anything that would leave the site is dropped, and so is the landing page itself, where nobody needs to return. */
export const safeReturnPath = (path: string | null | undefined): string => (path && /^\/(?![/\\?#]|$)/.test(path) && !/[\t\r\n]/.test(path) ? path : HOME_PATH);

/** The landing page's address, with why sign-in failed and the page to open afterwards when there are any. */
export function landingAddress(error: string | null, returnPath: string): string {
  const query = new URLSearchParams();
  if (error) query.set("error", error);
  if (returnPath !== HOME_PATH) query.set("callbackUrl", returnPath);
  return query.size ? `/?${query}` : "/";
}

/** The line the landing page shows after a sign-in that didn't work, or null. */
export function signInProblem(error: string | undefined): string | null {
  if (!error) return null;
  if (error === "AccessDenied") return "That Google account hasn't been invited to Miradhana. Ask the owner to invite it, or use the account that was invited.";
  if (error === "Configuration") return "Google sign-in isn't set up correctly on the server.";
  return "Sign-in didn't finish. Try again.";
}
