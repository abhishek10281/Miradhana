/**
 * Whether Google single sign-on is off, half set up or ready, worked out from
 * environment variables alone so middleware can use it. Half set up counts as
 * its own state because serving the app without sign-in then would open it to
 * everyone while its owner believes it is protected.
 */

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
